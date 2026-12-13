import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrateGiftOffers,createGiftOfferStore} from '../restaurant-gift-offers.js';
const db=new PGlite();
const c1='11111111-1111-1111-1111-111111111111',c2='22222222-2222-2222-2222-222222222222',u1='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',u2='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const owner={active:true,userId:u1,companyId:c1,role:'owner'},other={active:true,userId:u2,companyId:c2,role:'owner'},admin={...other,platformAdmin:true,role:'admin'};
try{
 await db.query('CREATE TABLE companies(id uuid PRIMARY KEY)');await db.query('CREATE TABLE users(id uuid PRIMARY KEY)');
 await db.query('INSERT INTO companies VALUES($1),($2)',[c1,c2]);await db.query('INSERT INTO users VALUES($1),($2)',[u1,u2]);
 await migrateGiftOffers(db);await migrateGiftOffers(db);
 const svc=createGiftOfferStore(db),input={title:'Gutschein',faceValueCents:5000,quantity:12};
 const a=await svc.create(admin,c1,input);
 assert.equal(a.design,'standard');assert.equal(a.state,'draft');
 await assert.rejects(svc.approve(admin,c1,a.id,a.revision));
 await assert.rejects(svc.list(other,c1));await assert.rejects(svc.create({...owner,active:false},c1,input));
 await assert.rejects(svc.create(owner,c1,{...input,design:'custom',artworkId:u1}));
 const b=await svc.edit(owner,c1,a.id,a.revision,{...input,quantity:20});
 await assert.rejects(svc.edit(owner,c1,a.id,a.revision,input));
 const approved=await svc.approve(owner,c1,b.id,b.revision);
 assert.equal(approved.state,'approved');
 await assert.rejects(svc.edit(owner,c1,a.id,approved.revision,input));
 assert.equal((await svc.list(owner,c1))[0].quote.commissionCents,250);
 const withdrawn=await svc.withdraw(owner,c1,a.id,approved.revision);
 assert.equal(withdrawn.state,'withdrawn');assert.equal((await svc.list(other,c2)).length,0);
 console.log('PASS: migration, draft, admin assistance, owner approval, tenant isolation, stale revision, withdrawal, unverified artwork');
}finally{await db.close()}
