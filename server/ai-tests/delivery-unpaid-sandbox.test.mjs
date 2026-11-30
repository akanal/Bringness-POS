import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createDeliveryPortal,migrateDeliveryPortal} from '../delivery-portal.js';

test('unpaid sandbox order persists once, returns status, and creates no payment',async()=>{
  const database = new PGlite();
  try {
    const query=database.query.bind(database);
    const db={query,connect:async()=>({query,release(){}})};
    await database.exec(`
      CREATE TABLE restaurants(id uuid PRIMARY KEY);
      CREATE TABLE categories(id uuid,restaurant_id uuid,active boolean,sort_order int);
      CREATE TABLE products(id uuid,restaurant_id uuid,category_id uuid,name text,price_cents int,tax_rate int,active boolean);
      CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,source text,status text,total_cents int);
      CREATE TABLE order_items(order_id uuid,product_id uuid,product_name_snapshot text,unit_price_cents int,tax_rate_snapshot int,quantity int);
      CREATE TABLE payments(order_id uuid,amount_cents int);
    `);
    await migrateDeliveryPortal(db,{testOrders:true});
    const restaurantId=randomUUID(),productId=randomUUID(),requestId=randomUUID();
    await query('INSERT INTO restaurants VALUES ($1)',[restaurantId]);
    await query("INSERT INTO products VALUES ($1,$2,NULL,'Testartikel',100,19,true)",[productId,restaurantId]);
    await query('INSERT INTO pos_delivery_locations VALUES ($1,$2)',[restaurantId,JSON.stringify({pickup:true,postcode:'10551',productIds:[productId]})]);
    const host='sandbox-bestellen.example.test';
    const handler=createDeliveryPortal(db,{testOrders:true,sandbox:{origin:'https://'+host,restaurantId}});
    async function submit(total=100){
      const req=Readable.from([Buffer.from(JSON.stringify({restaurantId,requestId,postcode:'10551',mode:'pickup',items:[{id:productId,qty:1}],expectedTotalCents:total}))]);
      Object.assign(req,{method:'POST',url:'/api/v1/delivery-portal/test-order',headers:{host}});
      let code,body;
      await handler(req,{writeHead(value){code=value;},end(value){body=JSON.parse(value);}});
      return {code,body};
    }
    const first=await submit();assert.equal(first.code,201);
    const replay=await submit();assert.equal(replay.code,200);assert.deepEqual(replay.body,first.body);
    assert.equal((await submit(200)).code,409);
    assert.equal((await query('SELECT * FROM orders')).rows.length,1);
    assert.equal((await query('SELECT source,status FROM orders')).rows[0].source,'web_test_pickup');
    assert.deepEqual((await query('SELECT * FROM payments')).rows,[]);
    let body;
    await handler({method:'GET',url:'/api/v1/delivery-portal/test-status',headers:{host,authorization:'Bearer '+requestId}},
      {writeHead(code){assert.equal(code,200);},end(value){body=JSON.parse(value);}});
    assert.deepEqual(body,{status:'open',mode:'pickup'});
  } finally {await database.close();}
});
