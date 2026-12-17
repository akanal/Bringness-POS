import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readMarketplaceConnections,fetchMarketplacePage,normalizeMarketplacePage,marketplaceAccountKey} from './pos-marketplace-providers.js';

const since='2026-12-10T00:00:00.000Z';
const amazon=()=>({id:randomUUID(),companyId:randomUUID(),restaurantId:randomUUID(),provider:'amazon',mode:'sandbox',accountId:'seller-fixture',clientId:'client-fixture',clientSecret:'SECRET_FIXTURE',refreshToken:'REFRESH_FIXTURE',marketplaceIds:['A1PA6795UKMFR9']});
const otto=()=>({...amazon(),provider:'otto',refreshToken:undefined,marketplaceIds:undefined,appId:'app-fixture',installationId:'installation-fixture'});
const page=()=>({orders:[{orderId:'123-4567890-1234567',createdTime:since,lastUpdatedTime:since,
  salesChannel:{marketplaceId:'A1PA6795UKMFR9'},orderItems:[{orderItemId:'fixture'}],fulfillment:{fulfillmentStatus:'UNSHIPPED'},
  buyer:{email:'PRIVATE_FIXTURE'},recipient:{name:'PRIVATE_FIXTURE'}}],pagination:{nextToken:'NEXT_FIXTURE'}});
const result=data=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});

test('host configuration is explicit, bounded and uniquely bound to tenant/location/account',()=>{
  assert.deepEqual(readMarketplaceConnections({}),[]);
  const c=amazon(),env={POS_MARKETPLACE_CONNECTIONS_JSON:JSON.stringify([c])};
  assert.equal(readMarketplaceConnections(env)[0].id,c.id);
  for(const rows of [[{...c,provider:'__proto__'}],[{...c,mode:undefined}],[{...c,companyId:'other'}],[{...c,endpoint:'https://evil.invalid'}],
    [{...c,clientSecret:''}],[{...c,marketplaceIds:[]}],[c,{...c,id:randomUUID(),restaurantId:randomUUID()}],[c,{...c,id:randomUUID(),accountId:'different'}]]) {
    assert.throws(()=>readMarketplaceConnections({POS_MARKETPLACE_CONNECTIONS_JSON:JSON.stringify(rows)}),e=>e.code==='CONFIGURATION'&&!e.message.includes(c.clientSecret));
  }
  assert.equal(marketplaceAccountKey(c),marketplaceAccountKey({...c,id:randomUUID(),clientSecret:'rotated'}));
  assert.notEqual(marketplaceAccountKey(c),marketplaceAccountKey({...c,mode:'live'}));
});

test('Amazon exchanges credentials server-side and calls current EU Orders API with bounded non-personal data',async()=>{
  const calls=[],c=amazon();
  const r=await fetchMarketplacePage(c,{since,next:'PAGE_FIXTURE',fetchImpl:async(url,options)=>{
    calls.push({url,options});return result(calls.length===1?{access_token:'ACCESS_FIXTURE'}:page());
  }});
  assert.equal(calls[0].url,'https://api.amazon.com/auth/o2/token');
  assert.equal(new URLSearchParams(calls[0].options.body).get('refresh_token'),c.refreshToken);
  const u=new URL(calls[1].url);
  assert.equal(u.origin,'https://sandbox.sellingpartnerapi-eu.amazon.com');
  assert.equal(u.pathname,'/orders/2026-01-01/orders');
  assert.equal(u.searchParams.get('lastUpdatedAfter'),since);
  assert.equal(u.searchParams.get('paginationToken'),'PAGE_FIXTURE');
  assert.equal(u.searchParams.get('includedData'),'FULFILLMENT');
  assert.equal(calls[1].options.headers['x-amz-access-token'],'ACCESS_FIXTURE');
  assert.ok(calls.every(c=>c.options.redirect==='error'&&c.options.signal));
  assert.equal(r.orders[0].itemCount,1);assert.equal(r.next,'NEXT_FIXTURE');
  assert.ok(!JSON.stringify(r).includes('PRIVATE_FIXTURE'));
});

