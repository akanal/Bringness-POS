# Shop reference update — 2026-11-30

Owner explicitly requested the basket, categories and dishes from their existing https://bringness.com/restaurant/28. Landing/address page and category/shop-results page are locked: no design/content/navigation changes without a new explicit request.

Scope: selected-shop CSS and rendering only; index change is script cache version. Cart uses white sidebar, delivery/pickup links preserving selected shop and postcode, black bag empty state, orange controls and +/- line quantities. Four category tabs show their corresponding articles; search covers all categories. Existing favorite storage remains.

Copied public source catalog: Pizza DE LUX, 47 articles, 4 categories (12 drinks, 13 pasta, 17 pizzas, 5 salads); names, descriptions and integer-cent prices preserved. Two pizza prices are 0.10 EUR on the source; do not invent corrections. Images remain on owner's existing bringness.com host.

Catalog copy is only loaded for restaurant 13234f54-1411-423a-9deb-f34b644d6981 on sandbox-bestellen.bringness.de when server explicitly returns basketPreview:true. It is labeled as Pizza DE LUX preview and forces basketPreview:true, testOrders:false, onlinePickup:false and mollieTestCheckout:false. Imported IDs never enter the order API. It is not a database catalog migration or real merchant/order activation. Other restaurants keep their real server menus. Missing opening data remains unknown; only explicit closed state disables ordering.

Verification: node syntax check; jsdom regressions for empty cart, saved quantities/current prices, favorite toggle, search, explicit closed-state ordering lock and non-shop layout isolation. Catalog test checks 47 unique articles/images, all four categories, category switching, cross-category search, source price fidelity, +/- totals and no order POSTs. Original source sample image returns HTTP200. Live publication and browser verification follow the existing Netcup sandbox procedure with backup; no real orders/payments.
