import {hash,isUuid,connectionFingerprint} from './pos-marketplace-providers.js';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
export const initialMarketplaceSetup=()=>({accountKind:'undecided',businessReady:false,identityReady:false,criteriaReviewed:false,
  accountStage:'not_started',payoutReady:false,shippingReady:false,returnsReady:false});

export function validateMarketplaceSetup(body,writing) {
  if(!writing)return;
  if(Object.keys(body).some(k=>!['restaurantId','requestId','expectedRevision','answers'].includes(k))||!isUuid(body.requestId)||
    !Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)fail('Einrichtungsstand bitte neu laden.');
  const a=body.answers,keys=Object.keys(initialMarketplaceSetup());
  if(!a||Array.isArray(a)||typeof a!=='object'||Object.keys(a).length!==keys.length||keys.some(k=>!Object.hasOwn(a,k))||
      !['undecided','new','existing'].includes(a.accountKind)||!['not_started','submitted','review','approved','action_required'].includes(a.accountStage)||
      keys.filter(k=>!['accountKind','accountStage'].includes(k)).some(k=>typeof a[k]!=='boolean'))fail('Bitte nur die vorgesehenen Einrichtungsangaben speichern.');
  // Canonical order: semantically identical retries have the same digest.
  body.answers=Object.fromEntries(keys.map(k=>[k,a[k]]));
}

export function marketplaceSetupProgress(a,{configured=false,proof=null,configurationIssue=false}={}) {
  const documents=a.accountKind==='existing'||a.businessReady&&a.identityReady&&a.criteriaReviewed;
  const account=a.accountStage==='approved',operations=a.payoutReady&&a.shippingReady&&a.returnsReady;
  const verified=!!(configured&&proof?.fresh);
  let nextStep=0,message='Wählen Sie, ob Sie ein neues oder ein vorhandenes Händlerkonto einrichten möchten.',responsibility='merchant';
  if(a.accountKind!=='undecided') {
    if(!documents){nextStep=1;message='Bereiten Sie Unternehmens- und Identitätsunterlagen vor und prüfen Sie die aktuellen Händlerkriterien.';}
    else if(!account){
      nextStep=2;
      message=['submitted','review'].includes(a.accountStage)?'Die Plattform prüft Ihr Konto. Prüfen Sie im Händlerportal, ob weitere Angaben angefordert werden.':
        a.accountStage==='action_required'?'Im Händlerportal ist eine Klärung erforderlich. Reichen Sie angeforderte Angaben direkt bei der Plattform ein.':'Eröffnen Sie Ihr Konto bei der Plattform oder melden Sie sich mit Ihrem vorhandenen Händlerkonto an.';
    } else if(!operations){nextStep=3;message='Prüfen Sie Auszahlung, Versand und Rücksendungen im Händlerportal.';}
    else {
      nextStep=4;
      if(configurationIssue){message='Bringness muss die technische Verbindungskonfiguration prüfen. Ihre Kontovorbereitung bleibt gespeichert.';responsibility='bringness';}
      else if(!configured){message='Ihre Kontovorbereitung ist erfasst. Die technische Bringness-Anbindung ist für diesen Betrieb noch nicht freigeschaltet.';responsibility='bringness';}
      else if(!verified){message='Prüfen Sie jetzt den tatsächlichen Bestellzugriff. Eine vorbereitete Verbindung allein bestätigt noch keinen Zugriff.';responsibility='connection';}
      else {message='Kontovorbereitung erfasst und Bestellzugriff zuletzt erfolgreich geprüft. Inserierung, Lager- und Zahlungsbuchungen sind noch nicht verfügbar.';responsibility='none';}
    }
  }
  return {nextStep,message,responsibility,preparationReported:a.accountKind!=='undecided'&&documents&&account&&operations,
    orderReadVerified:verified,canPublish:false,canBook:false,
    steps:[a.accountKind!=='undecided',documents,account,operations,verified].map((done,index)=>({index,status:index===1&&a.accountKind==='existing'?'optional':done?(index===4?'verified':'reported'):index===2&&['submitted','review'].includes(a.accountStage)?'waiting':'open'}))};
}

