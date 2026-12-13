import {randomUUID} from 'node:crypto';
import {restaurantGiftQuote} from './restaurant-gift-policy.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requireId=x=>{if(typeof x!=='string'||!uuid.test(x))throw Error('INVALID_ID');return x.toLowerCase()};
const clean=(x,max,optional=false)=>{if(optional&&x==null)return '';if(typeof x!=='string'||x.length>max||(!optional&&!x.trim())||/[\u0000-\u001f\u007f]/.test(x))throw Error('INVALID_TEXT');return x.trim()};
export function validateGiftDraft(input){
 if(!input||typeof input!=='object')throw Error('INVALID_DRAFT');
 const title=clean(input.title,120),message=clean(input.message,200,true);
 const {faceValueCents,quantity}=input;
 if(!Number.isSafeInteger(faceValueCents)||faceValueCents<100||faceValueCents>100000||!Number.isInteger(quantity)||quantity<1||quantity>10000)throw Error('INVALID_LIMIT');
 const design=input.design??'standard';
 if(!['standard','custom'].includes(design))throw Error('INVALID_DESIGN');
 const artworkId=design==='custom'?requireId(input.artworkId):null;
 return {title,message,faceValueCents,quantity,design,artworkId};
}
// The composed service must obtain actor identity and verified company membership
// from the authenticated server session, never from a user JSON body.
function authorize(actor,companyId,ownerOnly=false){
 const company=requireId(companyId),user=requireId(actor?.userId);
 if(actor?.active!==true)throw Error('FORBIDDEN');
 const owner=actor.role==='owner'&&actor.companyId===company;
 if(!owner&&(ownerOnly||actor.platformAdmin!==true))throw Error('FORBIDDEN');
 return {company,user,owner};
}
export async function migrateGiftOffers(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_offers (
 id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies(id),
 created_by uuid NOT NULL REFERENCES users(id), title text NOT NULL,message text NOT NULL DEFAULT '',
 face_value_cents integer NOT NULL CHECK(face_value_cents BETWEEN 100 AND 100000),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 design text NOT NULL CHECK(design IN ('standard','custom')), artwork_id uuid,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','approved','withdrawn')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 approved_by uuid REFERENCES users(id), approved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((design='custom')=(artwork_id IS NOT NULL)),
 CHECK((state='approved')=(approved_at IS NOT NULL AND approved_by IS NOT NULL))
 );`);
 await db.query('CREATE INDEX IF NOT EXISTS restaurant_gift_offers_company ON restaurant_gift_offers(company_id,created_at DESC)');
}
export function createGiftOfferStore(db,{verifyArtwork=async()=>false}={}){
 async function designCheck(company,draft){if(draft.artworkId&&!(await verifyArtwork(company,draft.artworkId)))throw Error('ARTWORK_UNVERIFIED')}
 return {
 async create(actor,companyId,input){
 const {company,user}=authorize(actor,companyId),d=validateGiftDraft(input);await designCheck(company,d);
 const {rows}=await db.query(`INSERT INTO restaurant_gift_offers(id,company_id,created_by,title,message,face_value_cents,quantity,design,artwork_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[randomUUID(),company,user,d.title,d.message,d.faceValueCents,d.quantity,d.design,d.artworkId]);return rows[0];
 },
 async list(actor,companyId){
 const {company}=authorize(actor,companyId);return (await db.query('SELECT * FROM restaurant_gift_offers WHERE company_id=$1 ORDER BY created_at DESC,id LIMIT 250',[company])).rows.map(row=>({...row,quote:restaurantGiftQuote(row.face_value_cents)}));
 },
 async edit(actor,companyId,id,revision,input){
 const {company}=authorize(actor,companyId),d=validateGiftDraft(input);requireId(id);await designCheck(company,d);
 if(!Number.isSafeInteger(revision)||revision<1)throw Error('INVALID_REVISION');
 const {rows}=await db.query(`UPDATE restaurant_gift_offers SET title=$4,message=$5,face_value_cents=$6,quantity=$7,design=$8,artwork_id=$9,
 revision=revision+1,state='draft',approved_by=NULL,approved_at=NULL,updated_at=now()
 WHERE company_id=$1 AND id=$2 AND revision=$3 AND state='draft' RETURNING *`,[company,id,revision,d.title,d.message,d.faceValueCents,d.quantity,d.design,d.artworkId]);
 if(!rows.length)throw Error('STALE_OR_UNAVAILABLE');return rows[0];
 },
 async approve(actor,companyId,id,revision){
 const {company,user}=authorize(actor,companyId,true);requireId(id);
 if(!Number.isSafeInteger(revision)||revision<1)throw Error('INVALID_REVISION');
 const {rows}=await db.query(`UPDATE restaurant_gift_offers SET state='approved',approved_by=$4,approved_at=now(),revision=revision+1,updated_at=now()
 WHERE company_id=$1 AND id=$2 AND revision=$3 AND state='draft' RETURNING *`,[company,id,revision,user]);
 if(!rows.length)throw Error('STALE_OR_UNAVAILABLE');return rows[0];
 },
 async withdraw(actor,companyId,id,revision){
 const {company}=authorize(actor,companyId,true);requireId(id);
 if(!Number.isSafeInteger(revision)||revision<1)throw Error('INVALID_REVISION');
 const {rows}=await db.query(`UPDATE restaurant_gift_offers SET state='withdrawn',approved_by=NULL,approved_at=NULL,revision=revision+1,updated_at=now()
 WHERE company_id=$1 AND id=$2 AND revision=$3 AND state IN ('draft','approved') RETURNING *`,[company,id,revision]);
 if(!rows.length)throw Error('STALE_OR_UNAVAILABLE');return rows[0];
 }
 };
}
// Approval is an internal preparation state. No public list or purchase endpoint is installed.
