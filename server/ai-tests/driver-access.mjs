import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {migrateDriverAccess,inviteDriver,activateDriver,authenticateDriver,driverSession,revokeDriver} from '../driver-access.js';
import {migrateDriverDispatch,dispatchOverview,assignDriver,myDriverOrders,advanceDriverOrder} from '../driver-dispatch.js';
const db=new PGlite(),hash=x=>createHash('sha256').update(x).digest('hex');
try{
 await db.exec("CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid); CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean); CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz); CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,source text,qr_service_mode text,status text,pickup_number bigint,created_at timestamptz DEFAULT now())");
 const migrations={query:sql=>db.exec(sql)};await migrateTransactionalMail(migrations);await migrateDriverAccess(migrations);await migrateDriverAccess(migrations);await migrateDriverDispatch(migrations);
 const [company,owner,restaurant,other]=Array.from({length:4},randomUUID),ownerToken='a'.repeat(64);
 await db.query('INSERT INTO restaurants VALUES($1,$2),($3,$3)',[restaurant,company,other]);
 await db.query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[owner,company]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[owner,hash(ownerToken)]);
 const input={ownerToken,restaurantId:restaurant,email:'driver@example.test',name:'Driver Test'};
 await assert.rejects(inviteDriver(db,{...input,restaurantId:other}),{status:403});
 const invitation=await db.transaction(tx=>inviteDriver(tx,input));
 assert.equal(invitation.mailStatus,'queued');
 const mail=(await db.query('SELECT recipient,status,payload FROM transactional_mail')).rows[0];assert.equal(mail.recipient,input.email);assert.equal(mail.status,'pending');assert(!mail.payload.includes('#activate='));
 await assert.rejects(db.transaction(tx=>inviteDriver(tx,input)),{status:409});
 const token='b'.repeat(64);await db.query('UPDATE driver_accounts SET invitation_hash=$1 WHERE id=$2',[hash(token),invitation.id]);
 const password='Synthetic-only-password-42';
 assert.equal((await activateDriver(db,{token,password})).restaurantId,restaurant);
 await assert.rejects(activateDriver(db,{token,password}),{status:400});
 await assert.rejects(authenticateDriver(db,{restaurantId:other,email:input.email,password}),{status:401});
 const session=await authenticateDriver(db,{restaurantId:restaurant,email:input.email,password});
 assert.equal((await driverSession(db,session.token)).id,invitation.id);
 const [order,pickup,foreign]=Array.from({length:3},randomUUID);
 await db.query("INSERT INTO orders(id,restaurant_id,source,qr_service_mode,status,pickup_number) VALUES($1,$4,'shop_pickup_test','restaurant','open',1),($2,$4,'shop_pickup_test','pickup','open',2),($3,$5,'shop_pickup_test','restaurant','open',3)",[order,pickup,foreign,restaurant,other]);
 const ownerScope={ownerToken,restaurantId:restaurant};
 assert.equal((await db.transaction(tx=>dispatchOverview(tx,ownerScope))).orders.length,1);
 assert.deepEqual((await db.transaction(tx=>myDriverOrders(tx,session.token))).orders,[]);
 for(const orderId of [pickup,foreign])await assert.rejects(db.transaction(tx=>assignDriver(tx,{...ownerScope,orderId,driverId:invitation.id})),{status:404});
 const assigned=await db.transaction(tx=>assignDriver(tx,{...ownerScope,orderId:order,driverId:invitation.id}));
 assert.equal(assigned.state,'assigned');
 assert.equal((await db.transaction(tx=>myDriverOrders(tx,session.token))).orders.length,1);
 await assert.rejects(db.transaction(tx=>advanceDriverOrder(tx,{sessionToken:session.token,orderId:order,state:'delivered',revision:1})),{status:409});
 for(const [revision,state] of [[1,'accepted'],[2,'dispatched'],[3,'delivered']]){
 const args={sessionToken:session.token,orderId:order,state,revision};
 const result=await db.transaction(tx=>advanceDriverOrder(tx,args));assert.equal(result.state,state);
 assert.deepEqual(await db.transaction(tx=>advanceDriverOrder(tx,args)),result);
 }
 assert.equal((await db.query('SELECT status FROM orders WHERE id=$1',[order])).rows[0].status,'open');
 await db.transaction(tx=>revokeDriver(tx,{ownerToken,driverId:invitation.id}));
 assert.equal(await driverSession(db,session.token),null);
 assert.equal((await db.query('SELECT status FROM transactional_mail')).rows[0].status,'failed');
 console.log('Driver access: invitation queue, isolated tenant, one-time activation, personal login, session revocation and scoped dispatch lifecycle passed. No mail sent.');
}finally{await db.close()}
