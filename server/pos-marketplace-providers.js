import {createHash} from 'node:crypto';

export const marketplaceProviders = Object.freeze({
  amazon: {name:'Amazon', portal:'https://sellercentral.amazon.de/'},
  otto: {name:'OTTO', portal:'https://portal.otto.market/'}
});
export const hash = value => createHash('sha256').update(value).digest('hex');
export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const text = (value,max=200) => typeof value === 'string' && value.length>0 && value.length<=max && !/[\u0000-\u001f\u007f]/.test(value);
const broken = () => {throw Object.assign(Error('Die Marktplatz-Konfiguration muss von Bringness geprüft werden.'),{status:503,code:'CONFIGURATION',responsibility:'bringness'});};
export const providerError = (code,status=502,responsibility='provider') => Object.assign(Error(code),{status,code,responsibility});

// Host-only configuration, never supplied by a browser or returned to clients.
// Each provider account may belong to exactly one POS location. Reconnecting
// keeps accountId stable; credentials/installation IDs may rotate independently.
export function readMarketplaceConnections(env=process.env) {
  const raw=env.POS_MARKETPLACE_CONNECTIONS_JSON;
  if (!raw) return [];
  try {
    if (Buffer.byteLength(raw)>262144) broken();
    const rows=JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length>100) broken();
    const ids=new Set(),accounts=new Set(),locations=new Set();
    for (const c of rows) {
      if (!c || !isUuid(c.id) || !isUuid(c.companyId) || !isUuid(c.restaurantId) ||
          !Object.hasOwn(marketplaceProviders,c.provider) || !['sandbox','live'].includes(c.mode) ||
          !text(c.accountId) || !text(c.clientId,512) || !text(c.clientSecret,4096)) broken();
      const allowed=['id','companyId','restaurantId','provider','mode','accountId','clientId','clientSecret',
        ...(c.provider==='amazon'?['refreshToken','marketplaceIds']:['appId','installationId'])];
      if (Object.keys(c).some(k=>!allowed.includes(k))) broken();
      if (c.provider==='amazon') {
        if (!text(c.refreshToken,4096) || !Array.isArray(c.marketplaceIds) || c.marketplaceIds.length<1 || c.marketplaceIds.length>50 ||
            c.marketplaceIds.some(id=>!text(id,30)||!/^[A-Z0-9]+$/.test(id)) || new Set(c.marketplaceIds).size!==c.marketplaceIds.length) broken();
      } else if (![c.appId,c.installationId].every(v=>text(v,128)&&/^[A-Za-z0-9_-]+$/.test(v))) broken();
      const account=[c.provider,c.mode,c.accountId].join(':'),location=[c.restaurantId,c.provider].join(':');
      if (ids.has(c.id)||accounts.has(account)||locations.has(location)) broken();
      ids.add(c.id);accounts.add(account);locations.add(location);
    }
    return rows;
  } catch { broken(); }
}

export function marketplaceAccountKey(c) {return hash(JSON.stringify([c.provider,c.mode,c.accountId]));}
export function connectionFingerprint(c) {return hash(JSON.stringify(c));}

async function jsonRequest(fetchImpl,url,options,signal) {
  let response;
  try {response=await fetchImpl(url,{...options,signal,redirect:'error'});}
  catch {throw providerError('CONNECTION',503);}
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    const s=response.status;
    throw providerError(s===429?'RATE_LIMIT':s===401||s===403?'AUTHORIZATION':s>=500?'PROVIDER_UNAVAILABLE':'PROVIDER_REQUEST',
      s===429?429:502,s===401||s===403?'connection':s>=500||s===429?'provider':'bringness');
  }
  // Do not copy upstream error strings, URLs, credentials or customer data.
  const chunks=[];let size=0;
  try {
    for await (const chunk of response.body) {
      size+=chunk.byteLength;
      if (size>2*1024*1024) throw Error();
      chunks.push(Buffer.from(chunk));
    }
    const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || Array.isArray(value) || typeof value!=='object') throw Error();
    return value;
  } catch {throw providerError('PROVIDER_RESPONSE');}
}

function safeDate(value) {
  if (!text(value,40) || !/^\d{4}-\d\d-\d\dT/.test(value) || !Number.isFinite(Date.parse(value))) throw providerError('PROVIDER_RESPONSE');
  return new Date(value).toISOString();
}
function externalId(value) {if(!text(value,200))throw providerError('PROVIDER_RESPONSE');return value;}

