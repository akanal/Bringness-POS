import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {Readable} from 'node:stream';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createDeliveryCheckout} from '../delivery-checkout.js';
import {migrateDeliveryCheckout} from '../delivery-checkout.js';

test('current storefront books one paid delivery with a deposit',async()=>{
  const mode='delivery', paymentMode='live', live=true;
  const database = new PGlite();
  try {
    const query = database.query.bind(database);
    const db = {query,connect:async()=>({query,release(){}})};
    await database.exec(`
      CREATE TABLE companies(id uuid PRIMARY KEY,name text);
      CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
      CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
      CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
      CREATE TABLE company_billing_profiles(company_id uuid,company_name text,street text,postal_code text,city text,vat_id text);
      CREATE TABLE payments(order_id uuid,method text,amount_cents integer);
      CREATE TABLE receipts(order_id uuid UNIQUE,receipt_number text UNIQUE,fiscal_status text,merchant_snapshot jsonb);
      CREATE SEQUENCE receipt_number_seq;
      CREATE TABLE categories(id uuid,restaurant_id uuid,active boolean);
      CREATE TABLE products(id uuid,restaurant_id uuid,category_id uuid,name text,price_cents int,tax_rate int,active boolean,ai_stock_available boolean DEFAULT true);
      CREATE TABLE pos_deposit_rules(product_id uuid,amount_cents int,units int,label text,tax_rate int);
      CREATE TABLE pos_deposit_lines(order_id uuid,product_id uuid,label text,unit_cents int,tax_rate int,quantity int);
      CREATE TABLE delivery_mollie_connections(seller_company_id uuid,status text,merchant_id text,profile_id text);
      CREATE TABLE pos_delivery_catalog(restaurant_id uuid,settings jsonb);
      CREATE TABLE storefront_customer_sessions(token_hash text,email text,expires_at timestamptz);
      CREATE TABLE storefront_customer_orders(order_id uuid,email text);
      CREATE TABLE orders(table_id uuid,created_at timestamptz DEFAULT now(),qr_ready_at timestamptz,pickup_collected_at timestamptz,id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,source text,status text,total_cents int,closed_at timestamptz,pickup_number bigint,qr_service_mode text);
      CREATE TABLE dining_tables(id uuid,name text,area text);
      CREATE TABLE order_items(guest_note text,extras_snapshot jsonb,order_id uuid,product_id uuid,product_name_snapshot text,unit_price_cents int,tax_rate_snapshot int,quantity int);
    `);
    await migrateDeliveryCheckout(db);
    const restaurantId = randomUUID(), productId = randomUUID(), requestId = randomUUID();
    const company = randomUUID();
    await query("INSERT INTO companies VALUES ($1,'Firma')",[company]);
    await query("INSERT INTO restaurants VALUES ($1,$2,'Restaurant')",[restaurantId,company]);
    const sessionToken='a'.repeat(64);
    const cookie='__Host-bringness-customer='+sessionToken;
    const origin='https://preview.example';
    await query("INSERT INTO storefront_customer_sessions VALUES($1,'delivery@example.test',now()+interval '1 hour')",
      [createHash('sha256').update(sessionToken).digest('hex')]);
    await query("INSERT INTO delivery_mollie_connections VALUES($1,'verified','org_1','pfl_1')",[company]);
    await query('INSERT INTO pos_delivery_catalog VALUES ($1,$2)',[restaurantId,JSON.stringify({
      enabled:true,category:'essen',delivery:true,zones:['10551'],minimumCents:0,feeCents:100,items:{[productId]:'delivery'}
    })]);
    await query("INSERT INTO products(id,restaurant_id,name,price_cents,tax_rate,active) VALUES ($1,$2,'Fanta',299,19,true)",[productId,restaurantId]);
    if (live && mode==='delivery') await query("INSERT INTO pos_deposit_rules VALUES ($1,25,1,'Flasche',19)",[productId]);
    let payment;
    let creations = 0;
    const fetcher = async (url,options)=>{
      if (options.method==='POST') {
        creations++;
        const payload = JSON.parse(options.body);
        assert.equal(payload.testmode,!live);
        assert.equal(payload.applicationFee,undefined);
        assert.doesNotMatch(options.body,/Teststraße|Test Gast/);
        payment = {id:'tr_123',mode:paymentMode,profileId:payload.profileId,metadata:payload.metadata,
          amount:payload.amount,status:'open',_links:{checkout:{href:'https://www.mollie.com/checkout/test'}}};
      } else {
        assert.equal(new URL(url).searchParams.get('testmode'),live ? null : 'true');
      }
      return Response.json(payment);
    };
    const checkout = createDeliveryCheckout(db,{
      origin,mode:paymentMode,liveRestaurantId:restaurantId,liveDelivery:true,deliveryFeeTaxRate:19,idPattern:/^[a-f0-9-]{36}$/,postcodePattern:/^\d{5}$/,
      connections:{loadConnection:async()=>({status:'verified',merchantId:'org_1',profileId:'pfl_1',connectionId:'test'}),
        withAccessToken:async (_company,_connection,operation)=>operation('token')},fetcher
    });
    const delivery = mode==='delivery';
    const address = delivery ? {recipient:'Test Gast',street:'Teststraße 1',city:'Berlin',phone:'+49 30 123456'} : undefined;
    const total = 424;
    const input = {restaurantId,requestId,mode,postcode:'10551',items:[{id:productId,qty:1}],expectedTotalCents:total,address};
    const send = (code,data)=>({code,data});
    const start = ()=>{
      const req = Readable.from([Buffer.from(JSON.stringify(input))]);
      Object.assign(req,{method:'POST',headers:{'content-type':'application/json',origin,cookie}});
      return checkout(req,send,'start');
    };
    const check = ()=>checkout({method:'GET',headers:{authorization:'Bearer '+requestId,cookie}},send,'status');
    if (delivery) {
      delete input.address;
      assert.equal((await start()).code,400);
      input.address = {...address,phone:undefined};
      assert.equal((await start()).code,400);
      input.address = {...address,phone:'123abc'};
      assert.equal((await start()).code,400);
      input.address = address;
    }
    if (live) {
      input.restaurantId = randomUUID();
      assert.equal((await start()).code,404);
      input.restaurantId = restaurantId;
    }
    assert.equal((await start()).code,201);
    if (delivery) {
      input.address = {...address,street:'Teststraße 2'};
      assert.equal((await start()).code,409);
      input.address = address;
    }
    assert.equal((await start()).code,200);
    assert.equal(creations,1);
    assert.deepEqual((await check()).data,{status:'pending'});
    payment.status='paid';
    const paidAt = new Date().toISOString();
    payment.paidAt=paidAt;
    payment.amount.value=((total-1)/100).toFixed(2);
    assert.equal((await check()).code,503);
    assert.deepEqual((await query('SELECT id FROM orders')).rows,[]);
    payment.amount.value=(total/100).toFixed(2);
    payment.paidAt=new Date(Date.now()+120000).toISOString();
    assert.deepEqual((await check()).data,{status:'review'});
    assert.deepEqual((await query('SELECT id FROM orders')).rows,[]);
    payment.paidAt=paidAt;
    const webhook = Readable.from([Buffer.from('id=tr_123')]);
    Object.assign(webhook,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'}});
    assert.deepEqual(await checkout(webhook,send,'webhook'),{code:200,data:{received:true}});
    const accepted = await check();
    assert.equal(accepted.data.status,'paid');
    assert.deepEqual(await check(),accepted);
    const {rows:payments} = await query('SELECT method,amount_cents FROM payments');
    assert.deepEqual(payments,live ? [{method:'mollie_delivery',amount_cents:total}] : []);
    const {rows:receipts} = await query('SELECT fiscal_status FROM receipts');
    assert.deepEqual(receipts,live ? [{fiscal_status:'pending'}] : []);
    const {rows:items} = await query('SELECT product_name_snapshot,unit_price_cents,product_id FROM order_items ORDER BY unit_price_cents');
    assert.deepEqual(items.map(item=>item.unit_price_cents),[25,100,299]);
    assert.equal(items.at(-1).product_id,live ? productId : null);
    assert.deepEqual((await query('SELECT source,total_cents,delivery_test_address FROM orders')).rows,[
      {source:(live ? 'web_' : 'web_test_')+mode,total_cents:total,delivery_test_address:delivery ? {...address,postcode:'10551',phone:'+4930123456'} : null}
    ]);
    const server = await readFile(new URL('../index.js',import.meta.url),'utf8');
    const orderListSql = server.match(/if\(p==="\/api\/v1\/orders\/list"&&req.method==="GET"\).*?pool.query\(`([\s\S]*?)`,\[rid,x.company_id\]/)[1];
    const {rows:[ticket]} = await query(orderListSql,[restaurantId,company]);
    assert.deepEqual(ticket.delivery_address,{street:'Teststraße 1',postcode:'10551',city:'Berlin',phone:'+4930123456'});
    assert.equal(ticket.delivery_paid,true);
    assert.equal(ticket.status,'open');
    assert.deepEqual((await query(orderListSql,[restaurantId,randomUUID()])).rows,[]);

    const ui = await readFile(new URL('../../apps/web/public/pos/app.js',import.meta.url),'utf8');
    const detailsSource = ui.slice(ui.indexOf('function externalDeliveryDetails('),ui.indexOf('async function renderOrderBoard('));
    const details = runInNewContext(detailsSource+'\nexternalDeliveryDetails',{esc:value=>value.replaceAll('<','&lt;')});
    assert.match(details(ticket),/Extern · Lieferung · bezahlt/);
    assert.match(details(ticket),/Lieferadresse: Teststraße 1, 10551 Berlin/);
    assert.match(details(ticket),/Telefon für die Lieferung: <a href="tel:\+4930123456">\+4930123456<\/a>/);
    assert.match(details({...ticket,delivery_address:{...ticket.delivery_address,phone:null}}),/Telefon für die Lieferung: fehlt/);
    assert.match(details({...ticket,delivery_paid:false}),/unbezahlt/);
    assert.match(details({...ticket,delivery_address:{...ticket.delivery_address,street:'<svg>'}}),/&lt;svg>/);
    assert.equal(details({...ticket,source:'shop_pickup_test'}),'');
    assert.equal((await query('SELECT count(*)::int AS count FROM pos_deposit_lines')).rows[0].count,1);
    assert.equal((await query('SELECT count(*)::int AS count FROM storefront_customer_orders')).rows[0].count,1);
  } finally { await database.close(); }
});
