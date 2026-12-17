# Lieferdienst: freie Übersicht und manuelle Händlerprüfung

Auftrag: direkte Übersicht ohne vorgeschaltete PLZ-/Adressseite; öffentlich freigegebene Shops auch außerhalb des Liefergebiets ansehen. Bestellung nur nach Anmeldung. Lokale Lieferung weiterhin anhand der gewählten Adresse prüfen. Händlerdaten vor Veröffentlichung manuell prüfen; Betreiberwechsel und Änderungen setzen die Freigabe zurück.

## Umsetzung im Entwicklungsbranch

- Browser startet direkt in der Shopübersicht. Katalogparameter browse=1 erlaubt Entdecken ohne Postleitzahl und außerhalb des Liefergebiets; der bisherige gefilterte API-Vertrag bleibt kompatibel.
- Geschlossene Shops bleiben zum Ansehen erreichbar. Standort und Lieferprüfung werden getrennt angezeigt. Die Anzeige behauptet ohne geprüfte Adresse keine Lieferbarkeit.
- Abholung verwendet die Standort-PLZ des Shops; der Wohnort beschränkt Abholung nicht. Lieferquote und endgültiger Abschluss prüfen weiterhin Radius, Gebühren, Artikel, Anbieter und Beträge serverseitig.
- Auch Save & Taste ist ohne PLZ entdeckbar. Keine erfundene Entfernung bei fehlendem Standort. Reservierung erfordert Kundensitzung, bei401 führt die Oberfläche zur Anmeldung.
- Separate delivery_merchant_legal-Tabelle und Prüfprotokoll. Firmen-/Betriebsbindung, aktive Sitzung und Plattformrecht; Versionsprüfung, Audit atomar. Neue oder geänderte Daten sind pending, keine automatische Freigabe bestehender Händler. Identische Wiedereinreichung verändert eine bestehende Freigabe nicht.
- Händlerformular aus geschütztem POS-Lieferdienst-Dialog; Verwaltungsliste im bestehenden Lieferdienst-Adminbereich. Prüfer muss Identität und Firmendaten bestätigen und einen Vermerk hinterlegen. Keine automatisch erfundenen Nachweise.
- Vor dem Start einer neuen Anbieterzahlung wird die aktuelle Händlerfreigabe erneut geprüft. Rücknahme nach Warenkorbprüfung blockiert damit den Zahlungsstart; bestehende Vorgänge bleiben zur Wiederherstellung lesbar.
- Öffentliches Verkäufer-Impressum zeigt nur freigegebene Angaben. Katalog und neue Onlinequotes setzen die Händlerfreigabe voraus; Save-&-Taste-Angebote ebenso. Bestehende Belege/Bestellungen werden nicht gelöscht.
- Portal-Impressum und Datenschutz besitzen eigene Pfade und Lieferdienst-Gestaltung. Inhalte sind ausdrücklich Entwürfe. Die bisherigen Marktplatztexte sind selbst Platzhalter und wurden nicht als verbindliche Lieferdiensttexte kopiert.

## Prüfungen

819 allgemeine Tests bestanden. SQL-/DOM-Katalogprüfung einschließlich freiem Einstieg ohne PLZ und Entfernung Berlin/München, Händlerprüfung inklusive Mandantentrennung/Revision/Betreiberwechsel/Audit-Rollback, Save-&-Taste-Prüfung sowie Onlinefreigabe-DOM erfolgreich. Checkout-PGlite:14 bestanden, ein echter PostgreSQL-Parallelfall lokal ausgelassen; CI muss diesen ausführen. Neue Händlerprüfung ist im bestehenden POS/AI-Workflow eingetragen. Native Chromium- und WebKit-Prüfungen des freien Einstiegs, gezielter Anmeldung und öffentlichen/geschützten Verkäufer-Impressums sind bei390/1440px bestanden. Ein veralteter Browser-Prüfpunkt für den entfernten Händler-Speicherknopf wurde an die bestehende automatische Speicherung angepasst.

## Vor Zusammenführung und Livebetrieb offen

- Bestätigte rechtliche Betreiberangaben und freigegebene vollständige Datenschutzinhalte für das Lieferdienst-Portal fehlen; beim Eigentümer angefragt. Keine fertige Rechtserklärung behaupten.
- Sämtliche bestehenden Shops werden ohne explizite Händlerprüfung unsichtbar. Diese beauftragte Sperre ist beabsichtigt; keine produktiven Händlerdaten zur Abnahme anlegen oder automatisch freigeben.
- Vollständige GitHub-CI des letzten Zahlungsprüfungs-Nachtrags steht noch aus. Native Prüfung der neuen freien Übersicht in Chromium/WebKit bestanden. Nicht live bereitgestellt.
- Versandware und digitale Karten werden durch Entdecken nicht auf einen Essensradius beschränkt. Es wurde kein neuer Versand-/Digitalzahlungsanbieter und kein zusätzlicher Abschluss für bislang nicht unterstützte Kategorien geschaffen. Bestehende Versandgebiete und Zahlungsgrenzen bleiben maßgeblich.
- Optionaler eigener Nähe-Schalter, breitere Sprachprüfung und komfortabler Rücksprung nach Save-&-Taste-Anmeldung sind noch nachzuprüfen. Keine pauschale Behauptung vollständiger Auftragserfüllung.

## Quellen für die spätere Inhaltsprüfung

https://www.gesetze-im-internet.de/ddg/__5.html
https://www.lieferando.de/kundenservice/artikel/welchen-status-haben-die-gelisteten-restaurants

Die Feldprüfung ersetzt keine Prüfung tatsächlicher Betreiberidentität und bedingter Pflichtangaben. Personen-/Firmenbelege verbleiben außerhalb des Quellcodes.
