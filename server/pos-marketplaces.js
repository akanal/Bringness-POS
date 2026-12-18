import {migrateMarketplaceSetup,validateMarketplaceSetup,readOrSaveMarketplaceSetup,recordMarketplaceReadCheck} from './pos-marketplace-setup.js';
import {randomUUID} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {hash,isUuid,marketplaceProviders,readMarketplaceConnections,marketplaceAccountKey,connectionFingerprint,fetchMarketplacePage} from './pos-marketplace-providers.js';

const fail=(message,status=400,code='REQUEST')=>{throw Object.assign(Error(message),{status,code});};
const path='/api/v1/pos/marketplaces';
const messages={
  CONFIGURATION:'Die technische Einrichtung muss von Bringness ergänzt oder geprüft werden.',
  AUTHORIZATION:'Die Plattform hat den Zugriff abgelehnt. Bitte die Kontofreigabe im Händlerportal prüfen. Bei bestehender Freigabe muss Bringness die technische App-Berechtigung prüfen.',
  RATE_LIMIT:'Die Plattform erlaubt momentan keine weitere Abfrage. Bitte später erneut versuchen.',
  CONNECTION:'Die Plattform ist gerade nicht erreichbar. Bitte später erneut versuchen.',
  PROVIDER_UNAVAILABLE:'Die Plattform ist vorübergehend nicht verfügbar.',
  PROVIDER_REQUEST:'Die technische Anfrage wurde abgelehnt. Bringness muss die Anbindung prüfen.',
  PROVIDER_RESPONSE:'Die Plattformantwort konnte nicht sicher verarbeitet werden. Bringness muss die Anbindung prüfen.'
};

export async function migratePosMarketplaces(pool) {
  await migrateMarketplaceSetup(pool);
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_inbox(
    account_key text NOT NULL,external_id varchar(200) NOT NULL,
    company_id uuid NOT NULL REFERENCES companies(id),restaurant_id uuid NOT NULL REFERENCES restaurants(id),
    provider text NOT NULL CHECK(provider IN ('amazon','otto')),mode text NOT NULL CHECK(mode IN ('sandbox','live')),
    document jsonb NOT NULL,first_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(account_key,external_id))`);
  await pool.query('CREATE INDEX IF NOT EXISTS pos_marketplace_inbox_location ON pos_marketplace_inbox(restaurant_id,company_id,provider,mode,last_seen_at DESC)');
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_runs(
    id uuid PRIMARY KEY,company_id uuid NOT NULL REFERENCES companies(id),restaurant_id uuid NOT NULL REFERENCES restaurants(id),
    connection_id uuid NOT NULL,fingerprint text NOT NULL,since timestamptz NOT NULL,
    cursor text,complete boolean NOT NULL DEFAULT false,pages int NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '20 hours')`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_requests(
    restaurant_id uuid NOT NULL REFERENCES restaurants(id),request_id uuid NOT NULL,
    company_id uuid NOT NULL REFERENCES companies(id),fingerprint text NOT NULL,response jsonb NOT NULL,
    PRIMARY KEY(restaurant_id,request_id))`);
}

async function authorize(db,req,restaurantId) {
  const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];
  if(!token)fail('Bitte anmelden.',401);
  const user=(await db.query(`SELECT u.id,u.company_id,s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
    AND u.role IN ('owner','admin') AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[hash(token)])).rows[0];
  if(!user)fail('Die Betriebsverwaltung muss sich erneut anmelden.',401);
  const unlock=req.headers['x-personnel-unlock'];
  if(typeof unlock!=='string'||unlock.length>512||!(await db.query(`SELECT token_hash FROM personnel_unlocks
    WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>clock_timestamp() FOR SHARE`,[hash(unlock),user.token_hash,user.id])).rows.length)fail('Verwaltungs-PIN erforderlich.',403);
  const restaurant=(await db.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2 FOR SHARE',[restaurantId,user.company_id])).rows[0];
  if(!restaurant)fail('Betrieb nicht gefunden.',404);
  return user;
}

function connectionFor(env,actor,restaurantId,provider) {
  return readMarketplaceConnections(env).find(c=>c.companyId===actor.company_id&&c.restaurantId===restaurantId&&c.provider===provider);
}
function parseSince(since,now) {
  if(typeof since!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(since)||!Number.isFinite(Date.parse(since))||new Date(since).toISOString()!==since||Date.parse(since)>now-120000||Date.parse(since)<now-90*86400000)fail('Abrufbeginn innerhalb der letzten 90 Tage und mindestens zwei Minuten vor jetzt wählen.');
  return since;
}

