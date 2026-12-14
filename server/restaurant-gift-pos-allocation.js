import {createHash} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function migrateGiftPosAllocations(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_pos_allocations(
 company_id uuid NOT NULL REFERENCES companies(id),request_id uuid NOT NULL,
 order_id uuid NOT NULL REFERENCES orders(id),voucher_id uuid NOT NULL REFERENCES restaurant_gift_vouchers(id),
 actor_id uuid NOT NULL REFERENCES users(id),amount_cents integer NOT NULL CHECK(amount_cents>0),
 remaining_after integer NOT NULL CHECK(remaining_after>=0),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,request_id),FOREIGN KEY(voucher_id,request_id) REFERENCES restaurant_gift_redemptions(voucher_id,request_id))`);
}
// Caller owns the transaction and authenticated actor. This is only a shadow
// allocation: never updates orders, inserts fiscal payments or creates receipts.
export async function allocateGiftToTestOrder(db,sales,{isolated=false,actor,orderId,code,requestId,amountCents,today}){
 if(!isolated||actor?.active!==true||actor?.mayRedeem!==true)throw Error('NOT_REDEEMABLE');
 if(![orderId,requestId,actor.companyId,actor.restaurantId,actor.userId].every(x=>uuid.test(x||''))||typeof code!=='string'||code.length>128)throw Error('INVALID_ID');
 if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>2147483647)throw Error('INVALID_CENTS');
 orderId=orderId.toLowerCase();requestId=requestId.toLowerCase();
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[actor.companyId+':gift-order:'+requestId]);
 const order=(await db.query('SELECT o.id,o.total_cents,o.status FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.id=$1 AND r.id=$2 AND r.company_id=$3 FOR UPDATE OF o',[orderId,actor.restaurantId,actor.companyId])).rows[0];
 if(!order)throw Error('ORDER_UNAVAILABLE');
 const voucher=(await db.query('SELECT v.id FROM restaurant_gift_vouchers v JOIN restaurant_gift_sales s ON s.id=v.sale_id WHERE v.code_hash=$1 AND s.restaurant_id=$2 AND s.company_id=$3 FOR UPDATE OF v',[createHash('sha256').update(code).digest('hex'),actor.restaurantId,actor.companyId])).rows[0];
 if(!voucher)throw Error('VOUCHER_UNAVAILABLE');
 const existing=(await db.query('SELECT * FROM restaurant_gift_pos_allocations WHERE company_id=$1 AND request_id=$2',[actor.companyId,requestId])).rows[0];
 if(existing){if(existing.order_id!==orderId||existing.voucher_id!==voucher.id||existing.actor_id!==actor.userId||existing.amount_cents!==amountCents)throw Error('REQUEST_CONFLICT');return {redeemedCents:amountCents,remainingCents:existing.remaining_after,orderId,accountingMode:'test-allocation',paymentMode:'test'};}
 if(!['open','kitchen','served','ready'].includes(order.status)||!Number.isSafeInteger(order.total_cents))throw Error('ORDER_UNAVAILABLE');
 if((await db.query('SELECT 1 FROM payments WHERE order_id=$1 UNION ALL SELECT 1 FROM receipts WHERE order_id=$1 LIMIT 1',[orderId])).rows.length)throw Error('ORDER_PAYMENT_REVIEW');
 if((await db.query('SELECT 1 FROM restaurant_gift_redemptions WHERE voucher_id=$1 AND request_id=$2',[voucher.id,requestId])).rows.length)throw Error('REQUEST_CONFLICT');
 const allocated=Number((await db.query('SELECT COALESCE(sum(amount_cents),0) AS total FROM restaurant_gift_pos_allocations WHERE order_id=$1',[orderId])).rows[0].total);
 if(!Number.isSafeInteger(allocated)||amountCents>order.total_cents-allocated)throw Error('ORDER_BALANCE');
 const result=await sales.redeem({actor,code,requestId,amountCents,today});
 await db.query('INSERT INTO restaurant_gift_pos_allocations(company_id,request_id,order_id,voucher_id,actor_id,amount_cents,remaining_after) VALUES($1,$2,$3,$4,$5,$6,$7)',[actor.companyId,requestId,orderId,voucher.id,actor.userId,amountCents,result.remainingCents]);
 return {...result,orderId,accountingMode:'test-allocation'};
}

export async function listGiftTestOrders(db,{isolated=false,actor}){
 if(!isolated||actor?.active!==true||actor?.mayRedeem!==true)throw Error('NOT_REDEEMABLE');
 if(![actor.companyId,actor.restaurantId].every(x=>uuid.test(x||'')))throw Error('INVALID_ID');
 const rows=(await db.query(`SELECT o.id,o.total_cents,
 COALESCE(a.total,0)::int AS allocated_cents,
 (o.total_cents-COALESCE(a.total,0))::int AS available_cents
 FROM orders o JOIN restaurants r ON r.id=o.restaurant_id
 LEFT JOIN LATERAL (SELECT sum(amount_cents) AS total FROM restaurant_gift_pos_allocations WHERE order_id=o.id) a ON true
 WHERE r.company_id=$1 AND r.id=$2 AND o.status IN ('open','kitchen','served','ready')
 AND o.total_cents>COALESCE(a.total,0)
 AND NOT EXISTS(SELECT 1 FROM payments WHERE order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM receipts WHERE order_id=o.id)
 ORDER BY o.id LIMIT 100`,[actor.companyId,actor.restaurantId])).rows;
 return rows;
}