test('OTTO uses developer and installation credentials, scopes only orders and constrains next links',async()=>{
  const c=otto();delete c.refreshToken;delete c.marketplaceIds;
  readMarketplaceConnections({POS_MARKETPLACE_CONNECTIONS_JSON:JSON.stringify([c])});
  const calls=[];
  const data={resources:[{salesOrderId:'fixture-order',orderDate:since,positionItems:[{fulfillmentStatus:'PROCESSABLE'},{fulfillmentStatus:'SENT'}],invoiceAddress:{name:'PRIVATE_FIXTURE'}}],links:[{rel:'next',href:'/v4/orders?nextcursor=fixture-cursor'}]};
  const r=await fetchMarketplacePage(c,{since,fetchImpl:async(url,options)=>{
    calls.push({url,options});return result(calls.length===1?{access_token:'developer-fixture'}:calls.length===2?{access_token:'installation-fixture'}:data);
  }});
  assert.equal(calls[0].url,'https://sandbox.api.otto.market/oauth2/token');
  assert.equal(new URLSearchParams(calls[0].options.body).get('scope'),'developer');
  assert.match(calls[1].url,/\/v1\/apps\/app-fixture\/installations\/installation-fixture\/accessToken$/);
  assert.equal(calls[1].options.headers.authorization,'Bearer developer-fixture');
  assert.equal(calls[1].options.body,'scope=orders');
  assert.equal(new URL(calls[2].url).searchParams.get('fromDate'),since);
  assert.equal(calls[2].options.headers.authorization,'Bearer installation-fixture');
  assert.equal(r.next,'fixture-cursor');assert.equal(r.orders[0].itemCount,2);
  assert.ok(!JSON.stringify(r).includes('PRIVATE_FIXTURE'));
  for(const href of ['https://evil.invalid/v4/orders?nextcursor=x','//evil.invalid/v4/orders?nextcursor=x','/v4/other?nextcursor=x','/v4/orders?nextcursor=x&access_token=secret']) {
    assert.throws(()=>normalizeMarketplacePage('otto',{...data,links:[{rel:'next',href}]},c),e=>e.code==='PROVIDER_RESPONSE');
  }
});

test('live destinations stay separate and upstream failures never expose bodies, tokens or automatic retries',async()=>{
  for(const [status,code,responsibility] of [[401,'AUTHORIZATION','connection'],[403,'AUTHORIZATION','connection'],[429,'RATE_LIMIT','provider'],[500,'PROVIDER_UNAVAILABLE','provider'],[400,'PROVIDER_REQUEST','bringness']]) {
    let calls=0;
    await assert.rejects(()=>fetchMarketplacePage(amazon(),{since,fetchImpl:async()=>{calls++;return new Response('SECRET_FIXTURE',{status});}}),e=>e.code===code&&e.responsibility===responsibility&&!e.message.includes('SECRET_FIXTURE'));
    assert.equal(calls,1);
  }
  const c={...amazon(),mode:'live'};let lastUrl;
  await fetchMarketplacePage(c,{since,fetchImpl:async url=>{lastUrl=url;return result(url.includes('/auth/')?{access_token:'fixture'}:page());}});
  assert.equal(new URL(lastUrl).origin,'https://sellingpartnerapi-eu.amazon.com');
  await assert.rejects(()=>fetchMarketplacePage(c,{since,fetchImpl:async()=>{throw Error('SECRET_FIXTURE');}}),e=>e.code==='CONNECTION');
  await assert.rejects(()=>fetchMarketplacePage(c,{since,fetchImpl:async()=>new Response('x'.repeat(2*1024*1024+1))}),e=>e.code==='PROVIDER_RESPONSE');
});

test('invalid, duplicated, oversized and cross-market orders fail closed',()=>{
  const c=amazon();
  for(const change of [{orders:null},{orders:[...page().orders,...page().orders]},{orders:[{...page().orders[0],salesChannel:{marketplaceId:'OTHER'}}]},
    {orders:[{...page().orders[0],orderId:null}]},{orders:[{...page().orders[0],lastUpdatedTime:'invalid'}]},
    {pagination:{nextToken:''}},{orders:Array.from({length:51},()=>page().orders[0])}]) {
    assert.throws(()=>normalizeMarketplacePage('amazon',{...page(),...change},c),e=>e.code==='PROVIDER_RESPONSE');
  }
});
