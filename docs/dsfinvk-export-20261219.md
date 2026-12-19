# DSFinV-K export preparation in POS settings

The existing cash-count JSON/CSV is not an official fiscal closing. This change adds a separate card under Settings → Payment & Accounting → Steuerberater & Finanzamt – DSFinV-K. Choose closing dates (Europe/Berlin), check the source and download a ZIP only when the complete fiscal snapshots pass validation. There is no submission, ELSTER registration, tax-office connection, provider contract or E-invoice implementation.

## Implemented

- Local deterministic ZIP writer, 20 official CSV tables plus unchanged BZSt index.xml and DTD. UTF-8, semicolons, CRLF and decimal commas; embedded quotes/newlines are retained. Column names, numeric precision and string lengths come from the BZSt 2.4 archive. Exact decimal arithmetic, no floating-point amount summation.
- Required data, identity/range, foreign keys, duplicate keys, tax/signature references and total reconciliation checks; documented TSE outages may be represented without invented signatures. This structural validation is not cryptographic signature verification or tax-authority certification.
- Read-only `/api/v1/accountant/dsfinvk/status` and `/export`, reusing the existing owner/admin or scoped accountant authorization and in-transaction session/grant checks. Other companies, expired/revoked grants, changed periods, invalid dates and duplicate parameters are rejected. No public archive URL, browser credential persistence or bulk mutation.
- Source coverage is checked against actual receipts; incompatible recorded sale totals block the archive. Every download checks the data again. UI rejects late responses after restaurant/date/session changes and is present only in protected Settings.
- Existing public fiscal capability stays false. No sales, payments, receipts or legacy cash reports are rewritten.

## Explicit remaining implementation boundary

The production cash-closing path does **not yet produce** a complete fiscal `report.dsfinvk` snapshot. This package implements the format engine, strict consumer contract and protected UI/routes; it is **not the finished production DSFinV-K pipeline**. The download therefore remains blocked for existing ordinary cash reports. Connecting the actual fiscal closing producer (including a permanent real Z number, register identity, all business cases/movements, exact original receipt data and TSE references) is still required. This is additional integration work, not merely entering a TSE key. Do not mark the product as providing complete official exports based on the synthetic fixture.

The producer must write a bound snapshot on the server, not accept table uploads or user claims:

```
report.dsfinvk = {
  version: '2.4', restaurantId, cashSessionId,
  closedAt: '<exact ISO timestamp of the stored closing>',
  tables: { '<official filename.csv>': [ /* exact official-column string records */ ] }
}
```

All 20 tables must be present, including empty optional tables. `BON_ID` is the permanent receipt UUID; `BON_NR` must preserve the real numeric receipt sequence. Neither source identifiers, original signatures nor historical master data may be guessed or reconstructed from current settings. The existing online and offline fiscal writer must eventually produce these snapshots transactionally; missing historical source data must remain explicit. A cash-session report is not promoted by changing a status flag. No writer has been enabled in this package.

## Verification

Local: 27 focused generator/access tests, independent Python zipfile/CSV/XML inspection and CRC checking, existing accountant UI and new Settings UI regression passed. The full final local unit suite passed 888 tests without failures or skips. Real PostgreSQL scope/source/download/revocation test and Settings UI are wired into the existing POS/AI workflow. Release/deployment status must be recorded only after the actual workflow results.

## Verified publication — 2026-12-19, Europe/Berlin

PR #546 merged as bd0b1040c2b690faecfe785fb13f108368c12155 after all five applicable checks succeeded on 0b274e07775503c10a4c09d8c4587d440274d548: POS release 50542078850, unit 50542078858, navigation 50542078869, isolated stack 50542078889 and POS/AI 50542078852. The latter includes the new real PostgreSQL and settings UI tests.

Netcup operations 50542527231 / job 155953353155 succeeded, including the authenticated server step: exact POS revision bd0b1040c2b690faecfe785fb13f108368c12155 deployed at 21:36:58 UTC (22:36:58 Europe/Berlin). Previous container and database backup were retained.

Live HTTP checks: /pos/dsfinvk.js?v=20261219 returned 200 and matched the tested source byte for byte (SHA-256 910b4558c4257b0e46bc65b59be301700066e3320c77ba42af9bd69f86fc61e1); /pos/ returned 200 and includes this script; the protected DSFinV-K status route rejected an unauthenticated request with 401. The HTML has runtime differences and was not claimed byte-identical. No authenticated customer-side live fiscal export or production fixture was performed.

The settings/export preparation is published. The missing fiscal closing producer and full production acceptance described above remain open; the owner explicitly deferred that completion until the TSE phase. Do not equate this successful deployment with a complete working official export for existing sales.
