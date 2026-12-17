# POS: Marktplätze unter Einstellungen

## POS-Verbindungen zu externen Verkaufsplattformen

Dieser Auftrag betrifft Amazon, OTTO und weitere Verkaufsplattformen **innerhalb der POS-Einstellungen**. Er ist unabhängig von Gestaltung und Ausbau des öffentlichen Bringness.de-Marktplatzes.

## Umgesetzter Navigationsumfang

Die vorhandene geschützte Einstellungsansicht erhält die zusätzliche geschlossene Gruppe **Marktplätze**. **Bringness-Liefershop** öffnet die bestehende Lieferdienstmaske samt Artikel-/Kategorieauswahl, Liefergebiet, Gebühren, Bildern, Öffnungszeiten und vorhandenen Zahlungs-/PIN-Prüfungen. Fahrerfunktionen bleiben am bisherigen Liefershop-Einstieg erhalten.

Amazon und OTTO erhalten eigene ausklappbare Bereiche mit Einrichtungsfragen, direktem Händlerportal, expliziter Statusabfrage, Verbindungsprüfung und seitenweisem Bestellkopfabruf. Kein Passwort-/Bankdatenformular, keine erfundene Verbindung und keine externe Veröffentlichung. Weitere Anbieter können später nach Prüfung ihrer Anbindung ergänzt werden. Neue externe Bereiche bleiben in Windows-/Offlineansichten deaktiviert.

## Technisch umgesetzter erster Connector-Schritt

- `server/pos-marketplace-providers.js`: echte HTTP-Verträge für Amazon LWA und europäische Orders API **2026-01-01**, OTTO-Dienstleistertoken und händlergebundenes Installationstoken sowie Orders V4. Ausschließlich Token-POST und Bestell-GET. Feste HTTPS-Ziele, keine Redirects, gemeinsame 20-Sekunden-Grenze, höchstens 2 MiB Antwort, maximal 50 Bestellköpfe pro Seite. Keine automatischen Wiederholungen und kein Hintergrundabruf. Eine HTTP-401/403-Ablehnung zeigt eine ungeklärte Verbindungsfreigabe; sie beweist allein weder einen Händlerfehler noch einen Bringness-Fehler. Händler prüft das Konto, Bringness bei bestehender Kontofreigabe die technische App-Berechtigung. Keine Käufer-/Adress-/Bank-/Betragsdaten anfordern oder speichern; bei OTTO mitgelieferte Adressen werden verworfen.
- `server/pos-marketplaces.js`: aktuelle aktive Owner-/Admin-Sitzung, sitzungsgebundene Verwaltungs-PIN und Firmen-/Betriebsbindung auf jedem API-Weg einschließlich Wiederholungsantwort. Nach Anbieterabruf Ablaufzeit und Konfiguration erneut prüfen. Keine Antwort/Schreibwirkung bei abgelaufener Freigabe. Status-GET führt keinen Plattformabruf aus; „Verbindung prüfen“ bestätigt ausschließlich einen gerade erfolgreichen Bestell-Lesezugriff.
- `pos_marketplace_inbox`: je Plattformkonto/Umgebung und externer Bestellkennung genau ein gespeicherter Kopf. Dieselbe Seite, überlappende Seiten und erneuerte Zugangsdaten erzeugen keine zweite Zeile. Widersprüchliche Betriebszuordnung blockiert den ganzen Abruf. Ältere Amazon-Änderungsstände überschreiben neuere Köpfe nicht. OTTO hat in diesem minimalen Kopfvertrag keinen vergleichbar gesicherten Änderungszeitpunkt; keine fachliche Revisionsgarantie daraus ableiten.
- `pos_marketplace_runs`: serverseitiger Cursor, gleiche Filter über Folgeseiten, 20 Stunden Gültigkeit. Rohe Cursor bleiben auf dem Server. Unvollständige Abrufe ausdrücklich anzeigen, keine Aussage „alle Bestellungen“ aus einer einzelnen Seite. Aktuelle Oberfläche zeigt höchstens die 50 zuletzt gesehenen Köpfe und nennt eine vorhandene Begrenzung.
- `pos_marketplace_requests`: dauerhafte Antwort für dieselbe Vorgangskennung in derselben Transaktion wie Bestellköpfe und Seitenfortschritt. Veränderte Wiederholung blockiert. PostgreSQL-Transaktionssperre je Plattformkonto verhindert parallele Providerabrufe. Verlorene Bestätigung im Browser mit derselben Kennung abgleichen; kein neuer Vorgang durch automatisches Retry.
- Sandbox und Live sind explizite, getrennte Einstellungen und getrennte Bestelleingänge. Vorhandensein einer Konfiguration beweist keinen aktuellen Zugriff. Kein allgemeines „verbunden/verkaufsbereit“ aus einem erfolgreichen Token- oder Bestellabruf ableiten.

