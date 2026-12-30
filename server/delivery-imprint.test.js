import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryImprint,validateImprintSupplement} from './delivery-imprint.js';
test('imprint only exposes business details and approved public supplement fields',()=>{
 const b={businessName:'Firma A',contactName:'private account',street:'Testweg 1',postalCode:'10115',city:'Berlin',country:'Deutschland',vatId:'DE123456789',documentDetails:{email:'shop@example.test',phone:'030 1234567',iban:'secret-iban',bic:'secret-bic',taxNumber:'secret-tax',bankName:'secret-bank'},password:'secret-password'};
 const r=deliveryImprint(b,{operatorName:'Test Inhaber',legalForm:'Einzelunternehmen'});
 assert.equal(r.coreComplete,true);assert.equal(r.details.businessName,'Firma A');assert.equal(r.details.email,'shop@example.test');assert.equal(r.details.vatId,'DE123456789');
 assert(!JSON.stringify(r).includes('secret'));assert(!JSON.stringify(r).includes('private account'));
});
test('missing data remains visibly incomplete; unknown keys and controls are refused',()=>{
 const r=deliveryImprint({businessName:'Other',documentDetails:{email:'bad',phone:'x'}},{});
 assert.equal(r.coreComplete,false);assert(r.missing.includes('email'));assert(r.missing.includes('operatorName'));assert.equal(r.details.email,'');
 assert.equal(validateImprintSupplement({iban:'x'}),null);assert.equal(validateImprintSupplement({operatorName:'bad\nname'}),null);
 assert.equal(deliveryImprint({}, {registerCourt:'Berlin'}).missing.includes('registerNumber'),true);
});
