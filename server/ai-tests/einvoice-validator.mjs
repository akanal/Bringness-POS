import assert from 'node:assert/strict';
import {buildEInvoice} from '../einvoice-core.js';
import {validateEInvoice} from '../einvoice-validator.js';
import {invoiceFixture,invoiceExtras} from './einvoice-fixture.mjs';
for(const kind of ['cash','card','mixed','reduced','fraction','discount','taxnumber','mixedvat']){
 const s=invoiceFixture();if(kind==='card')s.payments[0].method='card';if(kind==='mixed')s.payments=[{method:'cash',amount_cents:500},{method:'card',amount_cents:690}];
 if(kind==='reduced'){s.items[0].tax_rate_snapshot=7;s.items[0].unit_price_cents=1070;s.receipt.total_cents=1070;s.payments[0].amount_cents=1070;}
 if(kind==='cash')s.recipient.vatId='DE987654321';
 if(kind==='mixedvat'){s.items.push({...s.items[0],product_id:'second',tax_rate_snapshot:7,unit_price_cents:1070});s.receipt.total_cents=2260;s.payments[0].amount_cents=2260;}
 if(kind==='taxnumber'){s.receipt.merchant_snapshot.vatId='';s.receipt.merchant_snapshot.documentDetails.taxNumber='12/345/67890';}
 if(kind==='fraction'){s.items[0].quantity=1.5;s.items[0].unit_price_cents=1190;s.receipt.total_cents=1785;s.payments[0].amount_cents=1785;}
 if(kind==='discount'){s.receipt.sale_adjustment={discountCents:119,allocations:[{productId:'one',discountCents:119}]};s.receipt.total_cents=1071;s.payments[0].amount_cents=1071;}
 console.log('Validating '+kind);const r=buildEInvoice(s,invoiceExtras);assert.equal((await validateEInvoice(r.xml)).accepted,true,kind);
}
const invalid=buildEInvoice(invoiceFixture(),invoiceExtras).xml.toString().replace(/<cbc:BuyerReference>[^<]*<\/cbc:BuyerReference>/,'');await assert.rejects(()=>validateEInvoice(Buffer.from(invalid)),e=>e.status===422);
console.log('Official KoSIT 1.6.3 / XRechnung 2026-08-31 accepted cash/card/mixed/7%/fraction/discount/tax-number-only/mixed-VAT documents and rejected a missing buyer reference.');
