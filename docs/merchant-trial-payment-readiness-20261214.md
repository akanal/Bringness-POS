# 90-day merchant trial / merchant-owned payments — 2026-12-14

## Owner requirement
Three months of free Bringness service, with the normal business revenue going to the merchant. The trial is 90 days in this implementation, once per unlicensed tenant, granted by an authenticated platform administrator. No automatic paid subscription; existing incompatible QR modes remain mutually exclusive. Public delivery pages 1–5 are frozen.

## Implemented in draft PR 507
- POS admin selects customer and retail / restaurant table / counter / center profile, confirms, and sees expiry. The backend uses company-bound database locks and a durable unique trial record.
- Existing paid/manual features, unresolved billing, and open POS license drafts are not displaced. Both license checkout routes reject an active trial; order/customer payment revenue is NOT a Bringness license charge.
- Separate admin payment readiness identifies existing merchant connection status, locations and existing Save & Taste configured mode, without exposing OAuth secrets or doing a payment.
- The merchant's own authorized connection can read Mollie live card availability and organization onboarding readiness. New delivery OAuth connections request onboarding.read with merchant consent; old connections without it report unknown. A separately verified provider account and profile are required; no platform key fallback.
- New isolated live adapter requires a trusted server approval and durable creation claim, merchant OAuth, matched merchant and profile, provider-confirmed ability to receive payments, exact EUR amount and live proof. No application fee, routing, subscription, test-to-live substitution or payout claim. It is deliberately NOT mounted or reachable.

## Remaining release gates
Existing regular marketplace checkout DB and fulfillment are test-only. Existing generic delivery catalog test-order is not a live checkout. Existing POS card settlement requires server-verified terminal confirmation. Save & Taste has a narrow existing configured live restaurant allowlist; this work does not extend it automatically.
Before enabling ordinary merchant online payments: implement durable live order/intent reservation, provider-id storage, uncertain-response recovery, signed/verified webhook handling using provider fetch, merchant-bound fulfillment and receipt/refund reconciliation; test in an isolated environment; obtain merchant onboarding and existing platform/provider production acceptance. Confirm no real transaction until explicitly approved. A provider capability is not evidence of bank settlement or completion.
No real customer was granted a trial and no payment triggered in this development block.

## Sources
https://docs.mollie.com/docs/connect-process-payments
https://docs.mollie.com/docs/connect-go-live
https://docs.mollie.com/reference/get-onboarding-status

## Verification
Local synthetic SQL/API and UI tests; mocked merchant live adapter tests. CI and production release are separate and must be verified before deployment. No direct console access is required to build this branch; SSH status/all has succeeded, but no production update has been triggered.
