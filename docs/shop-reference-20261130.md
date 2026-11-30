# Bringness shop correction — 2026-11-30

Latest owner clarification supersedes the prior catalog import: retain basket layout, category design and article-card design, adapted to Bringness; remove all copied Pizza DE LUX names, dishes, descriptions, prices and images. Only display the selected shop's actual API menu and profile. Landing/address page and results/category page stay locked without new explicit owner authorization.

Removed the isolated static source-catalog adapter and JSON. Existing session baskets restore only IDs found in the current real menu, so imported entries cannot be reused. Existing preview, checkout, payment and explicit closed-state restrictions remain. No merchant/order/payment activation.

Retained: sidebar basket with bag empty state, delivery/pickup links preserving shop and postcode, plus/minus quantities; category tabs and cross-category search; article layout with optional actual product images; existing favorites. Category accents use Bringness sage green, controls and prices use Bringness orange. No added products or fictitious categories.

Checks: node syntax; jsdom empty/cart persistence/current-price, category/search/favorite, explicit closed-state and first/second-view isolation regressions passed. Live publication uses existing Netcup sandbox procedure with backups, followed by visual and cart verification.