## Geschützte Einrichtung / noch erforderliche Anbieterfreigaben

Ohne `POS_MARKETPLACE_CONNECTIONS_JSON` bleiben sämtliche externen Verbindungen geschlossen. Die Veröffentlichung richtet **keine Zugangsdaten** ein und aktiviert keinen Anbieter. Die geschützte POS-Hostkonfiguration kann vorab tatsächlich autorisierte Pilotverbindungen aufnehmen; nicht im Browser, in Git, Chat oder Logs hinterlegen. Bestehenden Host-Konfigurations-/Sicherungsweg verwenden, keine Ausweitung des eingeschränkten Actions-SSH-Handlers.

JSON-Array mit höchstens 100 Einträgen. Gemeinsame Felder: `id` (stabile Verbindungs-UUID), `companyId`, `restaurantId`, `provider` (`amazon`/`otto`), `mode` (`sandbox`/`live`), `accountId` (tatsächliche stabile Verkäufer-/Partnerkennung), `clientId`, `clientSecret`. Keine freien URLs. Dieselbe Plattformkontokennung darf nur einem Betrieb zugeordnet werden; dieselbe Plattform erhält je Betrieb genau einen Eintrag. Keine neue `accountId` bei Token- oder Installationserneuerung erfinden.

Amazon zusätzlich: `refreshToken` aus tatsächlich genehmigter Händlerautorisierung, `marketplaceIds` aus der freigegebenen europäischen Verkäuferregion. Die serverseitige Zuordnung ist eine geprüfte Betreiberkonfiguration, keine automatische Identitätsprüfung durch den Orders-Endpunkt. Andere Amazon-Regionen sind noch nicht Bestandteil dieses Adapters.

OTTO zusätzlich: `appId`, `installationId` aus tatsächlicher Händlerinstallation der Bringness-Dienstleister-App. Kein Verkäufer-Self-App-Zugang als Dienstleisterfreigabe ausgeben. Vor Betrieb sind Bringness-Dienstleisterregistrierung, passende Sandbox-/Produktionsrechte und Händlerzustimmung nötig. Der Adapter verwendet den dokumentierten Entwickler- und Installationstokenablauf, noch keinen selbstbedienten Installations-/OAuth-Callback.

Die Anwendung nimmt aktuell **keine** Händlersecrets entgegen. Ein vollständiger selbstbedienter OAuth-/Installationsdialog samt verschlüsselter Tokenverwaltung ist noch offen. Produktions-/Sandbox-Abnahme bei den Plattformen muss mit tatsächlich registrierter App und autorisiertem Händler erfolgen. Lokale Fixtures oder technische Bereitstellung ersetzen diese Freigaben nicht.

Primärquellen, am 17.12.2026 geprüft:

