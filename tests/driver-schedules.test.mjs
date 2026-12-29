import test from 'node:test';
import assert from 'node:assert/strict';
import {driverSchedules} from '../server/driver-views.js';

test('Fahrer-Dienstplan und Arbeitszeitnachweis lesen nur eigene Schichten des eindeutig verknüpften Mitarbeiters',async()=>{
 const restaurant='12345678-1234-1234-1234-123456789abc';
 const driverId='22345678-1234-1234-1234-123456789abc';
 const employeeId='32345678-1234-1234-1234-123456789abc';
 const calls=[];
 const db={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM driver_sessions'))return{rows:[{id:driverId,restaurant_id:restaurant,display_name:'Fahrer',email:'fahrer@example.test'}]};
  if(sql.includes('FROM employees e'))return{rows:[{id:employeeId,display_name:'Fahrer'}]};
  if(sql.includes('FROM waiter_schedules'))return{rows:[{id:'shift-1',starts_at:'2026-12-29T08:00:00Z',ends_at:'2026-12-29T16:00:00Z',coverage_state:'planned',status:'upcoming'}]};
  if(sql.includes('FROM personnel_time_entries'))return{rows:[]};
  throw Error('Unerwartete SQL-Abfrage');
 }};
 const result=await driverSchedules(db,'a'.repeat(64),'2025-01');
 assert.equal(result.shifts.length,1);assert.equal(result.personnelLinked,true);
 assert.equal(result.attendance.totals[0].employeeId,employeeId);
 assert.equal(calls.length,4);
 const binding=calls[1],schedule=calls[2],attendance=calls[3];
 assert.match(binding.sql,/lower\(d\.email\)=lower\(u\.email\)/);
 assert.match(binding.sql,/d\.restaurant_id=r\.id/);
 assert.match(binding.sql,/r\.company_id=u\.company_id/);
 assert.match(binding.sql,/e\.active=true/);
 assert.match(binding.sql,/d\.active=true/);
 assert.deepEqual(binding.args,[restaurant,driverId,'fahrer@example.test']);
 assert.match(schedule.sql,/s\.restaurant_id=\$1 AND s\.employee_id=\$2/);
 assert.deepEqual(schedule.args,[restaurant,employeeId]);
 assert.match(attendance.sql,/restaurant_id=\$1 AND employee_id=\$2/);
 assert.deepEqual(attendance.args.slice(0,2),[restaurant,employeeId]);
});

test('Fahrer-Dienstplan gibt ohne eindeutiges Mitarbeiterprofil einen echten Leerzustand zurück',async()=>{
 for(const people of [[],[{id:'e1'},{id:'e2'}]]){
  const calls=[];
  const db={query:async(sql)=>{
   calls.push(sql);
   if(sql.includes('FROM driver_sessions'))return{rows:[{id:'d',restaurant_id:'r',email:'fahrer@example.test'}]};
   return{rows:people};
  }};
  const result=await driverSchedules(db,'a'.repeat(64),'2025-01');
  assert.deepEqual(result,{shifts:[],attendance:null,personnelLinked:false,month:'2025-01'});
  assert.equal(calls.length,2,'no schedule or personnel data read on missing or ambiguous binding');
 }
});
