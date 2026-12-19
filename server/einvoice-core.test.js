import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {buildEInvoice} from './einvoice-core.js';
import {invoiceFixture,invoiceExtras} from './ai-tests/einvoice-fixture.mjs';
test('preserves original invoice identity, parties and amounts and emits well-formed UBL',()=>{
 const s=invoiceFixture(),before=JSON.stringify(s),r=buildEInvoice(s,invoiceExtras);assert.equal(JSON.stringify(s),before);assert.equal(r.snapshot.gross,1190);assert.equal(r.snapshot.net,1000);assert.equal(r.snapshot.tax,190);
 const p=spawnSync('python3',['-c',`import sys,xml.etree.ElementTree as E
r=E.fromstring(sys.stdin.buffer.read());ns={'c':'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2','a':'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2'}
assert r.findtext('c:ID',namespaces=ns)=='HR-2026-000001'
assert r.findtext('a:LegalMonetaryTotal/c:TaxInclusiveAmount',namespaces=ns)=='11.90'
assert r.findtext('a:LegalMonetaryTotal/c:PayableAmount',namespaces=ns)=='0.00'
assert r.findtext('a:InvoiceLine/a:Item/c:Name',namespaces=ns)=='Artikel & Test'
`],{input:r.xml});assert.equal(p.status,0,p.stderr?.toString());
 assert.deepEqual(buildEInvoice(s,invoiceExtras).xml,r.xml);
});
for(const [name,mutate] of [
 ['buyer reference',s=>{}],
 ['seller VAT/tax id',s=>{s.receipt.merchant_snapshot.vatId='';}],
 ['foreign buyer',s=>{s.recipient.country='FR';}],
 ['source gross mismatch',s=>{s.receipt.total_cents=1191;}],
 ['unpaid invoice',s=>{s.payments[0].amount_cents=1100;}],
 ['unsupported tax category',s=>{s.items[0].tax_rate_snapshot=0;}],
 ['negative lines',s=>{s.items[0].quantity=-1;}],
 ['XML controls',s=>{s.items[0].product_name_snapshot='bad\0text';}],
 ['missing historical seller',s=>{delete s.receipt.merchant_snapshot;}]
])test('rejects '+name,()=>{const s=invoiceFixture();mutate(s);assert.throws(()=>buildEInvoice(s,name==='buyer reference'?{sellerCountry:'DE'}:invoiceExtras),e=>e.status===422);});
test('refuses a tax rounding discrepancy rather than silently changing the original invoice',()=>{
 const s=invoiceFixture();s.items=[{...s.items[0],unit_price_cents:3,quantity:1},{...s.items[0],product_id:'two',unit_price_cents:3,quantity:1}];s.receipt.total_cents=6;s.payments[0].amount_cents=6;assert.throws(()=>buildEInvoice(s,invoiceExtras),/Rundung/);
});
test('explicit contact supplements fill only missing details and cannot replace original parties',()=>{
 const s=invoiceFixture();delete s.recipient.email;delete s.receipt.merchant_snapshot.contactName;delete s.receipt.merchant_snapshot.documentDetails;
 const result=buildEInvoice(s,{...invoiceExtras,buyerEmail:'new@example.test',sellerContact:'Accounting',sellerEmail:'accounting@example.test',sellerPhone:'+4930123'});assert.equal(result.snapshot.seller.name,s.receipt.merchant_snapshot.businessName);assert.equal(result.snapshot.buyer.email,'new@example.test');
 assert.throws(()=>buildEInvoice(s,{...invoiceExtras,sellerName:'Override'}));
});
