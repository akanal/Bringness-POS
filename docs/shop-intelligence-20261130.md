# Bringness shop assistance — 2026-11-30

Owner requested intelligent functions and annotated product title, category bar, description translation, price, add control and an information icon for allergens/additives. Preserve the accepted basket/article design; never reimport Pizza DE LUX content. Landing and category-results pages remain locked.

Public delivery menu now selects existing product image_url, product_translations (only current 12 supported interface languages), and product_allergens/product_additives catalog names. Existing released-product/restaurant/postcode/mode/active-category/stock restrictions remain. No data writes, translation-provider calls, guessed labels or new merchant/payment activation.

Shop-only interface:
- Each product has a separate info button/dialog: description, ingredients, original structured allergens and additives, saved translated allergen notes. Empty lists are unknown, never allergen-free. Names from the German label catalogs are explicitly original data when another language is selected.
- Stored product descriptions/ingredients follow the selected language; fallback to stored German/original description is marked. No machine translations are created. Newly added assistance labels support German, English and Turkish, with German fallback for other interface languages; stored product translations work for all 12 supported languages. Product/category names stay as entered.
- Search combines normalized accent-insensitive words over product name, selected description, category and selected ingredients; categories show matching counts. Search reset, accessible result count, ascending/descending price sorting and original shop order.
- Cart displays article count, goods subtotal and delivery fee; minimum-order progress uses actual shop minimum. Existing total, persistence, closed state, pending-order and preview/payment restrictions remain.

Validation: node syntax checks; all four server/delivery-portal.test.js cases pass (including new public metadata/query-scope case). Local jsdom test passed info/focus close, missing allergen safety, saved EN/TR content and German fallback markers, accent/token search, reset, sort, category counts, cart delivery/quantity totals and minimum progress, no order POSTs and no assistant UI/CSS on pages 1/2. No catalog, real order/payment, customer or restaurant data created for tests.

Release target: existing Netcup delivery sandbox only. Back up current public files and server/delivery-portal.js; verify current server source before replacement, publish selected files and restart only the sandbox app for the API change. Verify live menu/health, dialog and cart; actual sandbox currently has only its existing test article with no stored label/translation data.

Live source comparison found a pre-existing sandbox merchant-route guard absent from the feature branch: only the assigned sandbox host/restaurant may reach the Mollie test profile, with testMode passed to the merchant handler. Preserved this exact existing guard in the updated delivery-portal.js before deployment; repeated all four route tests successfully. No replacement of the existing live merchant implementation.
