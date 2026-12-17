# Veröffentlichte Produkte in der Google-Suche

Auftrag: öffentliche Produkte aller Shops per Produktsuche auffindbar machen, ohne Kenntnis des Shopnamens.

- Bestehende veröffentlichte Shops und Katalogregeln bleiben maßgeblich; keine neue Veröffentlichung von Entwürfen und keine Änderung von Preisen/Beständen.
- Validierte Produktadressen für Essen, Lebensmittel, Kiosk, Blumen und Mode erhalten serverseitiges HTML, index/follow, kanonische URL und Product/Offer . Allgemeine Shopseiten bleiben noindex; Such-/Konto-/Bestellseiten behalten ihre bisherige Behandlung.
- `product=<bestehende UUID>` öffnet genau diesen Artikel, auch beim Neuladen. Artikelauswahl und Rückkehr ins Sortiment aktualisieren die Adresse.
- `/product-sitemap.xml` enthält ausschließlich öffentliche Artikel, keine allgemeinen Shopseiten. robots.txt verweist darauf. Fehler liefern 503, gelöschte/nicht veröffentlichte Artikel 404/noindex.
- `/product-feed.xml?category=<Kategorie>&restaurant=<UUID>` ist ein vorbereiteter XML-Datenexport. Nur Artikel mit tatsächlichem Bild, Beschreibung und positivem Preis ohne Pfand werden aufgenommen. Keine erfundenen Marken, Größen, Versandbedingungen oder Lagerbestände. Der Export ist noch kein vollständiger Merchant-Center-Feed und wurde keinem Google-Konto zugeordnet. Verfügbarkeit, Bekleidungsattribute, Versand-/Rückgabekonfiguration und Konto-/Domainprüfung sind vor Einreichung mit realen Händlerangaben zu ergänzen.
- Merchant Center und Search Console sind externe Kontoschritte; Codebereitstellung bedeutet weder Google-Annahme noch Indexierung oder garantierte Platzierung. Bestehende Produktbeschreibungen werden nicht erfunden.

Prüfungen: 11 gezielte SEO-Tests; bestehende PGlite-/JSDOM-Katalogprüfung einschließlich direktem zweiten Modeprodukt, Produktwechsel und Rückkehr; allgemeine Unit-Regression. CI/Deployment und Live-Abgleich separat nach tatsächlichem Ergebnis ergänzen.

Korrektur des Inhabers: generelle Produktsuche für sämtliche veröffentlichten Sortimente; keine gezielte Indexierung der Shopnamen/-übersichten. Noch nicht vorhandene/veröffentlichte Ticketanbieterangebote oder gesonderte zeitgebundene Save-&-Taste-Bundles sind keine regulären Katalogartikel und werden nicht als solche erfunden.

Sitemap-Index mit getrennten dynamischen Produktlisten je Katalog statt vollständiger Katalogabfragen bei jedem Indexabruf; neue Shops/Produkte werden aus dem öffentlichen Katalog abgeleitet. JSDOM prüft direkte Artikelansichten auch in allen vier weiteren Kategorien einschließlich Pfandanzeige.
