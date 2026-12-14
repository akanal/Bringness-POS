// Called only after the gift HTTP handler has verified the selected restaurant.
export async function readGiftStats(db,restaurant,company){
 const row=(await db.query(`WITH offers AS (
 SELECT COALESCE(sum(quantity),0)::bigint planned,
 COALESCE(sum(quantity) FILTER(WHERE state='approved'),0)::bigint approved FROM restaurant_gift_offers WHERE restaurant_id=$1 AND company_id=$2
 ), sales AS (
 SELECT count(*) FILTER(WHERE s.state='issued')::bigint sold,
 count(*) FILTER(WHERE s.state='reserved')::bigint reserved,
 count(*) FILTER(WHERE s.state='cancelled')::bigint cancelled,
 count(*) FILTER(WHERE s.state='issued' AND v.remaining_cents=0)::bigint redeemed,
 count(*) FILTER(WHERE s.state='issued' AND v.remaining_cents>0 AND v.remaining_cents<s.face_value_cents)::bigint partial,
 count(*) FILTER(WHERE s.state='issued' AND NOT v.usable)::bigint blocked,
 COALESCE(sum(s.face_value_cents) FILTER(WHERE s.state='issued'),0)::bigint sales_value,
 COALESCE(sum(s.commission_cents) FILTER(WHERE s.state='issued'),0)::bigint commission,
 COALESCE(sum(v.remaining_cents) FILTER(WHERE s.state='issued'),0)::bigint balance
 FROM restaurant_gift_sales s LEFT JOIN restaurant_gift_vouchers v ON v.sale_id=s.id WHERE s.restaurant_id=$1 AND s.company_id=$2
 ) SELECT * FROM offers CROSS JOIN sales`,[restaurant,company])).rows[0];
 return Object.fromEntries([...Object.entries(row).map(([k,v])=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('INVALID_GIFT_STATS');return [k,n]}),['paymentMode','test']]);
}
