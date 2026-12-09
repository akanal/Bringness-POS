import assert from 'node:assert/strict';
import test from 'node:test';
import {deliveryRefundLimit} from './delivery-refund-limit.js';

const eur = value => ({currency: 'EUR', value});
const attempt = {
  id: 'checkout', payment_id: 'tr_original', profile_id: 'pfl_merchant',
  payment_mode: 'live', total_cents: 1600
};
const payment = {
  id: 'tr_original', profileId: 'pfl_merchant', mode: 'live', status: 'paid',
  metadata: {bringnessDeliveryCheckout: attempt.id}, amount: eur('16.00'),
  amountRemaining: eur('16.00')
};

test('refund limit never exceeds verified payment less previous refunds or provider availability', () => {
  assert.equal(deliveryRefundLimit(payment, attempt), 1600);
  assert.equal(deliveryRefundLimit({...payment, amountRemaining: eur('99.00'), amountRefunded: eur('5.50')}, attempt), 1050);
  assert.equal(deliveryRefundLimit({...payment, amountRemaining: eur('2.25')}, attempt), 225);
  assert.equal(deliveryRefundLimit({...payment, amountRefunded: eur('16.00')}, attempt), 0);
});

test('unpaid, charged back and unverified payments cannot be refunded', () => {
  assert.equal(deliveryRefundLimit({...payment, status: 'open'}, attempt), 0);
  assert.equal(deliveryRefundLimit({...payment, amountChargedBack: eur('1.00')}, attempt), 0);
  assert.equal(deliveryRefundLimit({...payment, amountRemaining: undefined}, attempt), 0);
  for (const mismatch of [{id: 'tr_other'}, {profileId: 'pfl_other'}, {mode: 'test'},
    {metadata: {}}, {amount: eur('16.01')}, {amountRemaining: {currency: 'USD', value: '16.00'}}]) {
    assert.throws(() => deliveryRefundLimit({...payment, ...mismatch}, attempt));
  }
});
