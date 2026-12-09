import {receiptLines} from './receipt-lines.js';

export async function recordDeliveryRefundReceipt(db, {requestId, orderId, restaurantId, companyId}) {
  const client = await db.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    const {rows: [original]} = await client.query(`SELECT q.provider_refund_id, q.amount_cents,
      q.credit_receipt_id, o.total_cents, rc.id AS original_id, rc.receipt_number,
      rc.merchant_snapshot, rc.sale_adjustment, credit.receipt_number AS credit_number
      FROM pos_delivery_refund_requests q
      JOIN orders o ON o.id=q.order_id JOIN restaurants r ON r.id=o.restaurant_id
      JOIN receipts rc ON rc.order_id=o.id
      LEFT JOIN receipts credit ON credit.id=q.credit_receipt_id
      WHERE q.id=$1 AND o.id=$2 AND r.id=$3 AND r.company_id=$4
        AND q.provider_status='refunded' AND q.provider_refund_id IS NOT NULL
        AND o.source IN ('web_delivery','web_pickup')
      FOR UPDATE OF q,o,rc`, [requestId, orderId, restaurantId, companyId]);
    if (!original) return null;
    if (original.credit_receipt_id) {
      return {receiptId: original.credit_receipt_id, receiptNumber: original.credit_number};
    }
    // A partial refund needs a separate allocation to the refunded items and their taxes.
    if (original.amount_cents !== original.total_cents) return null;
    const {rows: items} = await client.query(
      'SELECT * FROM order_items WHERE order_id=$1 ORDER BY id FOR SHARE', [orderId]);
    const lines = receiptLines(items, original.sale_adjustment);
    if (!lines.length || lines.some(line => line.mixedTax) ||
        lines.reduce((sum, line) => sum + line.grossCents, 0) !== original.amount_cents) return null;

    const {rows: [creditOrder]} = await client.query(`INSERT INTO orders
      (restaurant_id,status,source,total_cents,closed_at,reversal_of_receipt)
      VALUES ($1,'paid','pos_refund',$2,now(),$3) RETURNING id`,
    [restaurantId, -original.amount_cents, original.original_id]);
    for (const line of lines) {
      await client.query(`INSERT INTO order_items
        (order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity,fixed_net_cents)
        VALUES ($1,$2,$3,$4,1,$5)`,
      [creditOrder.id, 'Erstattung: '+line.product_name_snapshot, -line.grossCents, line.tax_rate_snapshot, -line.netCents]);
    }
    const {rows: [sequence]} = await client.query("SELECT nextval('receipt_number_seq') n");
    const receiptNumber = 'ST-'+new Date().getUTCFullYear()+'-'+String(sequence.n).padStart(6,'0');
    const {rows: [receipt]} = await client.query(`INSERT INTO receipts
      (order_id,receipt_number,fiscal_status,merchant_snapshot) VALUES ($1,$2,'pending',$3::jsonb) RETURNING id`,
    [creditOrder.id, receiptNumber, JSON.stringify({...original.merchant_snapshot, reversal: {
      originalNumber: original.receipt_number, method: 'mollie_delivery',
      amountCents: original.amount_cents, providerRefundId: original.provider_refund_id
    }})]);
    await client.query('UPDATE pos_delivery_refund_requests SET credit_receipt_id=$2 WHERE id=$1', [requestId, receipt.id]);
    await client.query('COMMIT');
    committed = true;
    return {receiptId: receipt.id, receiptNumber};
  } finally {
    try {
      if (!committed) await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
}
