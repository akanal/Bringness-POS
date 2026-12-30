import {driverTour} from './driver-tour.js';
import {saveDriverFeedback,driverHome} from './driver-dispatch.js';
import {driverRoute} from './driver-navigation.js';
import {driverPersonnelLink} from './driver-access.js';
import {createDriverOrderPush} from './driver-order-push.js';
import {readJsonObject} from './http-body.js';
import {BoundedLoginAttempts} from './auth-attempts.js';
import {driverLoginInput,requestDriverLoginLink,loginDriver,redeemDriverLink,driverSession,inviteDriver,revokeDriver} from './driver-access.js';
import {collectionQR,assignCollection,dispatchOverview,assignDriver,myDriverOrders,advanceDriverOrder,claimDriverOrder} from './driver-dispatch.js';
import {driverHistory,driverLocation,saveDriverLocation,driverSchedules} from './driver-views.js';
import {createMailProbe} from './ai-mail-health.js';
import {migrateDriverPasskeys,driverPasskeyStatus,driverPasskeyRegisterOptions,driverPasskeyRegisterVerify,driverPasskeyRevoke,driverPasskeyAuthOptions,driverPasskeyLogin} from './driver-passkey.js';
import {createHash} from 'node:crypto';
const prefix='/api/v1/driver/',cookie='__Host-bringness-driver';
const digest=x=>createHash('sha256').update(x).digest('hex');
function readToken(req){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);}
export function createDriverHttp(pool,{enabled=false,origin='https://bringness.de',mailStatus=createMailProbe(),push=createDriverOrderPush(pool,{enabled})}={}){
 const attempts=new BoundedLoginAttempts({maxEntries:5000});
 const send=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(body));return true;};
 function limit(key){const now=Date.now(),entry=attempts.get(key),count=entry?.until>now?entry.count:0;if(count>=10)throw Object.assign(Error('Bitte später erneut versuchen.'),{status:429});attempts.set(key,{count:count+1,until:entry?.until>now?entry.until:now+15*60000});}
 async function transaction(run){const c=await pool.connect();try{await c.query('BEGIN');const result=await run(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 return async(req,res)=>{
  const path=new URL(req.url,'http://local').pathname;if(!path.startsWith(prefix))return false;
  if(!enabled)return send(res,503,{error:'Fahrerzugang noch nicht freigegeben.'});
  const action=path.slice(prefix.length),token=readToken(req);
  try{
   if(req.method==='GET'&&action==='availability')return send(res,200,{enabled:true});
   if(req.method==='GET'&&action==='session'){const driver=await driverSession(pool,token);return driver?send(res,200,driver):send(res,401,{error:'Bitte anmelden.'});}
   if(req.method==='GET'&&action==='push-config')return send(res,200,await transaction(db=>push.config(db,token)));
   if(req.method==='GET'&&action==='home')return send(res,200,await transaction(db=>driverHome(db,token)));
   if(req.method==='GET'&&action==='orders')return send(res,200,await transaction(db=>myDriverOrders(db,token)));
   if(req.method==='GET'&&action==='history')return send(res,200,{history:await transaction(db=>driverHistory(db,token))});
   if(req.method==='GET'&&action==='location')return send(res,200,{location:await transaction(db=>driverLocation(db,token))});
   if(req.method==='GET'&&action==='schedules')return send(res,200,await transaction(db=>driverSchedules(db,token,new URL(req.url,'http://local').searchParams.get('month'))));
   if(req.method==='GET'&&action==='passkey-status')return send(res,200,await transaction(db=>driverPasskeyStatus(db,token)));
   if(req.method!=='POST')return send(res,405,{error:'Methode nicht erlaubt.'});
   if((req.headers.origin!==origin&&!(origin==='https://bringness.de'&&req.headers.origin==='https://bringness-pos.de'&&['collect','assign','overview','invite','revoke','personnel-link'].includes(action)))||!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))return send(res,403,{error:'Anfrage nicht erlaubt.'});
   const body=await readJsonObject(req,{maxBytes:8192});
   if(action==='passkey-register-options')return send(res,200,await transaction(db=>driverPasskeyRegisterOptions(db,{sessionToken:token,origin})));
   if(action==='passkey-register-verify')return send(res,200,await transaction(db=>driverPasskeyRegisterVerify(db,{sessionToken:token,origin,challengeId:body.challengeId,response:body.response,deviceName:body.deviceName})));
   if(action==='passkey-revoke')return send(res,200,await transaction(db=>driverPasskeyRevoke(db,{sessionToken:token,credentialId:body.credentialId})));
   if(action==='passkey-auth-options')return send(res,200,await transaction(db=>driverPasskeyAuthOptions(db,{restaurantId:body.restaurantId,email:body.email,origin})));
   if(action==='passkey-login'){
    const login=await transaction(db=>driverPasskeyLogin(db,{origin,challengeId:body.challengeId,response:body.response}));
    res.setHeader('Set-Cookie',cookie+'='+login.token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800');
    return send(res,200,{signedIn:true,driverId:login.driverId,restaurantId:login.restaurantId,email:login.email});
   }
   if(action==='tour')return send(res,200,await driverTour(pool,token,body));
   if(action==='feedback')return send(res,200,await transaction(db=>saveDriverFeedback(db,token,body)));
   if(action==='route')return send(res,200,await driverRoute(pool,token,body));
   if(action==='personnel-link')return send(res,200,await transaction(db=>driverPersonnelLink(db,{...body,ownerToken:/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1],unlockToken:req.headers['x-personnel-unlock']})));
   if(action==='location')return send(res,200,{location:await transaction(db=>saveDriverLocation(db,token,body))});
   if(action==='qr')return send(res,200,await transaction(db=>collectionQR(db,token,body.id)));
   if(action==='collect')return send(res,200,await transaction(db=>assignCollection(db,{...body,ownerToken:/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]})));
   if(action==='assign'||action==='overview'){const ownerToken=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];return send(res,200,await transaction(db=>action==='assign'?assignDriver(db,{...body,ownerToken}):dispatchOverview(db,{...body,ownerToken})));}
   if(action==='push-subscribe')return send(res,200,await transaction(db=>push.subscribe(db,token,body.subscription)));
   if(action==='push-test')return send(res,200,await transaction(db=>push.scheduleTest(db,token,body.endpoint)));
   if(action==='push-test-status')return send(res,200,await transaction(db=>push.testStatus(db,token,body.id)));
   if(action==='push-test-receipt')return send(res,200,await transaction(db=>push.testReceipt(db,token,body.id)));
   if(action==='claim')return send(res,200,await transaction(db=>claimDriverOrder(db,{orderId:body.orderId,sessionToken:token})));
   if(action==='advance')return send(res,200,await transaction(db=>advanceDriverOrder(db,{...body,sessionToken:token})));
   if(action==='invite'||action==='revoke'){
    const ownerToken=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
    const data=action==='invite'?await transaction(db=>inviteDriver(db,{...body,origin,ownerToken,unlockToken:req.headers['x-personnel-unlock']})):await transaction(db=>revokeDriver(db,{...body,ownerToken}));
    return send(res,action==='invite'?201:200,data);
   }
   if(action==='activate')return send(res,409,{code:'DRIVER_APP_UPDATE',error:'Bitte die Fahrer-App neu laden und dein Passwort setzen.'});
   if(['login','login-link','password-reset','redeem-link'].includes(action)){
    limit('source:'+String(req.socket?.remoteAddress||'unknown'));
    if(action==='login'){const input=driverLoginInput(body);limit('account:'+digest(input.restaurantId+':'+input.email));const login=await loginDriver(pool,{...input,password:body.password});res.setHeader('Set-Cookie',cookie+'='+login.token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800');return send(res,200,{signedIn:true,driverId:login.driverId,restaurantId:login.restaurantId,email:login.email});}
    if(action==='login-link'||action==='password-reset'){
     const input=driverLoginInput(body);
     limit('account:'+digest(input.restaurantId+':'+input.email));
     if(!(await mailStatus()).available)return send(res,503,{code:'DRIVER_MAIL_UNAVAILABLE',error:'E-Mail-Versand derzeit nicht verfügbar. Bitte später erneut versuchen.'});
     return send(res,200,await transaction(db=>requestDriverLoginLink(db,{...input,origin})));
    }
    limit('link:'+digest(String(body.token||'')));
    const login=await transaction(db=>redeemDriverLink(db,body));if(login.needsPassword)return send(res,200,{needsPassword:true,message:login.message});
    res.setHeader('Set-Cookie',cookie+'='+login.token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800');
    return send(res,200,{signedIn:true,driverId:login.driverId,restaurantId:login.restaurantId,email:login.email});
   }
   if(action==='logout'){
    if(/^[a-f0-9]{64}$/.test(token||''))await pool.query('DELETE FROM driver_sessions WHERE token_hash=$1',[digest(token)]);
    res.setHeader('Set-Cookie',cookie+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
    return send(res,200,{signedIn:false});
   }
   return send(res,404,{error:'Funktion nicht gefunden.'});
  }catch(e){if(e.status)return send(res,e.status,{error:e.message,code:e.code||'DRIVER_ERROR'});return send(res,503,{error:'Fahrerzugang derzeit nicht verfügbar.'});}
 };
}
