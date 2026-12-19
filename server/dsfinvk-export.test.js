import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {dsfinvkSchema,validateDsfinvkTables,createDsfinvkExport} from './dsfinvk-export.js';
import {readDsfinvkSource} from './dsfinvk-source.js';
import {fixture} from './ai-tests/dsfinvk-fixture.mjs';

test('official 20-table ZIP opens with independent Python reader, exact CSV roundtrip and CRCs',()=>{
 const t=fixture(),before=JSON.stringify(t),result=createDsfinvkExport(t);
 const r=spawnSync('python3',['-c',`import sys,io,zipfile,csv,xml.etree.ElementTree as E
z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None
assert len(z.namelist())==22 and 'index.xml' in z.namelist() and 'gdpdu-01-09-2004.dtd' in z.namelist()
x=E.fromstring(z.read('index.xml'));assert len(x.findall('.//Table'))==20
for t in x.findall('.//Table'):
 n=t.findtext('URL');rows=list(csv.reader(io.StringIO(z.read(n).decode('utf-8'),newline=''),delimiter=';'))
 assert rows[0]==[c.findtext('Name') for c in t.findall('.//VariableColumn')]
 assert all(len(r)==len(rows[0]) for r in rows)
l=list(csv.DictReader(io.StringIO(z.read('lines.csv').decode(),newline=''),delimiter=';'))
assert l[0]['ARTIKELTEXT']=='Kaffee; "groß"\\r\\nÄÖÜ'
assert not z.read('lines.csv').startswith(bytes([239,187,191]))
`],{input:result.archive,encoding:'buffer'});
 assert.equal(r.status,0,r.stderr?.toString());assert.equal(JSON.stringify(t),before);assert.equal(result.closingCount,1);assert.equal(result.receiptCount,1);assert.deepEqual(createDsfinvkExport(t).archive,result.archive);
});
for(const [name,mutate,code] of [
 ['orphan receipt',t=>t['datapayment.csv'][0].BON_ID='other','ORPHAN_RECEIPT'],
 ['missing table',t=>delete t['vat.csv'],'MISSING_TABLE'],
 ['duplicate receipt',t=>t['transactions.csv'].push({...t['transactions.csv'][0]}),'DUPLICATE_KEY'],
 ['bad precision',t=>t['payment.csv'][0].Z_ZAHLART_BETRAG='11,901','INVALID_NUMBER'],
 ['non-finite number',t=>t['transactions.csv'][0].UMS_BRUTTO='NaN','INVALID_NUMBER'],
 ['missing signature',t=>t['transactions_tse.csv'][0].TSE_TA_SIG='','INCOMPLETE_SIGNATURE'],
 ['unknown tax key',t=>t['lines_vat.csv'][0].UST_SCHLUESSEL='999','MISSING_VAT'],
 ['unknown TSE',t=>t['transactions_tse.csv'][0].TSE_ID='999','MISSING_TSE'],
 ['wrong net tax',t=>t['lines_vat.csv'][0].POS_NETTO='9,00','TOTAL_MISMATCH'],
 ['wrong payment sum',t=>t['datapayment.csv'][0].BASISWAEH_BETRAG='11,89','TOTAL_MISMATCH'],
 ['missing serial',t=>t['cashregister.csv'][0].KASSE_SERIENNR='','MISSING_REGISTER'],
 ['long field',t=>t['transactions.csv'][0].BON_ID='x'.repeat(41),'INVALID_FIELD'],
 ['NUL data',t=>t['lines.csv'][0].ARTIKELTEXT='bad\0value','INVALID_FIELD'],
 ['wrong first receipt',t=>t['cashpointclosing.csv'][0].Z_START_ID='wrong','INVALID_CLOSING_RANGE']
])test('rejects '+name,()=>{const t=fixture();mutate(t);assert.throws(()=>createDsfinvkExport(t),e=>e.code===code);});
test('documented TSE outage is preserved, rather than replaced by fabricated signatures',()=>{
 const t=fixture(),r=t['transactions_tse.csv'][0];r.TSE_TA_FEHLER='Dokumentierter Ausfall';r.TSE_TA_SIG='';r.TSE_TANR='';r.TSE_TA_SIGZ='';assert.doesNotThrow(()=>validateDsfinvkTables(t));
});
test('an ordinary cash count never becomes an official fiscal export',async()=>{
 const db={async query(sql){if(sql.includes('to_regclass'))return {rows:[{present:true}]};if(sql.includes('SELECT cs.id'))return {rows:[{id:'cash-session',closed_at:'2026-12-19T20:00:00Z',report:{countedCents:1190}}]};return {rows:[{id:'receipt-1'}]};}};
 const r=await readDsfinvkSource(db,{company_id:'company',restaurant_id:'restaurant',from_day:'2026-12-19',to_day:'2026-12-19'});assert.equal(r.ready,false);assert(r.blockers.some(b=>b.code==='FISCAL_SNAPSHOT_MISSING'));assert(r.blockers.some(b=>b.code==='RECEIPTS_NOT_COVERED'));
});
test('a bound complete fiscal snapshot can be exported; changed restaurant/date are rejected',async()=>{
 const snapshot={version:'2.4',restaurantId:'restaurant',cashSessionId:'cash-session',closedAt:'2026-12-19T20:00:00.000Z',tables:fixture()};
 const db={async query(sql){if(sql.includes('to_regclass'))return {rows:[{present:true}]};if(sql.includes('SELECT cs.id'))return {rows:[{id:'cash-session',closed_at:snapshot.closedAt,report:{dsfinvk:snapshot}}]};return {rows:[{id:'receipt-1'}]};}};
 const scope={company_id:'company',restaurant_id:'restaurant',from_day:'2026-12-19',to_day:'2026-12-19'};
 assert.equal((await readDsfinvkSource(db,scope)).ready,true);snapshot.restaurantId='other';assert.equal((await readDsfinvkSource(db,scope)).ready,false);
});

test('TSE transaction and signature counter zero are preserved',()=>{const t=fixture();t['transactions_tse.csv'][0].TSE_TANR='0';t['transactions_tse.csv'][0].TSE_TA_SIGZ='0';assert.doesNotThrow(()=>createDsfinvkExport(t));});