- [Amazon Registrierung / öffentliche Anwendungen](https://developer-docs.amazon.com/sp-api/docs/onboarding-overview)
- [Amazon LWA-Verbindung](https://developer-docs.amazon.com/sp-api/docs/connecting-to-the-selling-partner-api)
- [Amazon searchOrders 2026-01-01](https://developer-docs.amazon.com/sp-api/reference/searchorders), [offizielles Modell](https://github.com/amzn/selling-partner-api-models/blob/main/models/orders-api-model/orders_2026-01-01.json)
- [Amazon API-Ziele](https://developer-docs.amazon.com/sp-api/docs/sp-api-endpoints)
- [OTTO Dienstleisterregistrierung und Installationstoken](https://api.otto.market/docs/sp-integration/)
- [OTTO Orders V4 und Pagination](https://api.otto.market/docs/functional-interfaces/orders/)

## Verbindlicher weiterer Funktionsumfang aus dem Eigentümerauftrag

- Je Händler und Marktplatz eigene autorisierte Verbindung; Anbieterzugänge serverseitig geschützt, keine Passwörter im Browser speichern.
- Produkte/Varianten einzeln auswählen; Pflichtangaben anhand tatsächlicher Plattform-/Kategorieregeln ergänzen. Veröffentlichung und Fehlermeldungen nachvollziehbar darstellen.
- Stabile Zuordnung von Betrieb, Verbindung, externer Bestellung und Position. Dauerhafte eindeutige Vorgangskennungen plus transaktionale Verarbeitung verhindern doppelte Bestands-/Umsatz-/Zahlungswirkung auch bei parallelen Meldungen und verlorener Antwort.
- Bestätigte Käuferzahlung, Verkaufsbetrag, Gebühren, Erstattungen und Sammelauszahlungen getrennt führen. Auszahlung nicht nochmals als Umsatz erfassen. Finanzielle Erstattung bedeutet nicht automatisch Warenrücknahme.
- Verkaufsansicht zeigt Herkunft und externen Bestell-/Zahlungsstatus. Kontoeingänge nur mit wirklichem Kontonachweis als eingegangen markieren; Abrechnungsdaten allein beweisen keinen Bankeingang.
- Auszahlungskonto direkt beim Anbieter einrichten und bestätigen lassen. Ein Mollie-PSP-Zugang ist kein Auszahlungskonto; konkrete Mollie-Business-IBAN-Akzeptanz nicht unterstellen.
- Vom Anbieter tatsächlich übermittelte Probleme verständlich mit Zuständigkeit und Portalzugang anzeigen. Händler führt Kontoprüfung, Bankdatenklärung und Korrespondenz selbst. Bringness betreut Fehler der eigenen Software/Anbindung. Keine Amazon-Korrespondenzfunktion aufbauen.

Die ersten Bestell-Leseadapter und der deduplizierte Bestellkopfeingang sind implementiert. **Noch offen** sind selbstbediente Händlerautorisierung, Artikel-/Varianten-/SKU-Zuordnung, dynamische Kategorie-Pflichtfelder, Inserierung, operative Auftrags-/Positionsübernahme, gemeinsamer Bestand, Verkaufsansicht sowie Zahlungs-/Gebühren-/Erstattungs-/Auszahlungsabgleich. Bestellköpfe sind keine POS-Aufträge, keine bezahlten Umsätze und keine Lagerreservierungen. Dieser Stand darf nicht als fertige Amazon-/OTTO-Anbindung bezeichnet werden. Er ändert keine Umsätze, Bestände, Zahlungen, Preise, Verträge oder vorhandene Shopveröffentlichungen.

## Prüfung

`node --test server/pos-marketplace-providers.test.js` prüft tatsächliche HTTP-Parameter, feste Live-/Sandboxziele, sensible Antwortfilter, ungültige Antworten und sichere Fehlerkategorien. `node server/ai-tests/pos-marketplace-import.mjs` prüft Migration/API/Transaktionen mit PGlite; mit `MARKETPLACE_TEST_DATABASE_URL` zusätzlich tatsächliches PostgreSQL, parallele Sitzungen und Ablauf der PIN während einer verzögerten Anbieterantwort. Fehlerhafte Seiten und fehlgeschlagene persistente Bestätigung rollen vollständig zurück.

`node server/ai-tests/pos-marketplaces.mjs` prüft Navigation, ursprünglichen Liefershopdialog und Desktopgrenzen. `pos-marketplaces-ui.mjs` prüft den tatsächlichen Controller, Betriebs-/Sitzungswechsel, sichere Textausgabe, Seitenfortsetzung und dieselbe Kennung nach verlorener Antwort. `server/pos-marketplaces-browser.mjs` führt den Controller nativ mit 390/1440 Pixeln aus; bestehende Browser-CI führt Chromium und WebKit aus. Sämtliche Anbieterantworten sind synthetische Fixtures; kein Nachweis echter Plattformverbindung oder finanzieller/operativer Verarbeitung. Allgemeine Tests und Pflicht-CI vor Veröffentlichung; tatsächlichen Deploy-/Live-Stand anhand Actions und ausgelieferter Dateien prüfen.
