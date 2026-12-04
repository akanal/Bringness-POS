import {createHash, randomBytes} from 'node:crypto';
import {sessionHash as hashOwnerSession, shopActor} from './shop-account.js';
import {readJsonObject} from './http-body.js';
import {cleanMailAddress, enqueueMail} from './transactional-mail.js';

const path = '/api/v1/ordering-account';
const cookie = '__Host-bn-ordering';
const digest = value => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('hex');
const defaultTarget = 3;
const maxTarget = 100;
const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validToken = /^[a-f0-9]{64}$/;
const month = 30 * 24 * 60 * 60;

export function createOrderingAccount(pool, {enabled, origin = 'https://bringness.de', env = process.env, preview = false} = {}) {
  async function migrate() {
    if (!enabled) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ordering_login_links (
        token_hash text PRIMARY KEY, email text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        used_at timestamptz
      );
      CREATE INDEX IF NOT EXISTS ordering_login_links_created_idx ON ordering_login_links (created_at);
      CREATE TABLE IF NOT EXISTS ordering_accounts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ordering_account_sessions (
        token_hash text PRIMARY KEY,
        account_id uuid NOT NULL REFERENCES ordering_accounts(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ordering_account_sessions_expiry_idx ON ordering_account_sessions (expires_at);
    `);
    if (preview) await pool.query(`
      CREATE TABLE IF NOT EXISTS ordering_preview_card_settings (
        restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
        target integer NOT NULL CHECK (target BETWEEN 1 AND 100)
      );
      CREATE TABLE IF NOT EXISTS ordering_preview_loyalty (
        account_id uuid PRIMARY KEY REFERENCES ordering_accounts(id) ON DELETE CASCADE,
        stamps integer NOT NULL DEFAULT 0 CHECK (stamps >= 0),
        redeemed integer NOT NULL DEFAULT 0 CHECK (redeemed >= 0)
      );
      CREATE TABLE IF NOT EXISTS ordering_preview_stamp_events (
        account_id uuid NOT NULL REFERENCES ordering_accounts(id) ON DELETE CASCADE,
        event_id uuid NOT NULL,
        PRIMARY KEY (account_id, event_id)
      );
    `);
  }

  async function transaction(work) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }

  async function previewCard(db) {
    return (await db.query(`
      SELECT r.id, COALESCE(c.target,$1) AS target
      FROM preview_seed_state seed JOIN restaurants r ON r.id=(seed.value->>'restaurant')::uuid
      LEFT JOIN ordering_preview_card_settings c ON c.restaurant_id=r.id
      WHERE seed.key='fixture-v1'
    `, [defaultTarget])).rows[0];
  }

  async function handle(req, res) {
    const url = new URL(req.url, origin);
    if (!enabled || (url.pathname !== path && !url.pathname.startsWith(path + '/'))) return false;
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify(data));
      return true;
    };
    const setSession = (token, age) => res.setHeader('Set-Cookie',
      `${cookie}=${token}; Max-Age=${age}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    const value = req.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1);
    const sessionHash = value && validToken.test(value) ? digest(value) : null;
    const action = url.pathname.slice(path.length);
    const findAccount = async db => sessionHash && (await db.query(
      'SELECT a.id,a.email FROM ordering_account_sessions s JOIN ordering_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now()',
      [sessionHash])).rows[0];

    try {
      const requestOrigin = req.headers.origin;
      const fetchSite = req.headers['sec-fetch-site'];
      // Referrer policy can omit Origin on same-origin requests. Accept that
      // fallback only with browser-supplied same-origin metadata and JSON.
      const sameOrigin = requestOrigin === origin || (
        !requestOrigin && fetchSite === 'same-origin' &&
        /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')
      );
      if (fetchSite === 'cross-site' || (req.method === 'POST' && !sameOrigin)) {
        return send(403, {error: 'Anfrage abgelehnt.'});
      }
      if (preview && action === '/preview-card-settings') {
        if (!['GET','POST'].includes(req.method)) return send(405, {error: 'Methode nicht verfügbar.'});
        const bearer = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization || '');
        if (!bearer) return send(401, {error: 'Bitte im POS anmelden.'});
        const restaurantId = url.searchParams.get('restaurantId');
        if (!validId.test(restaurantId || '')) return send(400, {error: 'Bitte einen Betrieb auswählen.'});
        const write = req.method === 'POST';
        const {target} = write ? await readJsonObject(req, {maxBytes: 1024}) : {};
        if (write && (!Number.isInteger(target) || target < 1 || target > maxTarget)) {
          return send(400, {error: 'Bitte eine ganze Zahl von 1 bis 100 eingeben.'});
        }
        const result = await transaction(async db => {
          const actor = await shopActor(db, hashOwnerSession(bearer[1]), write);
          const restaurant = (await db.query(
            'SELECT id FROM restaurants WHERE id=$1 AND company_id=$2', [restaurantId,actor.company_id]
          )).rows[0];
          if (!restaurant) return null;
          if (write) await db.query(`
            INSERT INTO ordering_preview_card_settings(restaurant_id,target) VALUES($1,$2)
            ON CONFLICT(restaurant_id) DO UPDATE SET target=EXCLUDED.target
          `, [restaurant.id,target]);
          const row = (await db.query(
            'SELECT target FROM ordering_preview_card_settings WHERE restaurant_id=$1', [restaurant.id]
          )).rows[0];
          return {target: row?.target ?? defaultTarget, maxTarget};
        });
        return result ? send(200, result) : send(403, {error: 'Kein Zugriff auf diesen Betrieb.'});
      }
      if (req.method === 'GET' && (!action || action === '/benefits')) {
        const account = await findAccount(pool);
        if (!action) return send(200, {account: account ? {email: account.email} : null, preview});
        if (!account) return send(401, {error: 'Bitte melde dich zuerst an.'});
        if (!preview) return send(200, {available: false});
        const card = await previewCard(pool);
        if (!card) return send(200, {available: false});
        const progress = (await pool.query(
          'SELECT stamps, redeemed FROM ordering_preview_loyalty WHERE account_id=$1', [account.id]
        )).rows[0];
        return send(200, {available: true, stamps: progress?.stamps ?? 0, redeemed: progress?.redeemed ?? 0, target: card.target});
      }
      if (req.method !== 'POST') return send(405, {error: 'Methode nicht verfügbar.'});
      if (preview && action === '/preview-login') {
        const session = newToken();
        const account = await transaction(async db => {
          const email = 'test-' + randomBytes(12).toString('hex') + '@example.test';
          const {id} = (await db.query('INSERT INTO ordering_accounts(email) VALUES($1) RETURNING id', [email])).rows[0];
          await db.query("INSERT INTO ordering_account_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '1 hour')", [digest(session),id]);
          return {email};
        });
        setSession(session, 3600);
        return send(200, {account});
      }
      if (preview && ['/preview-stamp', '/preview-redeem'].includes(action)) {
        const input = await readJsonObject(req, {maxBytes: 1024});
        const stamp = action === '/preview-stamp';
        if (stamp && (typeof input.eventId !== 'string' || !validId.test(input.eventId))) {
          return send(400, {error: 'Ungültige Testbestellung.'});
        }
        const result = await transaction(async db => {
          const account = await findAccount(db);
          if (!account) return 401;
          const card = await previewCard(db);
          if (!card) return 404;
          await db.query('INSERT INTO ordering_preview_loyalty(account_id) VALUES($1) ON CONFLICT DO NOTHING', [account.id]);
          if (stamp) {
            const event = await db.query('INSERT INTO ordering_preview_stamp_events VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',
              [account.id,input.eventId]);
            if (event.rows.length) await db.query('UPDATE ordering_preview_loyalty SET stamps=stamps+1 WHERE account_id=$1', [account.id]);
            return 200;
          }
          const update = await db.query('UPDATE ordering_preview_loyalty SET stamps=stamps-$2, redeemed=redeemed+1 WHERE account_id=$1 AND stamps>=$2 RETURNING redeemed',
            [account.id,card.target]);
          return update.rows.length ? 200 : 409;
        });
        if (result === 401) return send(401, {error: 'Bitte melde dich zuerst an.'});
        if (result === 404) return send(404, {error: 'Die Teststempelkarte ist derzeit nicht verfügbar.'});
        if (result === 409) return send(409, {error: 'Du hast noch nicht genug Stempel für eine Testprämie.'});
        return send(200, {ok: true});
      }
      if (action === '/logout') {
        if (sessionHash) await pool.query('DELETE FROM ordering_account_sessions WHERE token_hash=$1', [sessionHash]);
        setSession('', 0);
        return send(200, {account: null});
      }
      if (action === '/link') {
        const input = await readJsonObject(req, {maxBytes: 1024});
        const email = cleanMailAddress(input.email);
        if (!['SMTP_HOST','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'].every(key => env[key])) {
          return send(503, {error: 'Der Versand von Anmeldelinks ist derzeit nicht verfügbar.'});
        }
        const token = newToken();
        const tokenHash = digest(token);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        const allowed = await transaction(async db => {
          await db.query("SELECT pg_advisory_xact_lock(hashtext('bringness-ordering-login'))");
          await db.query("DELETE FROM ordering_login_links WHERE created_at <= now() - interval '1 hour'");
          const {total, recent} = (await db.query(`
            SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE email=$1 AND created_at>now()-interval '15 minutes')::int AS recent
            FROM ordering_login_links
          `, [email])).rows[0];
          if (total >= 120) return false;
          if (recent >= 2) return true;
          await db.query('INSERT INTO ordering_login_links(token_hash,email) VALUES($1,$2)', [tokenHash,email]);
          const link = origin + '/bestellen/#anmeldung=' + token;
          await enqueueMail(db, 'ordering-login:' + tokenHash, email, {
            expiresAt,
            subject: 'Dein Bringness-Anmeldelink',
            text: 'Melde dich über diesen einmaligen Link bei Bringness an. Er ist 15 Minuten gültig.\n\n' + link
          });
          return true;
        });
        return allowed ? send(202, {accepted: true}) : send(429, {error: 'Bitte versuche es später erneut.'});
      }
      if (action === '/confirm') {
        const {token} = await readJsonObject(req, {maxBytes: 1024});
        if (typeof token !== 'string' || !validToken.test(token)) return send(400, {error: 'Der Anmeldelink ist ungültig.'});
        const session = newToken();
        const account = await transaction(async db => {
          const link = (await db.query(`
            UPDATE ordering_login_links SET used_at=now()
            WHERE token_hash=$1 AND used_at IS NULL AND created_at>now()-interval '15 minutes'
            RETURNING email
          `, [digest(token)])).rows[0];
          if (!link) return null;
          const row = (await db.query(`
            INSERT INTO ordering_accounts(email) VALUES($1)
            ON CONFLICT(email) DO UPDATE SET email=EXCLUDED.email RETURNING id,email
          `, [link.email])).rows[0];
          await db.query('DELETE FROM ordering_account_sessions WHERE expires_at<=now() OR token_hash=$1', [sessionHash]);
          await db.query("INSERT INTO ordering_account_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [digest(session),row.id]);
          return {email: row.email};
        });
        if (!account) return send(400, {error: 'Der Anmeldelink ist abgelaufen oder wurde bereits verwendet.'});
        setSession(session, month);
        return send(200, {account});
      }
      return send(404, {error: 'Funktion nicht gefunden.'});
    } catch (error) {
      if (error.code === 'UNAUTHORIZED') return send(401, {error: 'Bitte im POS anmelden.'});
      if (error.code === 'FORBIDDEN') return send(403, {error: 'Keine Berechtigung für diese Einstellung.'});
      return error.status === 400 || error.status === 413
        ? send(error.status, {error: 'Bitte prüfe deine Eingabe.'})
        : send(503, {error: 'Die Kundenanmeldung ist derzeit nicht verfügbar.'});
    }
  }
  return {migrate, handle};
}
