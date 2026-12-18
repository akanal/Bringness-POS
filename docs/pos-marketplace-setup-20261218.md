# POS-Marktplätze: geführte Kontoeinrichtung

## Auftrag und Bedienung

Der Inhaber beauftragt am 18.12.2026 die Optimierung der POS-Marktplätze und Hilfe bei der Einrichtung von Händlerkonten. Dieser Bereich ist unabhängig vom öffentlichen Bringness.de-Marktplatz. Die bestehenden Amazon-/OTTO-Bestell-Leseadapter und der Bringness-Liefershop bleiben erhalten.

Die Plattformkarte stellt jetzt die Kontoeinrichtung voran; technische Verbindungs- und Bestellabrufe sind separat aufklappbar. Die Darstellung verwendet lokale grüne/weiße Komponenten und fünf Schritte:

1. Neues oder vorhandenes Händlerkonto wählen. Vorhandene Konten überspringen die erneute Unterlagenvorbereitung.
2. Unterlagen und aktuelle Anbieterkriterien vorbereiten. Bestehende eigene Firmen-/Adressangaben gezielt anzeigen und kopieren; keine automatische Übertragung.
3. Offizielle Anleitung/Registrierung bzw. vorhandenes Händlerportal öffnen. Eigener gemeldeter Kontostand: nicht angemeldet, eingereicht, in Prüfung, Klärung erforderlich oder laut Portal freigeschaltet. Eine laufende Prüfung bleibt sichtbar; keine erfundene Zulassung oder Bearbeitungsdauer.
4. Auszahlung, Versand und Retouren im Händlerportal einrichten und als eigene Vorbereitung bestätigen.
5. Technische Bringness-Verbindung und tatsächlichen Bestellzugriff prüfen. Fehlende Bringness-Konfiguration blockiert weder das Speichern noch die übrige Kontovorbereitung.

Nächster Schritt und Status werden serverseitig aus dem gespeicherten Stand abgeleitet. Benutzerangaben heißen ausdrücklich „Ihre Angabe“, optionale Unterlagen bei vorhandenen Konten bleiben als solche kenntlich. Ein Portalbesuch oder ein Häkchen ist kein Verbindungsnachweis. Ein erfolgreicher Bestell-Lesetest ist keine Verkaufsbereitschaft.

Registrierung, Identitätsprüfung, Bankdaten, Tarif-/Vertragsbestätigung und Plattformkorrespondenz bleiben direkt beim Anbieter. Bringness unterstützt mit dem Ablauf und den passenden Hilfen. Keine externen Konten automatisch angelegt, keine Nachricht versendet, kein Tarif gebucht und keine Dokumente oder Bankdaten eingesammelt.

## Speicherung und Berechtigungen

`GET /api/v1/pos/marketplaces/{amazon|otto}/setup?restaurantId=...` liefert den aktuellen Stand. `PUT` speichert ausschließlich `restaurantId`, UUID `requestId`, `expectedRevision` und die vollständigen vorgegebenen Antworten:

- `accountKind`: undecided / new / existing
- `accountStage`: not_started / submitted / review / approved / action_required
- Echte Boolesche Werte: businessReady, identityReady, criteriaReviewed, payoutReady, shippingReady, returnsReady

Andere Felder, Freitexte, Zugangsdaten, Zahlungsdaten und vom Client eingesandte Prüfbelege werden abgewiesen. Die neue Tabelle `pos_marketplace_setup` ist je Firma, Betrieb und Plattform gebunden. Aktuelle aktive Inhaber-/Admin-Sitzung, die sitzungsgebundene Verwaltungs-PIN und der richtige Betrieb werden auf jedem Weg einschließlich Replay geprüft. Ablauf vor der abschließenden Speicherung verhindert den Commit.

Transaktionssperren je Vorgangskennung und je Plattform-Einrichtung, Revisionsprüfung und dauerhaft gespeicherte Bestätigung verhindern konkurrierendes Überschreiben und doppelte Änderungen nach verlorener Antwort. Veränderte Wiederholung derselben Kennung wird abgewiesen. Eine alte bestätigte Änderung wird beim Replay als `acknowledgedRevision` nachgewiesen; angezeigt wird weiterhin der inzwischen aktuelle gespeicherte Stand. Firmenprofile und technische Bereitschaft werden dabei neu gelesen, keine alten Antworten wiederhergestellt.

Der Firmenkopierhelfer liest nur Name, Straße, PLZ, Ort und Land aus dem bestehenden eigenen Rechnungsprofil. Keine IBAN, Kartendaten, Steuerbelege oder anderen Firmenprofile. Ohne Profil zeigt der Assistent einen Hinweis zum bestehenden Bereich Lizenz & Abo. Kopieren ist eine ausdrückliche Benutzeraktion; bei fehlender Clipboard-Unterstützung gibt es ein temporäres manuelles Kopierfeld. Konto-/Betriebswechsel blockiert auch die sofortige Kopieraktion vor dem periodischen Kontextabgleich.

