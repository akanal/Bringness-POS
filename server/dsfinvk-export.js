import {readFileSync} from 'node:fs';
import crypto from 'node:crypto';

// Columns, lengths and precision are taken verbatim from the BZSt 2.4 index.
export const dsfinvkSchema=JSON.parse(readFileSync(new URL('./dsfinvk/schema.json',import.meta.url)));
const index=readFileSync(new URL('./dsfinvk/index.xml',import.meta.url));
const dtd=readFileSync(new URL('./dsfinvk/gdpdu-01-09-2004.dtd',import.meta.url));
const fail=(code,message)=>{throw Object.assign(Error(message),{code,status:409});};
const key=r=>JSON.stringify([r.Z_KASSE_ID,r.Z_ERSTELLUNG,r.Z_NR]);
const bon=r=>JSON.stringify([r.Z_KASSE_ID,r.Z_ERSTELLUNG,r.Z_NR,r.BON_ID]);
const line=r=>JSON.stringify([r.Z_KASSE_ID,r.Z_ERSTELLUNG,r.Z_NR,r.BON_ID,r.POS_ZEILE]);
const integer=v=>typeof v==='string'&&/^\d+$/.test(v)&&BigInt(v)>0n;
const counter=v=>typeof v==='string'&&/^\d+$/.test(v);
function fixed(value,scale){
 if(typeof value!=='string'||!new RegExp('^-?\\d+'+(scale?'(?:,\\d{1,'+scale+'})?':'')+'$').test(value))fail('INVALID_NUMBER','Ungültiger Zahlenwert im DSFinV-K-Datenstand.');
 const [whole,fraction='']=value.split(',');return BigInt(whole.replace('-','')+fraction.padEnd(scale,'0'))*(whole.startsWith('-')?-1n:1n);
}
const textCell=value=>'"'+value.replace(/"/g,'""')+'"';
const sum=(rows,column)=>rows.reduce((s,r)=>s+fixed(r[column],5),0n);
function same(actual,expected){if(actual!==expected)fail('TOTAL_MISMATCH','Summen im DSFinV-K-Datenstand stimmen nicht überein.');}
function unique(rows,fn){const seen=new Set();for(const r of rows){const k=fn(r);if(seen.has(k))fail('DUPLICATE_KEY','Doppelte Datensatzkennung im DSFinV-K-Datenstand.');seen.add(k);}return seen;}

// Only a sealed, server-produced closing snapshot is accepted. A frontend cannot
// upload or certify an arbitrary CSV or silently manufacture missing TSE fields.
export function validateDsfinvkTables(tables){
 if(!tables||typeof tables!=='object'||Array.isArray(tables))fail('MISSING_DATA','Fiskalische Abschlussdaten fehlen.');
 if(Object.keys(tables).some(name=>!Object.hasOwn(dsfinvkSchema,name)))fail('UNKNOWN_TABLE','Unbekannte DSFinV-K-Tabelle.');
 let count=0;
 for(const [name,columns] of Object.entries(dsfinvkSchema)){
  const rows=tables[name];if(!Array.isArray(rows))fail('MISSING_TABLE','DSFinV-K-Tabelle fehlt: '+name);
  count+=rows.length;if(count>250000)fail('EXPORT_TOO_LARGE','Bitte einen kleineren Exportzeitraum wählen.');
  for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!columns.some(c=>c.name===k)))fail('INVALID_ROW','Ungültiger DSFinV-K-Datensatz.');
   for(const c of columns){const v=row[c.name];
    if(typeof v!=='string'||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)||c.maxLength&&Array.from(v).length>c.maxLength)fail('INVALID_FIELD','Ungültiges DSFinV-K-Feld: '+c.name);
    if(c.numeric&&v!=='')fixed(v,c.scale);
   }
  }
 }
 const grouped=new Map();
 const group=(name,fn,id)=>{const cacheKey=name+'/'+id;if(grouped.has(cacheKey))return grouped.get(cacheKey);const groups=new Map();for(const r of tables[name]){const k=fn(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}grouped.set(cacheKey,groups);return groups;};
 const inClosing=(name,c)=>group(name,key,'closing').get(key(c))||[];
 const inBon=(name,t)=>group(name,bon,'receipt').get(bon(t))||[];
 const closings=tables['cashpointclosing.csv'];if(!closings.length)fail('NO_CLOSINGS','Keine fiskalischen Kassenabschlüsse vorhanden.');
 const closingKeys=unique(closings,key),transactions=tables['transactions.csv'],bons=unique(transactions,bon),lines=unique(tables['lines.csv'],line);
 unique(closings,r=>JSON.stringify([r.Z_KASSE_ID,r.Z_NR]));
 for(const rows of Object.values(tables))for(const r of rows){
  if(!closingKeys.has(key(r)))fail('ORPHAN_ROW','Datensatz ohne zugehörigen Kassenabschluss.');
  if(Object.hasOwn(r,'BON_ID')&&!bons.has(bon(r)))fail('ORPHAN_RECEIPT','Datensatz ohne zugehörigen Vorgang.');
  if(Object.hasOwn(r,'POS_ZEILE')&&r.POS_ZEILE!==''&&!lines.has(line(r)))fail('ORPHAN_LINE','Datensatz ohne zugehörige Position.');
 }
 const vats=unique(tables['vat.csv'],r=>key(r)+'/'+r.UST_SCHLUESSEL);
 const tses=unique(tables['tse.csv'],r=>key(r)+'/'+r.TSE_ID);
 unique(tables['cashregister.csv'],key);unique(tables['location.csv'],key);
 unique(tables['transactions_vat.csv'],r=>bon(r)+'/'+r.UST_SCHLUESSEL);
 unique(tables['lines_vat.csv'],r=>line(r)+'/'+r.UST_SCHLUESSEL);
 unique(tables['transactions_tse.csv'],r=>bon(r)+'/'+r.TSE_ID);
 for(const rows of Object.values(tables))for(const r of rows){
  if(Object.hasOwn(r,'UST_SCHLUESSEL')&&!vats.has(key(r)+'/'+r.UST_SCHLUESSEL))fail('MISSING_VAT','Umsatzsteuerschlüssel fehlt.');
  if(Object.hasOwn(r,'TSE_ID')&&!tses.has(key(r)+'/'+r.TSE_ID))fail('MISSING_TSE','Zugehörige TSE-Stammdaten fehlen.');
 }
 for(const c of closings){
  if(!c.Z_KASSE_ID||!integer(c.Z_NR)||!Number.isFinite(Date.parse(c.Z_ERSTELLUNG))||!c.NAME||!c.STRASSE||!c.PLZ||!c.ORT||!c.LAND||!c.STNR&&!c.USTID)fail('MISSING_MASTERDATA','Pflichtangaben des Kassenabschlusses fehlen.');
  const rows=name=>inClosing(name,c),tx=rows('transactions.csv'),reg=rows('cashregister.csv');
  if(reg.length!==1||!reg[0].KASSE_SERIENNR||!reg[0].KASSE_SW_VERSION||reg[0].KASSE_BASISWAEH_CODE!=='EUR'||rows('location.csv').length!==1)fail('MISSING_REGISTER','Eindeutige Kassen-/Standort-Stammdaten fehlen.');
  if(!tx.length||c.Z_START_ID!==tx[0].BON_ID||c.Z_ENDE_ID!==tx.at(-1).BON_ID)fail('INVALID_CLOSING_RANGE','Erster oder letzter Vorgang des Abschlusses fehlt.');
  unique(tx,r=>r.BON_NR);
  same(fixed(c.Z_SE_ZAHLUNGEN,5),sum(rows('payment.csv'),'Z_ZAHLART_BETRAG'));
  same(fixed(c.Z_SE_ZAHLUNGEN,5),sum(rows('datapayment.csv'),'BASISWAEH_BETRAG'));
  same(fixed(c.Z_SE_BARZAHLUNGEN,5),sum(rows('payment.csv').filter(r=>r.ZAHLART_TYP==='Bar'),'Z_ZAHLART_BETRAG'));
  same(fixed(c.Z_SE_BARZAHLUNGEN,5),sum(rows('cash_per_currency.csv'),'ZAHLART_BETRAG_WAEH'));
  for(const r of rows('tse.csv'))if(!r.TSE_SERIAL||!r.TSE_SIG_ALGO||!r.TSE_ZEITFORMAT||!r.TSE_PD_ENCODING||!r.TSE_PUBLIC_KEY)fail('MISSING_TSE_MASTERDATA','TSE-Stammdaten sind unvollständig.');
  const cases=rows('businesscases.csv');for(const r of cases)same(fixed(r.Z_UMS_BRUTTO,5),fixed(r.Z_UMS_NETTO,5)+fixed(r.Z_UST,5));
  same(sum(cases,'Z_UMS_BRUTTO'),sum(rows('lines_vat.csv'),'POS_BRUTTO'));
 }
 for(const t of transactions){
  if(!integer(t.BON_NR)||!['0','1'].includes(t.BON_STORNO)||!t.BON_TYP||!t.BEDIENER_ID||!Number.isFinite(Date.parse(t.BON_START))||!Number.isFinite(Date.parse(t.BON_ENDE))||Date.parse(t.BON_START)>Date.parse(t.BON_ENDE))fail('INVALID_RECEIPT','Vorgangsdaten sind unvollständig.');
  const vat=inBon('transactions_vat.csv',t),tv=inBon('transactions_tse.csv',t);
  if(!tv.length)fail('MISSING_TSE_TRANSACTION','TSE-Transaktionsnachweis fehlt.');
  for(const r of tv)if(!r.TSE_TA_FEHLER&&(!counter(r.TSE_TANR)||!counter(r.TSE_TA_SIGZ)||!r.TSE_TA_SIG||!r.TSE_TA_START||!r.TSE_TA_ENDE||!r.TSE_TA_VORGANGSART))fail('INCOMPLETE_SIGNATURE','TSE-Signaturdaten sind unvollständig.');
  for(const r of vat)same(fixed(r.BON_BRUTTO,5),fixed(r.BON_NETTO,5)+fixed(r.BON_UST,5));
  if(t.BON_TYP==='Beleg'){
   same(fixed(t.UMS_BRUTTO,5),sum(vat,'BON_BRUTTO'));
   same(fixed(t.UMS_BRUTTO,5),sum(inBon('lines_vat.csv',t),'POS_BRUTTO'));
   same(fixed(t.UMS_BRUTTO,5),sum(inBon('datapayment.csv',t),'BASISWAEH_BETRAG'));
  }
 }
 for(const r of tables['lines_vat.csv'])same(fixed(r.POS_BRUTTO,5),fixed(r.POS_NETTO,5)+fixed(r.POS_UST,5));
 return {version:'2.4',closingCount:closings.length,receiptCount:transactions.length,rowCount:count};
}

