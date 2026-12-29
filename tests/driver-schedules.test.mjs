import test from 'node:test';
import assert from 'node:assert/strict';
import {driverSchedules} from '../server/driver-views.js';

test('Fahrer-Dienstplan liest nur Schichten des eingeloggten Fahrers in seinem Betrieb',async()=>{
 const restaurant='12345678-1234-1234-1234-123456789abc';
 const driverId='22345678-1234-1234-1234-123456789abc';
 const calls=[];
 const db={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM driver_sessions'))return{rows:[{id:driverId,restaurant_id:restaurant,display_name:'Fahrer',email:'fahrer@example.test'}]};
  return{rows:[{id:'shift-1',starts_at:'2026-12-29T08:00:00Z',ends_at:'2026-12-29T16:00:00Z',coverage_state:'planned',status:'upcoming'}]};
 }};
 const result=await driverSchedules(db,'a'.repeat(64));
 assert.equal(result.shifts.length,1);
 assert.equal(calls.length,2);
 const schedule=calls[1];
 assert.match(schedule.sql,/lower\(d\.email\)=lower\(u\.email\)/);
 assert.match(schedule.sql,/d\.restaurant_id=s\.restaurant_id/);
 assert.match(schedule.sql,/e\.active=true/);
 assert.deepEqual(schedule.args,[restaurant,driverId,'fahrer@example.test']);
});

test('Fahrer-Dienstplan gibt einen echten Leerzustand zurück',async()=>{
 const db={query:async(sql)=>{
  if(sql.includes('FROM driver_sessions'))return{rows:[{id:'d',restaurant_id:'r',email:'fahrer@example.test'}]};
  return{rows:[]};
 }};
 const result=await driverSchedules(db,'a'.repeat(64));
 assert.deepEqual(result,{shifts:[]});
});
