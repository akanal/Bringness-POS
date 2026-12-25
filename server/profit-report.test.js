import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProfitReport,profitReportCsv,profitReportPdf,validPercentBp,validWageCents} from './profit-report.js';
import {dayWindow,monthWindow,personnelPeriodReport} from './personnel-report.js';
test('Tag- und Monatsfenster Europe/Berlin inkl. Sommerzeit',()=>{
 assert.equal(new Date(dayWindow('2026-07-01').from).toISOString(),'2026-06-30T22:00:00.000Z');
 assert.equal(new Date(monthWindow('2026-12').from).toISOString(),'2026-11-30T23:00:00.000Z');
 assert.throws(()=>dayWindow('2026-02-30'));
});
test('Gewinn: Umsatz minus Ware, Gebühren und Lohn mit Standard-Fallback',()=>{
 const r=buildProfitReport({period:'month',value:'2026-12',from:'a',to:'b',revenueCents:100000,orderCount:10,totals:[{employeeId:'1',name:'Ada',workMinutes:600,pauseMinutes:30},{employeeId:'2',name:'Ben',workMinutes:300,pauseMinutes:0}],wages:{'1':1500,'2':null},settings:{defaultHourlyWageCents:1200,goodsCostBp:3000,feeBp:200}});
 assert.equal(r.goodsCostCents,30000);assert.equal(r.feeCents,2000);
 assert.equal(r.employees.find(e=>e.name==='Ada').wageCents,15000);
 assert.equal(r.employees.find(e=>e.name==='Ben').wageCents,6000);
 assert.equal(r.employees.find(e=>e.name==='Ben').wageSource,'standard');
 assert.equal(r.profitCents,47000);
 assert.match(profitReportCsv(r),/Gewinn;470,00/);
 assert.equal(profitReportPdf(r).subarray(0,4).toString(),'%PDF');
});
test('Validierung Lohn und Prozent',()=>{assert.equal(validWageCents(null,true),null);assert.throws(()=>validWageCents(-1));assert.equal(validPercentBp(2.5,'Gebühren'),250);assert.throws(()=>validPercentBp(101,'x'));});
test('Tagesbericht zählt nur Arbeitszeit des Tages ohne Pause',()=>{
 const win=dayWindow('2026-12-25');
 const entries=[{id:'1',employee_id:'e1',action:'start',recorded_at:'2026-12-25T07:00:00Z',effective_at:'2026-12-25T07:00:00Z'},{id:'2',employee_id:'e1',action:'pause',recorded_at:'2026-12-25T11:00:00Z',effective_at:'2026-12-25T11:00:00Z'},{id:'3',employee_id:'e1',action:'resume',recorded_at:'2026-12-25T11:30:00Z',effective_at:'2026-12-25T11:30:00Z'},{id:'4',employee_id:'e1',action:'end',recorded_at:'2026-12-25T15:00:00Z',effective_at:'2026-12-25T15:00:00Z'}];
 const r=personnelPeriodReport(entries,[{id:'e1',display_name:'Ada'}],win,Date.parse('2026-12-26T00:00:00Z'));
 assert.equal(r.totals[0].workMinutes,450);assert.equal(r.totals[0].pauseMinutes,30);
});