const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
// ZIP STORE: no compression dependency, deterministic bytes and standard CRCs.
export function dsfinvkZip(files){
 const parts=[],directory=[];let offset=0;
 for(const [name,data] of Object.entries(files)){
  if(!/^[a-z0-9_.-]+$/.test(name))fail('INVALID_FILENAME','Ungültiger Archivname.');
  const n=Buffer.from(name),b=Buffer.from(data),crc=crc32(b),h=Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
  const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(0x800,8);d.writeUInt16LE(33,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(b.length,20);d.writeUInt32LE(b.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(offset,42);
  parts.push(h,n,b);directory.push(d,n);offset+=h.length+n.length+b.length;
  if(offset>64*1024*1024)fail('EXPORT_TOO_LARGE','Export ist zu groß. Bitte Zeitraum verkleinern.');
 }
 const cd=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(parts.length/3,8);end.writeUInt16LE(parts.length/3,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...parts,cd,end]);
}
export function createDsfinvkExport(tables){
 const validation=validateDsfinvkTables(tables),files={'index.xml':index,'gdpdu-01-09-2004.dtd':dtd};
 for(const [name,columns] of Object.entries(dsfinvkSchema))files[name]=Buffer.from(columns.map(c=>c.name).join(';')+'\r\n'+tables[name].map(r=>columns.map(c=>c.numeric?r[c.name]:textCell(r[c.name])).join(';')+'\r\n').join(''),'utf8');
 const archive=dsfinvkZip(files);return {archive,...validation,sha256:crypto.createHash('sha256').update(archive).digest('hex')};
}
