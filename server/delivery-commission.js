import {createHash} from 'node:crypto';
import {readJsonObject} from './http-body.js';

export const deliveryCommissionPath='/api/v1/platform/control/delivery-commission';
const validRate=rate=>Number.isInteger(rate)&&rate>=0&&rate<=10000;
export function deliveryCommissionCents(goodsNetCents,rateBps){
  if(!Number.isSafeInteger(goodsNetCents)||goodsNetCents<0||!validRate(rateBps))throw new RangeError('Invalid delivery commission input');
  return Number((BigInt(goodsNetCents)*BigInt(rateBps)+5000n)/10000n);
}

export async function migrateDeliveryCommission(db){
  await db.query(`CREATE TABLE IF NOT EXISTS delivery_commission_setting (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    rate_bps integer NOT NULL DEFAULT 0 CHECK(rate_bps BETWEEN 0 AND 10000),
    revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
  )`);
  await db.query(`INSERT INTO delivery_commission_setting(singleton) VALUES(true) ON CONFLICT DO NOTHING`);
  await db.query(`CREATE TABLE IF NOT EXISTS delivery_commission_audit (
    revision integer PRIMARY KEY CHECK(revision>0),
    old_rate_bps integer NOT NULL CHECK(old_rate_bps BETWEEN 0 AND 10000),
    new_rate_bps integer NOT NULL CHECK(new_rate_bps BETWEEN 0 AND 10000),
    actor_user_id uuid NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
  )`);
}

function publicSetting(row){
  if(!row)throw Error('DELIVERY_COMMISSION_SETTING_MISSING');
  return {rateBps:row.rate_bps,revision:row.revision,activeRateBps:0,collectionEnabled:false,updatedAt:row.updated_at};
}
function send(res,status,data){
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
  res.end(JSON.stringify(data));return true;
}

// The editable rate is a planned delivery-service rate, not a payment mandate.
// Until a separately approved commercial/payment release, the charged rate is
// always zero. Neither ordinary POS sales nor marketplace/Save & Taste/AI
// settlement code reads this setting.
export async function handleDeliveryCommission(req,res,db){
  if(new URL(req.url,'http://local').pathname!==deliveryCommissionPath)return false;
  if(!['GET','PUT'].includes(req.method))return send(res,405,{error:'Methode nicht erlaubt.'});
  const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization??'')?.[1];
  if(!token)return send(res,401,{error:'Bitte anmelden.'});
  const client=await db.connect();let committed=false;
  try{
    await client.query('BEGIN');
    const actor=(await client.query(`SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
      JOIN platform_admins a ON a.user_id=u.id AND a.active
      WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
        AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u,a`,
      [createHash('sha256').update(token).digest('hex')])).rows[0];
    if(!actor)return send(res,403,{error:'Nur Bringness-Plattformadministratoren.'});
    const row=(await client.query('SELECT rate_bps,revision,updated_at FROM delivery_commission_setting WHERE singleton=true FOR UPDATE')).rows[0];
    if(!row)throw Error('DELIVERY_COMMISSION_SETTING_MISSING');
    let current=row;
    if(req.method==='PUT'){
      const body=await readJsonObject(req,{maxBytes:2048});
      if(!validRate(body.rateBps)||!Number.isInteger(body.revision)||body.revision<0||
        Object.keys(body).some(key=>!['rateBps','revision'].includes(key))){
        return send(res,400,{error:'Bitte einen Provisionssatz zwischen 0 und 100 Prozent eingeben.'});
      }
      if(body.revision!==row.revision)return send(res,409,{error:'Einstellung wurde geändert. Bitte neu laden.',...publicSetting(row)});
      if(body.rateBps!==row.rate_bps){
        current=(await client.query(`UPDATE delivery_commission_setting SET rate_bps=$1,revision=revision+1,updated_at=clock_timestamp()
          WHERE singleton=true RETURNING rate_bps,revision,updated_at`,[body.rateBps])).rows[0];
        await client.query('INSERT INTO delivery_commission_audit(revision,old_rate_bps,new_rate_bps,actor_user_id) VALUES($1,$2,$3,$4)',
          [current.revision,row.rate_bps,current.rate_bps,actor.id]);
      }
    }
    await client.query('COMMIT');committed=true;
    return send(res,200,publicSetting(current));
  }finally{
    try{if(!committed)await client.query('ROLLBACK');}finally{client.release();}
  }
}
