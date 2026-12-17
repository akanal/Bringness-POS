export async function migrateIssues(db){
 await db.query(`CREATE TABLE IF NOT EXISTS delivery_issues(
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL, reason text NOT NULL,note text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
}
// Only expose a category on subsequent orders. Free text belongs to the original delivery.
export const issueFields=`
 (SELECT json_build_object('reason',x.reason,'note',x.note) FROM delivery_issues x WHERE x.order_id=o.id) AS issue,
 (SELECT x.reason FROM delivery_issues x JOIN delivery_checkout_intents prev ON prev.pos_order_id=x.order_id
  WHERE prev.restaurant_id=i.restaurant_id AND prev.company_id=i.company_id
  AND prev.customer_email=i.customer_email AND prev.id<>i.id AND i.quote->>'mode'='delivery'
  AND x.reported_at<i.created_at AND x.reported_at>now()-interval '90 days'
  ORDER BY x.reported_at DESC LIMIT 1) AS previous_issue`;