// Only non-personal order headers are kept in this first import stage. An
// announced/shipped order is never inferred to be a paid sale or a bank receipt.
export function normalizeMarketplacePage(provider,data,connection) {
  const rows=provider==='amazon'?data.orders:data.resources;
  if (!Array.isArray(rows) || rows.length>50) throw providerError('PROVIDER_RESPONSE');
  let orders;
  if (provider==='amazon') orders=rows.map(o=>{
    if (!o || !connection.marketplaceIds.includes(o.salesChannel?.marketplaceId) || !Array.isArray(o.orderItems) || o.orderItems.length>500) throw providerError('PROVIDER_RESPONSE');
    const status=o.fulfillment?.fulfillmentStatus;
    if (status!==undefined && !text(status,80)) throw providerError('PROVIDER_RESPONSE');
    return {externalId:externalId(o.orderId),createdAt:safeDate(o.createdTime),updatedAt:safeDate(o.lastUpdatedTime),
      fulfillment:status||'UNKNOWN',itemCount:o.orderItems.length};
  });
  else orders=rows.map(o=>{
    if (!o || !Array.isArray(o.positionItems) || o.positionItems.length>500) throw providerError('PROVIDER_RESPONSE');
    const states=[...new Set(o.positionItems.map(i=>externalId(i.fulfillmentStatus)))].sort();
    if (states.some(s=>s.length>80)) throw providerError('PROVIDER_RESPONSE');
    return {externalId:externalId(o.salesOrderId),createdAt:safeDate(o.orderDate),updatedAt:null,
      fulfillment:states.join(', ')||'UNKNOWN',itemCount:o.positionItems.length};
  });
  if (new Set(orders.map(o=>o.externalId)).size!==orders.length) throw providerError('PROVIDER_RESPONSE');
  let next=null;
  if (provider==='amazon') {
    next=data.pagination?.nextToken??null;
    if (next!==null && !text(next,8192)) throw providerError('PROVIDER_RESPONSE');
  } else {
    if (data.links!==undefined && !Array.isArray(data.links)) throw providerError('PROVIDER_RESPONSE');
    const links=(data.links||[]).filter(l=>l.rel==='next');
    if (links.length>1) throw providerError('PROVIDER_RESPONSE');
    if (links.length) {
      const link=links[0].href,origin=ottoOrigin(connection);
      if (!text(link,12000)) throw providerError('PROVIDER_RESPONSE');
      const u=new URL(link,origin);
      if (u.origin!==origin || u.pathname!=='/v4/orders' || u.username || u.password || u.hash ||
          [...u.searchParams.keys()].some(k=>!['nextcursor','limit'].includes(k)) || u.searchParams.getAll('nextcursor').length!==1) throw providerError('PROVIDER_RESPONSE');
      next=u.searchParams.get('nextcursor');
      if (!text(next,8192)) throw providerError('PROVIDER_RESPONSE');
    }
  }
  return {orders,next};
}
const ottoOrigin=c=>c.mode==='sandbox'?'https://sandbox.api.otto.market':'https://api.otto.market';

// Deliberately only token POSTs and order GETs. No listing/availability/payment
// writes, retries or background polling are part of this adapter.
export async function fetchMarketplacePage(c,{since,next=null,fetchImpl=fetch,signal=AbortSignal.timeout(20000)}={}) {
  const request=(url,options)=>jsonRequest(fetchImpl,url,options,signal);
  const token=async(url,params,accessToken)=>{
    const data=await request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...(accessToken?{authorization:'Bearer '+accessToken}:{})},body:new URLSearchParams(params).toString()});
    if (!text(data.access_token,16384)) throw providerError('PROVIDER_RESPONSE');
    return data.access_token;
  };
  let data;
  if (c.provider==='amazon') {
    const access=await token('https://api.amazon.com/auth/o2/token',{grant_type:'refresh_token',client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken});
    const origin=c.mode==='sandbox'?'https://sandbox.sellingpartnerapi-eu.amazon.com':'https://sellingpartnerapi-eu.amazon.com';
    const u=new URL('/orders/2026-01-01/orders',origin);
    u.searchParams.set('lastUpdatedAfter',since);
    u.searchParams.set('marketplaceIds',c.marketplaceIds.join(','));
    u.searchParams.set('maxResultsPerPage','50');
    u.searchParams.set('includedData','FULFILLMENT');
    if(next)u.searchParams.set('paginationToken',next);
    data=await request(u.href,{method:'GET',headers:{'x-amz-access-token':access,accept:'application/json'}});
  } else {
    const origin=ottoOrigin(c);
    const developer=await token(origin+'/oauth2/token',{grant_type:'client_credentials',client_id:c.clientId,client_secret:c.clientSecret,scope:'developer'});
    const access=await token(origin+'/v1/apps/'+encodeURIComponent(c.appId)+'/installations/'+encodeURIComponent(c.installationId)+'/accessToken',{scope:'orders'},developer);
    const u=new URL('/v4/orders',origin);u.searchParams.set('limit','50');
    if(next)u.searchParams.set('nextcursor',next);
    else {u.searchParams.set('fromDate',since);u.searchParams.set('orderColumnType','LAST_MODIFIED_DATE');}
    data=await request(u.href,{method:'GET',headers:{authorization:'Bearer '+access,accept:'application/json'}});
  }
  return normalizeMarketplacePage(c.provider,data,c);
}
