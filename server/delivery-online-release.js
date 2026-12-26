import {requiresStockWorkflow} from './direct-sale-availability.js';
import {readJsonObject} from './http-body.js';
import {sessionHash,shopActor} from './shop-account.js';
export const deliveryUuid = value => typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
export const deliveryError = (status,message) => Object.assign(Error(message),{status});

export async function migrateDeliveryOnlineRelease(db){
 await db.query(`CREATE TABLE IF NOT EXISTS delivery_online_release(
 restaurant_id uuid PRIMARY KEY,company_id uuid NOT NULL,connection_id uuid NOT NULL,
 merchant_id text NOT NULL,profile_id text NOT NULL,active boolean NOT NULL DEFAULT false,
 mode text NOT NULL DEFAULT 'live',
 revision integer NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
 await db.query(`ALTER TABLE delivery_online_release ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'live'`);
 await db.query(`CREATE TABLE IF NOT EXISTS delivery_online_release_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,restaurant_id uuid NOT NULL,
 actor_user_id uuid NOT NULL,active boolean NOT NULL,revision integer NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
}

export function createDeliveryOnlineRelease(pool,{connections,publicOrigin}){
 return async function(req,res){
  const url=new URL(req.url,'http://local');
  if(url.pathname!=='/api/v1/pos/delivery/online')return false;
  const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return true;};
  if(!['GET','PUT'].includes(req.method))return send(405,{error:'Methode nicht erlaubt.'});
  const token=/^Bearer (\S{1,512})$/.exec(req.headers.authorization??'')?.[1];
  if(!token)return send(401,{error:'Bitte anmelden.'});
  const restaurantId=url.searchParams.get('restaurantId');
  if(!deliveryUuid(restaurantId))return send(400,{error:'Betrieb fehlt.'});
  let db;
  try{
   const actor=await shopActor(pool,sessionHash(token));
   if(!(await pool.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2',[restaurantId,actor.company_id])).rows.length)return send(404,{error:'Betrieb nicht gefunden.'});
   const current=await pool.query('SELECT active,revision,mode FROM delivery_online_release WHERE restaurant_id=$1',[restaurantId]);
   if(req.method==='GET')return send(200,{active:current.rows[0]?.active??false,mode:current.rows[0]?.mode??'live',revision:current.rows[0]?.revision??0,configured:connections?.configured===true});
   if(![publicOrigin,'https://bringness-pos.de'].includes(req.headers.origin)||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return send(403,{error:'Ungültige Anfrage.'});
   const input=await readJsonObject(req,{maxBytes:2048});
   const mode=input.mode??'live';
   if(typeof input.active!=='boolean'||input.confirm!==true||!Number.isSafeInteger(input.revision)||input.revision<0||!['live','test'].includes(mode)||Object.keys(input).some(k=>!['active','confirm','revision','mode'].includes(k)))return send(400,{error:'Aktivierung ausdrücklich bestätigen.'});
   const unlock=req.headers['x-personnel-unlock'];
   if(!unlock)return send(403,{error:'Verwaltungs-PIN erforderlich.'});
   const unlocked=async db=>(await db.query(`SELECT 1 FROM personnel_unlocks p
    JOIN sessions s ON s.user_id=p.user_id AND s.token_hash=p.session_hash
    WHERE p.token_hash=$1 AND s.token_hash=$2 AND p.expires_at>clock_timestamp() AND s.expires_at>clock_timestamp()
    FOR SHARE OF p,s`,[sessionHash(unlock),sessionHash(token)])).rows.length>0;
   if(!await unlocked(pool))return send(403,{error:'Verwaltungs-PIN erneut eingeben.'});
   let binding;
   if(input.active){
    if(!connections?.configured)return send(503,{error:'Zuerst das Mollie-Händlerkonto verbinden.'});
    if(await requiresStockWorkflow(pool,restaurantId))return send(409,{error:'Lagerablauf erfordert eine Bestätigung vor Zahlung.'});
    const before=await connections.loadConnection(actor.company_id);
    // Testmodus braucht keine Live-Händlerprüfung: Mollie-Testzahlungen
    // belasten niemanden. Live bleibt an provider_ready gebunden (BRG-PAY-02).
    if(mode==='live'){
     const readiness=await connections.livePaymentReadiness({token});
     if(readiness.providerPaymentReadiness!=='provider_ready')return send(409,{error:'Mollie hat den Live-Zahlungsempfang noch nicht bestätigt.'});
    }
    binding=await connections.loadConnection(actor.company_id);
    if(binding?.status!=='verified'||binding.connectionId!==before?.connectionId||binding.profileId!==before?.profileId||binding.merchantId!==before?.merchantId)return send(409,{error:'Händlerverbindung erneut prüfen.'});
   }
   db=await pool.connect();await db.query('BEGIN');
   const fresh=await shopActor(db,sessionHash(token),true);
   if(fresh.company_id!==actor.company_id)throw deliveryError(403,'Zugang wurde geändert.');
   if(!(await db.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2 FOR UPDATE',[restaurantId,actor.company_id])).rows.length)throw deliveryError(404,'Betrieb nicht gefunden.');
   const row=(await db.query('SELECT * FROM delivery_online_release WHERE restaurant_id=$1 FOR UPDATE',[restaurantId])).rows[0];
   if(!await unlocked(db))throw deliveryError(403,'Verwaltungs-PIN erneut eingeben.');
   if((row?.revision??0)!==input.revision)throw deliveryError(409,'Einstellung wurde geändert. Bitte neu laden.');
   if(input.active){
    const c=(await db.query("SELECT connection_id,merchant_id,profile_id FROM delivery_mollie_connections WHERE seller_company_id=$1 AND status='verified' FOR SHARE",[actor.company_id])).rows[0];
    if(!c||c.connection_id!==binding.connectionId||c.merchant_id!==binding.merchantId||c.profile_id!==binding.profileId)throw deliveryError(409,'Händlerverbindung wurde geändert.');
   }
   if(!row&&!input.active){await db.query('COMMIT');return send(200,{active:false,mode,revision:0,configured:connections?.configured===true});}
   const revision=(row?.revision??0)+1;
   await db.query(`INSERT INTO delivery_online_release(restaurant_id,company_id,connection_id,merchant_id,profile_id,active,mode,revision)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(restaurant_id) DO UPDATE SET
    company_id=excluded.company_id,connection_id=excluded.connection_id,merchant_id=excluded.merchant_id,
    profile_id=excluded.profile_id,active=excluded.active,mode=excluded.mode,revision=excluded.revision,updated_at=clock_timestamp()`,
    [restaurantId,actor.company_id,binding?.connectionId??row.connection_id,binding?.merchantId??row.merchant_id,binding?.profileId??row.profile_id,input.active,mode,revision]);
   const actorId=(await db.query('SELECT user_id FROM sessions WHERE token_hash=$1',[sessionHash(token)])).rows[0].user_id;
   await db.query('INSERT INTO delivery_online_release_audit(restaurant_id,actor_user_id,active,revision) VALUES($1,$2,$3,$4)',[restaurantId,actorId,input.active,revision]);
   await db.query('COMMIT');return send(200,{active:input.active,mode,revision,configured:connections?.configured===true});
  }catch(error){if(db)await db.query('ROLLBACK');return send(error.status??(error.code==='UNAUTHORIZED'?401:error.code==='FORBIDDEN'?403:503),{error:error.status?error.message:'Online-Zahlung konnte nicht freigeschaltet werden.'});}
  finally{db?.release();}
 };
}
