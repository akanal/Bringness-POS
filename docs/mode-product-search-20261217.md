# Modeprodukte in der Google-Suche

Auftrag: öffentliche Modeprodukte per Produktsuche auffindbar machen, ohne Kenntnis des Shopnamens.

- Bestehende veröffentlichte Shops und Katalogregeln bleiben maßgeblich; keine neue Veröffentlichung von Entwürfen und keine Änderung von Preisen/Beständen.
- Validierte Mode-Shop-/Produktadressen erhalten serverseitiges HTML, index/follow, kanonische URL und Product/Offer bzw. ItemList. Such-/Konto-/Bestellseiten behalten ihre bisherige Behandlung.
- `product=<bestehende UUID>` öffnet genau diesen Artikel, auch beim Neuladen. Artikelauswahl und Rückkehr ins Sortiment aktualisieren die Adresse.
- `/mode-sitemap.xml` enthält öffentliche Mode-Shops und Artikel. robots.txt verweist darauf. Fehler liefern 503, gelöschte/nicht veröffentlichte Artikel 404/noindex.
- `/mode-products.xml?restaurant=<UUID>` ist ein vorbereiteter XML-Datenexport. Nur Artikel mit tatsächlichem Bild, Beschreibung und positivem Preis ohne Pfand werden aufgenommen. Keine erfundenen Marken, Größen, Versandbedingungen oder Lagerbestände. Der Export ist noch kein vollständiger Merchant-Center-Feed und wurde keinem Google-Konto zugeordnet. Verfügbarkeit, Bekleidungsattribute, Versand-/Rückgabekonfiguration und Konto-/Domainprüfung sind vor Einreichung mit realen Händlerangaben zu ergänzen.
- Merchant Center und Search Console sind externe Kontoschritte; Codebereitstellung bedeutet weder Google-Annahme noch Indexierung oder garantierte Platzierung. Bestehende Produktbeschreibungen werden nicht erfunden.

Prüfungen: 9 gezielte SEO-Tests; bestehende PGlite-/JSDOM-Katalogprüfung einschließlich direktem zweiten Modeprodukt, Produktwechsel und Rückkehr; allgemeine Unit-Regression. CI/Deployment und Live-Abgleich separat nach tatsächlichem Ergebnis ergänzen.
