import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(v).digest('hex');
export async function migrateProviderSettings(db){
 await db.query(`CREATE TABLE IF NOT EXISTS pos_provider_settings(
 restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id),company_id uuid NOT NULL,
 provider text NOT NULL CHECK(provider IN ('mollie','external','off')),
 label text NOT NULL,revision integer NOT NULL,updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now())`);
}
export async function terminalAllowed(db,id,company){
 const result=await db.query('SELECT provider FROM pos_provider_settings WHERE restaurant_id=$1 AND company_id=$2 FOR SHARE',[id,company]);
 return !result.rows.length||result.rows[0].provider==='mollie';
}
export async function providerSettings(req,pool,currentUser,readBody,resolveTerminal){
 const writing=req.method==='PUT';
 if(!writing&&req.method!=='GET')return [405,{error:'Methode prüfen.'}];
 const id=new URL(req.url,'http://localhost').searchParams.get('restaurantId');
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))return [400,{error:'Betrieb prüfen.'}];
 const input=writing?await readBody(req):null;
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const actor=await currentUser(req,db,true);
  const deny=()=>{throw Object.assign(Error(),{status:403})};
  if(!actor||!['owner','admin'].includes(actor.role))deny();
  const company=actor.company_id;
  if(!(await db.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2 FOR UPDATE',[id,company])).rows.length)deny();
  let setting=(await db.query('SELECT provider,label,revision FROM pos_provider_settings WHERE restaurant_id=$1 AND company_id=$2',[id,company])).rows[0]??{provider:'mollie',label:'',revision:0};
  if(writing){
   const unlock=req.headers['x-personnel-unlock'];
   if(!unlock||!(await db.query('SELECT 1 FROM personnel_unlocks WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>now() FOR SHARE',[hash(unlock),hash(req.headers.authorization.replace(/^Bearer /,'')),actor.id])).rows.length)deny();
   if(!['mollie','external','off'].includes(input.provider)||typeof input.label!=='string'||input.label.length>80||input.revision!==setting.revision)throw Object.assign(Error(),{status:409});
   setting=(await db.query(`INSERT INTO pos_provider_settings(restaurant_id,company_id,provider,label,revision,updated_by)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(restaurant_id) DO UPDATE SET provider=excluded.provider,label=excluded.label,
    revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now() WHERE pos_provider_settings.company_id=excluded.company_id
    RETURNING provider,label,revision`,[id,company,input.provider,input.label.trim(),input.revision+1,actor.id])).rows[0];
   if(!setting)deny();
  }
  const terminal=resolveTerminal(id,company);
  const ledger=(await db.query("SELECT to_regclass('delivery_commission_orders') AS installed")).rows[0].installed;
  const totals=ledger?(await db.query('SELECT coalesce(sum(target_net_cents),0) AS target,coalesce(sum(collected_net_cents),0) AS collected FROM delivery_commission_orders WHERE restaurant_id=$1',[id])).rows[0]:null;
  await db.query('COMMIT');
  return [200,{...setting,device:terminal?'…'+terminal.terminalId.slice(-4):null,totals}];
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
