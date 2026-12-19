import {dsfinvkSchema,validateDsfinvkTables} from './dsfinvk-export.js';

// A cash-count report is not a fiscal Z closing. Until the fiscal writer records
// the complete immutable snapshot, retain the original report and name the gap.
export async function readDsfinvkSource(db,scope){
 const tables=Object.fromEntries(Object.keys(dsfinvkSchema).map(name=>[name,[]]));
 const blockers=[];
 const present=(await db.query("SELECT to_regclass('pos_cash_sessions') present")).rows[0]?.present;
 if(!present)return {tables,ready:false,version:'2.4',closingCount:0,receiptCount:0,blockers:[{code:'NO_CLOSINGS',message:'Es sind noch keine gespeicherten Kassenabschlüsse vorhanden.'}]};
 const closings=(await db.query(`SELECT cs.id,cs.closed_at,cs.report FROM pos_cash_sessions cs JOIN restaurants r ON r.id=cs.restaurant_id
 WHERE r.company_id=$1 AND r.id=$2 AND cs.closed_at IS NOT NULL
 AND (cs.closed_at AT TIME ZONE 'Europe/Berlin')::date BETWEEN $3::date AND $4::date
 ORDER BY cs.closed_at,cs.id LIMIT 367`,[scope.company_id,scope.restaurant_id,scope.from_day,scope.to_day])).rows;
 if(closings.length>366)blockers.push({code:'TOO_MANY_CLOSINGS',message:'Bitte einen kleineren Zeitraum mit höchstens 366 Abschlüssen wählen.'});
 if(!closings.length)blockers.push({code:'NO_CLOSINGS',message:'Im gewählten Zeitraum sind keine abgeschlossenen Kassenschichten vorhanden.'});
 let missing=0,invalid=0;
 for(const c of closings){
  const snapshot=c.report?.dsfinvk;
  if(!snapshot){missing++;continue;}
  if(snapshot.version!=='2.4'||snapshot.restaurantId!==scope.restaurant_id||snapshot.cashSessionId!==c.id||snapshot.closedAt!==new Date(c.closed_at).toISOString()){invalid++;continue;}
  try{validateDsfinvkTables(snapshot.tables);}catch{invalid++;continue;}
  if(snapshot.tables['cashpointclosing.csv'].length!==1){invalid++;continue;}
  for(const name of Object.keys(tables))tables[name].push(...snapshot.tables[name]);
 }
 if(missing)blockers.push({code:'FISCAL_SNAPSHOT_MISSING',count:missing,message:missing+' Abschlüsse enthalten noch keinen vollständigen fiskalischen Datenstand mit festem Z-Nummernkreis, Kassenstammdaten und Vorgangszuordnung. Ein Kassenbestandsbericht ersetzt diese Daten nicht.'});
 if(invalid)blockers.push({code:'FISCAL_SNAPSHOT_INVALID',count:invalid,message:invalid+' fiskalische Abschlussdaten sind unvollständig oder passen nicht zum gespeicherten Abschluss.'});
 // Actual source receipts must be covered, rather than merely exporting whatever
 // happens to be present in a snapshot. Include receipts outside any shift too.
 const actual=(await db.query(`SELECT rc.id,rc.receipt_number,o.total_cents FROM receipts rc JOIN orders o ON o.id=rc.order_id JOIN restaurants r ON r.id=o.restaurant_id
 WHERE r.company_id=$1 AND r.id=$2 AND (
 (rc.issued_at AT TIME ZONE 'Europe/Berlin')::date BETWEEN $3::date AND $4::date OR
 EXISTS(SELECT 1 FROM pos_cash_sessions cs WHERE cs.id=ANY($5::uuid[]) AND rc.issued_at>=cs.opened_at AND rc.issued_at<=cs.closed_at))
 ORDER BY rc.id LIMIT 100001`,[scope.company_id,scope.restaurant_id,scope.from_day,scope.to_day,closings.map(c=>c.id)])).rows;
 if(actual.length>100000)blockers.push({code:'TOO_MANY_RECEIPTS',message:'Bitte den Exportzeitraum verkleinern.'});
 const ids=new Set(tables['transactions.csv'].map(r=>r.BON_ID)),uncovered=actual.filter(r=>!ids.has(r.id)).length;
 const mapped=new Map(tables['transactions.csv'].map(r=>[r.BON_ID,r]));
 const wrongAmounts=actual.filter(r=>{
  const t=mapped.get(r.id);if(!t||r.total_cents===undefined)return false;
  const amount=t.UMS_BRUTTO;if(!/^-?\d+(?:,\d{1,2})?$/.test(amount))return true;
  const [whole,fraction='']=amount.split(',');
  const cents=BigInt(whole.replace('-','')+fraction.padEnd(2,'0'))*(whole.startsWith('-')?-1n:1n);
  return cents!==BigInt(r.total_cents);
 }).length;
 if(wrongAmounts)blockers.push({code:'SOURCE_TOTAL_MISMATCH',count:wrongAmounts,message:wrongAmounts+' fiskalische Belegsummen weichen vom gespeicherten Verkauf ab.'});
 if(uncovered)blockers.push({code:'RECEIPTS_NOT_COVERED',count:uncovered,message:uncovered+' gespeicherte Belege sind noch keinem vollständigen fiskalischen Abschluss im Export zugeordnet.'});
 if(!blockers.length)try{validateDsfinvkTables(tables);}catch(e){blockers.push({code:e.code||'INVALID_DATA',message:e.message});}
 return {tables,ready:!blockers.length,version:'2.4',closingCount:closings.length,receiptCount:actual.length,blockers};
}
