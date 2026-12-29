import {legacyPasswordHash as pass} from './secret-derivation.js';
import {readJsonObject} from './http-body.js';
import {accessMail} from './mail-templates.js';
import {createStaffLifecycle} from './staff-lifecycle.js';
import {enqueueMail} from './transactional-mail.js';
import crypto from 'node:crypto';
import pg from 'pg';

const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.NODE_ENV==='production'?{rejectUnauthorized:false}:false});
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const reply=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));return true};
const input=req=>readJsonObject(req,{maxBytes:8192});
const configured=()=>Boolean(process.env.SMTP_HOST&&process.env.SMTP_USER&&process.env.SMTP_PASSWORD&&process.env.SMTP_FROM);

export async function migrateStaffInvitations(){await pool.query(`CREATE TABLE IF NOT EXISTS staff_invitations(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL,used_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()); CREATE INDEX IF NOT EXISTS staff_invitations_user_idx ON staff_invitations(user_id);`)}

export function createStaffInvitationHandler(pool){
const handleLifecycle=createStaffLifecycle(pool);
return async function handleStaffInvitations(req,res){
  if(await handleLifecycle(req,res))return true;
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname!=='/api/v1/waiters'||req.method!=='POST')return false;
  const bearer=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  const auth=await pool.query("SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active'",[sha(bearer)]);
  const actor=auth.rows[0];if(!actor)return reply(res,401,{error:'Nicht angemeldet'});
  if(!['owner','admin'].includes(actor.role))return reply(res,403,{error:'Keine Berechtigung'});
  const b=await input(req),name='Einladung ausstehend',email=String(b.email||'').trim().toLowerCase(),restaurantId=String(b.restaurantId||'');
  const delivery=b.delivery??'email';
  if(!['email','share','install'].includes(delivery))return reply(res,400,{error:'Ungültiger Versandweg'});
  if(delivery!=='share'&&!configured())return reply(res,503,{error:'Einladungs-E-Mail ist noch nicht eingerichtet. Bitte SMTP für diesen Dienst konfigurieren.'});
  if(delivery==='install'&&!['https://bringness.de','https://bringness-pos.de'].includes(req.headers.origin))return reply(res,403,{error:'Ungültiger Ursprung'});
  if(delivery==='share'&&(actor.role!=='owner'||!['https://bringness.de','https://bringness-pos.de'].includes(req.headers.origin)))return reply(res,403,{error:'Keine Berechtigung für persönliche Freigabelinks'});
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^[a-f0-9-]{36}$/i.test(restaurantId))return reply(res,400,{error:'Betrieb und gültige E-Mail erforderlich'});
  const pin=String(crypto.randomInt(0,1000000)).padStart(6,'0'),token=crypto.randomBytes(32).toString('hex');
  const origin=(process.env.PUBLIC_BASE_URL||'https://bringness.de').replace(/\/$/,'');
  if(!origin.startsWith('https://'))return reply(res,503,{error:'Öffentliche HTTPS-Adresse fehlt'});
  const port=Number(process.env.SMTP_PORT||587);if(delivery!=='share'&&(!Number.isInteger(port)||port<1||port>65535))return reply(res,503,{error:'SMTP-Port ungültig'});
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    if(delivery==='share'){
      const unlock=String(req.headers['x-personnel-unlock']||'');
      const allowed=/^[a-f0-9]{64}$/.test(unlock)&&(await c.query(`SELECT p.token_hash FROM personnel_unlocks p JOIN sessions s ON s.token_hash=p.session_hash JOIN users u ON u.id=s.user_id WHERE p.token_hash=$1 AND p.session_hash=$2 AND p.user_id=u.id AND p.expires_at>now() AND s.expires_at>now() AND u.company_id=$3 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF p,s,u`,[sha(unlock),sha(bearer),actor.company_id])).rowCount;
      if(!allowed){await c.query('ROLLBACK');return reply(res,403,{error:'Verwaltungs-PIN erforderlich'});}
    }
    const r=await c.query("SELECT name FROM restaurants WHERE id=$1 AND company_id=$2 AND mode='restaurant'",[restaurantId,actor.company_id]);
    if(!r.rowCount){await c.query('ROLLBACK');return reply(res,404,{error:'Restaurant nicht gefunden'})}
    if(delivery==='install'){
      const existing=(await c.query(`SELECT u.id,u.status FROM users u JOIN employees e ON e.user_id=u.id
       WHERE u.company_id=$1 AND lower(btrim(u.email))=$2 AND u.role='waiter' AND u.status IN ('active','pending')
       AND e.restaurant_id=$3 AND e.active AND e.role='waiter' FOR UPDATE OF u,e`,[actor.company_id,email,restaurantId])).rows[0];
      if(!existing){await c.query('ROLLBACK');return reply(res,404,{error:'Kein freigegebener oder eingeladener Servicezugang für diese E-Mail im Betrieb.'});}
      const prefix='staff-install:'+existing.id+':';
      const recent=(await c.query("SELECT 1 FROM transactional_mail WHERE (starts_with(dedupe_key,$1) OR dedupe_key=$2) AND (status IN ('pending','sending') OR created_at>now()-interval '1 minute')",[prefix,'staff:'+existing.id])).rows.length;
      if(!recent){
        if(existing.status==='pending'){
          await c.query("INSERT INTO staff_invitations(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '48 hours')",[sha(token),existing.id]);
          await enqueueMail(c,prefix+crypto.randomUUID(),email,{expiresAt:new Date(Date.now()+48*3600000).toISOString(),...accessMail('invitation',{restaurant:r.rows[0].name,link:origin+'/service/#activate='+token})});
        }else await enqueueMail(c,prefix+crypto.randomUUID(),email,{subject:'Bringness – Service-App installieren',text:'Öffne den Link auf deinem Smartphone und installiere die Service-App über das Browsermenü. Melde dich mit deinem bestehenden Zugang an.\n\n'+origin+'/service/'});
      }
      await c.query('COMMIT');return reply(res,200,{mailStatus:'queued',message:'App-Link zum E-Mail-Versand gespeichert.'});
    }
    const user=(await c.query("INSERT INTO users(company_id,email,password_hash,display_name,status,role,must_change_password) VALUES($1,$2,$3,$4,'pending','waiter',true) RETURNING id",[actor.company_id,email,await pass(pin),name])).rows[0];
    const employee=(await c.query("INSERT INTO employees(restaurant_id,display_name,role,active,user_id) VALUES($1,$2,'waiter',true,$3) RETURNING id,display_name,active",[restaurantId,name,user.id])).rows[0];
    await c.query("INSERT INTO staff_invitations(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '48 hours')",[sha(token),user.id]);
    const link=origin+'/service/#activate='+token,expiresAt=new Date(Date.now()+48*3600000).toISOString();
    if(delivery==='email')await enqueueMail(c,'staff:'+user.id,email,{expiresAt,...accessMail('invitation',{restaurant:r.rows[0].name,link})});
    await c.query('COMMIT');
    return reply(res,201,{waiter:{...employee,email,status:'pending'},message:delivery==='share'?'Persönlicher Einladungslink erstellt.':'Einladung ist für den E-Mail-Versand gespeichert. Der Kellner trägt seinen Namen ein und legt seinen persönlichen Code selbst fest.',...(delivery==='share'?{invitationLink:link,expiresAt}:{})});
  }catch(error){await c.query('ROLLBACK');if(error.code==='23505')return reply(res,409,{error:'E-Mail ist bereits vergeben'});console.error('Staff invitation failed:',error.message);return reply(res,503,{error:'Einladung konnte nicht erstellt werden. Konto wurde nicht angelegt.'})}finally{c.release()}
}
}
export const handleStaffInvitations=createStaffInvitationHandler(pool);