export function createPosMarketplaces(pool,{env=process.env,fetchImpl=fetch,now=()=>Date.now()}={}) {
  return async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!==path&&!url.pathname.startsWith(path+'/'))return false;
    const match=url.pathname.match(/^\/api\/v1\/pos\/marketplaces\/(amazon|otto)\/(check|import|setup)$/);
    const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body));return true;};
    let db,attempt;
    try {
      const read=url.pathname===path;
      if(!read&&!match)return send(404,{error:'Marktplatzfunktion nicht gefunden.'});
      const setup=match?.[2]==='setup',writingSetup=setup&&req.method==='PUT';
      if(setup?!['GET','PUT'].includes(req.method):req.method!==(read?'GET':'POST'))return send(405,{error:'Methode nicht erlaubt.'});
      const get=read||setup&&!writingSetup;
      const body=get?Object.fromEntries(url.searchParams):await readJsonObject(req,{maxBytes:4096});
      if(get&&[...url.searchParams.keys()].some(k=>k!=='restaurantId'||url.searchParams.getAll(k).length!==1)||!get&&url.search)fail('Ungültige Marktplatzanfrage.');
      if(!isUuid(body.restaurantId))fail('Bitte einen Betrieb auswählen.');
      if(setup)validateMarketplaceSetup(body,writingSetup);
      if(!read&&!setup&&(!isUuid(body.requestId)||Object.keys(body).some(k=>!['restaurantId','requestId','since','runId'].includes(k))))fail('Ungültige Vorgangskennung.');
      if(!read&&match[2]==='check'&&(body.runId!==undefined||body.since!==undefined))fail('Ungültige Verbindungsprüfung.');
      if(!read&&match[2]==='import') {
        if(body.runId!==undefined) {if(!isUuid(body.runId)||body.since!==undefined)fail('Ungültige Abrufseite.');}
        else parseSince(body.since,now());
      }
      db=await pool.connect();await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='5s'");
      const actor=await authorize(db,req,body.restaurantId);
      if(setup) {
        let connection=null,configurationIssue=false;
        try{connection=connectionFor(env,actor,body.restaurantId,match[1])||null;}catch(e){if(e.code!=='CONFIGURATION')throw e;configurationIssue=true;}
        const result=await readOrSaveMarketplaceSetup(db,actor,match[1],body,writingSetup,{connection,configurationIssue});
        await authorize(db,req,body.restaurantId);await db.query('COMMIT');return send(200,result);
      }
      if(read) {
        const connections=readMarketplaceConnections(env);
        const channels=[];
        for(const [provider,info] of Object.entries(marketplaceProviders)) {
          const c=connections.find(c=>c.companyId===actor.company_id&&c.restaurantId===body.restaurantId&&c.provider===provider);
          const rows=c?(await db.query(`SELECT document,last_seen_at FROM pos_marketplace_inbox WHERE company_id=$1 AND restaurant_id=$2 AND account_key=$3 ORDER BY last_seen_at DESC,external_id LIMIT 51`,[actor.company_id,body.restaurantId,marketplaceAccountKey(c)])).rows:[];
          channels.push({provider,...info,configured:!!c,mode:c?.mode||null,canPublish:false,canBook:false,
            orders:rows.slice(0,50).map(r=>({...r.document,lastSeenAt:r.last_seen_at})),moreOrders:rows.length>50});
        }
        await db.query('COMMIT');return send(200,{restaurantId:body.restaurantId,channels});
      }
      const [provider,action]=match.slice(1);
      const c=connectionFor(env,actor,body.restaurantId,provider);
      if(!c)fail('Die Plattformverbindung ist für diesen Betrieb noch nicht eingerichtet.',409,'NOT_CONFIGURED');
      const fingerprint=connectionFingerprint(c),accountKey=marketplaceAccountKey(c);
      if(!(await db.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',['pos-marketplace:'+accountKey])).rows[0].locked)fail('Für diese Verbindung läuft bereits ein Abruf. Bitte kurz warten.',409,'BUSY');
      const requestHash=hash(JSON.stringify([provider,action,body.restaurantId,body.since??null,body.runId??null,fingerprint]));
      const replay=(await db.query('SELECT company_id,fingerprint,response FROM pos_marketplace_requests WHERE restaurant_id=$1 AND request_id=$2',[body.restaurantId,body.requestId])).rows[0];
      if(replay) {
        if(replay.company_id!==actor.company_id||replay.fingerprint!==requestHash)fail('Vorgangskennung gehört zu einer anderen Anfrage.',409);
        await db.query('COMMIT');return send(200,replay.response);
      }
      let run,since=body.since;
      if(body.runId) {
        run=(await db.query(`SELECT * FROM pos_marketplace_runs WHERE id=$1 AND company_id=$2 AND restaurant_id=$3
          AND connection_id=$4 AND fingerprint=$5 AND expires_at>clock_timestamp() FOR UPDATE`,[body.runId,actor.company_id,body.restaurantId,c.id,fingerprint])).rows[0];
        if(!run||run.complete)fail('Dieser Abruf ist abgeschlossen oder veraltet. Bitte einen neuen Abruf starten.',409);
        since=new Date(run.since).toISOString();
      }
      if(action==='check')since=new Date(now()-7*86400000).toISOString();
      attempt={actor,connection:c};
      const page=await fetchMarketplacePage(c,{since,next:run?.cursor,fetchImpl});
      // Recheck expiry and the host binding after network IO, before any write
      // or disclosure. Errors never enter the inbox or a success replay record.
      await authorize(db,req,body.restaurantId);
      const currentConnection=connectionFor(env,actor,body.restaurantId,provider);
      if(!currentConnection||connectionFingerprint(currentConnection)!==fingerprint)fail('Die Verbindung wurde geändert. Bitte neu laden.',409);
      let result={restaurantId:body.restaurantId,provider,mode:c.mode,checkedAt:new Date(now()).toISOString(),canPublish:false,canBook:false};
      if(action==='check')result={...result,access:'orders_read_verified'};
      else {
        if(!run) {
          run={id:randomUUID(),pages:0};
          await db.query('INSERT INTO pos_marketplace_runs(id,company_id,restaurant_id,connection_id,fingerprint,since) VALUES($1,$2,$3,$4,$5,$6)',[run.id,actor.company_id,body.restaurantId,c.id,fingerprint,since]);
        }
        if(page.next&&page.next===run.cursor)fail('Die Plattform hat dieselbe Abrufseite erneut geliefert.',502,'PROVIDER_RESPONSE');
        for(const order of page.orders) {
          const stored=await db.query(`INSERT INTO pos_marketplace_inbox(account_key,external_id,company_id,restaurant_id,provider,mode,document)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(account_key,external_id) DO UPDATE SET
            document=CASE WHEN pos_marketplace_inbox.document->>'updatedAt' IS NOT NULL AND
              (EXCLUDED.document->>'updatedAt' IS NULL OR pos_marketplace_inbox.document->>'updatedAt'>EXCLUDED.document->>'updatedAt')
              THEN pos_marketplace_inbox.document ELSE EXCLUDED.document END,last_seen_at=clock_timestamp()
            WHERE pos_marketplace_inbox.company_id=EXCLUDED.company_id AND pos_marketplace_inbox.restaurant_id=EXCLUDED.restaurant_id RETURNING external_id`,
            [accountKey,order.externalId,actor.company_id,body.restaurantId,provider,c.mode,JSON.stringify(order)]);
          if(!stored.rows.length)fail('Die Plattformbestellung hat eine widersprüchliche Betriebszuordnung. Bringness muss die Anbindung prüfen.',409,'SCOPE_CONFLICT');
        }
        await db.query('UPDATE pos_marketplace_runs SET cursor=$2,complete=$3,pages=pages+1 WHERE id=$1',[run.id,page.next,!page.next]);
        result={...result,runId:run.id,page:run.pages+1,received:page.orders.length,more:!!page.next,complete:!page.next};
      }
      await recordMarketplaceReadCheck(db,actor,c);
      await db.query('INSERT INTO pos_marketplace_requests(restaurant_id,request_id,company_id,fingerprint,response) VALUES($1,$2,$3,$4,$5)',[body.restaurantId,body.requestId,actor.company_id,requestHash,JSON.stringify(result)]);
      await db.query('COMMIT');return send(200,result);
    } catch(error) {
      if(db&&attempt&&error.code==='AUTHORIZATION') {
        // A newly denied provider read must invalidate the old positive check.
        // This only downgrades readiness; it never creates an order or retries IO.
        try {
          const actor=await authorize(db,req,attempt.connection.restaurantId);
          const current=connectionFor(env,actor,attempt.connection.restaurantId,attempt.connection.provider);
          if(actor.company_id!==attempt.actor.company_id||!current||connectionFingerprint(current)!==connectionFingerprint(attempt.connection))throw Error('Context changed');
          await db.query('DELETE FROM pos_marketplace_read_checks WHERE restaurant_id=$1 AND provider=$2 AND company_id=$3 AND fingerprint=$4',
            [current.restaurantId,current.provider,actor.company_id,connectionFingerprint(current)]);
          await db.query('COMMIT');
        } catch(failure) {await db.query('ROLLBACK').catch(()=>{});if([401,403,404].includes(failure.status))error=failure;}
      } else if(db)await db.query('ROLLBACK').catch(()=>{});
      const status=error.status||503,known=messages[error.code];
      return send(status,{error:known||(error.status?error.message:'Die Marktplatzfunktion ist momentan nicht verfügbar.'),code:known||['NOT_CONFIGURED','BUSY','SCOPE_CONFLICT'].includes(error.code)?error.code:'REQUEST',responsibility:error.responsibility||'bringness'});
    } finally {db?.release();}
  };
}
