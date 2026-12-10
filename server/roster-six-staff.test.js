import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {normalizeRosterPolicy,makeRosterProposal,zonedInstant} from './roster-auto-core.js';
const week='2026-12-14',zone='Europe/Berlin',now=Date.parse('2026-12-11T08:00Z');
const people=[['Mila','cashier'],['Noah','cashier'],['Lina','waiter'],['Emre','waiter'],['Deniz','kitchen'],['Alex','driver']].map(([name,role])=>({id:randomUUID(),name,role,active:true}));
const days=[1,2,3,4,5],windows=days.map(weekday=>({weekday,start:'09:00',end:'18:00'}));
const context=()=>({version:1,people:people.map(p=>({...p})),existing:[],absences:[],patterns:[],exceptions:[],policy:normalizeRosterPolicy({enabled:true,timezone:zone,profiles:people.map(p=>({employeeId:p.id,enabled:true,skills:[],windows})),needs:days.flatMap(weekday=>[['cashier','09:00','14:00'],['cashier','14:00','18:00'],['waiter','09:00','14:00'],['waiter','14:00','18:00'],['kitchen','10:00','18:00'],['driver','10:00','18:00']].map(([role,start,end])=>({id:randomUUID(),weekday,start,end,role,count:1,skills:[]})))})});
const plan=c=>makeRosterProposal(c,week,{now});
const absence=(person,kind,state='approved')=>({id:randomUUID(),employee_id:person.id,kind,state,starts_at:zonedInstant(week,'00:00',zone),ends_at:zonedInstant('2026-12-15','00:00',zone)});
test('six staff provide continuous cashier and service coverage 09–18, cook and driver 10–18',()=>{
 const c=context(),p=plan(c);assert.equal(p.slots.length,30);assert.equal(p.openCount,0);
 for(const date of ['14','15','16','17','18'])for(let h=9;h<18;h++)for(const role of ['cashier','waiter']){const instant=Date.parse(zonedInstant('2026-12-'+date,String(h).padStart(2,'0')+':00',zone));assert(p.slots.some(s=>s.role===role&&s.employeeId&&Date.parse(s.startsAt)<=instant&&Date.parse(s.endsAt)>instant));}
});
test('sick call and approved vacation never assign absent staff, expose gaps rather than double-book',()=>{
 const c=context();c.absences=[absence(people[2],'sick'),absence(people[5],'vacation')];const p=plan(c);assert.equal(p.openCount,2);assert(p.slots.some(s=>s.role==='driver'&&!s.employeeId));assert(p.slots.some(s=>s.role==='waiter'&&!s.employeeId));assert(!p.slots.some(s=>s.startsAt.startsWith(week)&&[people[2].id,people[5].id].includes(s.employeeId)));
 c.absences=[];assert.equal(plan(c).openCount,0);
});
test('pending vacation does not remove staff and inactive cook creates five uncovered shifts',()=>{
 const c=context();c.absences=[absence(people[5],'vacation','requested')];assert.equal(plan(c).openCount,0);c.people.find(p=>p.role==='kitchen').active=false;assert.equal(plan(c).openCount,5);
});
