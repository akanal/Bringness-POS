import test from "node:test";
import assert from "node:assert/strict";
import {paymentErrorInfo,ONLINE_PAYMENT_NOT_SETUP} from "./payment-error-codes.js";
test("fehlende Einrichtung BRG-PAY-01",()=>{assert.equal(ONLINE_PAYMENT_NOT_SETUP.errorCode,"BRG-PAY-01");assert.match(ONLINE_PAYMENT_NOT_SETUP.errorMessage,/noch nicht eingerichtet/);assert.equal(paymentErrorInfo("LIVE_MERCHANT_CONNECTION_REQUIRED").errorCode,"BRG-PAY-01");});
test("Betrag Status unbekannt",()=>{assert.equal(paymentErrorInfo("EXPECTED_TOTAL_MISMATCH").errorCode,"BRG-PAY-04");assert.equal(paymentErrorInfo("PAYMENT_EXPIRED").errorCode,"BRG-PAY-08");assert.equal(paymentErrorInfo("PAYMENT_CANCELED").errorCode,"BRG-PAY-09");assert.equal(paymentErrorInfo("X").errorCode,"BRG-PAY-99");assert.equal(paymentErrorInfo().errorCode,"BRG-PAY-99");});