## Tatsächlicher Verbindungsnachweis

`pos_marketplace_read_checks` wird ausschließlich nach erfolgreichem realem Adapterabruf geschrieben – nicht aus der Checkliste. Der Nachweis ist an Firma, Betrieb, Plattform, Umgebung und den Fingerprint der aktuellen Hostverbindung gebunden. Er wird nach 15 Minuten als veraltet behandelt, auch sichtbar im geöffneten Assistenten. Ein Wechsel der Credentials/Verbindung oder von Sandbox zu Live übernimmt keinen alten positiven Nachweis. Wiederholung einer alten erfolgreichen Abrufantwort erneuert keinen Prüfzeitpunkt.

Eine tatsächliche neue Berechtigungsablehnung durch die Plattform entwertet den bisherigen positiven Prüfstand, solange aktuelle Sitzung, PIN und Verbindung weiterhin zum Vorgang passen. Es wird nur Bereitschaft herabgesetzt, keine Bestellung erzeugt oder Provideranfrage wiederholt. Bei abgelaufener Freigabe wird auch dieser Schreibschritt verworfen.

Der Assistent verwendet den vorhandenen geschützten Verbindungscontroller samt unveränderter Vorgangskennung nach verlorener Abrufbestätigung. Vor einem expliziten Test werden geänderte Vorbereitungsangaben gesichert. Die getrennte technische Anzeige bleibt erreichbar, wenn der Test nicht bestätigt werden konnte. `canPublish` und `canBook` bleiben immer false.

## Abgrenzung

Dieser Schritt vervollständigt die Hilfen und lokale Einrichtungslogik. Er implementiert noch keine selbstbediente OAuth-/App-Installation, Inserierung, SKU-/Varianten-Zuordnung, operative POS-Bestellübernahme oder Lager-/Umsatz-/Zahlungs-/Auszahlungsabstimmung. Dafür gelten weiterhin die Anbieterfreigaben und offenen Arbeiten aus `docs/pos-marketplaces-20261217.md`. Windows und Offline bleiben gesperrt; keine neuen Desktop-Komponenten aktiviert. Artikel, Preise, Belege und produktive Umsätze werden nicht verändert.

## Quellen der Einrichtungshilfen

Am 18.12.2026 anhand primärer Anbieterquellen geprüft. Keine festen Gebühren, Rechtsformlisten oder Zulassungszusagen aus möglicherweise später veraltenden Angaben übernehmen; die aktuellen Anbieterformulare sind maßgeblich.

- [Amazon: Registrierungsleitfaden](https://sell.amazon.de/online-verkaufen/registrierungsleitfaden?mons_sel_locale=de_DE)
- [OTTO: aktuelle Händlerkriterien](https://www.otto.market/de/checkliste.html)
- [OTTO: offizielle Verkäuferbewerbung](https://www.otto.market/de/registrierungsformular.html)

## Prüfungen

- `node server/ai-tests/pos-marketplace-setup.mjs`: tatsächliches SQL/API für Berechtigungen, PIN, Mandanten, Antwortschema, laufende Kontoprüfung, aktuelle Profile, Revisionskonflikte, Replay nach späterer Änderung, Rollback, reale Leseprüfnachweise, Alterung und Credential-Wechsel. Mit `MARKETPLACE_TEST_DATABASE_URL` zusätzlich konkurrierende PostgreSQL-Sitzungen einschließlich derselben Vorgangskennung auf unterschiedlichen Plattformen.
- `node server/ai-tests/pos-marketplace-setup-ui.mjs`: tatsächliche UI gegen den echten API-Handler und PGlite. Neue/vorhandene Konten, Speichern/Fortsetzen, neutraler technischer Blocker, sichere Firmendaten, verlorene Bestätigung nach tatsächlichem Commit, expliziter Providerabruf über den bestehenden Controller, sichtbare Alterung sowie schnelle Konto-/Betriebswechsel.
- Bestehende Navigation, Desktop-Sperren, Bestellimport- und technische UI-Prüfungen weiter ausführen.
- `server/pos-marketplaces-browser.mjs`: echter Chromium-/WebKit-Controller mit CSS bei 390/1440 Pixeln, einschließlich gespeicherter Schrittfolge und offizieller Registrierungslinks.

Es werden ausschließlich synthetische Testkonten und Providerantworten verwendet. Erfolgreiche Tests oder technische Bereitstellung ersetzen keine tatsächliche Konto-/App-Freigabe bei Amazon oder OTTO.
