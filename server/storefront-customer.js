import {createHash, randomBytes, randomInt, randomUUID} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {handleStorefrontProfile,migrateStorefrontProfile} from './storefront-profile.js';
import {cleanMailAddress, enqueueMail} from './transactional-mail.js';

const cookieName = '__Host-bringness-customer';
const hash = value => createHash('sha256').update(value).digest('hex');
const challengeId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function migrateStorefrontCustomers(db) {
  await migrateStorefrontProfile(db);
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_customer_challenges (
    id uuid PRIMARY KEY, email text NOT NULL, code_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0, used_at timestamptz
  )`);
  await db.query('CREATE INDEX IF NOT EXISTS storefront_customer_challenge_time ON storefront_customer_challenges(created_at)');
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_customer_sessions (
    token_hash text PRIMARY KEY, email text NOT NULL, expires_at timestamptz NOT NULL
  )`);
}

function customerToken(req) {
  const values = (req.headers.cookie ?? '').split(';').map(value => value.trim());
  const token = values.find(value => value.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export async function storefrontCustomer(db,req) {
  const token = customerToken(req);
  if (!token) return null;
  return (await db.query('SELECT email FROM storefront_customer_sessions WHERE token_hash=$1 AND expires_at>now()',
    [hash(token)])).rows[0] ?? null;
}

function setSessionCookie(res, token, age) {
  res.setHeader('Set-Cookie',cookieName+'='+token+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict');
}

export async function handleStorefrontCustomer(req,res,path,db,json) {
  const base = '/api/v1/delivery-portal/customer';
  if (!path.startsWith(base+'/')) return false;
  const action = path.slice(base.length+1);
  if (action === 'session' && req.method === 'GET') {
    return json(res,200,{signedIn:Boolean(await storefrontCustomer(db,req))});
  }
  if (['profile','favorite','address','stamp-card','reward'].includes(action)) {
    const customer = await storefrontCustomer(db,req);
    if (!customer) return json(res,401,{error:'Bitte als Kunde anmelden.'});
    return handleStorefrontProfile(req,res,action,db,customer.email,json);
  }
  if (!['request-code','confirm-code','logout'].includes(action) || req.method !== 'POST') {
    return json(res,405,{error:'Methode nicht erlaubt.'});
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    return json(res,415,{error:'Ungültiges Anfrageformat.'});
  }
  if (action === 'logout') {
    const token = customerToken(req);
    if (token) await db.query('DELETE FROM storefront_customer_sessions WHERE token_hash=$1',[hash(token)]);
    setSessionCookie(res,'',0);
    return json(res,200,{signedIn:false});
  }
  const input = await readJsonObject(req,{maxBytes:2000});
  const client = await db.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    if (action === 'request-code') {
      if (typeof input.email !== 'string') return json(res,400,{error:'Gültige E-Mail-Adresse eingeben.'});
      let email;
      try { email = cleanMailAddress(input.email); }
      catch { return json(res,400,{error:'Gültige E-Mail-Adresse eingeben.'}); }
      await client.query('SELECT pg_advisory_xact_lock(681265011)');
      await client.query("DELETE FROM storefront_customer_challenges WHERE created_at<now()-interval '1 day'");
      await client.query('DELETE FROM storefront_customer_sessions WHERE expires_at<=now()');
      const {recent,perEmail} = (await client.query(`SELECT count(*)::int AS recent,
        count(*) FILTER (WHERE email=$1)::int AS "perEmail"
        FROM storefront_customer_challenges WHERE created_at>now()-interval '15 minutes'`,[email])).rows[0];
      if (recent >= 50 || perEmail >= 3) {
        return json(res,429,{error:'Zu viele Anmeldungen. Warte bitte 15 Minuten und versuche es erneut.'});
      }
      const id = randomUUID();
      const code = String(randomInt(1000000)).padStart(6,'0');
      const expiresAt = new Date(Date.now()+20*60*1000).toISOString();
      await client.query(`INSERT INTO storefront_customer_challenges(id,email,code_hash,expires_at)
        VALUES($1,$2,$3,$4)`,[id,email,hash(id+':'+code),expiresAt]);
      await enqueueMail(client,'storefront-customer:'+id,email,{
        kind:'storefront_customer_login',subject:'Dein Anmeldecode für Bringness',
        text:'Dein Bringness-Anmeldecode lautet: '+code+'\n\nEr ist 20 Minuten gültig. Falls du die Anmeldung nicht angefordert hast, kannst du diese Nachricht ignorieren.',
        expiresAt
      });
      await client.query('COMMIT');
      committed = true;
      return json(res,202,{challengeId:id});
    }

    const id = typeof input.challengeId === 'string' ? input.challengeId.toLowerCase() : '';
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
    if (!challengeId.test(id) || !/^(?:[0-9]{6}|[A-F0-9]{12})$/.test(code)) {
      return json(res,400,{error:'Gib den Anmeldecode aus der E-Mail ein.'});
    }
    const challenge = (await client.query(`UPDATE storefront_customer_challenges
      SET attempts=attempts+1 WHERE id=$1 AND expires_at>now() AND used_at IS NULL AND attempts<5
      RETURNING email,code_hash`,[id])).rows[0];
    if (!challenge || challenge.code_hash !== hash(id+':'+code)) {
      await client.query('COMMIT');
      committed = true;
      return json(res,401,{error:'Code ungültig oder abgelaufen. Fordere bei Bedarf einen neuen an.'});
    }
    await client.query('UPDATE storefront_customer_challenges SET used_at=now() WHERE id=$1',[id]);
    const token = randomBytes(32).toString('hex');
    const sessionAge = (input.remember === true ? 30 : 7) * 24 * 60 * 60;
    await client.query(`INSERT INTO storefront_customer_sessions(token_hash,email,expires_at)
      VALUES($1,$2,now()+$3::int*interval '1 second')`,[hash(token),challenge.email,sessionAge]);
    await client.query('COMMIT');
    committed = true;
    setSessionCookie(res,token,sessionAge);
    return json(res,200,{signedIn:true});
  } finally {
    try { if (!committed) await client.query('ROLLBACK'); } finally { client.release(); }
  }
}
