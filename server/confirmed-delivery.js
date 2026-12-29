// The checkout worker alone verifies provider payment and creates the matching order.
// Test orders stay non-fiscal; fulfillment never writes payment or receipt records.
export const confirmedPayment=(order='o',intent='i')=>`(${intent}.state='paid' AND ((${order}.source='shop_delivery_live' AND ${order}.status='paid' AND coalesce(${intent}.quote->>'paymentMode','live')='live') OR (${order}.source='shop_pickup_test' AND ${order}.status='test_paid' AND ${intent}.quote->>'paymentMode'='test')))`;
export const confirmedDelivery=`EXISTS (SELECT 1 FROM delivery_checkout_intents i JOIN restaurants r ON r.id=i.restaurant_id AND r.company_id=i.company_id WHERE i.pos_order_id=o.id AND i.restaurant_id=o.restaurant_id AND i.quote->>'mode'='delivery' AND ${confirmedPayment()})`;
