import {readDeliveryRefundLimit} from './delivery-refund-limit.js';
import {readJsonObject} from './http-body.js';
import {sessionHash,shopActor} from './shop-account.js';

const endpoint='/api/v1/pos/delivery/mollie';
const cookieName='__Host-delivery-mollie';
const id=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function send(res,status,data){
 res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
 res.end(JSON.stringify(data));
 return true;
}

export async function handleDeliveryMollie(req,res,db,connections,publicOrigin){
 const url=new URL(req.url,'http://local');
 if (url.pathname !== endpoint && url.pathname !== endpoint+'/callback') return false;
 if (url.pathname.endsWith('/callback')) {
  if(req.method!=='GET')return send(res,405,{error:'Methode nicht erlaubt.'});
  let result='unavailable';
  if(connections?.configured){
   const browserNonce=req.headers.cookie?.split(';').map(value=>value.trim())
     .find(value=>value.startsWith(cookieName+'='))?.slice(cookieName.length+1);
   try {
    await connections.complete({state:url.searchParams.get('state'),code:url.searchParams.get('code'),
      error:url.searchParams.get('error'),browserNonce});
    result='connected';
   } catch {result='failed';}
  }
  res.writeHead(303,{location:publicOrigin+'/pos/?view=einstellungen&deliveryMollie='+result,
    'cache-control':'no-store','referrer-policy':'no-referrer'});
  res.end();
  return true;
 }
 if (!['GET','POST'].includes(req.method)) return send(res,405,{error:'Methode nicht erlaubt.'});
 const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization??'')?.[1];
 if(!token)return send(res,401,{error:'Bitte anmelden.'});
 const restaurantId=url.searchParams.get('restaurantId');
 if(!id.test(restaurantId??''))return send(res,400,{error:'Bitte einen Betrieb wählen.'});
 try{
  const actor=await shopActor(db,sessionHash(token));
  const owner=await db.query('SELECT 1 FROM restaurants WHERE id=$1 AND company_id=$2',[restaurantId,actor.company_id]);
  if(!owner.rows.length)return send(res,404,{error:'Betrieb nicht gefunden.'});
  if(req.method==='GET' && url.searchParams.get('action')==='refund-limit'){
   const orderId=url.searchParams.get('orderId');
   if(!id.test(orderId??''))return send(res,400,{error:'Ungültige Bestellung.'});
   try {
    const maxRefundCents=await readDeliveryRefundLimit(db,{orderId,restaurantId,companyId:actor.company_id});
    return maxRefundCents===null ? send(res,404,{error:'Zahlung nicht gefunden.'}) : send(res,200,{maxRefundCents});
   } catch {
    return send(res,503,{error:'Erstattungsbetrag konnte nicht verifiziert werden.'});
   }
  }
  if(!connections?.configured){
   return req.method==='GET'?send(res,200,{configured:false,paymentMode:'test',status:'not_connected'}):
    send(res,503,{error:'Mollie-Testzugang ist serverseitig noch nicht eingerichtet.'});
  }
  if(req.method==='GET')return send(res,200,await connections.status({token}));
  if(req.headers.origin!==publicOrigin)return send(res,403,{error:'Ungültiger Ursprung.'});
  const body=await readJsonObject(req,{maxBytes:2048});
  if(body.action==='connect'){
   const result=await connections.begin({token});
   res.setHeader('Set-Cookie',cookieName+'='+result.browserNonce+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600');
   return send(res,200,{authorizationUrl:result.authorizationUrl});
  }
  if(body.action==='live-card-availability'){
   try {
    return send(res,200,await connections.liveCardAvailability({token}));
   } catch {
    return send(res,400,{error:'Kartenverfügbarkeit im Mollie-Liveprofil konnte nicht gelesen werden.'});
   }
  }
  if(body.action==='verify'){
   return send(res,200,await connections.verify({token,profileId:body.profileId}));
  }
  return send(res,400,{error:'Ungültige Verbindungsaktion.'});
 }catch(error){
  if(error.message==='UNAUTHORIZED'||error.message==='FORBIDDEN')return send(res,403,{error:'Nur Inhaber und Administratoren.'});
  if(error.message==='MARKET_CONNECTION_IN_USE')return send(res,409,{error:'Die Verbindung gehört zu bestehenden Testzahlungen und kann nicht ersetzt werden.'});
  return send(res,400,{error:'Die Mollie-Testverbindung konnte nicht geprüft werden.'});
 }
}