export async function migrateMarketplaceSetup(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_setup(
    restaurant_id uuid NOT NULL REFERENCES restaurants(id),provider text NOT NULL CHECK(provider IN ('amazon','otto')),
    company_id uuid NOT NULL REFERENCES companies(id),revision int NOT NULL CHECK(revision>0),answers jsonb NOT NULL,
    updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(restaurant_id,provider))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_setup_requests(
    restaurant_id uuid NOT NULL REFERENCES restaurants(id),request_id uuid NOT NULL,company_id uuid NOT NULL REFERENCES companies(id),
    fingerprint text NOT NULL,result jsonb NOT NULL,PRIMARY KEY(restaurant_id,request_id))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pos_marketplace_read_checks(
    restaurant_id uuid NOT NULL REFERENCES restaurants(id),provider text NOT NULL CHECK(provider IN ('amazon','otto')),
    company_id uuid NOT NULL REFERENCES companies(id),fingerprint text NOT NULL,mode text NOT NULL CHECK(mode IN ('sandbox','live')),
    checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(restaurant_id,provider))`);
}

export async function recordMarketplaceReadCheck(db,actor,c) {
  const r=await db.query(`INSERT INTO pos_marketplace_read_checks(restaurant_id,provider,company_id,fingerprint,mode)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(restaurant_id,provider) DO UPDATE SET
    fingerprint=EXCLUDED.fingerprint,mode=EXCLUDED.mode,checked_at=clock_timestamp()
    WHERE pos_marketplace_read_checks.company_id=EXCLUDED.company_id RETURNING restaurant_id`,
    [c.restaurantId,c.provider,actor.company_id,connectionFingerprint(c),c.mode]);
  if(!r.rows.length)fail('Die Verbindung hat eine widersprüchliche Betriebszuordnung. Bringness muss die Anbindung prüfen.',409);
}

export async function readOrSaveMarketplaceSetup(db,actor,provider,body,writing,{connection=null,configurationIssue=false}={}) {
  let saved;
  if(writing) {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['pos-marketplace-setup-request:'+body.restaurantId+':'+body.requestId]);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['pos-marketplace-setup:'+body.restaurantId+':'+provider]);
    const fingerprint=hash(JSON.stringify([provider,body.expectedRevision,body.answers]));
    const replay=(await db.query('SELECT company_id,fingerprint,result FROM pos_marketplace_setup_requests WHERE restaurant_id=$1 AND request_id=$2',[body.restaurantId,body.requestId])).rows[0];
    if(replay) {
      if(replay.company_id!==actor.company_id||replay.fingerprint!==fingerprint)fail('Die Vorgangskennung gehört zu einer anderen Änderung.',409);
      saved=replay.result;
    } else {
      const current=(await db.query('SELECT company_id,revision FROM pos_marketplace_setup WHERE restaurant_id=$1 AND provider=$2 FOR UPDATE',[body.restaurantId,provider])).rows[0];
      if(current&&current.company_id!==actor.company_id)fail('Die Einrichtung hat eine widersprüchliche Betriebszuordnung.',409);
      if((current?.revision||0)!==body.expectedRevision)fail('Die Einrichtung wurde inzwischen geändert. Bitte neu laden und prüfen.',409);
      const row=(await db.query(`INSERT INTO pos_marketplace_setup(restaurant_id,provider,company_id,revision,answers,updated_by)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(restaurant_id,provider) DO UPDATE SET
        revision=EXCLUDED.revision,answers=EXCLUDED.answers,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()
        RETURNING revision,answers,updated_at`,[body.restaurantId,provider,actor.company_id,body.expectedRevision+1,JSON.stringify(body.answers),actor.id])).rows[0];
      saved={revision:row.revision,answers:row.answers,updatedAt:row.updated_at};
      await db.query('INSERT INTO pos_marketplace_setup_requests(restaurant_id,request_id,company_id,fingerprint,result) VALUES($1,$2,$3,$4,$5)',[body.restaurantId,body.requestId,actor.company_id,fingerprint,JSON.stringify(saved)]);
    }
  }
  const acknowledgedRevision=writing?saved.revision:null;
  const current=(await db.query('SELECT company_id,revision,answers,updated_at FROM pos_marketplace_setup WHERE restaurant_id=$1 AND provider=$2',[body.restaurantId,provider])).rows[0];
  if(current&&current.company_id!==actor.company_id)fail('Die Einrichtung hat eine widersprüchliche Betriebszuordnung.',409);
  saved=current?{revision:current.revision,answers:current.answers,updatedAt:current.updated_at}:{revision:0,answers:initialMarketplaceSetup(),updatedAt:null};
  // Readiness is always derived from the current host binding and a real
  // provider-read proof, even when replaying an older saved checklist response.
  const check=(await db.query(`SELECT fingerprint,mode,checked_at,checked_at>clock_timestamp()-interval '15 minutes' AS fresh
    FROM pos_marketplace_read_checks WHERE restaurant_id=$1 AND provider=$2 AND company_id=$3`,[body.restaurantId,provider,actor.company_id])).rows[0];
  const proof=connection&&check?.fingerprint===connectionFingerprint(connection)?{checkedAt:check.checked_at,mode:check.mode,fresh:check.fresh}:null;
  const p=(await db.query('SELECT company_name,street,postal_code,city,country FROM company_billing_profiles WHERE company_id=$1',[actor.company_id])).rows[0];
  const company=p?{name:p.company_name||'',street:p.street||'',postalCode:p.postal_code||'',city:p.city||'',country:p.country||''}:null;
  return {restaurantId:body.restaurantId,provider,...saved,acknowledgedRevision,company,connection:{configured:!!connection,mode:connection?.mode||null,configurationIssue,proof},
    progress:marketplaceSetupProgress(saved.answers,{configured:!!connection,proof,configurationIssue})};
}
