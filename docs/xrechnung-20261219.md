# XRechnung for existing POS business invoices

Owner requested implementation after the separate DSFinV-K settings/export preparation was published. Implement XRechnung 3.0.2 UBL 2.1 using the currently effective 3.0 specification and the official KoSIT configuration 2026-08-31. This is independent of TSE activation. No new charge, paid provider, customer subscription modification or automatic mail submission.

## User flow

Settings → Payment & Accounting → E-Rechnungen – XRechnung: search an existing business invoice number, select it, enter the buyer's actual reference and missing electronic/contact addresses, confirm domestic B2B scope, and explicitly check/store. The existing business PDF dialog has the same entry. Download the archived XML and send it through the user's chosen channel; the existing PDF remains available. No automatic email, Peppol submission or incoming-invoice processing has been added. ZUGFeRD is not implemented; XRechnung is the chosen structured format.

## Supported scope and data

Positive, fully paid German POS business invoices with 7% and/or 19% VAT. Original receipt number/date, historical merchant snapshot, historical recipient, item and payment records are used. Missing old seller details are not reconstructed from today's profile. Only contact/electronic address supplements and explicit German seller-country confirmation are accepted; original names, addresses, identifiers and financial values cannot be overridden. Buyer reference is required, never guessed from the internal merchant number. If the seller has only a national tax number, the existing company UUID is also exported as its genuine stable seller identifier (BT-29), satisfying BR-CO-26 without inventing a VAT registration.

Net/tax/gross must match the existing displayed invoice. Original per-line rounding is retained; when its VAT-category total violates EN16931 rounding, issuance stops rather than changing the original amounts. Unknown tax treatment, zero/exempt/reverse-charge cases, other countries, unpaid invoices and credit notes remain unsupported. Fully paid documents include PrepaidAmount and zero PayableAmount. Non-cash fully paid records use unspecified payment instrument code 1 without fabricating card-account data; the note explicitly states no repeat payment is required. Source payments remain in the archive's original financial record; no payment is initiated.

## Validation and storage

Every first creation runs the actual KoSIT 1.6.3 validator and the official XRechnung 2026-08-31 rules locally before writing the immutable XML archive. No customer data leaves the server for validation. Official Maven/GitHub artifacts are pinned by SHA-256. The isolated image installs Java and the validator at build time. The existing production host builder remains unchanged: application startup can initialize its own private container cache with the pinned validator/configuration and a pinned Eclipse Temurin 17.0.21.1+2 portable JRE (Linux x64/arm64), then runs a synthetic official self-check. No host paths, protected settings, SSH permissions, API keys or supplier accounts are changed. Startup downloads contain no customer data; each actual invoice validation is entirely local. /health/einvoice reports only readiness and validator version. Validator processes are bounded to two, 256 MiB each and 15 seconds, with private temporary files removed afterward. A missing/unavailable validator does not issue a document.

The `pos_e_invoices` archive stores exact XML, digest, normalized invoice snapshot, source/request digests, validator result, actor and original receipt reference. The database refuses UPDATE/DELETE. Creation is serialized per receipt; identical requests replay the stored result, changed requests cannot overwrite it. Existing source receipt/payment/order rows are read-locked while validating; the session is rechecked after validation. The XML download rechecks active user/role/company and stored digest, with no public capability URL. Normal full-database backups include this new table. No original financial records are modified or renumbered.

## Verification

Local core tests, independent XML parse, eight positive official KoSIT fixtures (cash/card/mixed/7%/fraction/discount/tax-number-only/mixed-VAT) and a rejected missing-buyer-reference fixture passed. The full unit suite passed 900 tests. Settings UI creation/download and changed-business refusal passed. Existing preview-boundary and Netcup command tests passed. Real PostgreSQL archive/replay/race/scope/immutability/session checks and the official validator/UI suites are added to the existing POS/AI workflow; its actual results and deployment must be recorded before claiming live availability.

## Official sources

- https://xeinkauf.de/xrechnung/versionen-und-bundles/
- https://github.com/itplr-kosit/validator-configuration-xrechnung/blob/master/docs/usage.md
- Validator JAR SHA-256: 799e64befca97d4080e03608c80b85dd5a5ecc5f4ae4f35d1116ec2855b9a7c9
- Configuration archive SHA-256: 2530cd107c414511c5d0462ec10f886910395abfca820db82e83d70bf01221a8
