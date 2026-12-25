// Issue 558: Lohn-/Gewinnbericht. Alle Geldbeträge in Cent, Prozente in Basispunkten.
function bad(message){return Object.assign(new Error(message),{status:400});}
export function validWageCents(value,allowNull=false){
  if(value===null||value===undefined||value===''){if(allowNull)return null;throw bad('Stundenlohn erforderlich');}
  const n=Number(value);
  if(!Number.isInteger(n)||n<0||n>100000)throw bad('Brutto-Stundenlohn muss zwischen 0 und 1000 Euro liegen');
  return n;
}
export function validPercentBp(value,label){
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>100)throw bad(label+' muss zwischen 0 und 100 Prozent liegen');
  return Math.round(n*100);
}
export function wageCentsFor(workMinutes,hourlyWageCents){
  return Math.round((Number(workMinutes)||0)/60*(Number(hourlyWageCents)||0));
}
export function buildProfitReport(input){
  const settings=input.settings||{};
  const defaultWage=settings.defaultHourlyWageCents||0;
  const employees=(input.totals||[]).map(t=>{
    const own=(input.wages||{})[t.employeeId];
    const hourly=own===null||own===undefined?defaultWage:own;
    return {employeeId:t.employeeId,name:t.name,workMinutes:Math.round(t.workMinutes||0),pauseMinutes:Math.round(t.pauseMinutes||0),openShifts:t.openShifts||0,hourlyWageCents:hourly,wageSource:own===null||own===undefined?(defaultWage?'standard':'fehlt'):'mitarbeiter',wageCents:wageCentsFor(t.workMinutes,hourly)};
  }).sort((a,b)=>b.wageCents-a.wageCents||String(a.name).localeCompare(String(b.name)));
  const revenueCents=Math.round(input.revenueCents||0);
  const goodsCostCents=Math.round(revenueCents*(settings.goodsCostBp||0)/10000);
  const feeCents=Math.round(revenueCents*(settings.feeBp||0)/10000);
  const wageTotalCents=employees.reduce((s,e)=>s+e.wageCents,0);
  return {period:input.period,value:input.value,from:input.from,to:input.to,timeZone:'Europe/Berlin',generatedAt:new Date(input.now||Date.now()).toISOString(),orderCount:input.orderCount||0,revenueCents,goodsCostCents,goodsCostPercent:(settings.goodsCostBp||0)/100,feeCents,feePercent:(settings.feeBp||0)/100,wageTotalCents,profitCents:revenueCents-goodsCostCents-feeCents-wageTotalCents,settings:{defaultHourlyWageCents:defaultWage,goodsCostPercent:(settings.goodsCostBp||0)/100,feePercent:(settings.feeBp||0)/100},employees};
}
function eur(cents){return (cents/100).toFixed(2).replace('.',',');}
function csvCell(v){const s=String(v??'');return /[";\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
export function profitReportCsv(r){
  const lines=[['Gewinnbericht',r.period==='day'?'Tag':'Monat',r.value],['Zeitraum von',r.from],['Zeitraum bis',r.to],['Zeitzone',r.timeZone],[],['Position','Betrag EUR'],['Umsatz',eur(r.revenueCents)],['Wareneinsatz ('+r.goodsCostPercent+' %)',eur(-r.goodsCostCents)],['Gebühren ('+r.feePercent+' %)',eur(-r.feeCents)],['Lohn gesamt',eur(-r.wageTotalCents)],['Gewinn',eur(r.profitCents)],[],['Mitarbeiter','Arbeitsminuten','Pause Minuten','Brutto-Stundenlohn EUR','Lohnquelle','Lohn EUR']];
  for(const e of r.employees)lines.push([e.name,e.workMinutes,e.pauseMinutes,eur(e.hourlyWageCents),e.wageSource,eur(e.wageCents)]);
  return '\ufeff'+lines.map(l=>l.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
function pdfText(s){return String(s).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');}
export function profitReportPdf(r){
  const rows=['Bringness POS - Gewinnbericht','Zeitraum: '+(r.period==='day'?'Tag ':'Monat ')+r.value+' ('+r.timeZone+')','Von: '+r.from+'  Bis: '+r.to,'','Umsatz: '+eur(r.revenueCents)+' EUR','Wareneinsatz ('+r.goodsCostPercent+' %): -'+eur(r.goodsCostCents)+' EUR','Gebuehren ('+r.feePercent+' %): -'+eur(r.feeCents)+' EUR','Lohn gesamt: -'+eur(r.wageTotalCents)+' EUR','Gewinn: '+eur(r.profitCents)+' EUR','','Lohn je Mitarbeiter:'];
  for(const e of r.employees)rows.push('- '+e.name+': '+e.workMinutes+' Min. x '+eur(e.hourlyWageCents)+' EUR/h ('+e.wageSource+') = '+eur(e.wageCents)+' EUR');
  const content='BT /F1 13 Tf 48 800 Td 18 TL '+rows.map((line,i)=>(i?'T* ':'')+'('+pdfText(line.replace(/[^\x20-\x7EÄÖÜäöüß]/g,''))+') Tj').join(' ')+' ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',null];
  const stream=Buffer.from(content,'latin1');
  objects[4]='<< /Length '+stream.length+' >>\nstream\n'+content+'\nendstream';
  let pdf='%PDF-1.4\n';const offsets=[];
  objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf,'latin1'));pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
  const xref=Buffer.byteLength(pdf,'latin1');
  pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(pdf,'latin1');
}
