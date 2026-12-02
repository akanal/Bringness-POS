# PayPal for Bringness monthly subscriptions

Owner scope clarified 2 December 2026: retain the existing Mollie billing route (owner reports successful debit and module activation), add PayPal as a second option for Bringness POS and module subscriptions paid to Bringness's own business account. Google Pay deferred. Restaurant marketplace payments are a separate scope. PR419 is an earlier provider-display draft and does not implement this requirement; do not merge it as a billing solution.

## Implemented preparation

`server/billing-paypal-provider.mjs`: explicit sandbox/live configuration with no fallback; OAuth application authentication; full monthly plan/gross-price comparison; stored checkout binding through custom_id and stable PayPal-Request-Id; trusted return/approval hosts; subscription read; provider-side webhook signature verification. No entitlement activation from browser return or subscription ACTIVE status. No merchant partner integration required for Bringness-owned subscriptions.

Seven isolated synthetic tests passed with `node --test server/billing-paypal-provider.test.mjs`. No real PayPal request or payment occurred. The adapter is deliberately not imported by the application yet; no live changes or Mollie modifications.

## Required before a testable release

1. Establish protected PayPal REST app configuration and registered webhook in the existing authorized host configuration path. Names: BILLING_PAYPAL_MODE, BILLING_PAYPAL_CLIENT_ID, BILLING_PAYPAL_CLIENT_SECRET, BILLING_PAYPAL_WEBHOOK_ID. Never request values in chat or expose them in logs. Presence/current access has not been verified. Reuse an existing app if available.
2. Implement durable company/plan/quote/checkout/subscription binding, reuse existing module-approval and checkout guards, and prevent second provider purchases against an unresolved Mollie checkout. Persist request before calling PayPal; reconcile lost responses without blindly issuing new subscriptions.
3. Create and persist PayPal product/plan mappings by exact approved gross quote (including special company billing terms); verify these against server facts. Do not copy frontend prices or silently migrate active Mollie subscriptions.
4. Add authenticated API and selector in the actual Lizenz & Abo purchase flow. No change to public Shop layout. Return/cancel navigation never books payment.
5. Verify webhook signatures then fetch subscription-bound transactions directly from PayPal. Bind amount/currency/checkout/subscription and unique payment ID; atomic invoice/entitlement/module/mail update exactly once. Sandbox payments must never grant live entitlements. Handle cancellations, failed payments, refunds and paid-period preservation.
6. Complete cancellation path and provider-neutral invoice text; current legacy invoice explicitly names Mollie. Add database concurrency/replay/foreign-account/timeout tests and native browser acceptance, then required CI, authorized deployment with backup and exact live verification.
7. Complete real sandbox business/buyer acceptance, then separately approved live payment test. Do not promise test readiness from these seven synthetic tests.

No deadline or completed production PayPal integration is established by this preparation.
