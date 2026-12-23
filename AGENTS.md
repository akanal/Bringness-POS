## Service-App: getrennte Ansichten und einzelner Dienstplan-Einstieg — 23.12.2026
- Neueste Inhaberkorrektur ersetzt die gestapelte Startseite/POS-Darstellung vom22.12.: POS als eigene sichtbare Ansicht öffnen; Browser-/Android-Zurück und sichtbarer Zurückknopf führen zurück. Bootstrap-Aktualisierung erhält die Auswahl, Kontowechsel verwirft sie. Vorhandene Dienststatus-/Entwurfs-/Aufgabenregeln bewahren, keine komplette Neugestaltung.
- Inhaber bestätigt: „Display / Mein Display“ meint „Dienstplan / Mein Dienstplan“. Zusätzliche Dienstplan-Kachel entfernen; vorhandener Titel „Mein Dienstplan“ ist der einzige Startseiten-Einstieg zur vollständigen eigenen Übersicht. Keine Änderung an Kassen-/Kundenbildschirmfunktionen. Zusätzliche „Alle ansehen“-/Schichttauschknöpfe aus PR556 bleiben entfernt; bestehender Tausch unter Mehr bleibt erhalten.
- PR557/Feature03a53feb1ac3073916099bf4c77d0bfacac0a2cd, alle fünf PR-CI erfolgreich einschließlich nativer Chromium/WebKit-Service-Prüfung390/768/1280. Merge78640fcb7c201e372690b483bd60ef659d5e7010 über Netcup51293985581/job158452017603 erfolgreich veröffentlicht; Container/DB-Backup erhalten. Livehome.js/home.css/navigation.js bytegleich, HTML200/ein Dienstplan-Einstieg, Health200/status:ok/database:ok. Details und Abnahmegrenzen: docs/service-views-20261223.md; vorherige Recovery-/Mitarbeiterkorrekturen: docs/service-repair-20261223.md. Keine produktiven Testfixtures oder physische Handy-Abnahme behaupten.

## Persönliche Service-App-Startseite — 22.12.2026
- Neuer Inhaberauftrag samt Livefreigabe nach Bildvorlage: persönliche helle Startseite unter `/service/`, echte eigene Dienste, Schichttausch, Krank-/Rückmeldung, aktives Service-Team und bestehender Service-POS. Die Startseite steht jetzt vor der bisherigen Speisenansicht; ersetzt insoweit die ältere „Speisen zuerst“-Vorgabe. Dezente grüne Knöpfe, pastellfarbene Kacheln, aktuelle Initialen und Glocke für die bestehenden Signal-/Sprach-/Vibrations-/Push-Testeinstellungen. Zugang und Dienstzeiten bleiben in Mehr.
- Vorhandene Dienst-/Team-APIs, Modulprüfungen, persönlicher Servicezugang, Einstempeln im Betrieb und Betreiberfreigabe von Schichttausch bleiben maßgeblich. Teamdialog zeigt aktive Servicezugänge, keine behauptete Anwesenheit oder fremde Personal-/Krankheitsdetails. Keine Zusammenlegung mit der Betreiber-App oder neuen Inhaberrechte. Abmelden/Kontowechsel verwerfen verspätete persönliche Antworten; Startseiten-Einstiege dürfen durch den Dokument-Klickhandler nicht sofort wieder geschlossen werden.
- PR555/Feature`ac42135c73f872a253e68a40ed2a9b8faaf0418d`, alle sechs PR-CI erfolgreich, 904 Unit-Tests plus gezielte Regressionen und nativer Chromium/WebKit-Test390/768/1280. Merge`ac372c6909570918ec5ef6ff407a7f6de53ff589` über Netcup51002442481/job157458550057 erfolgreich veröffentlicht; vorheriger Container und Datenbankbackup bestätigt. Fünf Live-Dateien bytegleich; Service-Seite200, Health200/status:ok/database:ok, persönliche APIs ohne Sitzung401.
- Details/Abnahmegrenzen: docs/service-home-20261222.md. Keine produktiven Personal-/Bestell-/Zahlungsfixtures. Native Abläufe mit synthetischen API-Antworten; keine neue authentifizierte Live-Mitarbeitersitzung, physische Installation oder tatsächliche hörbare Handy-Push-Abnahme behaupten. Bestehende App einmal neu laden.

## Abholanzeige: höchstens acht Minuten — 21.12.2026
- Inhaber bestätigt die erfolgreiche praktische Prüfung von Abholstatus beim Bezahlen und Gastbenachrichtigung. Neuester Auftrag: abholbereite Nummern auf dem TV nach höchstens acht Minuten ab Fertigmeldung ausblenden; ersetzt die frühere 30-Minuten-Fallbackdauer.
- Nur Anzeigeablauf, keine Änderung von Bestellung, Zahlung, Abholbestätigung oder Belegen. Serverfenster, Player-Ablaufzeit und Kellner-Anzeigesteuerung konsistent halten. Zahlung/Neuladen starten keine neue Frist; laufende Zubereitung bleibt erhalten.
- Umfang und tatsächliche Prüf-/Veröffentlichungsbelege: docs/pickup-eight-minutes-20261221.md. Bestehenden Netcup-Veröffentlichungsweg nach Prüfungen verwenden.

## Bringness Testshop und Lieferdienst – Übergabe für Folgesitzungen
- Der Inhaber möchte nach Neustarts hier fortsetzen. Bei Fragen zum Bericht den Projektstand und den letzten Netcup-Lauf prüfen. Veröffentlichung des Shop-Codes beauftragt. Maßgeblich sind der erfolgreiche authentifizierte deploy pos und der Vergleich der Live-Dateien mit dem Commit.
- Nur Lieferdienst → Mode nimmt rund um die Uhr Bestellungen an. Ladenzeiten bleiben optional und informativ. Zahlungsfreigabe, Liefergebiet und Bestand bleiben erforderlich. Keine allgemeine Änderung der Öffnungs- oder Abholzeiten.
- Infoknopf zeigt bei Mode, Blumen, Kiosk und Lebensmittel Produktdetails, bei Essen Zutaten, Allergene und Zusatzstoffe. Save & Taste zeigt einen Hinweis auf wechselnde Inhalte und Rückfrage vor Reservierung.
- BRG-SESSION-01 und BRG-SUCHE-01 lokal überarbeitet. BRG-AUTH-01 Kundenanmeldung lokal geprüft, Ablehnung live noch zu verifizieren. QR-Tresen laut Inhaber live erfolgreich, Display prüft er noch selbst.
- BRG-DATEN-01 bis 04: Korrekturfunktion in ops/shop/repair-test-catalog.mjs lokal getestet, keine Ausführung durch Deployment. Preis der Dublette offen (595 oder 750 Cent). Hamburger-Kategorie und Schreibweisen noch in Testdaten zu korrigieren. Sechs Bildplatzhalter. Nur hinterlegte Allergendaten anzeigen. BRG-MARKT-01 Marktplatz erneut prüfen, keine Zahlungsfreigabe vorgenommen.
- Regressionen: Shop-Katalog, Checkout mit simulierter Zahlung, Save & Taste, QR-Abholung und Gast-Push lokal geprüft. Nutzer möchte nach Veröffentlichung selbst nachprüfen.

## Structured POS business invoices — 19.12.2026
- Owner requested implementation of electronic invoices independently of TSE. XRechnung 3.0.2 UBL is added for existing positive, fully paid domestic business invoices with 7/19% VAT, with actual local KoSIT validation before immutable storage and authenticated XML download. Settings/finance entry plus existing business-PDF dialog; no extra pricing, new payment, renumbering, automatic email or incoming-invoice/ZUGFeRD claim.
- Preserve historical seller/recipient and financial values. Only explicit contact/electronic-address supplements and buyer reference are accepted. Missing original data, unsupported tax treatment and inconsistent VAT rounding block issuance; never silently change the original invoice. Real local validator is mandatory; pinned public artifacts are installed in the existing image builds, not fetched with customer data at runtime.
- Details, tests, limitations and actual release evidence: docs/xrechnung-20261219.md. No live availability claim until successful workflows/deployment and live file checks. Original TSE and DSFinV-K production-closing boundary stays separate.

## DSFinV-K preparation in Settings — 19.12.2026
- Owner requested DSFinV-K under Settings → Steuerberater & Finanzamt; TSE setup remains a separate next task. Local format generator and protected read-only status/download routes are implemented with official BZSt 2.4 resources. No automatic tax-office transmission or E-invoice support.
- Critical boundary: the production cash-closing writer does not yet create complete fiscal report.dsfinvk snapshots. Existing cash-count reports must remain blocked, and fiscal capability flags must stay false. This is an export foundation, not a finished production fiscal pipeline. Complete the genuine permanent Z-number/register/receipt/business-case/TSE snapshot producer before advertising readiness; do not invent historic data. Details docs/dsfinvk-export-20261219.md.

# Bringness project continuity

## Kostenlose POS-Testphase ausschließlich durch Adminfreigabe — 19.12.2026
- Neueste ausdrückliche Eigentümerklarstellung: Registrierung allein eröffnet KEINEN kostenlosen Testzugang und startet keine 90-Tage-Frist. Auf Kundenanfrage schaltet Ahmet den Kunden im bestehenden Adminbereich für 90 Tage frei; erst die bestätigte Freigabe startet die Frist. Die automatische Registrierungsfreigabe aus b506c501 widerspricht dieser Vorgabe und wird entfernt.
- Getrennter regulärer Zugangsweg: Nach tatsächlich bestätigter Modul-/Grundkassenzahlung darf der Kunde sofort innerhalb seiner gebuchten Lizenz arbeiten. Keine pauschale manuelle Zugangssperre vor bezahlten Buchungen ergänzen. Bestehende Modulabhängigkeiten und Zahlungsbestätigungen erhalten.
- Details/Prüfstand: docs/manual-pos-trial-approval-20261219.md. Kein pauschaler Entzug bestehender Kundenlizenzen; keine produktiven Kunden-/Zahlungsfixtures zur Abnahme.

## iPhone-Kontomenü und Betreiber-App-Installation — 19.12.2026
- Eigentümer beauftragt beide Fehlerkorrekturen samt Veröffentlichung: Kontozugang/Einstellungen rechts halten, Menü nach links innerhalb des Fensters öffnen; iPhone-Installationsknopf mit deutlich erkennbarem Anleitungsdialog statt nur wiederholtem Hilfetext. Android-Prompt und bestehende Rechte erhalten.
- Details und Prüfgrenzen: docs/iphone-menu-install-20261219.md. Native Menü-/Dialogregressionen im bestehenden Chromium-/WebKit-Kassenbrowserlauf; physische Handyinstallation nicht aus simulierten Browserprüfungen ableiten.

## POS-Marktplätze: Kunden bei der Kontoeinrichtung begleiten — 18.12.2026
- Neuer ausdrücklicher Eigentümerauftrag: POS-Marktplätze optimieren, Einrichtungslogik ergänzen und Kunden beim Eröffnen/Einrichten ihrer Plattformkonten helfen. Geführter Assistent mit getrennten Wegen für neue/vorhandene Konten, offizieller Registrierungshilfe, gespeichertem Fortschritt und konkretem nächsten Schritt. Details docs/pos-marketplace-setup-20261218.md.
- Kundenangaben sind Selbstauskünfte. Plattformprüfung und technische Bringness-Freischaltung getrennt darstellen; kein Häkchen schaltet Verkauf oder Buchungen frei. Aktuelle Bestell-Leseprüfung an tatsächliche Verbindung binden, bei Berechtigungsablehnung entwerten.
- Firmendaten ausschließlich gezielt aus dem eigenen geschützten POS-Profil anzeigen/kopieren. Keine Passwörter, Bankdaten, Ausweise oder externe Registrierungsformulare bei Bringness erfassen; keine automatische Anmeldung, Vertrags-/Tarifbestätigung oder Korrespondenz. Selbstbediente OAuth-/Installationsanmeldung und vollständige Verkaufs-/Bestands-/Zahlungsintegration bleiben offen.


## POS-Schnittstellen für Amazon und weitere Marktplätze — 17.12.2026
- Aktuelle ausdrückliche Eigentümerkorrektur: „Marktplätze“ meint die Anbindung externer Verkaufsplattformen in Bringness POS, nicht den öffentlichen Bringness.de-Shop. Bestehende Liefershopmaske als eigener Einstieg „Bringness-Liefershop“ erhalten.
- Verbindlicher Gesamtumfang und aktueller begrenzter Connectorstand: docs/pos-marketplaces-20261217.md. Die Bestell-Leseadapter und deduplizierten Bestellköpfe sind keine fertige Inserierung, operative Auftrags-/Positionsübernahme, Lager-/Umsatz-/Zahlungs-/Auszahlungsintegration. Händler klärt Plattformkonto und Bankdaten selbst; Bringness betreut technische Fehler der eigenen Anbindung.
- Je Betrieb/Plattform autorisierte Verbindung; echte Plattformfreigaben und sichere Hostkonfiguration nicht erfinden. Sandbox und Live trennen, keine produktiven Testkäufe. Windows/Offline bleiben gesperrt. Selbstbediente OAuth-/Installationsanmeldung, Artikelzuordnung und fachliche Abgleiche sind noch offen.


## Verbindlicher Konsolenzugang über das Netcup-Kundenportal — 28.11.2026

- Ausdrückliche Eigentümervorgabe: Bei künftigem Browser-/Konsolenzugriff immer zuerst das Netcup-Kundenportal (Customer Control Panel, CCP) unter https://www.customercontrolpanel.de/ öffnen. Nicht mit einer separaten SCP-Anmeldung beginnen.
- Nach bestätigter Anmeldung im CCP über „Übersicht“ → „In weiteren Panels anmelden“ → „SCP Auto-Login“ zum Server Control Panel wechseln; dort Server 953802 „Bringness“ → „Bildschirm“/Konsole öffnen. Die tatsächlich sichtbare Navigation prüfen, keine erfolgreiche Anmeldung oder Konsole ohne Beobachtung behaupten.
- Eine abgelehnte separate SCP-Anmeldung nicht erneut anfordern; der vom Eigentümer beauftragte Weg ist die CCP-Anmeldung mit anschließendem Auto-Login.
- Vorhandene autorisierte Sitzungen verwenden. Falls das CCP eine Anmeldung verlangt, ausschließlich den sicheren Anmeldeweg anbieten; keine Passwörter oder sonstigen Geheimwerte in Chat, Git oder Protokollen speichern.
- Diese Vorgabe betrifft den Browser-/Konsoleneinstieg. Bestehende autorisierte GitHub-Actions-/SSH-Automatisierung und deren Funktionsgrenzen bleiben erhalten.
- Offizielle Netcup-Anleitung zum Auto-Login: https://www.netcup.com/de/helpcenter/dokumentation/general/netcup-scp


## Schnellzugriff Netcup — zuerst lesen
- Verbindliche Eigentümervorgabe (27.11.2026): Vor jedem Zugriff zuerst diesen Schnellzugriff und die verlinkten aktuellen Projekt-/Zugangshinweise lesen, die für den Auftrag erforderlichen Konfigurationsreferenzen und den aktuellen Stand ermitteln und vorhandene autorisierte Zugänge verwenden. Erst danach weiterarbeiten. Nicht erneut nach bereits hinterlegten Angaben fragen. Geheimwerte bleiben in ihren geschützten Speicherorten; keine pauschale Übernahme oder Ausgabe von Secrets.
- Repository: `akanal/Bringness-POS`. Vorhandene Zugänge nutzen; nicht aus einem fehlenden Browserzugriff auf einen fehlenden Serverzugang schließen.
- Serversteuerung: GitHub Actions **Netcup operations**. Vor Nutzung `.github/workflows/netcup-operations.yml` und `ops/select-operation.js` lesen. Für eine reine Verbindungsprüfung `status / all` verwenden; Erfolg erst anhand des tatsächlich ausgeführten authentifizierten Schritts bestätigen.
- Bestehende geschützte Repository-Secrets: `NETCUP_SSH_KEY`, `NETCUP_KNOWN_HOSTS`. Keine Geheimwerte verschieben, ausgeben oder erneut im Chat verlangen.
- Browserkonsole als weiterer Weg: https://www.servercontrolpanel.de/scp-ui/servers/953802/screen — Netcup SCP → Bringness → Bildschirm. Verfügbare Browsersteuerung und aktuelle Anmeldung tatsächlich prüfen.
- Übergabe: [docs/PROJECT-HANDOFF.md](docs/PROJECT-HANDOFF.md). Fehlende Werkzeuge, abgelaufene Anmeldung und fehlgeschlagene Serververbindung getrennt benennen.


## Eigenständige Arbeitsweise — 26.11.2026

- Ahmet Kanal beauftragt die eigenständige Fortführung von Bringness. Triff technische Entscheidungen im Rahmen des Auftrags selbst, prüfe die Ergebnisse und behebe kleinere Fehler direkt.
- Nutze bereits eingerichtete und verfügbare Zugänge für die beauftragte Arbeit, einschließlich GitHub und der Bringness-Testumgebung bei Netcup. Eine wiederholte Freigabe für bereits autorisierte Schritte ist nicht nötig.
- Bestehende fachliche Vorgaben und ausdrückliche Sperren gelten weiter. Frage nur bei einem echten Blocker, bei technisch oder verbindlich erforderlicher Freigabe oder bei einer wesentlichen Entscheidung außerhalb des Auftrags. Nutze den vorgesehenen Freigabeweg und setze parallel alle unabhängigen Schritte fort.

- Wenn der direkte Konsolenzugriff scheitert, öffne die Bringness-Serverkonsole über das Netcup Server Control Panel unter „Bildschirm“.
- Wenn ein schwerwiegender Fehler einen Punkt im Arbeitsblock blockiert, halte den betroffenen Punkt und seine Abhängigkeiten fest und bearbeite sofort den nächsten unabhängigen Punkt. Fahre mit dem gesamten Block fort, greife offene Punkte erneut auf, sobald ihr Hindernis behoben ist, und dokumentiere im Abschlussbericht die Ergebnisse, Prüfungen und verbleibenden Blocker.

## Vorbereitung und Bestandsabgleich — 19.11.2026
- Fortsetzung des Eigentümerplans bei AI: gemeinsame Zutaten je Tag aus Vorbereitungsmengen gegen Bestand abzüglich Reservierungen und bestätigte datierte Lieferungen rechnen. Nur einmal über Folgetage anrechnen; kein fiktiver Nachschub bei Fehlmengen. Ganze Tage, keine verbleibende Tagesnachfrage oder bestätigte Lieferuhrzeit behaupten.
- Lesende gemeinsame Bestands-/Liefertransaktion; Einstellungen während Berechnung erneut prüfen. Unbekannte Nachfrage blockiert Folgetage, bekannte Ruhetage nicht. Hinweise ohne Lager-/Bestellwirkung; Beschaffungsübernahme folgt separat. Details/Prüfgrenzen `docs/ai-preparation-stock-20261119.md`. Windows/Offline weiter gesperrt.


## Optionale Vorbereitungszeitfenster — 19.11.2026
- Eigentümer beauftragt Fortsetzung der Prognosen; eigene Frühstück-/Mittag-/Abendfenster standortweise optional speichern. Volle Zahlungsstunden Europe/Berlin, Beginn inklusive/Ende exklusiv, Übernachtfenster ohne Verschiebung des Kalendertags. Außerhalb und fehlende Zeitdaten ausdrücklich zeigen.
- Tagesportionen und gerundete Zutatenmengen bei der Aufteilung erhalten; keine automatische Aktivierung oder Lager-/Bestellschreibaktion. Legacy-API ohne neues Feld erhält gespeicherte Fenster; explizit null setzt auf bisherige 17-Uhr-Aufteilung zurück. Versionswechsel während Berechnung verwirft alte Empfehlung.
- Technische Prüfungen und autorisierte AI-Veröffentlichung mit bestehendem Netcup-Weg; praktische Inhaberabnahme später, Windows/Offline gesperrt. Belege: docs/ai-service-windows-20261119.md.


## Speisekartenassistenz mit Betreiberfreigabe — 19.11.2026
- Eigentümer beauftragt ausdrücklich, vor Veröffentlichung Mengen-/Preisempfehlungen und reale POS-Übernahme vollständig zu ergänzen. Implementierung `server/ai-menu*.js`, eigener AI-Einstieg. Standortschalter für Rezepte/Kosten/Bestand/Verkäufe/POS standardmäßig aus; optionaler Ziel-Wareneinsatz vom Betreiber. Vorhandene Prognose/Artikelhistorie verwenden, keine Zielmarge oder Daten erfinden.
- AI-Kartenfreigabe und zusätzliche POS-Übernahme getrennt ausdrücklich bestätigen, vorher/nachher prüfen. Genau eine aktive POS-Anbindung, aktuelle Inhaberberechtigung, eindeutige Rezept-Artikelzuordnung, aktuelle Sitzung/Konto/Standort und unveränderte Quell-/POS-Stände erforderlich. POS schreibt nur enthaltene bestehende Artikel: Name/Beschreibung/Bruttopreis/Sichtbarkeit/bestehende aktive Kategorie. Reihenfolge, Steuern, Übersetzungen, Bilder, Extras, Rezepte, Lager und Bestellungen bleiben erhalten.
- Getrennte AI-/POS-Datenbanken beibehalten. POS-Änderungen plus dauerhafter Nachweis in einer POS-Transaktion; verlorene AI-Bestätigung durch identische Entwurfskennung wieder abrufbar, niemals spätere Änderungen überschreiben. Keine verteilte Atomarität behaupten. Planmengen/Überschuss sind Hinweise, keine Verwendungsfreigabe oder automatische Beschaffung. Details/Prüf-/Veröffentlichungsstand `docs/ai-menu-assistant-20261119.md`.

## Mehrjähriges Lernen und optionale Küchenempfehlungen — 19.11.2026
- Eigentümer beauftragt Umsetzung der mehrjährigen Lernfunktion sowie Verderbvermeidung und Vorbereitungsmengen. Neueste Vorgabe: zwei getrennte, standortweise gespeicherte Schalter, beide standardmäßig aus. Ausschalten beendet die jeweilige Empfehlung, löscht keine Historie oder Chargenangaben.
- Langzeithistorie aus autorisierten POS-Tagen, fehlend/geschlossen getrennt, revisionsgebunden; keine feste Jahresgrenze. Saisonvergleiche und eingefrorene Prognosen je Vorlauf0–6; Kenntniszeit für zeitlich getrennte Prüfung. Historische Übernahme in begrenzten Schritten sichtbar; keine rückwirkend erfundenen Prognosen/Wetterdaten.
- Chargenangaben sind geprüfte Metadaten, keine Lagerbuchungen. Bei fehlendem Datum, unklarem Anbruch, anderem Prüftag oder verändertem Bestand keine Gerichtsidee daraus. Gerichtsidee ist keine Verwendungsfreigabe. Vorbereitung aus Artikelmengen/aktuellen Rezepten, Zeitaufteilung vor/ab17Uhr nach Zahlungszeit; keine Reservierungsanbindung behaupten.
- Details und Prüfgrenzen docs/ai-multiyear-kitchen-assistant-20261119.md. Technische Bereitstellung nur AI mit vorhandener Sicherung/Rückfall; POS, Windows/Offline und betriebliche Einkaufsfreigaben bewahren. Aktuelle Freigabe-/Livebelege im Paketdokument prüfen.

## Mehrjähriges AI-Lernen ausdrücklich gefordert — 18.11.2026
- Neueste Eigentümervorgabe: Lernfunktion ganz genau gestalten und Betriebe jahrelang beobachten können. Die Sechs-Tage-Vorschau ist nur der Planungshorizont, keine Begrenzung der Lernhistorie. Die bisherige bloße Ausweitung der Tageskorrektur genügt nicht.
- Zuerst langfristige, konto-/standort-/quellengebundene Betriebs- und Qualitätsdaten sowie Jahres-/Saisonvergleiche konzipieren, danach lernende Mehrtagesplanung. Herkunft, damaliger Kenntnisstand, wirksame Öffnungszeiten/Preise/Rezepturen und spätere Konzeptwechsel beachten. Fehlende Historie nicht erfinden; Mengen- und Preisentwicklung trennen.
- Aktuell höchstens180Tage Lernfenster und400Tage Verkaufsabfrage sind Auswertefenster, kein Nachweis einer Löschfrist. Keine bloße Fensterverlängerung als fertiges Langzeitlernen behaupten. Architekturentwurf und Umsetzungsreihenfolge: docs/ai-long-term-learning-20261118.md. Dieser Eintrag veröffentlicht noch keine neue Laufzeitfunktion.
- Vorhandene Einkaufs-/Zahlungsfreigaben, Kontentrennung, Windows-/Offline-Sperre und verschobene praktische Abnahme beibehalten. Frühere Prognosen unverändert lassen; Nachbewertungen mit damals verfügbaren Daten und getrennten Prognoseabständen durchführen.


## AI-Lieferantenrückmeldungen ausbauen — 18.11.2026
- Eigentümer bleibt bei AI und beauftragt die angekündigte Erweiterung der vorhandenen Lieferantenanbindung. Konkrete Lücke: ERP-Schlüssel hatten nur Einzelannahme/-storno; bestätigte gruppenweite Liefertermine, Nichtlieferbarkeit und Ersatzvorschläge sind jetzt über eng begrenzte neue API-Pfade vorbereitet. Bestehende Geschäftslogik verwenden, keine Herstellerzugänge oder Webhooks erfinden.
- Neue Vorgänge erfordern UUID requestId und confirmed:true. Kanonische identische Wiederholung liefert die dauerhaft gespeicherte Antwort; veränderte Daten409 und keine Rücksetzung neuerer Bestellstände. Aktive Lieferantenrolle und aktueller Schlüssel werden innerhalb derselben Transaktion vor jedem neuen Vorgang oder Replay erneut geprüft.
- Restaurantzustimmung, Wareneingang, Lagerkorrektur, Zahlungen und Provisionsausgleich bleiben außerhalb des Lieferantenschlüssels. Neue API-Sammelaktionen/Detailabruf maximal500Positionen; ältere Einzelaktionen kompatibel. Anleitung, Quellenvertrag und Prüfgrenzen: docs/ai-supplier-feedback-20261118.md.
- Windows/Offline bleiben gesperrt, praktische Inhaberprüfung später. Neue parallele PostgreSQL-Sitzungsprüfung im bestehenden POS/AI-Workflow tatsächlich bestehen lassen; technische Livebereitstellung ausschließlich über das vorhandene AI-Ziel, mit Sicherung und Live-Abgleich.


## Bringness AI: öffentliche Termine und Lernvergleich — 18.11.2026
- Eigentümer beauftragt nach akzeptierter POS-Artikeleingabe den vorgeschlagenen AI-Block: öffentliche Veranstaltungsdaten und Prognoseverbesserungen. Vorhandene AI-Planung weiterverwenden; Windows/Offline bleiben gesperrt.
- Öffentliche kulturdaten.berlin-Termine mit Quelle, Abrufzeit, Umkreis und gekennzeichneter GeoNames-PLZ-Näherung. Überlappende Seiten deduplizieren und Unvollständigkeit zeigen. Keine Restaurant-/Verkaufsdaten zur Quelle senden. Einfluss auf vorhandene Beschaffungsregeln benötigt die neue standardmäßig ausgeschaltete Standortwahl.
- Lernkorrektur aus frühen eingefrorenen Prognosen und abgeschlossenen POS-Tagen; mindestens42 geeignete Tage, chronologisch getrennte Prüfung mit mindestens5% MAE-Verbesserung, begrenzt±25%. Optionale Übernahme ersetzt heutige Szenariowerte; automatische Beschaffung und Folgetage behalten ihre bestehenden Regeln. Kein trainiertes Kundenmodell oder bestätigte Echtbetriebsverbesserung aus synthetischen Tests behaupten.
- Grenzen, Quellen und Abnahme: docs/ai-events-learning-20261118.md. Veröffentlichung ausschließlich AI über bestehenden Netcup-Weg; lokale Prüfungen, CI, Deployment und Live-Abgleich getrennt nachweisen. Praktische Inhaberabnahme weiterhin später.


## Zentrale Artikeleingabe — 18.11.2026
- Neue Eigentümervorgabe: Foto direkt bei der Artikeleingabe, Getränkepfand/Allergene & Zusatzstoffe/Verfügbarkeit dort kompakt zusammenfassen. Übersetzungszugang aus diesem Online-POS-Bereich entfernen; neuer Ort nicht beauftragt/festgelegt. Keine Übersetzungen löschen.
- Ein Einstieg „Artikelangaben“ je bestehender Kachel und Artikelauswahl unter Mehr → Artikel; Fotos dort inline statt separatem Fotofenster. Zusatzangaben schon vor Neuanlage auswählbar, tatsächliche bestehende APIs verwenden. Details docs/pos-article-entry-20261118.md.
- Windows/Offline bleiben gesperrt; Online-Modul dort nicht aktivieren. Keine produktiven Artikel/Fotos zur Abnahme schreiben. Teilfehler mit bekanntem Artikel-ID nur an verbleibenden Schritten fortsetzen; unklarer Neuanlagestatus sperrt Wiederholung bis zur Standprüfung.

## Artikelfotos prüfen und ergänzen — 18.11.2026
- Eigentümer meldet ein Problem mit Artikelfotos und beauftragt Prüfung/Ergänzung. Konkrete Lücke: normale Online-POS-Artikelanlage bot nur Bild/Emoji-Text, ohne Fotoauswahl; Admin-Upload beschränkte Originalfotos auf150KB. Neue Online-Fotoauswahl mit lokaler Verkleinerung/Vorschau, bestehende Artikel über ihr Menü „Artikelfoto“ bearbeiten/entfernen. Anleitung docs/pos-article-photos-20261118.md.
- Vorhandenes products.image_url und bestehende Betriebs-/Artikelstruktur verwenden. Keine Bilddaten als sichtbaren Text ausgeben; Preise, Varianten, Pfand, Warenkorb und Belege erhalten. Keine produktiven Testartikel/Fotos anlegen. Technische Abnahme mit isolierten Dateien/Daten.
- Windows/Offline bleiben gesperrt: neue POS-Fotobedienung und ihre Styles werden bei Download-/Desktopkennzeichnung nicht aktiviert; keine Desktop-/Offline-Dateien bearbeiten. AI und privater Modulberater bleiben außerhalb dieses Auftrags.

## Fortsetzung POS-Adminbackend — 18.11.2026
- Nach abgeschlossenem Steuerberaterblock beauftragt der Eigentümer die Fortsetzung. Konkrete Lücke: Legacy `/platform/overview` liefert numerische Systemkennzahlen, während POS-Admin Kunden-/Planlisten erwartet. POS verwendet dafür nun die eigene lesende `/platform/control/overview`; numerischer Altvertrag bleibt erhalten. Details docs/pos-admin-backend-20261118.md.
- Vollständige Gesamtzahlen getrennt von maximal 250 Kunden und jeweils letzter Zahlung; Ladefehler nicht als fehlenden Plattformzugang darstellen. Übersicht/Protokoll und Protokolldownload gegen verspätete Antworten nach Konto-/Zeitraumwechsel absichern; bestehende Berechtigungen beibehalten.
- Windows und Offline-Synchronisierung bleiben gesperrt; keine Bearbeitung. AI folgt erst nach POS. Kassen-/Kellnergestaltung und produktive Kunden-/Finanzdaten bleiben außerhalb dieses Blocks. Der Modulberater bleibt privat.

## POS-Backend und Steuerberaterzugang — Auftrag 17.11.2026
- Eigentümer beauftragt Weiterentwicklung des vorhandenen Backends und des Steuerberaterzugangs. Vorhandene Freigabelinks/Belegexporte übernehmen; gespeicherte Kassenabschlüsse und Positions-CSV ergänzen, Konto-/Betriebswechsel sowie aktuelle Sitzung/Freigabe serverseitig absichern. Keine zweite Backendarchitektur beginnen.
- Windows-Version und Offline-Synchronisierung bleiben ausdrücklich gesperrt; keine Bearbeitung. Bringness AI folgt erst nach POS. Technische Prüfungen eigenständig durchführen; praktische Inhaberabnahme bleibt auf später verschoben.
- Anleitung und Grenzen: docs/accountant-backend-20261117.md. Neue Kassenabschluss-API ist ausschließlich lesend, verwendet gespeicherte Abschlüsse, Berlin-Abschlussdatum und vorhandene Freigabegrenzen. Interne Formate, kein offizieller DSFinV-K-/vollständiger fiskalischer Z-Export.


## Öffentliche POS-Seite ausdrücklich live schalten — 17.11.2026
- Nach Klarstellung, dass die Website-Anpassungen bisher nur privat vorbereitet waren, beauftragt der Eigentümer ausdrücklich die Live-Schaltung der POS-Seite. Freigegebene Navigationsbereinigung und weißen Supportbutton mit Hilfe auf derselben Seite veröffentlichen; Details docs/pos-public-page-20261117.md.
- Die separate ursprüngliche Modulberater-Vorschau bleibt privat. Keine pauschale Übernahme ihres gestagten Integrationspatches, keine Berater-Dateien/-Links öffentlich veröffentlichen. Bestehende Preis-/Kauf-/Kassenfunktionen und serverseitige Supportberechtigungen erhalten.

## POS-Adminnavigation zusammenfassen — 17.11.2026
- Eigentümer beauftragt ausdrücklich kompakte, übersichtliche POS-Administration mit sinnvoll zusammengefassten doppelten bzw. versteckten Funktionen. Die Navigation verwendet sechs sichtbare Bereiche und kurze Unterauswahlen; keine Rückkehr zu vielen gleichrangigen Knöpfen plus verstecktem Mehr-Menü. Details: docs/admin-pos-navigation.md.
- Vorhandene Panel-/API-Rechte, Kundenfreigaben und ausdrückliche Schreibaktionen beibehalten. Plattformweite Kassen-/Geräte-Einstiege konsolidieren, eigene Betriebsansichten für Betriebsadministratoren erhalten. Markt/POS/AI und Kassen-/Kellneroberflächen bleiben getrennt; der bestehende schwarze/orange POS-Admin-Kopf bleibt bestehen.

## Dauerhafte Freigaberegel für beauftragte Live-Schaltungen — 15.11.2026

- Ahmet Kanal bestätigt ausdrücklich: Enthält ein Auftrag die Live-Schaltung, ist diese damit bereits freigegeben. Nach erfolgreichem Abschluss der erforderlichen Prüfungen selbstständig über den bestehenden Netcup-Ablauf veröffentlichen; keine zusätzliche routinemäßige Bestätigung beim Inhaber einholen.
- Veröffentlichung einschließlich bestehender Sicherung/Rückfallmöglichkeit und anschließender Live-Kontrolle vollständig abschließen. Commit, bestandene Tests, Deployment und Live-Abgleich getrennt und wahrheitsgemäß berichten.
- Diese dauerhafte Regel ersetzt ältere Vorgaben zum erneuten Warten auf Bestätigung für denselben bereits zur Veröffentlichung beauftragten Umfang. Eine ausdrücklich neuere Vorgabe wie „nur Entwurf“ oder „nicht live schalten“ bleibt maßgeblich.
- Fehlgeschlagene Pflichtprüfungen oder echte fehlende Zugänge bleiben Blocker; keine ungeprüfte Veröffentlichung. Nicht blockierte, autorisierte Arbeiten fortsetzen und offene Probleme sammeln. Der Auftrag zur Codeveröffentlichung ersetzt keine gesondert erforderliche Kunden-/Anbieterzustimmung, Zahlungsfreigabe oder Berechtigung zu destruktiven Datenänderungen.

Current consolidated handoff: [docs/PROJECT-HANDOFF.md](docs/PROJECT-HANDOFF.md). Read it after this file before continuing in a new chat. It records current access references/settings, live releases and IDrive activation; never contains secret values.

## Start here for every new development session

Use the existing repository and deployment configuration. Do not ask the owner to recreate an already configured server connection merely because a chat is new. Read this file, `.github/workflows/netcup-operations.yml`, and `ops/select-operation.js` before changing deployment configuration.

## Persistent access

- Repository: `akanal/Bringness-POS`.
- Production platform: Netcup. Railway is a previous platform; do not deploy there by default or remove it without a verified dependency and backup check and owner authorization.
- Existing automation: GitHub Actions workflow **Netcup operations**, `.github/workflows/netcup-operations.yml`.
- This workflow references existing repository Secrets `NETCUP_SSH_KEY` and `NETCUP_KNOWN_HOSTS`. Keep secret values in protected configuration; never copy them to chats, documentation, logs, or source files.
- Supported workflow operations: `status`, `backup`, `restart`, `deploy`; targets: `all`, `pos`, `ai`. Inspect the current operation selection code before triggering a request.
- The workflow uses an authenticated SSH server operation. A failed or unavailable VNC browser connection does not prove this automation is unavailable.
- Existing server application path: `/opt/bringness/app`; operation handler: `/usr/local/sbin/bringness-operations`; POS container: `bringness-pos`. Verify current server state before relying on older conversation reports.
- Public POS page: `https://bringness.de/pos/`; waiter page: `https://bringness.de/service/`.

## Verification and access limits

Read the workflow logs to confirm configuration readiness and successful authenticated operation. A workflow file alone does not prove that secrets are currently valid or that a deployment succeeded. HTTP 200 proves page reachability, not authenticated server access or functional correctness. Distinguish a committed change, successful tests, deployment, and live verification.

Browser sessions may expire. Preserve the existing server automation and connected account configuration rather than replacing them. If the current assistant environment lacks a required connector or permission, report that exact limitation; do not claim the server must be configured again. Never ask for passwords or private keys in chat.

## Working agreements

Continue authorized development autonomously and preserve established behavior and product decisions. Ask only for real missing access, required external approval, or an unresolved material decision. For the current display defect, remove only the unwanted six-character blocks; preserve POS/waiter logic, orders, data, and workflows. Verify the actual source before treating normal menu icons as the cause.

## Owner decisions confirmed 2026-10-11

- Ask the owner before changing visible design, colors, layout or interaction. Technical repairs may continue autonomously when the agreed design is preserved. The email-only invitation form and staff deletion action are explicitly authorized.
- Keep screen/background display content separate from product data. Product images render only as images in their intended field; image payloads must never be rendered as text. Verify image rendering before releases that affect it.
- Owners invite waiters with email alone; waiters provide their own names and personal access codes. Owners control restaurant permissions.
- Owners may revoke staff access or erase personal profiles with a deletion confirmation. Invalidate sessions and invitation/reset links; preserve orders, payments, receipts and required employment records using anonymized references where appropriate.

## Kellnerablauf bestätigt 2026-10-12
- Inhaber lädt per E-Mail ein. Kellner wählt Namen und eigenes Passwort, danach getrennte vierstellige Stempel-PIN mit Bestätigung.
- Passwort und Stempel-PIN können nur über getrennte, einmalige E-Mail-Links zurückgesetzt werden.
- Einstempeln ausschließlich an der Kasse mit Inhaber-/Kassensitzung; keine Stempelbuchung vom Kellnerhandy.
- Handy: Speisen und Varianten zuerst, zugewiesene Tische darunter, QR-Bestellungen bearbeiten darunter, Mehr als letztes für Signal/Steuerung. Küchennotizen pro Artikel.

- Kellnersignal: zwei Durchläufe, Startabstand fünf Sekunden, fallende Töne und synchrone Vibration. Optional melodischer Klingelton und Ansage „Sie haben eine Bestellung“; Ton und Vibration einzeln abschaltbar.
- Kellnerkopf ohne Begrüßung; Betriebsname und Abmelden ausschließlich in Mehr.

- Kellneransicht ohne Titel Service-Kasse. Speisemenü zuerst; Online/Offline in der schwarzen Kopfzeile (Dienststatus), Aktualisieren und Signal-Testmeldungen in Mehr. Bestellfehler bleiben an der Bestellung sichtbar.

- Kellner-Statuslampe: online grün, offline rot. Klingeltonwahl in Mehr: fallend, melodisch, Türglocke, sanfter Dreiklang, kurzer Aufmerksamkeitston.

- Mehr in der Kellneransicht: drei geschlossene Unterbereiche Mein Zugang, Klingelton & Vibration, Meine Dienstzeiten; Dienstplan innerhalb Meine Dienstzeiten.

## Owner scope confirmed 2026-10-12: Center and display control only
- Freeze the approved waiter app, POS interface, header and other POS areas. Do not alter their design, layout or behavior without explicit new authorization.
- Current work is limited to Center management/guest/kitchen/status/payment policy and the dedicated screen editor/player/backend. `pos/displays.js` is the dedicated display editor; do not modify `pos/app.js`, waiter/service files or shared styles for this work.
- Owners select onsite, online or guest choice per restaurant. Existing online policies are preserved until owners change them. Online choices require a verified merchant connection; the existing online checkout rollout switch remains unchanged.
- Onsite Center orders transmit ordering, preparation and pickup notifications; they do not initiate payment, generate a payment record or issue a paid receipt. Payment confirmation requires an actual payment linked to the same order, never a guest claim.
- A newly selected/uploaded single screen image or video displays indefinitely (`seconds:0`); switching to a timed playlist is explicit. A permanent item cannot be mixed with timed items. Preserve stable screen links and server media across restart.

- Kellner-Hintergrundmeldungen benötigen bestätigte Push-Registrierung; Fehler sichtbar unter Mehr. iPhone/iPad: Home-Screen-Web-App und Nutzerfreigabe. QR-Push mit hoher Dringlichkeit; vollständig ausgeschaltete Geräte empfangen keine Nachrichten.

- Push ohne konfigurierte VAPID-Keys: servergeneriertes Schlüsselpaar dauerhaft in waiter_push_identity, keine Schlüssel in Logs. Signal-Test sendet echte Push-Nachricht über den Server und zeigt Fehler; /health zeigt ausschließlich Bereitschaft.

- Kellnerkarten seitlich wischbar/aus Liste entfernbar mit Rückgängig, pro Mitarbeiter lokal gespeichert; Bestellungen/Küche/Abrechnung bleiben erhalten. Standby-Test nach 15 Sekunden trennt Anbieterannahme von Handy-Anzeigebestätigung. Diagnose maximal fünf Minuten im Speicher, bei Serverneustart erneut testen.

- Mehrere Kellner je Tisch/Bereich: Auswahl mit Häkchen, gemeinsamer Zugriff/QR-Push. waiter_employee_id bleibt Erstzuweisung, waiter_employee_ids speichert weitere IDs; aktive Kellner desselben Restaurants prüfen, Entzug/Sperren räumt beide Felder auf. Bestehende Einzelzuweisungen bleiben erhalten.

- Tischansichten POS/Kellner zeigen ausschließlich offene Bestellungen; bezahlte/stornierte Aufträge automatisch ausblenden. Belege und Abrechnungsdaten dauerhaft erhalten, kein Löschen von Bestellungen.

- Tresen: Gesehen ist Lesebestätigung; Abholbereit – Gast benachrichtigen ist serverseitige Freigabe direkt an der QR-Bestellkarte. Bezahlte, noch nicht abholbereite Tresenaufträge bleiben dort sichtbar. Kunde erhält Anzeige/Ton auf offener Bestellseite ohne App-/Push-Pflicht; Rückkehr-URL trägt Bestellcapability für Neuladen auch ohne SessionStorage.

- Abholbereit-Freigabe sowohl QR-Liste als auch geöffneter Tisch in POS/Kellner; APIs liefern Service-Modell/Abholstatus. Bezahlte Tresenaufträge bis Freigabe sichtbar, bereits bezahlte Beträge nicht erneut offen summieren.

- Kunde darf optional Abhol-App/Home-Screen-Web-App nutzen und explizit Push erlauben. /tisch/sw.js empfängt Abholmeldung im Hintergrund; Zustimmung je Bestellung, widerrufbar, Zuordnung maximal 24 Stunden. QR-Push-Worker persistent, Sendestatus/Retry in qr_guest_push, bestehender Center-Push-Schalter unverändert. iPhone: vom Home-Screen starten; Android auch Browser-Push.

- Korrektur 2026-10-13: Kunde soll keine App hinzufügen. Kein Installationsangebot/Manifest in Kundenseite. Android: freiwilliger Browser-Push. iPhone ohne bestehende Home-Screen-App: offene Bestellseite nötig; keine Zusage für Sperrbildschirm-Web-Push. Andere Kanäle erst mit geklärtem Anbieter/Kosten/Einwilligung.

## Owner package boundaries confirmed 2026-10-13
- Download base: 399 EUR net once; online base: 29.99 EUR net/month. Optional table-QR subscription: 29.99 EUR net/month for either base or restaurant.
- QR addon enables table ordering and service access, never Center, display control or personnel management. Center remains exclusive to restaurant. Preserve approved guest/waiter QR, reservation and counter/pickup workflows.
- Cancellation takes effect after the paid period: base packages lose table access/new QR ordering, retain ordinary POS and all stored orders/receipts. Restaurant keeps its tables.

## Fiskaly TEST onboarding 2026-10-14
- Dedicated owner/admin page: /pos/fiskaly-test.html; API /api/v1/fiskaly-test. TEST credentials only, authenticated connection check before encrypted persistence. No secrets or provider tokens in browser storage, responses, logs or source.
- Credentials are company-scoped in fiskaly_test_credentials. AES-256-GCM uses FISKALY_CREDENTIAL_KEY, otherwise existing PASSWORD_PEPPER or DATABASE_URL, with company binding. Preserve the encryption configuration across deployment; changing its source requires credential re-entry or a planned migration.
- Owner authorized TEST-TSE provisioning and one synthetic 10 EUR cash/normal-VAT signature on 2026-10-14. fiskaly-sandbox.js persists resource IDs, encrypted PUK/PIN, stages and sanitized signature proof separately in fiskaly_test_setup; never writes sales, orders, payments or receipts. Advisory lock serializes workers; restart reuses fixed IDs/revisions. No LIVE activation or contract.
- server/fiskaly-test-request.json identifies the specifically authorized API key by SHA-256 fingerprint, never plaintext credentials. Automatic onboarding runs only for exactly one matching configured company and request once. Other companies must explicitly start via authenticated POST /api/v1/fiskaly-test/setup. /health/fiskaly-test reports only aggregate state, technical phase and safe error code of this authorized rollout, no tenant IDs/secrets/proof. Detailed state/proof remain owner/admin-only. Preserve local TSE and approved POS/waiter/guest flows.

## Waiter absence and push scope 2026-10-14
- Owner authorized waiter standby-signal repair plus sickness, return-to-duty and vacation planning under Meine Dienstzeiten. Customer pickup notification remains unchanged.
- QR waiter pushes persist atomically with orders in waiter_order_push; explicit VAPID identity, high urgency, 30-minute expiry, bounded retry, stable order notification tag. Renew handset subscription on foreground/recheck instead of trusting the session cache indefinitely. Actual Samsung standby display still requires a handset test; provider delivery is not proof of audible display.
- staff_absences stores kind/dates/status only, no diagnosis. Waiters may report only their own sickness/return/request vacation. Owner/admin sees in-app events and receives queued email. Owner approves vacation and explicitly opts staff into replacement availability; administrative writes require existing personnel unlock.
- Reassignment preserves original shift owner, respects role, availability, absences, no overlapping shifts, 11-hour spacing, maximum 8-hour shift and conservative 40-hour nearby-workload cap. No suitable candidate means clearly open shift. Return restores original future schedule where conflict-free; never invents stamping entries or guaranteed staffing.

## Mail templates confirmed 2026-10-14
- Keep noreply@bringness.de as the configured sender. All application mail includes formal support text and Reply-To info@bringness.de; mailbox reception is a separate unverified setup.
- Application-owned templates render before Brevo SMTP submission, no Brevo API/template IDs or credentials in source. Invitation/password/PIN preserve existing one-time links and expiration.
- Paid platform billing events queue a deduplicated invoice PDF to the active account owner. Failed recurring payments only: one reminder after seven days; exact amount/subscription/status verified against Mollie immediately before sending, suppress after confirmed later subscription payment and on canceled/resolved events. No abandoned checkout reminders, fees, new debits or fabricated invoice numbers.
- billing_mail_events starts with future webhook events; no bulk historical mail. Preserve encrypted transactional queue, retry and ambiguous-submission review.

- 2026-10-14: Owner authorized subtle category colors in POS and waiter view. Shared stable category-ID palette; selected state remains explicit with border and weight. Preserve menu/order behavior.

- Waiter categories: owner authorized native horizontal swipe and dark selected category with white text, orange underline and check. Preserve horizontal scroll position when category contents rerender; POS category style unchanged.

## Hardware TSE procurement and deferred website follow-up 2026-10-14
- Owner wants permanently offline Windows POS supported by tested local hardware TSE. Swissbit Hardware TSE 2 USB is an evaluation candidate, not an integrated or released device.
- Integration/reseller inquiry sent to official sales@swissbit.com on 2026-10-14, requesting Windows SDK/redistribution terms, evaluation device, small-volume prices, lifetime, supply and support terms. Await actual response; do not invent contract or pricing.
- At the next website editing session, revisit the Download/pricing TSE section. After supplier conditions and Bringness compatibility are confirmed, offer a direct link to the exact approved model first; own accessory sales are a later option once procurement/delivery/support are settled. No immediate shop implementation requested and no premature purchase recommendation.
- Existing public price/download and pre-payment notices disclose separate hardware procurement and unfinished offline/TSE integration.

## TSE navigation confirmed 2026-10-14
- TSE belongs inside Settings, removed from More. Settings retains existing administrative PIN and manager/owner authorization. TSE direct module entry also requires the same administrative unlock; preserve timeout and lock on leaving protected modules. Service panel remains unchanged.

## Modular sales model confirmed 2026-10-15 (supersedes old restaurant package boundaries)
- Two base products only: online 29.99 EUR net/month and Windows download 399 EUR net once. Retire restaurant tariff for new purchases; never reprice or revoke existing subscriptions automatically.
- Base includes ordinary cash register and necessary administration only. Tables, kitchen, table QR, display control and personnel are separately bookable paid modules, including for download base. Tables and kitchen are independent modules; no generic restaurant package. TSE separately priced once supplier terms are known, not a claim that fiscal protection is optional for production.
- Preserve existing functional implementations, UI workflows, stored orders/receipts/employees and prior data. Change only module allocation, entitlement checks and booking/activation.
- Module booking/management belongs in Settings, requires owner role plus existing service/administrative PIN. Send time-limited single-use confirmation to verified owner email. Email GET must not itself activate purchases. Show exact product, price and duration; activate paid modules only after explicit confirmation and verified provider payment. Staff cannot book modules or incur charges.
- Prices for new modules remain proposals, not approved live charges: tables 9.99, kitchen 9.99, displays 9.99, personnel 14.99 EUR net/month. Existing QR proposal 29.99 EUR net/month. No guessed final prices or automatic billing migration.

## Owner correction: TSE included in online base 2026-10-15
- Supersedes the separate online TSE pricing decision above: online base stays 29.99 EUR net/month including Cloud-TSE, not a paid optional module. Supplier contracts/pricing and real payment/server/support costs still require margin validation; no claim of live fiscal readiness.
- Download base stays 399 EUR net once; inclusion of physical TSE has not been decided. Keep hardware procurement costs separate pending confirmation.

## Final online base price confirmed 2026-10-15
- Owner explicitly approved publishing 34.99 EUR net/month (41.64 EUR incl. 19% VAT) for new online base purchases, including Cloud-TSE. Supersedes 29.99 online base. Existing customer subscriptions and agreed special prices remain unchanged; recurring amounts continue from the paid transaction/provider contract. Download remains 399 EUR net once; QR price is unchanged. Clearly disclose that productive TSE activation remains pending. Modular sales migration is a separate unfinished change; do not describe it as deployed based solely on this price update.


## Owner final modular catalogue confirmed 2026-10-17
- Supersedes earlier proposals: online base 34.99 EUR net/month, Windows download 399 EUR net once. Both base licences allow the same monthly addons. Retire restaurant_monthly from new purchases only; preserve existing contracts and stored business data.
- table_management_monthly: 9.99 EUR net/month, independently bookable without QR.
- table_qr_monthly, counter_qr_monthly, center_monthly: three distinct systems, each 29.99 EUR net/month, each requires the table module plus a base licence. Preserve Center separation from the other QR systems.
- personnel_monthly and kitchen_monthly: each 9.99 EUR net/month, independently optional; neither belongs in the ordinary base POS. A retail/newsagent base has no kitchen.
- Booking starts in protected owner settings with administrative PIN, time-limited single-use owner-email confirmation and verified provider payment. No automatic migration or repricing of existing subscriptions.
- Owner explicitly authorized publication of these exact prices and modules in this session; no further routine confirmation is needed.

## EAN-Scanner owner approval 2026-10-17
- Separate optional ean_scanner_monthly module, 9.99 EUR net/month; feature ean_scanner. Online and download bases, no table requirement. Hardware separately procured, keyboard-wedge scanner with Enter supported. Public compact price card and POS licensing card required.
- Code assignment is restaurant-scoped, validated EAN/GTIN 8/12/13/14 including check digit and leading zeros. Existing product assignment or explicitly entered new name/price/tax; no automatic product/price database. Owner/admin plus existing PIN required to assign. Paid module plus base enforced server-side.
- Known scan adds to ordinary cart; repeated scans increase quantity. Unknown/unavailable code never automatically sells. Offline sales use immutable synchronized barcode/catalog entries and bounded module validity; offline unknown codes require online assignment/sync. No checkout/receipt logic replacement.

## Owner module booking safety confirmed 2026-10-17
- Active addon cards move from available offers to Meine Module with status, price and management; public prices stay visible.
- Prevent duplicate purchases server-side, including simultaneous tabs/devices, pending payments, ambiguous provider replies and paid periods after cancellation. Never rely on hiding buttons alone.
- Display control price confirmed separately: 14.99 EUR net/month, not 14.90; feature display_control, base required, no table dependency. Preserve legacy restaurant display rights and all stored screens/media. Paid module gates both editor and public player/media.

## Formal email address confirmed 2026-10-17
- Owner confirmed successful receipt and flow of the owner/module approval email. This is delivery feedback for that test, not proof of all recipients or purchases.
- Always address recipients formally with Sie/Ihr in Bringness POS and AI emails, including subject, HTML and plain text. Preserve links, expiry, approval and payment behavior.

## Free Händler option approved 2026-10-18
- Under Mehr → Händler, freely switchable without a paid addon. Operator-defined independent wholesale gross unit prices and quantity tiers, large quantities, recipient-bound DIN-A4 invoices with the existing receipt identity and QR. Preserve ordinary POS prices/cart, paid modules and provider safeguards.
- The eight uploaded retail POS photos are functional references, not an instruction to copy their old visual design. Modern dedicated trade view is authorized; unrelated POS/waiter design remains frozen. First accepted block: wholesale prices/tiers and A4 invoice; remaining photo functions require explicit status tracking.

## Discounts and parked bons approved 2026-10-18
- Owner authorized cart-wide EUR/percentage discounts and named server-side parked bons for ordinary POS and the free wholesale view. Preserve existing licensing, ordinary unit prices, provider/card guards and Windows offline behavior.
- Discounts must be validated/calculated server-side and allocated to original lines cent-exactly across VAT rates; preserve original unit prices and record the adjustment in receipts, exports and prepared fiscal data before the receipt INSERT trigger runs. Positive remaining sale total required.
- Parking is an unpaid draft, never a payment/order/receipt. Tenant/restaurant scope, optimistic update versions and an atomic paid transition prevent duplicate settlement of a resumed bon. Retain uncertain save/payment request identities across retries.

## Retail/trade separation confirmed 2026-10-18
- Free Händler option is optional and defaults off per restaurant. Owner/admin enables it in protected Settings using the existing administrative PIN; no paid addon, email purchase or charge. Only enabled restaurants show Händler under Mehr. Server checkout rejects new trade sales while disabled; already committed request replays remain valid. Disable never erases tiers, drafts, orders or receipts.
- Pfand/Leergut belongs in ordinary retail (including newsagents selling drinks) AND wholesale; wholesale additionally needs large quantities/crates. It is still an open development item, not implemented by this toggle. Retail discounts and parked bons remain independent of trade activation.
- Eight reference photos were re-inspected against main 19051bc; see docs/retail-trade-gap-20261018.md for explicit implemented/partial/missing status. Do not label photo functions complete based on menu entries. Next blocks: customer master records/outgoing delivery notes, deposit/returns in both modes, full cash opening/closing and reporting.

## Customer/delivery block authorized 2026-10-18
- Preserve the agreed order: customer master records and outgoing delivery notes precede deposit/returns and cash closing. Customer administration/delivery notes are independent of the optional free trade toggle; wholesale can reuse saved recipients.
- Delivery notes are unpaid quantity documents, not invoices, sales or stock dispatches. Retain immutable sender/recipient/product snapshots and durable request identities. Preserve ordinary receipt versus trade A4 invoice behavior.
- Owner deferred deployment after the trade-toggle SSH timeout. Do not merge/deploy this new block without release authorization. See docs/customers-delivery-20261018.md for verified status and limits.

## Cash closing block authorized 2026-10-18
- Owner authorized cash opening/closing, deposits/withdrawals, counted cash and differences for retail and trade; live publication remains deferred.
- See docs/cash-closing-20261018.md for server-arrival assignment, offline/unassigned-payment limits and verification. Do not describe this as a complete fiscal Z report.
- Current cash branch depends on unmerged customer/delivery PR #90. Owner subsequently explicitly authorized GitHub storage of the cash and invoice work; remote head 5260050 contains both. GitHub saves of agreed development are authorized without repeated routine permission. Production merging/deployment remains separately deferred.

## Wholesale corrections confirmed 2026-10-19
- Owner requires an independent running invoice series for wholesale versus ordinary POS. New trade sales use HR-year-counter from trade_invoice_number_seq; retail retains BN and receipt_number_seq. Existing receipts and replayed requests keep their original number, no retrospective renumbering. The counter is global like the existing retail sequence and does not reset annually; PostgreSQL sequence gaps after rollback are possible.
- Unconfigured wholesale articles must provide an active route to PIN-protected price setup, never silently inherit retail prices or book a zero-price sale. Keep stored trade recipients reusable through customer records in a compact collapsed panel. New changes require separate production release authorization.

## Deposit/returns block authorized 2026-10-19
- Owner requested discreet Pfand/Leergut for ordinary online POS and wholesale, including per-article/per-package quantities, automatic separate charges, original-price returns, checkout credit or cash refund, receipt and cash-report separation. No production release authorized for this new block.
- Configure explicit gross cents, units and tax in protected owner/admin settings with session-bound administrative PIN; no guessed tax rates or automatic retail-price change. Discounts apply only to merchandise. Keep immutable charged unit/tax/quantity snapshots; never reprice returns from the current product rule.
- Credit returns inside the checkout transaction with original-line quantity limits; pure payouts require an open cash session with sufficient recorded cash. Persist and replay request IDs; no refund twice after uncertain network acknowledgements. Rule changes and return identities are retained.
- This block is online POS only. New Windows offline snapshots exclude configured deposit articles; a still-valid immutable catalog containing the article blocks configuration changes until expiry. Historical verified offline imports remain unchanged. QR/table writers reject newly configured deposit items rather than selling them without deposit calculation.
- Separate return journal for owner and scoped read-only accountant grants marks credit already included in a sales receipt to avoid double deductions. No productive TSE activation, full fiscal Z or official DSFinV-K claim. Returns without an original Bringness deposit record remain unsupported. See docs/deposit-20261019.md.

- Deposit release also requires the backward-compatible AI sales/forecast readers that exclude null-product financial lines. Deploy the AI reader update before enabling deposit configuration; preserve existing supplier/provider/runtime settings. No new AI feature activation or external procurement.

## POS colour coding approved 2026-10-20
- Owner approved consistent POS colour coding: orange primary actions, soft blue selection/management, green confirmed states, red errors/destructive actions. Preserve table/connection status meanings and plain document/print styles. Keep labels alongside colours.
- Customers and delivery notes belong inside Händler; remove the duplicate Mehr menu entry. Existing bookmarked customer route remains compatible. Owner authorizes publication after successful checks without another routine confirmation.

## Simple drinks deposit approved 2026-10-20
- Configure beverage deposit in the product three-dot menu: enable, gross amount with presets, explicit tax selection. Remove the old multi-field settings card. No name/category heuristic restricts products; the owner selects which drink carries deposit.
- Preserve recorded charges, original-price returns, audits, PIN, uncertain-payment protection and existing multi-unit rules. New rules use one unit, existing units/labels/tax persist. No automatic tax assumption or live payment test.

## Native modal administrative PIN fix 2026-10-20
- Native dialog.showModal makes body siblings inert regardless of z-index. Mount the existing personnel overlay inside an open native dialog when present so administrative PIN entry remains visible and interactive. Escape cancels only the PIN gate; a cancelled/incorrect PIN never writes a deposit rule.
- Browser regression must exercise actual personnel.js (not an always-true unlock stub), cancelling then retrying with wrong and correct fixture PIN and checking the session-bound unlock header on exactly one write.

## Basket deposit display and compactness approved 2026-10-20
- Owner screenshot has 3 drinks at 2.99 = 8.97 plus 0.75 deposit already in 9.72 total. Show deposit separately in the basket with quantity, unit and line total; do not charge it a second time or change historical documents. Keep deposit display rows separate from clickable merchandise rows/numpad quantities.
- Remove the two lower sales-tool panels from the basket; retain their functionality under Mehr > Kassenoptionen. Remove the initial keypad instruction but retain actual validation/status messages. Reduce internal basket spacing.

## Aggregated deposit and direct keypad approved 2026-10-20
- Retail basket shows one total line labelled Pfand, independent of product names or tax groups. Underlying immutable charge/tax records and receipt positions remain unchanged.
- Keypad applies every digit/backspace immediately. Remove its Übernehmen action. Clearing cash tender clears the stored amount; clearing a selected quantity removes only that article. Quantity edits recalculate deposit and total.
- Payment button availability must recover after async deposit load and basket edits, while retaining busy-state, uncertain-payment replay and pending-refund protections. Card payments still require the established verified terminal integration.

## Deposit pieces and cash difference approved 2026-10-20
- Keep one Pfand total, additionally show the charged piece count across all configured products (including their configured unit multipliers). Counts do not alter amounts or historical charge/return records.
- Keypad tender summary shows Noch zu zahlen for underpayment and Rückgeld for overpayment, calculated in integer cents against the total including deposit/discount. A typed zero shows the full amount due; clearing the field hides the summary. Never accept an underpayment or create another payment to display the difference.

## Navigation, PIN scope and deposit grouping approved 2026-10-20
- Always start at Kasse, ignoring stale view URLs and payment-return auto-navigation; billing state still comes from the server. Subsequent bootstrap refresh preserves the current view. Artikel opens its permanent product form directly on the first click; late billing/PIN responses cannot supersede newer navigation.
- Additional administrative PIN protects Einstellungen, not ordinary module navigation, authenticated owner/admin personnel operations, barcode/deposit assignment or wholesale price edits. Keep session validation, owner/admin roles, tenant isolation and audit. Restaurant branding/mode/QR settings, billing-profile changes and contractual module approval retain their established extra authorization. Personal employee stamping PINs remain unchanged.
- Group basket deposit lines by charged unit amount across products. Different amounts get different lines with count and unit price; preserve immutable tax-specific backend records. Credits remain separately identified.

## Receipt deposit grouping approved 2026-10-20
- Group receipt/PDF/QR display deposit rows by charged unit amount across products and put them after all merchandise, before totals. Different amounts remain separate; return credits remain distinct. Labels are Pfand and Pfandrücknahme.
- This is presentation only: preserve original order items, charge/return identities, payments, discounts and per-line VAT rounding. A4 net rows sum original net amounts; a mixed-tax deposit group explicitly marks its unit price as gross. Previously downloaded PDFs remain unchanged; a newly rendered document uses the updated layout.

## Recipient address plausibility approved 2026-10-20
- Red field/text warnings compare German postal codes and city against a bundled GeoNames reference in customer, delivery and trade recipient forms and delivery preview. Missing street/house-number components are flagged. This is not street/house-number existence or deliverability verification; state that limitation in the UI.
- No customer address/name/email is sent to an external provider. `/api/v1/address-check` is authenticated owner/admin/manager-only, bounded, read-only and returns no customer records. Unsupported countries, missing reference data and network failures are unverified, never successful validation.
- Warnings are advisory because aliases, special postcodes and source gaps exist; do not change recipient values automatically or gate a cash sale on lookup availability. Keep uncertain delivery/payment replays immutable. Source, date, license and regeneration instructions are in server/data/README.md.

## Compact delivery address approved 2026-10-20
- Delivery-note preview recipient inputs have no ordinary underline, tight line spacing and PLZ/Ort on one row. Keep direct editing, accessible focus outlines and the red invalid-address borders/text. Scope this styling to the preview address, not product search or ordinary recipient forms.

## Smaller delivery window approved 2026-10-20
- Reduce delivery preview text to 13px with compact padding/headings and remove the artificial minimum paper height. Keep the window within the viewport; long documents scroll without discarding rows. Article rows alternate light gray/white in preview and printed delivery notes. Preserve editing and red address warnings.

## Weak photographed-document OCR follow-up approved 2026-10-21
- For low-confidence OCR, a bounded sparse second pass may reconstruct observed horizontal fragments only if confidence improves and every already recognized quantity/unit occurrence survives. Preserve the previous OCR text across draft reloads and show it in the existing original-text disclosure. No image crop or external OCR service.
- Labelled delivery dates in joined columns may be proposed; conflicting or invalid dates remain empty. Invoice references are not delivery-note references. Keep exact-name matching, unknown net prices, manual review, tenant/stock/payment guards and immutable completed imports.
- Real-photo evidence and remaining practical limits are in docs/real-document-check-20261021.md. Languages, Windows signing and simplified deposit returns remain paused; owner confirmed Mollie test/activation success, not productive payments.

## Owner continuation confirmed 2026-10-21: development now, acceptance later
- Keep one deduplicated practical acceptance checklist at docs/test-backlog.md. Further functional/device acceptance is deferred by the owner while development continues. Do not describe already implemented Offline/Admin/Accountant/AI functions as missing development.
- Time input and display use explicit 24-hour HH:MM without AM/PM, independent of browser locale. Preserve the existing device-timezone-to-UTC conversion for dated events and shifts. Further form changes stay on a development branch until their deferred acceptance is complete; no untested live publication.
- Mollie test/activation is owner-confirmed. Windows signing and productive TSE remain dependent on their separately deferred external prerequisites.

## Automated verification resumed 2026-10-21
- After the owner requested execution, automated development checks were resumed for PR112 and stacked draft PR113. Preserve the current evidence in docs/development-validation-20261021.md and practical-only rest points in docs/test-backlog.md; do not describe all functional tests as still deferred.
- PR113 branch fix/offline-payment-recovery-20261021 contains original-catalog payment recovery, active-company/device history/export/replay boundaries, short-lease refresh and atomic local view reads. Source/test checkpoint is 88c32b17d684f436769517b54ad917f9b341f70e. No productive deployment or public installer release is implied.

## Local collection resumed by owner 2026-10-21
- Latest owner instruction: collect the next ten development blocks locally, without upload or deployment. Additional functional tests remain deferred. Syntax/patch checks are allowed and must not be described as functional acceptance.
- Preserve previous eleven local commits at 65efc5b on fix/stock-queue-fairness-20261021. The next collection is on work/stock-recovery-next-ten-20261021, described in docs/local-stock-next-ten-20261021.md with shared deferred cases under T04/T12.

## Fifth local stock development package
- Continue local collection without GitHub upload or deployment. Latest package builds on 0191c20 in work/stock-arithmetic-fifth-ten-20261021; preserve all previous local commits.
- docs/local-stock-fifth-ten.md records ten related arithmetic/authority changes. Physical signed stock remains supported. A financial refund still does not imply returning unused ingredients. No new module, layout, provider, or contractual change.

## Local sales stock ledger continuation 2026-10-22
- Local branch work/sales-stock-ledger-next builds on 0e13528. Preserve prior packages; no upload/deployment.
- Sales use exact ingredient accumulation followed by the existing nearest rounding (negative exact halves toward zero); kitchen keeps its separate upward rounding. Reversals use immutable saved effects, never the edited recipe. Financial refunds do not imply ingredient returns.
- Evidence and limitations: docs/local-sales-stock-ledger-next.md; deferred acceptance remains consolidated in docs/test-backlog.md. Local automated checks passed; true parallel-session authority checks and device acceptance remain open.


## Wholesale invoice QR continuation 2026-10-22
- The owner requested a QR code that opens the concrete stored invoice. A4 invoices use a separate random `receipts.invoice_public_token`; never reuse the ordinary `public_token` or receipt/order IDs for access to recipient details.
- The authenticated invoice download assigns the invoice capability once, with active owner/admin/manager session and tenant checks under shared user/session locks. Repeated/concurrent downloads reuse it. Existing receipts are not bulk-published.
- `/rechnung/:token` is a read-only PDF capability route for exactly one stored trade invoice. It uses immutable recipient/seller snapshots and actual stored payment records, has no listing operation, and sends no-store/noindex/no-referrer headers. Ordinary `/beleg/:token` links remain unchanged. Do not log capabilities or copy them into source.
- The nullable column and unique partial index are added by `migratePublicReceipts`. Preserve the column across releases; already downloaded PDFs retain their previous QR, while a newly rendered A4 invoice receives its dedicated link.
- Verification: `server/trade-invoice-link.test.js`, PDF tests and `server/ai-tests/trade.mjs` cover invalid links, capability separation, retained invoice identity, concurrent reuse, revoked-role issuance and safe renderer failures. A real handset camera scan remains a device acceptance task.

## Customer picker and bank-field simplification approved 2026-10-23
- Remove the separate customer search field/button. Keep saved-customer selection, address reuse and versioned save/update; preserve the backend search API for existing consumers.
- Seller BIC is optional and distinct from the German bank sort code (BLZ). Explain this beside the field, accept formatting spaces, and report numeric eight-digit sort-code input clearly. Never silently replace or discard a bank reference or weaken IBAN checksum validation.

## Seller address and payment feedback correction 2026-10-23
- Keep a seller-company address editor in wholesale Customers & Documents using the existing billing profile endpoint and management authorization. Saving it must retain the current cart and customer; never copy customer data into seller fields.
- Cash confirmation failures stay visible in the open invoice draft. Close the draft only after success; disabled/blocked checkout must return an explicit failure. Keep existing immutable uncertain-payment replay and server confirmation checks.

## A4 barcode, address warning and compact deposit revision approved 2026-10-23
- Owner replaced the A4 invoice QR with a linear barcode of the exact immutable invoice number, above the customer address. Use Code 128 to retain letters and hyphens; do not invent an EAN-13 number or encode a URL. Thermal/public ordinary receipt QRs remain unchanged. Existing invoice capability routes remain compatible with previously downloaded documents.
- The inline seller company address uses the same advisory PLZ/place checks as customer addresses, including visible warnings and clearing on edit. Do not rewrite addresses from reference data or treat the plausibility reference as proof.
- Display financial deposit/return rows with smaller regular type and reduced height on A4 and its draft; merchandise styling, grouped amounts, tax rounding and recorded payments stay unchanged.
- Verification includes exact-number decoding of a rasterized generated PDF with independent ZXing, PDF one/multipage layout, compact-deposit totals, company PLZ/Ort warnings and historical invoice access tests. Actual printed-device scanner acceptance remains a device check.

## Compact invoice archive and barcode lookup approved 2026-10-23
- The invoice barcode contains the invoice number. In Customers & Documents → Archive, focus the invoice-number/barcode field and scan using a keyboard-wedge scanner followed by Enter, or type the number. A unique exact match opens its saved PDF; partial queries show up to 20 scoped results. Never load every invoice by default; keep delivery notes collapsed and only the latest-sale shortcut on the sales view.
- Search is server-side, parameterized and applied before the limit; preserve tenant/restaurant/role checks and legacy API listing callers. Ignore stale replies and stale PDF openings after edits/navigation. Do not turn an archive lookup into a financial write.
- Do not add deletion for issued/booked invoices. Corrections or cancellations require preserved original records and an auditable process; no new cancellation workflow is implied by the search change.

## Permanently visible invoice scanner field approved 2026-10-23
- Put the invoice-number/scanner search directly in the wholesale sales panel above deposit returns, outside collapsed Customers & Documents/Archive sections. Archive redirects focus to this same field; never duplicate it or fetch all invoices on initial render. Select its existing contents on focus for the next scan.


## Unpublished collection requested 2026-10-23
- Owner explicitly wants to collect changes in code and not upload or deploy until their later signal. This supersedes previous automatic live-release requests for the new package. Do not push main or trigger deployment for this collection.
- Variant extra rows keep the remove button directly beside the name/price, with an 8px gap, aligned and wrapping on narrow screens.
- Deposit return keeps the existing original-receipt lookup, quantities and explicit cash-payout or cart-credit choice. Enter in original receipt input performs lookup. The standard reason is retained behind “Grund ändern”; archive controls are collapsed. Credit removal is shown only with credit; local-reset recovery only with a pending request. Preserve durable request identity, replay, settlement lock and server verification.
- Local checks passed: deposit UI including recovery visibility and Enter lookup; trade UI; customer/delivery UI and database integration; Center simple UI/onsite database flows; display persistence; 68 Center/display/owner unit checks and 61 AI demand/forecast/procurement/authorization checks. No physical scanner/display acceptance or real sale was performed.
- Full issued-invoice cancellation remains unimplemented. Existing open-order cancellation is not an issued-invoice reversal. A future implementation needs immutable linked reversal documents, request idempotency, tenant/PIN authorization, accounting/cash movements, inventory/deposit reversals, and explicit provider refund handling. Do not claim a cancellation button exists or delete original invoices. No real invoice was canceled in this collection.


## Local invoice cancellation review 2026-10-23
- Continued owner-authorized local development; no upload or deployment. Stored invoice dialog now offers “Storno prüfen”, explicitly a read-only preparation, not an issued reversal/refund.
- GET /api/v1/trade/invoices/:receiptId/cancellation-review requires active owner/admin/manager access and company-scoped wholesale receipt. All writes return 405. A repeatable-read read-only transaction collects original line/payment/discount/deposit data consistently; no number allocation, stock event, cash movement or payment write.
- Negate already-rounded historical net/tax/gross values; do not re-price, recompute negative rounding, or equate financial refund with ingredient return. Check paid status, line/payment reconciliation, non-cash methods, already returned deposits and credited deposit returns. Every response has status review_only and canCancel false even when amounts reconcile.
- UI escapes stored text, rejects mismatched receipt identity, displays errors and ignores replies after dialog close. The PDF remains available; responsive modal bounds checked at 1366/390px in actual Chromium with a fixture PDF.
- Verification: 12 focused cancellation/PDF/receipt-line unit tests; actual HTTP/database wholesale integration (including unauthorized, wrong-role, foreign-company and write denial); invoice UI with failure/retry, text injection and late response checks; Chromium scan/review/close/responsive test. No production mutation or physical-device acceptance.
- Actual linked reversal issuance, idempotent cash/provider refund booking and accounting integration remain to implement. Do not advertise this review as completed invoice cancellation.


## Local ten-step cancellation-draft block 2026-10-23
- Owner requested continuation in groups of ten. Continue collecting locally; no GitHub upload or deployment until a new live instruction.
- Completed: (1) receipt-linked draft schema, (2) immutable financial review snapshot and author/time, (3) bounded reason validation, (4) owner/admin + session-bound PIN enforcement, (5) fresh locked session/role validation, (6) request/receipt deduplication with PostgreSQL advisory locks and unique constraints, (7) reload-safe pending request identity, (8) saved draft reopening, (9) explicit draft-only UI/error/closed-view handling, (10) unit/HTTP/database/UI/native-browser verification.
- GET/POST /api/v1/trade/invoices/:receiptId/cancellation-draft; one draft per receipt, unique company/request identity. Same body replay returns stored draft, conflicting request/reason returns 409. GET retains owner/admin/manager read scope; POST owner/admin only. No update/delete or financial execution endpoint added.
- Storage failures roll back. Draft creation requires review without issues. Stored snapshots remain the historical draft, not proof that a later execution is still permitted; execution must freshly verify all payment/deposit/accounting state.
- `trade-cancellation.js` loads with the wholesale scripts. Review exposes the draft area; saving requires a reason and the existing administrative unlock. Lost replies preserve the exact body locally before sending. Reopening retrieves the server draft. Validate receipt/request identity before acknowledging even a closed dialog response; do not erase another pending local identity.
- Checks passed: 10 focused unit tests, actual HTTP/PGlite trade integration including migration re-entry, missing/wrong PIN, manager/role revocation, foreign tenant, payment mismatch, injected write rollback, replay/conflict and preserved payments/order; JSDOM UI recovery/escaping/corrupt local state; actual Chromium scan/save/reopen at 1366px/390px. Truly concurrent separate PostgreSQL sessions were not tested; constraints and lock calls are implemented, not a claim of concurrency acceptance.
- Actual issued reversal document, fiscal handling, final accounting/cash/provider refund execution remain unimplemented. No real customer invoice was canceled, no real refund sent, and no live changes made.


## Release authorized 2026-10-23
- Owner explicitly requested publishing the entire collected package before starting a new project. This supersedes the no-upload/no-deploy hold for the variant/deposit/cancellation review and draft collection through local commit 866aaa7. Use the existing Netcup release pipeline. Issued cancellation and actual refunds remain unimplemented; do not describe drafts as booked reversals.


## Independent Shop live release — 2026-10-25
- Source of truth for Shop is repository main: PR #137, followed by canonical-origin correction 262d2309956252580cdc4e535a3dc572eb2324c1. Do not restore/deploy the earlier Library reconstruction over the current application.
- Public canonical URL: https://bringness.de/shop/ . bringness-pos.de redirects there; registration Origin must match bringness.de.
- Actual Netcup publication succeeded in runs 40245574911 and 40245934682; previous containers and database backups were retained. No AI deployment was requested.
- Registration/account access, quotes/drafts, prepared checkouts and history are integrated. Payment dispatch, public payment callback, final invoice issuance and new Windows delivery remain blocked and explicitly labelled; do not call this sales-ready.
- The 508-check shop suite and real current entrypoint with disposable PostgreSQL/Chromium passed before the first release; the canonical-origin repair passed 18 targeted checks, deployment checks and subsequent live probes. No production fixture accounts or financial data were written for acceptance.
- Preserve existing POS/waiter/AI pages, price/password helpers, contracts, configuration and Netcup automation. Continue from current main, not reconstructed root files. See docs/shop-live-integration-20261025.md.


## Company seller draft persistence live — 2026-10-26
- PR #143 deployed via Netcup as 44bb4eca7b213818da77448fe58e3a42a9348037. Public entry: /shop/seller-cloud.html; existing /shop/seller.html retains local drafts and adds explicit account load/save.
- /api/v1/shop/seller/offers is company-scoped, active owner/admin only. Expected revisions, company locks, durable request/digest receipts, reversible archive/restore, bounded search/pagination and historical reads are implemented. No public product publication, seller verification, fulfilment, settlement or payment activation.
- Startup hooks were added to freshly fetched current-main start.js. SHOP_SELLER_DRAFTS_ENABLED=false disables this runtime; AI remains excluded. Keep unknown replies explicit and replay identical commands, never silently create replacement records.
- Shared offer-policy.js validates browser/server data. Local drafts are never bulk-uploaded automatically. Private account forms pause while hidden/offline, require fresh access before continuing and clear on account change. Session fingerprints, not credentials, bind recovery references.
- Limits: 200 drafts including archive, 10,000 acknowledged changes per company, 25 rows per page, latest 20 history references, 16 KiB bodies, 15-second total body deadline. Issued invoice history and financial records are unrelated and unchanged.
- 513 shop tests passed; actual startup with disposable PostgreSQL verified parallel identical replay, competing revision writes, tenant separation, archive/restore and native browser current/historical reads. No production fixtures or financial writes were used for release review. Additional WebKit engine installation was still pending when the validated seller release was merged; do not claim that engine passed without reading its final run.
- See docs/shop-seller-persistence-ten.md. Preserve unrelated unpublished purchase-completion work separately; do not restore reconstruction startup files over main.

## Marketplace assistant released 2026-10-26

- User requested support for customer/seller account setup, creating/improving offers and purchase guidance. Approved green/gold marketplace design is preserved.
- PR #144, app deployment commit 2c56cd2b0311a8c6254a621fff7d2a876386b469. Netcup run 40307730352/job 121520911407 succeeded and retained previous container/database backup.
- Live page: https://bringness.de/shop/assistant.html. Contextual Assistent links on marketplace/account/registration/seller/help/hub pages. Guided account, offer and purchase help is live.
- Live GET /api/v1/shop/assistant/status verified HTTP 200 with available:false, mode:guided. Free-form AI is NOT active. Do not describe guided templates as AI answers. Protected server configuration needs a valid SHOP_ASSISTANT_API_KEY + SHOP_ASSISTANT_MODEL (or OPENAI_API_KEY + OPENAI_MODEL). Never request secrets in chat or expose them in the browser/repo/logs. No provider key/model was created or real provider call made in this release.
- server/shop-assistant.js uses fixed OpenAI Responses API, store:false, explicit consent, schema/length checks, no account access/tools, two concurrent requests, twenty process admissions/minute, durable global hundred attempts/UTC day. Only budget counts persist. Optional constructor/migration failures leave existing shop functioning.
- Offer proposals require explicit transfer and apply; confirmation replaces nonempty title/description. Price/tax/stock/account binding remain intact; no automatic save, publication or purchase. Public selling/payments remain unavailable. AI output still requires human review.
- Head 96f12648970ba02c126c789d91ca1f985402b5d5 passed all six PR workflows. 521 shop tests passed; actual entrypoint PostgreSQL/native Chromium verifies guided status and proposal transfer preserving price/stock, account drafts and history. Live browser display checked. See docs/shop-assistant.md.
- Keep local reconstructed server/start.js out of production; this release applies additive hooks to main. Local workbench commit cf99fe3 preserves new module/UI work, prepared main startup/native files are under market-source.

## Shop checkout navigation and assistant ten-block release 2026-10-26

- User screenshot 305(1) reported footer Kasse öffnen incorrectly linking to /pos/. PR #145 replaces it with Zur Kasse opening the existing cart inside /shop/. Generic shop account/history/payment-return links now use /shop/account.html; the explicitly named licence Online-Kasse link still opens the licensed POS intentionally.
- Ten changes documented in docs/shop-navigation-assistant-ten.md: footer cart, account links, payment-return account links, same-page selection history, assistant topic history, example questions without sending, explicit availability refresh, offline/copy handling, full proposal preview, private console configuration helper.
- App commit 73ce9ba0f2e766cb45481e3c64a65e9417badd85 deployed successfully via Netcup run 40310707008/job 121530886843. Prior container and database backup retained. Live browser clicked footer and saw Dein Warenkorb while URL remained https://bringness.de/shop/.
- 524 shop tests and real entrypoint PostgreSQL/Chromium acceptance passed on acd3163ff2377c2c0cdd250f697c70fa6a160bc5. All four applicable PR workflows passed. No real provider calls or production fixtures.
- AI is still awaiting manual protected configuration. Existing forced SSH command accepts only status/backup/restart/deploy; do not claim it can edit secrets and do not weaken this restriction. ops/configure-shop-assistant.py is an explicitly invoked root-console helper, not a public API. It reads the key without echo or arguments, writes only the three SHOP_ASSISTANT settings to the existing /opt/bringness-pos/config/app.env, preserves unrelated values and makes a private backup. It refuses shared/symlink/hardlink/insecure files and suppresses secret-bearing diagnostics. Tests use temporary synthetic configuration only.
- docs/shop-assistant-setup.md includes a pinned download command and console instructions. User must enter key directly on Netcup; never ask for it in chat/screenshots/GitHub source. After user reports Geschützt gespeichert, use existing deploy/pos workflow (restart alone does not reload Docker env-file), then check status and a user-authorized nonprivate test question. Example supported model is gpt-5.4-mini if available for the user's project; no model/access/credit availability was verified.
- Local workbench commits 1fc8581/fa08040/24e46ef preserve work. Keep unpublished purchase reconstruction separate; download-review.html on main was patched additively rather than overwritten from local reconstruction.

## Seller workspace ten-block released 2026-10-26

- User explicitly postponed AI key configuration. Do not resume key setup or request any secret until the owner asks. Current task continued marketplace improvements.
- PR #146 merged as 4e463024cb71d0d820e3d1e63e4f1a08af3c5702. Netcup run 40315296327/job 121546253175 succeeded; previous container and database backup retained. Live page https://bringness.de/shop/seller.html checked in browser with blank category prompt, new goods/digital/service starts, stock filter, preparation summary, character counters and export/print controls. No production draft or login fixture created.
- Ten changes are documented in docs/shop-offer-workspace-ten.md: quick-starts, normalized full-text/EAN local search, stock filtering, descending price sort, preparation checklist, character counters, single current-form export, draft-only print/in-flight unload guard, richer account metadata/date history, seller help and registration correction.
- New offers require explicit category selection, instead of silently defaulting to Software. Quick-starts preserve the existing dirty-form confirmation and leave prices and product facts empty. Existing account drafts retain their category when loaded.
- Local export is import-compatible JSON and never saves or uploads; it validates current form values and preserves unsaved status. Printed preview is a draft, not an invoice/receipt. Price, tax, stock, contracts, backend permissions and publication state were not changed.
- Account list shows stored net/gross amounts, kind, stock, SKU and selectable identity. Dated version history is lazy, toggleable and formatted Europe/Berlin; invalid date responses are rejected.
- Final head 60407f9d677f18ec5058694209f4710f23173bc9 passed 529 shop tests and actual entrypoint PostgreSQL/Chromium acceptance including downloaded JSON, print CSS isolation and service quick-start. Final shop run 40314919699/job 121544992652. One earlier runner stalled in browser setup; a fresh run passed. Browser preparation now has a four-minute deadline, without skipping acceptance. The additional isolated-preview workflow was still running at final deploy check; do not claim it passed without checking its final status.
- Workbench commits 702c5d5, 82f1ae7 and 7f8c82a preserve the app changes locally; GitHub branch has final app plus CI deadline. Keep reconstructed unpublished startup/purchase work separate from main.

## Account draft filters/export ten-block released 2026-10-26

- PR #147 merged/deployed app 08ff5663166f7b8471aff63c38456c1792af224f. Netcup run 40321604259/job 121567648837 succeeded; previous container and database backup retained. Live https://bringness.de/shop/seller-cloud.html checked signed-out with new search/filter/export controls; no production fixture/account was created or entered.
- Server list now searches unordered words across title, category, SKU, EAN/GTIN, description, delivery and fulfilment; adds category-with-children, kind and physical stock filters. GET parameters q/state/cursor remain, optional category/kind/stock added. Strict duplicate/unknown parameter rejection, 120 chars/15 words, all SQL values parameterized, existing owner/admin tenant transaction and statement limits preserved. No schema/financial changes.
- Response adds total and canonical filters from the same repeatable-read transaction; list is still ID-ordered, max 25 rows. Client checks scope, records and current credential fingerprint before accepting results, and applies all filters to later pages. Counts describe the last query; this is not an immutable cross-request snapshot.
- Page supports reset without automatic requests, explicit paging, local grid/list view, and JSON backup of already loaded results only. User can select sections up to 25 for local editing. Existing import limits remain 50 local rows and 600 KB/file; larger whole-result exports are file backups, not automatically restorable into a full local editor. No extra page fetching or account save/publish happens on export. Credentials/company IDs/session fingerprints are excluded from files.
- Operation/epoch guards prevent late requests from restoring data or changing busy state after privacy changes. Export/history/archive require the loaded browser identity. Unknown write replies still use existing identical-command recovery. Help explains scope and limits. See docs/shop-cloud-filters-ten.md.
- Final feature head ce1ad73b344b34a625a3de5bdc1e4bac40860f99 passed 535 tests and actual-entrypoint PostgreSQL/Chromium including combined EAN/category/kind/stock search and downloaded JSON. Shop run 40321107625/job 121565965001 passed. Other main PR checks passed except the separate isolated-preview workflow was still running at release check; do not claim it passed without reading the final state. No physical scanner hardware was tested.
- Workbench commits 76675ae and 151788a preserve source changes; the actual main native acceptance file was patched separately. Do not overwrite main startup/purchase files from the reconstruction. AI key setup remains explicitly postponed by the owner.

## Reviewed offer import ten-block released 2026-10-26

- User continued with the next ten blocks; AI key setup remains postponed. PR #148 deployed app e2261aa8421e3d2d165643d79dece166797e1139 via Netcup run 40324513611/job 121577643779, success with previous container and database backup retained. Live https://bringness.de/shop/seller.html verified with the 4 MB/200-source-row text and initialized hidden .offer-import-panel. No production offer or account fixture was created.
- File selection now opens a local preview, never immediate import. Each source row is independently validated. Invalid rows stay disabled, source company/request/record identifiers are stripped, and every selected imported copy gets a fresh ID. Existing local drafts and open/unsaved editor values remain unchanged.
- Supports source files up to 4,000,000 UTF-8 bytes and 200 entries. Local capacity remains 50. Search, valid/invalid/duplicate filters, per-row detail and checkboxes, select-visible-with-capacity, summary/free places and explicit confirmation are available. Duplicate SKU/title hints never auto-merge or delete records.
- Selection survives storage failure/cancelled confirmation. Clearing/hidden/pagehide/account privacy discards preview and late file reads are ignored. Keyboard focus survives checkbox rendering. New selection is considered by the unload warning. The local save helper now rejects >600,000 serialized characters and duplicate/invalid IDs before setItem, protecting the existing load bound. No account writes, publication, backend migration, AI calls or financial changes.
- Help and cloud-backup text now describe 4 MB/200 preview rows rather than the superseded 600 KB/file limit. The existing local serialized-store bound is characters, not file bytes. Prior release notes with 600 KB import limits are historical; current import uses selection and the new bounds.
- Final head c6b523499ac59c70c85f6d77242aa66072dfe848 passed all four applicable PR workflows. Shop run 40323946493/job 121575671082 passed 540 tests and actual-entrypoint PostgreSQL/Chromium, including mixed-file upload, only-valid-row selection, fresh local identity and preserved unsaved form. Tests used disposable data only. See docs/shop-import-assistant-ten.md.
- Workbench commits cee9000 and bfe9b1c preserve source; native acceptance was patched separately from current main. Keep reconstructed unpublished startup/purchase files separate.

## Independent green discovery design released 2026-10-26

- Owner explicitly rejected the Amazon-like marketplace styling and supplied Screenshot (308)(1).png showing CHECK24. This supersedes earlier Amazon-layout preferences. Approved direction is an independent Bringness interpretation of the rounded portal/cards and soft gradient, kept green. Do not restore the old gold-cart/smile-arrow header by default.
- PR #149/app 0a5d028f4d7703614476863fc596e27da0fc9839 deployed successfully through Netcup run 40327532229/job 121588007779, with prior container/database backup retained. Live https://bringness.de/shop/ visually checked in browser.
- Homepage: emerald-to-white background gradient; rounded white search and translucent navigation pills; independent green asymmetrical discovery deck with existing illustrative category imagery; account entry strip; smaller line icons for account, activities and cart. No fake promotions, inventory, prices or availability were added.
- The old curved smile arrow was replaced across marketplace headers/footers by a diagonal rising arrow in a small rounded outline. Brand identity and CSS version references were updated from exact current-main HTML, preserving all app flows. Account-area header gets a restrained green gradient. POS/waiter and the independent AI app remain unchanged.
- Final feature 90e7b9ef4635e971c30dc6c2612ddb24bedc2c56 passed all four applicable PR workflows, 540 shop tests and actual-entrypoint PostgreSQL/Chromium. Screenshots at 1600/1280/768/390 were visually reviewed; no horizontal page overflow. Public screenshots are short-lived CI artifacts only and captured before any authentication. Shop run 40326750324/job 121585320663; artifact 12652080677. No production login, fixture data or external provider calls used.
- See docs/shop-green-portal.md. Workbench commit e6f3d2d preserves app styling/identity. Native screenshots/workflow were patched from main separately; do not restore reconstructed startup/purchase files over main. AI key configuration stays postponed until requested.


## 2026-10-26 compact flexible marketplace image panels
Owner Screenshot (309): smaller discovery deck, optional four-way lead tile, three-way lower tile, and horizontal right-side image browsing. PR #150 merged as 07d5ff455c72ff9052195e0c42fa8ccb9120efda; Netcup operations run 40332213206/job 121604270528 succeeded and logs confirm this exact deployment, previous container and database backup retained. Final feature head 7c9f9379998f33b81f84a4f15981ca06cbeb90ea; Shop CI run 40331351398/job 121601280033 passed 543 tests plus native entrypoint/PostgreSQL/browser acceptance. Public live homepage verified after deployment, including 1/4 and 1/3 controls. Desktop deck 430px; six source-registry category cards support arrows, touch scroll and keyboard. Layout choice is current-tab session preference only, not a global advertisement editor. Green styling retained; illustrative images and no financial or publication behavior changes. Local commits 76c8be7 and 8f64df8. AI key configuration remains postponed by owner. Isolated AI preview workflow was pending at merge; do not infer its outcome from Shop CI.


## Theme carousel orientation released 2026-10-26
Owner continued marketplace work after compact image panels. PR #151 deployed app 29e4cce6d6e6da8ad89cb81fcfaed876f490f0e6 through Netcup run 40335271072/job 121615028713, success with previous container and database backup retained. Final feature head 33f0106d391c87b1e6479f42033b8cc468f7b4f2 passed 544 shop tests and native PostgreSQL/browser acceptance (run 40334688019/job 121612992099). Public 390/1280 screenshots reviewed. Direct numbered topic selection updates visible range (e.g. 1–2 von 6), visible-card pressed states, and keyboard focus reveals offscreen cards while preserving page position. Source registry remains six cards, green compact design and 1/4 plus 1/3 layouts preserved. Live homepage browser selected topic6 and confirmed 5–6 von 6 and disabled next arrow. No production login/fixture or financial changes. Separate isolated AI preview workflow was pending at release review; no claim of its success. Local source commit 1ae7d22. AI key setup remains postponed.


## Category discovery ten-block released 2026-10-26
Owner requested next ten marketplace blocks. PR #152/app 69eb2256a1bf8317ef04e10191f9fa6087e824b5 adds the ten units documented in docs/shop-category-discovery-ten.md: German search normalization, bounded familiar-word aliases, root-department filter, visible category counts, query-only clear, empty-state full reset, ArrowDown/Enter/Escape shortcuts, selected directory state, hierarchy path and sibling/child shortcuts. All taxonomy/stock/prices and green compact image layouts preserved. Directory input has max100 query matching, uses textContent and known taxonomy only; no extra network, account data or AI calls. Category selection preserves existing browse URL/history and follows keyboard focus into result navigation, honoring reduced motion. Final feature aba34a7cc55032306d3466e0e0f2cd3bc5a2c339 passed all four PR workflows, 547 shop tests and actual PostgreSQL/native Chromium acceptance in run 40337290740/job 121622170080. Native tests cover aliases, root filter, empty recovery, Back history and no horizontal overflow at 1280/390; screenshots reviewed. Local commits 473ca7b/35ebf0f. AI key setup remains explicitly postponed; reconstructed startup/purchase work kept separate.

Netcup run 40338030582/job 121624758977 succeeded; deployment logs confirm exact app commit 69eb2256a1bf8317ef04e10191f9fa6087e824b5, prior container and database backup retained. Live browser verified Laptop returns one Computer & Zubehör category, Enter selects it, URL/category path and current-directory state synchronize and focus follows the selected category. No production fixtures or credentials used.


## Nonblocking cart ten-block 2026-10-26
Owner Screenshot (310).png showed cart modal blocking shopping and explicitly requested right-side placement plus next ten blocks. PR #153 replaces only the cart's showModal with a non-modal show surface, no backdrop/inertness/Tab trap. Desktop >=1100 reserves 384px for fixed right cart; narrower screens use bottom panel capped52dvh plus page-bottom room. Responsive page/card/header adjustments, minimize/expand, independently scrolling content with visible header/actions, Escape (only without another modal), toggle/aria-expanded header entry, live add/count/totals without duplicate feedback, assistant relocation and scroll-preserving close. Ten units in docs/shop-cart-dock-ten.md. Explicit review stays modal and closes the cart, returning to cart on Back; financial/quantity/tax/account gates and browser selection remain intact. No additional backend requests. Source commits2a46f3b/7ce98df/13703af. Keep AI keys postponed and reconstructed unpublished startup/purchase work separate.

Final feature 7be51908c30e09043d2c56e49142acf458c5fbd6 passed all four PR workflows and 550 shop tests plus native PostgreSQL/Chromium in run 40340205740/job 121632552145. Native tests cover actual background search/add, :modal false, live count, minimize, help geometry, Escape and page overflow at 1600/1280/1100/768/390. Public CI screenshots reviewed. App 2b3164f9944f30f30e335c9d3fa6420c99858cee deployed successfully through Netcup run 40340925938/job 121635089354; logs confirmed exact app revision, previous container/database backup retained. Live browser verified empty right dock, editable Windows search with cart still open, minimize/expand and unobscured page; no production account or financial fixture created.


## Saved selection and comparison ten-block 2026-10-26
Owner requested next ten marketplace blocks. PR #154 implements docs/shop-selection-tools-ten.md: local wishlist text search, billing filter, saved/name/period-separated price ordering, visible count/reset/empty state, net/gross/billing metadata, existing-cart disabled state without quantity increment, wishlist comparison toggles, last-removal undo preserving order, comparison equal-fact hiding and category row, and comparison remember/cart transfer. Focus follows rerendered row actions; comparison retains all facts when only one product remains. Unknown-price products never receive cart transfer. Session-only product IDs and existing financial/licence gates preserved; no account writes or new backend requests. User green design and cart dock unchanged. Local commits 7b5e355 and 710e5ab. Initial CI found pre-existing seller-workspace-cloud.test.mjs 15ms sleep flakiness; test now waits up to5s for rendered input/history expansion, preserving all assertions, and passed locally. No seller app behavior was changed. AI key setup remains postponed; reconstructed startup/purchase work kept separate.

Mobile comparison QA widened the fact-label column and exposed a labeled keyboard-focusable horizontal scroll region (local f393116). The original browser setup retry was due to a4-minute dependency-install timeout, not app failure; full browser coverage was retained.

Repeated apt dependency setup timeouts were resolved by using the runner's installed google-chrome when command -v confirms it; otherwise the original pinned Chromium install remains. Native acceptance launches the chrome channel only with SHOP_BROWSER_CHANNEL=chrome. No acceptance was skipped or security/network settings weakened. Final CI logged Google Chrome155.0.8059.39 and passed all four PR workflows, 554 tests and native acceptance for head 5bd51c3eb099c95343ffed5984d10c1587acf6b3 in run 40348051202/job 121660419009. Public screenshots before login were reviewed including final readable mobile comparison; artifact12662612121. App merge a9b83b3fb3f1bcb3cecbe64028f5fe82ba7c6785.

Netcup run 40348764364/job 121662757623 succeeded; logs confirmed app a9b83b3fb3f1bcb3cecbe64028f5fe82ba7c6785, previous container and database backup retained. Live homepage verified wishlist search/reset, empty result, removal and undo. Temporary browser selection was removed and original empty wishlist/cart/comparison restored; no production account or server fixture was created.


## Compact camera/code search 2026-10-26
Owner voice instructions approved a tiny camera icon beside search, mobile capture or gallery preview, QR/EAN recognition from the same image, with AI connection explicitly postponed until the end. PR #155 adds visual-search.js/css and dialog, local photo preparation and native BarcodeDetector adapter (QR, EAN8/13, UPCA, ITF when supported), plus manual public-product code lookup. No getUserMedia stream, uploads, AI calls, WebStorage photo data, automatic navigation/cart/financial action or third-party decoder/CDN. JPEG/PNG/WebP max8MB, max32MP, detection copy capped1600px; finite deadlines, generation guard and URL/canvas release on close/remove/hide/pagehide. Actual native dialog close event is asynchronous; acceptance waits for actual src removal. GTIN checksums/leading zeros, known public id/sku, strict own product links only; foreign/auth/token URLs are rejected without echo/open. Current three public Bringness products have no GTIN assignment; unknown valid EAN honestly reports no assigned public item. Does not search private seller drafts. AI photo object recognition remains inactive. Local source commit a943be2; actual main native acceptance patched separately, preserving installed-Chrome CI. docs/shop-camera-search.md covers scope/limits. Physical phone camera capture still requires owner device testing; native desktop screenshot correctly showed unsupported detector with manual fallback, not an AI or universal scanner claim.

Final head 81651648888e13b5f03742eef338cf7cf8b1050d passed all four PR workflows, 559 tests and actual PostgreSQL/native Chrome acceptance in run 40358518084/job 121697356118. Public screenshot artifact12667396982 reviewed at desktop/mobile, tiny camera icon fits search header and local preview/unsupported fallback are honest. Native desktop has no BarcodeDetector, so adapter tests plus manual fallback were checked, not a claim of a physical phone scan. App merge df816cecc5b4b4845751f61ae44bfe78374d320c.

Netcup run 40359365800/job 121700327233 succeeded; exact app revision df816cecc5b4b4845751f61ae44bfe78374d320c confirmed, prior container/database backup retained. Live browser checked camera button, dialog, known code pos-online and explicit product result; closing clears input, cart/saved/compare remained empty. New agent public tab1 retained for user; no production photo upload or account fixture. Camera/photo capture itself still needs physical owner-phone verification.


## Stable ad numbers and discreet sharing released 2026-10-26
Owner approved fixed searchable ad numbers for existing/new advertisements and a very subtle share icon, then requested the next ten blocks. PR #156/app 95186d0956416bff6d78f63647a0f29f504716e5 deployed successfully via Netcup run 40363154858/job 121713671361; logs confirm exact app revision and previous container/database backup retained. Public live browser verified query 100002 returns only Windows, share reports Link kopiert, and the direct /shop/?ad=100002 link automatically opens Windows with the same number. No production account, offer, cart or financial fixture was created.

Ten units are documented in docs/shop-listing-sharing-ten.md. Built-in public offers use fixed 100001/100002/100003 (reserved built-in range below 1000000). Database-owned globally unique shop_seller_offers.listing_number identity starts at1000001, backfills existing account drafts, and persists across edits/archive/restore/history/replays including old stored replies. Identity plus trigger reject changes; gaps are legitimate. Local-only copies have no global number until saved. Private merchant drafts stay private and cannot be opened publicly by number; a future publication implementation must retain their assigned identity and enforce separate approval. No seller publishing was enabled.

Public exact number lookup ignores browsing filters, ordinary text search preserves them. Small gray-green 16px share icon/32px control in cards/details opens native share sheet or copies only a clean public ad URL, with selected read-only manual fallback. Cancellation never copies; no claim of recipient delivery. Old product links work; unknown/duplicate ad links show an unavailable notice. Camera/code lookup accepts public ad numbers/links. No AI keys, provider calls, financial or POS/waiter changes.

Remote feature head f4e72ceff5bc66da70509e1acb387ec2e89599b4 (app27572ec, testsf4e72ce) passed all five applicable PR workflows, 567 isolated Shop tests and native actual-entrypoint PostgreSQL/Chrome acceptance, run40362438668/job121711148228. Public mobile/desktop share screenshots artifact12668666846 were reviewed, including clipboard-denied manual selection. Local source checkpoints3384d54/2bbf4f4 have identical final tree94a479698bb1f2df8825208e0acb44904dc93a8e. Real handset app sharing/WhatsApp delivery was not performed. Git CLI had no credential helper; publication succeeded through the verified owner-connected GitHub connector. AI connection stays postponed.


## Approved twenty-point discovery/preparation scope — 2026-10-26
- Owner explicitly approved the twenty listed areas before work. Several proposed items already existed; preserve them and never call this twenty newly completed production systems. See docs/shop-discovery-twenty.md for the exact existing/new/partial matrix and remaining work.
- PR #157/app 0a1a8f71a38f627e12cebc07a46665f5bdccac2f deployed through Netcup run40375766635/job121758280968; logs confirm exact revision and retained prior container/database backup. Live browser verified net minimum35 returns Windows only, typo Windwos returns Windows, and product details expose explicit contact/report mailto drafts with clean ad100002 link. No mail, production account/offer/order/payment fixture or location permission was submitted.
- New bounded query suggestions and one-edit text fallback never approximate numeric ad identities. Inclusive net price/city filters roundtrip in public URL/history; opt-in radius coordinates stay ephemeral, have a late-result guard and never enter links/storage. Current products have no pickup coordinates or publication dates: no invented nearby/newest claims. Exact ad-number lookup still bypasses ordinary browsing filters.
- Existing favorites/recent/compare/category/preview/copy behaviors preserved. Current first-party provider section links existing public Bringness offers and imprint. Contact/report use explicit email drafts, not an internal messaging/moderation system. Similar public offers supplement existing alternative-base comparison. Gallery component allows up to8 dedicated local product-image paths with selection/zoom, but current products have no assigned product photos; actual upload/assignment remains open.
- Optional validated workflow paused/sold is a PRIVATE draft preparation note only. It persists via existing local/cloud payloads, resets on duplicate and returns to default by selecting In Bearbeitung. No public seller publication/deactivation, booked sale, inventory or financial mutation. Absent/default workflow preserves legacy canonical payload/digest and pending-command replays. Public verified third-party profiles/publication, actual image/location metadata, internal messaging and server moderation remain unfinished; do not advertise them as complete.
- Final feature a6ff8ad1d0a6dedf0c6ecd42b372f991620f9454 passed all four applicable PR workflows, 578 isolated Shop tests and actual-entrypoint PostgreSQL/Chrome acceptance (run40375101091/job121755889214). Desktop/mobile discovery screenshots from same app-tree predecessor reviewed (artifact12674387802); final difference adds tests only. Local source commits5bbf5e4/bc006ac have final tree f4a54221a73a6de9900c11a46da10f0dcf6b9949. Physical geolocation, real product-image delivery and real outgoing email were not tested. AI configuration remains explicitly postponed; preserve POS/waiter and payment gates.


## Next twenty personal Shop tools released — 2026-10-26
- Owner requested deferring and collecting the unfinished preceding public-seller/gallery/message/location work, then proceeding with the newly proposed twenty points without repeating them. Those deferred tasks remain in docs/shop-discovery-twenty.md; do not reactivate them or AI without a later instruction.
- PR #158/app cb99353d39b790054a65d852f06c317474cf769f deployed successfully through Netcup run40385590467/job121792891505. Logs confirm exact revision and retained previous container/database backup. Public live browser verified direct ad100001 print/QR controls, QR link to the same immutable number, shared comparison for100001/100002, personal search tools and unchanged empty favorites/comparison/cart. No production account, offer, mail, order or financial fixture was created.
- Scope and existing/new matrix: docs/shop-personal-twenty.md. Four items (grid/list, company title/number search, archive restore, unsaved-editor guard) were retained, not twenty newly invented production systems. New session tools include saved searches/history, named favorite lists/private notes, unavailable references, hidden results with exact-number bypass, public number-only list/comparison links,12-at-a-time loading, product print/QR, loaded-result private workflow filter, sequential own-draft batch archive and CSV exports. Remembered sanitized public filters/view use localStorage; coordinates and credentials never enter links/storage preferences. Explicit incoming URLs take priority.
- Private notes/list names are never shared; selection recipients view public IDs without changing their own favorites/cart. Default and named favorites retain retired IDs as unavailable. Storage failure preserves saved state, reports inside the open dialog, and subsequent list edits recover after storage is writable. CSV quotes multiline fields and neutralizes spreadsheet formulas. Exports include only saved local or explicitly loaded own rows, not unrequested pages.
- Batch archive is explicitly sequential/non-atomic: user selection/confirmation, per-row fresh account check, existing expected revision/durable request receipt, stop at first uncertainty, retain pending identity for explicit identical retry. Confirmed rows are removed from loaded export scope; archived rows cannot be selected as active. No public publication/deactivation/sale or payment mutation.
- Final head abfea1b21c02cf5d083f71df9fd69429bb04536e passed all four PR workflows,590 isolated Shop checks and actual-entrypoint PostgreSQL/Chrome mobile/desktop acceptance in run40385037334/job121790951830. Tests cover incoming selection privacy, unavailable favorites, preferences, back-scroll, QR matrix parity, print, storage recovery and partial batch outcomes. Public 1280/390 screenshots reviewed from same normal-view predecessor dc8c758, artifact12680085055; later UI changes concern failed-storage feedback/recovery. Physical handset QR scanning and recipient app delivery remain device acceptance.
- Isolated POS/AI preview run40385037371 passed full runtime/browser/network-fence/encrypted-backup/restore. Browser preparation now reuses installed Chrome (logged155.0.8059.39), matching Shop CI, with a four-minute fallback installer deadline. No tests skipped, network isolation weakened or provider/AI settings changed. Local source checkpoints97b9e6e,63299e4,7b92506,ecf7d50,8228336,5e66bd1,c41ef5f have final tree687e128118abf5bf77bcd09d5a7edd163ab92ba6, identical to remote feature tree.

## Customer marketplace stability block — 2026-10-27
- Owner approved twenty customer-side areas (search/categories/filters/prices/navigation/details/cart/storage/responsive journey), with SSH/IDrive postponed. Work continues from main 54b33f9; do not restore reconstruction startup files.
- See docs/shop-customer-stability-twenty.md for exact existing/new/deferred mapping. Fixes cover catalog text truncation, visible-result detail pagination, gallery load/error lifecycle, pending cart quantity edits and non-destructive initial cart reads. Preserve green layout, private seller boundaries, prices/payment gates and postponed AI configuration.
- Invalid quantity input stays memory-only across rerenders/reopen; committed quantities keep session persistence. Invalid edits block review, valid pending edits commit before review totals. Initial load reports corrupt/unreadable storage without overwriting it; explicit later cart changes can replace corrupt data.
- No completed payment, seller stock/variant shipping, actual assigned product photos, device acceptance or deployment is implied. Native browser regressions are wired into the existing disposable PostgreSQL/Chrome CI; local browser download failed. Record actual final checks separately.

- Final feature a59bb5a0710274857dd66691c14278b6e379287f in PR #161 passed all four applicable workflows. Shop run40530120598/job122280309100 passed597 tests (zero failures/skips) plus native actual-entrypoint PostgreSQL/Chrome acceptance. Screenshots artifact12746086322 at390/768/1280 were reviewed. Local f852ae54/d2e19f60 have identical source tree3afe49302a12093d5f25ae784bb2c69e3137bf21. Subsequent verification-record commit is documentation only. No merge/deployment has been performed for this block.

## Seller recovery continuation — 2026-10-27
- Owner requested continuing autonomously in twenty-point blocks. Branch fix/shop-seller-recovery-20261027 builds on the unmerged customer stability branch; scope/evidence are in docs/shop-seller-recovery-twenty.md. Preserve the earlier fixes and do not deploy an unverified stack.
- Local draft persistence rejects duplicate/case-equivalent and malformed UUID identities before mutation. Seller reads bind the exact requested ID/source revision, validate source bounds and reject inconsistent history.
- A confirmed retry keeps newer form edits and the confirmed ID, but blocks another account save until explicit successful account reload. Export remains available; cancelling reload retains edits. Never advance the editor revision solely from a recovered receipt or silently create a new ID after a lost first-save reply. Account changes reset this gate; ordinary local saves do not.
- Pending-request UI ignores replies from stale editor/operation epochs. Native lost-response regression uses disposable PostgreSQL accounts at 390/768/1280. Record returned results before claiming acceptance. Public merchant publication/stock/variants/shipping, AI configuration and IDrive are not implemented by this package.

- Final application/test head f09e829cad26ce570d7c63ad1a8ca0553084903a in stacked PR #162 passed both applicable workflows: Shop run40541321287/job122320151656 (610 tests, zero failures/skips, plus PostgreSQL/Chrome recovery acceptance at390/768/1280) and isolated POS/AI run40541321324 (runtime/browser/network fence/encrypted backup+restore). Local tree a5f72646e0b9eeffdf81994255550df9e340a470 matches. Canonical-Origin browser requests are forwarded exclusively to loopback fixtures; production origin policy was preserved. No merge/deployment. Later verification changes are documentation only.

## Public merchant merchandise and order handoff — 2026-10-27
- Owner explicitly authorized connecting merchant drafts to the customer side, publication/edit/withdrawal, actual variant quantities, shipping/pickup and server-side cart revalidation through order handoff. This supersedes the earlier deferral for these specific areas. AI, storage purchase and unrelated POS/waiter design remain unchanged.
- New independent runtime is opt-in with SHOP_MARKETPLACE_ENABLED=true, excluded from AI and disabled by default. It uses new shop_market_* tables, never restores reconstructed seller/startup files. See docs/shop-public-marketplace-twenty.md for all twenty connected areas and exact limits.
- An active owner/admin session plus explicitly approved shop_market_sellers business is required to publish. No automatic seller approval or new provider/payment activation. Public business profile must be verified by an authorized administrator before provisioning; no production seller has been provisioned by this work.
- Published physical merchandise is a separate validated snapshot of a current private draft, retaining its immutable ad number. Archive withdraws atomically; restore/private editing never silently publishes. Explicit variant stock, taxes and shipping/pickup are validated again at quote and handoff.
- Authenticated unpaid order handoff deducts available quantities and saves an immutable merchant order atomically, with account-bound receipt/recovery. It does not create payments, receipts, licences or fiscal sales. Acceptance/rejection/cancellation, shipment execution, release of held quantities and real payment settlement remain separate work; never call this a complete paid marketplace.
- Local full suite passed620 before five client checks were added; final focused service/client checks passed15. Native Chromium against disposable PGlite passed publication/lost-reply replay/stock/inbox/withdrawal at390/768/1280. PostgreSQL actual-entrypoint and concurrent last-piece coverage are wired into CI; record actual results separately. No merge/deployment.

- Final application/test head873a2440b4b01106a22a4b6ecf4b70ac18aca1cd in PR#163 passed625 Shop tests, zero failures/skips, and actual-entrypoint PostgreSQL/native Chrome including publication-to-inbox/lost-reply/withdrawal at390/768/1280 plus concurrent last-unit competition and identical-command replay (run40560163618/job122386717887; screenshots12761680130). Local da1b26a has identical tree9c3ca376b00c0ce051d8c455ef7d23cf22f94129. POS/AI completion40560163435 and isolated runtime/browser/network-fence/encrypted-backup/restore40560163438 passed. Center Chromium122386666824 passed; independent Center WebKit122386666270 was still installing its engine, not accepted. Later verification-record updates are documentation only. No merge/deployment, real seller provisioning, real order or financial/provider write.

## Merchant order processing continuation — 2026-10-27
- Owner authorized inbox acceptance/rejection, pickup-ready/shipped state, cancellation with stock release and customer status. Stacked PR #164 builds on #163. Preserve prices, green design, POS/waiter and payment gates; IDrive/AI remain postponed.
- Immutable original snapshots and new publication/SKU/quantity allocations are separate from revisioned state and append-only actor events. Cancellation/rejection atomically returns original stock once with exact-command recovery. Historical orders without allocations, removed SKU or capacity overflow fail STOCK_RESTORE_REQUIRED; no guessed mappings or partial changes. Withdrawn offers stay withdrawn.
- Explicit last-50 customer history is company scoped, excludes recipient/internal actor/allocation data and never implies payment or delivery proof. Approved merchant owner/admin actions require expected revision and confirmed intent. Privacy changes clear views; failed refresh labels older data.
- Native Chromium expanded flow passed at390/768/1280 with lost cancellation reply, buyer status, pickup and shipping. 23 focused service and13 client/UI checks passed; full run640 before six new UI checks. PostgreSQL simultaneous cancellation is wired into CI; final results pending. No merge/deployment or production order/financial mutation. See docs/shop-merchant-fulfilment-twenty.md.

- Final application/test head6a3cfeef9422e0818c4d5b4df5dbcd868dae07e8 in PR#164 passed all three applicable workflows: Shop40566719695/job122409842571 (646 tests, zero failures/skips, actual-entrypoint PostgreSQL16/native Chrome including concurrent cancellation and stock restoration exactly once; screenshots12764155842); POS/AI completion40566719806; isolated runtime/browser/network-fence/encrypted-backup+restore40566719816. Local application/test treeca6cf0b97343e7bf1e8bdb3b287d0c6b02aa0e46 matches. Final mobile status and seller screenshots reviewed. Later verification records are documentation only. No merge/deployment or real order/provider/financial write.

## Merchant approval continuation — 2026-10-27
- Owner requested actually implementing the next twenty points after PR #164. New stacked seller-approval branch implements the connected twenty-point application/manual-review block documented in docs/shop-seller-approval-twenty.md; do not claim paid marketplace completion.
- Tenant owner/admin explicitly loads and submits public business contact data with consent. Active platform_admins membership is independently required for review, checked each request. No role creation, automatic real merchant approval, provider or financial write.
- Review is revisioned, exact-command recoverable, transactional and append-only audited. Rejection permits corrected resubmission; approved/suspended profiles are read-only to applicants. Suspension withdraws snapshots atomically; resume never republishes. Existing provisioned sellers remain compatible.
- Dedicated seller/review UI clears private state on account/page changes and retains uncertain commands for explicit identical retry. Internal review references/actors are never returned to tenant profile reads. No POS/waiter design, AI, IDrive or payment-gate changes.
- Local focused service/UI checks passed; full-suite and actual-entrypoint PostgreSQL/native Chrome verification pending. Local browser download failed. Record actual CI outcome before claiming acceptance. No merge/deployment.

- Final application/test head beb9571a172f388b30525b464505bb1aa7ed17a0 in PR #165 passed all three applicable workflows: Shop40577226646/job122446792782 (663 tests, zero failures/skips, actual-entrypoint PostgreSQL/native Chrome; application/approval/lost-reply at390/768/1280, competing suspension and identical parallel resume); POS/AI40577226633; isolated runtime/browser/network-fence/encrypted-backup+restore40577226711. Browser artifact12766894194 reviewed at mobile and desktop. Registration rate limit is preserved; additional accounts are seeded only into the verified empty loopback integration database. Local eceeea2 has matching source treea8f79d790f845550b1787bce4465cddf49e6c6b5. Later verification records are documentation only. No merge/deployment or real merchant/provider/payment mutation.


## Marketplace release and verified Netcup access — 2026-10-27
- Owner explicitly requested use of existing AGENTS.md Netcup access and deployment. GitHub Netcup status run 40592225453/job 122499104520 authenticated successfully: POS, app, database and translation containers running; Caddy active. No new credentials needed. Pre-release Netcup backup run 40595335935/job 122509706789 reported validated database backups.
- PR #166 merged as fa3fb9f11a5b8df1db17f916d164b54b350e338b. Netcup deployment run 40595467185/job 122510136562 passed deployment safety tests and reported exact POS revision deployed, prior container and database backup retained. Feature head d7d114785ad59a2cf4b75331e843a9a8fa182005 passed Shop, POS/AI, isolated preview and Center workflows, including PostgreSQL/browser acceptance. Shop PR reports 663 checks.
- Public browser visited /shop/ and /shop/marketplace.html: page rendered, shop still labels itself a preview with orders/payments not released; marketplace page reported no published seller offers. No real seller account, offer, transaction, order, payment, approval or feature-flag change was performed. The marketplace package contains an opt-in runtime switch; its actual setting and authenticated seller end-to-end behavior were not verified. Do not claim public seller trading or payment is released. AI key remains postponed. PR #159 customer-20-accessibility was not part of #166; assess separately before claiming all proposed customer changes were released.

## Connected merchant marketplace continuation — 2026-10-28
- Owner requested public merchant profiles/product/navigation links, multi-merchant carts/orders, shipment references and end-to-end testing. IDrive/server work stays deferred; no merge/deployment for this package. Preserve existing POS/waiter design, prices, approval and payment gates.
- PR#167 starts from main2547ea3. Independent durable public seller UUIDs are distinct from internal company IDs. Public profiles require approved state and an active publication; original order snapshots remain immutable.
- Cart remains tab-local and bounded20 variant rows total, supports several merchant selections but quotes/confirms/submits one merchant at a time. Do not infer identity from display name/email or clear other merchants after recovery. Legacy rows without seller UUID remain visible and require explicit current-offer reselection.
- Shipment references are manual, restricted to approved merchant owner/admin on shipped shipping orders; separate revision, immutable events and transactional exact replay. DHL URL uses a fixed official template; other couriers text-only. No provider calls/labels, payment or delivery proof. Current buyer/merchant APIs remain scoped; no public tracking/order API.
- See docs/marketplace-connected-twenty.md for exact existing/new mapping and limits. Application/test headc274fc642e1f7db664dbad7496c7179893b763c5 matches local tree591831eba5c9ab07854fb0b0dc4d0c9374aa2f2d. Local682 Shop checks and native Chromium/PGlite390/768/1280 passed; final mobile screenshots reviewed. PostgreSQL/native CI and concurrent tracking results pending; record real outcome before acceptance. IDrive/API/payment/image-backend activation remains outside this block.

- Final application/test headc274fc642e1f7db664dbad7496c7179893b763c5 in PR#167 passed all five applicable workflows: Shop40670815884/job122756803498 (684 tests, zero failures/skips, actual-entrypoint PostgreSQL16/native Chrome; separate identically named merchants, independent customer, tracking loss/replay/correction and simultaneous identical/competing tracking writes at390/768/1280; screenshots12808546085), POS/AI40670815890, isolated runtime/browser/network-fence/encrypted-backup+restore40670815924, Bringness checks40670815869 and POS release40670815859. Local application/test tree591831eba5c9ab07854fb0b0dc4d0c9374aa2f2d matches. Subsequent records are documentation only. No merge/deployment or production order/provider/payment/IDrive/server configuration changes. Online payment, actual carrier events/labels and product-image backend remain separate.

## IDrive encrypted archive continuation — 2026-10-28
- Owner authorized automatic document storage and backups after screenshot355 proved actual Netcup-to-IDrive bootstrap success. IDrive support ID908391503/public FAQ confirms ACL APIs are compatibility stubs; source now uses exact NoSuchBucketPolicy plus denied anonymous access on both object paths, not ACL identity guessing.
- PR#170 adds host-only AES256-GCM encrypted cluster/configuration backup and secondary archive of existing persisted preview PDFs (still previews). No new invoice issuance, customer-upload API, app route, credential mount, deletion or forced-SSH permission. Other document data remain inside database backup. See ops/IDRIVE-ARCHIVE.md for precise limits.
- Installerbd6039791347f79210fc2708be39ef9c7530a89c pins sourceacff2c6ce661b8b93e2df1f8ec4001f8a5f10ed8 with SHA256. Final head passed encrypted-recovery40682022064/job122794849441 (37 bootstrap+13 archive+6 orchestration tests, real disposable PostgreSQL cluster restore/exact row and PDF), Bringness checks40682021722 and POS release40682021904. No real credentials/data in CI.
- Owner must execute one pinned root-console installer because existing SSH is intentionally restricted. Existing IDrive credentials are reused; a new hidden recovery passphrase is needed to wrap the random recovery key in cloud storage. Keep that passphrase in the owner's password manager, never chat. Timer03:15 Europe/Berlin is enabled only after actual server backup/readback/authenticated decryption/isolated restore succeeds. Activation and full real backup acceptance are still PENDING until owner console result; do not claim active backups from CI or merge. Existing runtime keys/SSH config/app services remain unchanged.

## Actual host activation — 2026-10-28, screenshot359

Owner executed the pinned installerbd6039791347f79210fc2708be39ef9c7530a89c with sourceacff2c6ce661b8b93e2df1f8ec4001f8a5f10ed8 on Netcup. Screenshot359 shows37 bootstrap tests and13 archive tests OK; hidden recovery-passphrase prompts completed; the passphrase-wrapped recovery key uploaded/read back/verified; timer symlink created; final installer PASS for first actual encrypted backup with isolated restore and nightly03:15 Europe/Berlin (up to5min delay) activated; root prompt returned. This supersedes the pending-activation status above. The earlier PASS embedded within the13 synthetic tests alone was NOT real-provider evidence; the final installer PASS after systemctl start/enable is the host-activation evidence.

Systemd emitted an AF_VSOCK CID generator warning but continued and reported successful service/timer activation. No secret/passphrase or backup contents were viewed or copied. Existing preview-PDF archive is secondary; no newly issued invoice, customer-upload backend or application storage switch is implied. First actual backup/isolated restore and timer enable are owner-console-confirmed; future scheduled runs, missed-run alerts, business-level fiscal reconciliation and off-host operator recovery remain separate acceptance. The recovery passphrase must remain in the owner's password manager; never request it in chat.

## Direct private account documents — 2026-10-28
- Owner explicitly authorized using IDrive directly, beyond backups. PR#171 is merged and application1cd1203d95f92f2201eca273f95ab1f205c51ff2 deployed successfully through Netcup40695903474/job122842469179. Prior container/database backup retained. Live documents.html/documents-client.js/documents-page.js matched reviewed source byte for byte.
- New /shop/documents.html stores new private PDF/PNG/JPEG file bytes directly in the existing IDrive bucket; SQL retains owning company and immutable metadata/digest/reference. Active owner/admin only, no public/presigned URLs, no existing file deletion/migration, payment/receipt/backup changes. Per-file5MiB/account100MiB and durable bounded upload intents; see docs/idrive-account-documents.md.
- Final executable feature head51c278ec95c908e15d68d49c5b14322cfc509ed4 passed eight checks: Shop40695030987/job122839407345 (697 tests and real disposable PostgreSQL/native browser with simultaneous identical/competing uploads, separate accounts, lost replies and exact downloads at390/768/1280 using actual SigV4 SDK against loopback S3), encrypted-recovery40695030993/job122839407232 (37 bootstrap+7 protected app-config+13 archive+6 runner checks plus restore), POS/AI40695031001, isolated-stack40695031082, Center Chromium/WebKit40695031076, Bringness checks40695031030 and POS release40695031074. No production credentials/data/provider operations in CI.
- IMPORTANT: direct app storage is NOT yet activated. Public GET https://bringness.de/api/v1/shop/documents/status currently returned configured:false,available:false after deployment. Existing nightly IDrive backup remains active. Before another setup in a new chat, read current status: owner may have completed activation since this record. Do not confuse backup activation with direct app activation.
- Pinned root-console activation: https://raw.githubusercontent.com/akanal/Bringness-POS/3aa581a7328bdcc4f4229b810cb54bcf40a5b7a5/ops/enable-idrive-app.sh . Uses reviewed source51c278ec95c908e15d68d49c5b14322cfc509ed4/SHA256 and requires current app revision1cd1203d95f92f2201eca273f95ab1f205c51ff2 (refuses to replace a later/different app). Existing IDrive JSON credentials are staged into protected app.env as SHOP_DOCUMENT_STORAGE=idrive,SHOP_IDRIVE_ACCESS_KEY_ID,SHOP_IDRIVE_SECRET_ACCESS_KEY. No new key/password/recovery-passphrase input. Values never enter Git/chat/logs. Staging/apply is atomic, with retained private app.env.before-idrive-documents-* rollback copies.
- Runner tests the actual Node SDK/provider in a temporary application container on a tiny synthetic object BEFORE changing app.env, then uses the existing unchanged deploy/pos operation and verifies public availability. It attempts environment/revision rollback on failure. Only owner root console can do this because existing forced SSH cannot edit protected settings; never bypass that boundary in app startup or ask for secrets in chat. Activation result/actual app-to-IDrive acceptance are pending owner's console response. No tenant/business fixture is created by the synthetic SDK check.


## Owner ten-point completion and release instruction — 2026-10-30
Work the ten-point merchant/payment acceptance block continuously to completion. Reuse PR181 and later work, including PR184 stale-consent protection and PR185 explicit test-host composition. Repair small faults immediately; collect remaining external blockers in the final report. Owner authorizes deployment of the fully verified package through existing Netcup operations when feasible. Never turn that code deployment into unverified live payments, invented restaurant/provider acceptance, productive accounting or goods release. Preserve all existing protected configuration and POS/waiter design.


## Owner white marketplace header trial — 2026-10-30
Owner supplied an Amazon header reference and requested an independent Bringness header with white background, first on /shop/ only. Preserve the existing main-page search, camera/code search, category navigation, cart and account/order links. Location is a shortcut to the existing explicit filter, never a guessed delivery address or automatic geolocation. Do not roll this header out to other marketplace pages until the owner explicitly approves its appearance. POS/waiter and payment settings remain outside this design change.


## Owner header/background correction — 2026-10-30
Supersedes the white-header interpretation: the HEADER should have a beautiful Bringness colour; the PAGE BACKGROUND should be white. Use an emerald-green header with contrasting white/mint text, and white homepage background. Keep the trial limited to /shop/ until owner approves rollout to other marketplace pages. Preserve existing controls and colourful content cards.


## Owner correction 2026-11-02: pickup removal and marketplace partner scope
- Waiter Anzeige entfernen must now persist removal from every TV display as well as the local card; supersedes local-only dismissal. Display-only state, safe undo and explicit owner Anzeige leeren preserve orders/receipts/payments. Thirty-minute ready expiry is a fallback, not a required wait. Existing paid-ready numbers must stay reachable as display controls without rejoining the active work queue. See current PROJECT-HANDOFF and docs/pickup-clear-deposit-20261102.md for verified deployment.
- Marketplace licence partners cover the marketplace only. Rights, territory, economics and central-admin workflow remain for explicit discussion; do not invent final splits or auto-activate partner permissions/billing, or apply these licences to POS/QR/AI. Existing separate merchant approval remains until authorized integration is implemented.

## Owner POS marketing scope confirmed 2026-11-04
The public demonstration page must introduce the whole POS system, including register, catalogue, tables/QR, waiter ordering, kitchen, personnel, receipts/invoices and reports. Pickup/display is one optional area, not the primary marketing proposition. `/vorfuehrung/` belongs on the POS product domain; preserve legacy application routing. No new pilot discounts, commercial commitments or unverified fiscal/Center readiness claims. See docs/pos-introduction-20261104.md.

## Public brand wording confirmed 2026-11-04
The owner requests that personal founder names be omitted from marketing and product copy. Use Bringness or Bringness-Team as the public contact and salutation, including demo pages, flyers and sales drafts. Do not infer changes to stored identities or legal records from this copy preference.

## Owner marketplace focus confirmed 2026-11-06
Continue subsequent changes in the marketplace administration. Preserve POS, personnel, displays and Center behavior/design. Superadmin should open the marketplace after successful existing platform authentication. Authorized next block: merchant search/status filtering, seller/status filters in marketplace offer/order lists, and read-only legal text revision history. Marketplace licence territories, rights, tasks and economics still require a separate owner decision; do not invent or activate them.


## Owner admin product separation — 2026-11-06
Keep the Bringness marketplace separate from POS and AI. The three admin headers link to Markt (/superadmin/), POS (/admin/) and AI (/admin/ai-workspace.html?admin=1), with the current area highlighted. This is navigation only; preserve each area's existing sessions, permissions, business rules and licence decisions. Do not infer authorization to merge products or customer accounts.

- Header appearance clarified by owner: marketplace admin uses marketplace emerald gradient; POS admin uses black with orange Bringness wordmark; AI admin keeps its own cream/green/lime identity. Place the three admin links at identical coordinates across all three areas for each viewport; scope these styles to administration only.


## Owner strict product administration separation — 2026-11-06
The marketplace administration must not display or load POS screens, personnel, Center, venue lists or POS overview tools. These belong under /admin/systems.html reached from POS administration. Keep only the explicitly approved Markt/POS/AI header shortcuts shared. Shop browser sessions use bringness-shop-token; market administration uses bringness-market-admin-token; POS management uses bringness-pos-admin-token. Never copy tokens across products or clear the POS session when signing into the shop. Existing identities, server authorization, data, orders and licence decisions remain unchanged. Privileged sign-in uses an accessible eye icon inside the password field, not a separate text control. Hidden marketplace offers need always-visible undo/restore above the result list even if every offer was hidden.


## Owner Windows delivery cost decision — 2026-11-07
Only a free trusted signing/distribution route may be used for the Windows POS release. Do not purchase certificates, subscribe to paid signing services or treat a customer order as authorization for signing expenses. Keep Windows download publication blocked until an eligible free route is implemented and verified. Continue Online POS development meanwhile. A self-signed test certificate is not a publicly trusted customer signature; Store/MSIX remains a possible route, not an existing approved/published distribution.


## Owner development workflow reaffirmed — 2026-11-08
For an authorized ten-point block, implement and verify all ten connected items autonomously. Reuse completed work; never reimplement it merely to fill a block. Correct small errors immediately. If a substantial issue blocks one item, continue independent authorized work and report actual remaining blockers together at the end, unless a necessary user action is required sooner. Do not repeat plans or ask for routine continuation/approval. Preserve access, cost, product-separation and tested-release boundaries.

## Owner waiter standby/clock decision — 2026-11-12
- Off-duty/paused waiter app: retain existing header, Online/Offline and More, with white countdown-only rest area and collapsible alarm settings. Automatically open the existing workplace only after the existing onsite POS clock sets duty_state=working; countdown zero never grants duty/access or creates a time entry. Preserve drafts, orders, permissions and POS-only stamping.
- Alarm choice may be device-local. Foreground sound follows existing signal controls; closed-app phone reminders use explicit user-imported calendar VALARM. Disclose import requirement and manual refresh after schedule changes; do not claim background browser audio or silent automatic calendar writes. See docs/waiter-standby-20261112.md.

## Automatische Dienstplanung ausdrücklich bestätigt — 12.11.2026
- Betreiber autorisiert automatische Planvorschläge aus ausdrücklich hinterlegten Besetzungszeiten, Mitarbeiter-Verfügbarkeit, Rollen/kenntnissen und genehmigten Abwesenheiten. Standard aus; keine erratenen Öffnungs- oder Personalzeiten. Aktivierung erstellt nur Entwürfe für kommende Wochen.
- Erste Stufe ausschließlich mit Freigabe: Nur veröffentlichte waiter_schedules erscheinen in der Kellner-App, keine automatische Veröffentlichung und keine Stempelbuchungen.
- Manuelle Änderungen gewinnen. Auswahl „Nur dieser Dienst“ als Ausnahme oder „Künftig wöchentlich so planen“ mit Wirksamkeitsdatum. Neue Wochenregeln ändern bereits freigegebene andere Dienste nicht automatisch. Die bisherige clientseitige Dreifach-Erkennung mit stiller Anlage vier weiterer tatsächlicher Dienste entfällt.
- Geschützte manuelle/freigegebene Dienste werden bei Ausfall als offen markiert; keine unbestätigte Neubesetzung durch die alte Vertretungsroutine. Legacy-Dienste ohne Schutz behalten deren bisherigen Ablauf.
- Konservative Planungsgrenzen8 Stunden je Tag/40 je Kalenderwoche/11 Stunden Abstand, explizite Qualifikation/Verfügbarkeit, sichtbare Lücken; keine rechtliche Zertifizierung behaupten. Betreiber konfiguriert betriebseigene Zeiten/Personen selbst.
- Authentifizierte Betreiber-/Admin-API /api/v1/roster-auto mit bestehender sitzungsgebundener Verwaltungs-PIN und Betriebs-/Firmen-/Modulbindung, Freigabeprüfung auf aktuellen Kontext, atomarem Änderungsprotokoll und wiederholbarer Vorgangskennung. Keine produktiven Testdienste anlegen.

## Dezente Kellnerhilfen ausdrücklich beauftragt — 12.11.2026
- Übernehmen: geschlossene Aufgabenübersicht (neue QR-Aufträge, fertig gemeldete Tischgerichte, ausdrücklich gemerkter Zahlungswunsch), bestätigte Kollegenhilfe, bestätigte Tischübergabe mit offenen Aufträgen/Zahlständen/Hinweis, kurze Küchenrückfragen mit Lesebestätigung und Diensttausch mit Zustimmung beider Kollegen plus Betreiberfreigabe. Keine neue Produkt-/Zutatenverfügbarkeitsanzeige (Position4 ausdrücklich ausgenommen).
- Neue Elemente dezent in bestehende Ansichten einfügen, standardmäßig geschlossen; keine zusätzlichen automatischen Töne, Pushs, Pop-ups oder Banner. Bestehende QR-Signale und Abläufe bewahren. Außer Dienst keine operative Aufgabenfläche, Diensttausch nur im bewusst geöffneten Mehr → Meine Dienstzeiten. Diensttausch ändert nur zwei tatsächliche Dienste einmalig, keine Wochenregel und keine Stempelbuchung.
- Hilfe erweitert die Tischzuweisung erst nach Annahme; Übergabe ersetzt nur den abgebenden Kellner und erhält weitere Zuweisungen. Zwischenzeitliche Betreiberänderungen dürfen nicht überschrieben werden. Bestellautoren/Belege/Zahlungen unverändert. Ungesendeten Entwurf vor Übergabe abschließen. Küchen-Fertigmeldung erst nach Zubereitungsstart, Lager-/Abholregeln unverändert.
- Betriebs-, Firmen-, Sitzungs-, Rollen-, Modul- und Dienststatus serverseitig prüfen. Betreiberfreigabe zum Diensttausch erfordert bestehende Verwaltungs-PIN. Nur eigener bzw. ausdrücklich ausgewählter Kollegen-Dienstplan wird im Tauschformular geladen. Atomare Änderungen/Protokolle und dieselbe Vorgangskennung bei Antwortverlust. Keine produktiven Personal-/Tisch-/Bestelldaten zur Abnahme anlegen.

## Pfand und Händler-Rabattart ausdrücklich beauftragt — 12.11.2026
- Kellner-App muss vorhandene Pfandregeln in Produkt-/Warenkorbanzeige, Servergesamtbetrag, getrennte Pfandposition und Rücknahme-Ledger übernehmen. Mengenänderungen korrigieren das ursprüngliche Pfand gemeinsam mit dem Artikel; keine unabhängige Pfandkorrektur. Varianten/Küchennotizen, Tischbindung und bestehende Finanzsperren erhalten.
- Händleroption erhält betriebsweit gespeicherte Wahl Mengenstaffeln oder Prozent auf Warenwert. Standard Mengenstaffeln; nur Betreiber/Admin mit bestehender sitzungsgebundener Verwaltungs-PIN kann umstellen. Keine automatische Rückstellung nach Verkauf/Reload/Neustart. Veraltete Einstellungsänderungen ablehnen.
- Prozentmodus nutzt ausdrücklich hinterlegten Händlergrundpreis ab Menge1; keine zusätzlichen Mengenstaffeln oder erratenen Ersatzpreise. Weitere Staffeln erhalten. Prozente betreffen nur Warenwert, nie Pfand. Normaler Einzelhandelsrabatt bleibt unverändert. Unbestätigte Buchungen behalten ursprüngliche Kennung, Beträge und Rabattart auch nach Umstellung.

## Händler-Schiebeschalter korrigiert — 12.11.2026
Betreiber präzisiert: Rabattart als echten Schiebeschalter direkt unter der Produktliste im Händlerverkauf, nicht in Einstellungen/Händler. Prozentmodus blendet Mengenstaffeln aus und zeigt direkt die Prozenteingabe für den Warenwert. Vorhandene Pfand-Ausnahme und serverseitige PIN-/Rollen-/Versionsprüfung sowie dauerhafte Betriebswahl erhalten. Unbestätigte Zahlung sperrt Umschaltung. Händler-Aktivierung in Einstellungen bleibt separat erhalten.

## Händler-Schalter im Preisbereich — 12.11.2026
Neueste Betreiberpräzisierung: Schiebeschalter samt Prozentfeld innerhalb des aufklappbaren Bereichs „Händlerpreise verwalten“, nicht mehr separat davor. Im Prozentmodus nur die Mengenstaffelfelder ausblenden, den umschließenden Bereich samt Schalter sichtbar/erreichbar lassen. Persistenz, Berechnung und bestehende Schutzregeln unverändert.

## Händler-Prozentberechnung reparieren — 12.11.2026
Betreiber meldet fehlende Berechnung im Prozentmodus. Prozenteingabe direkt auf Eingabe aktualisieren; kein gesondertes Übernehmen erforderlich. Ungültiger Prozentwert darf keine Zahlung mit vorherigem Rabatt auslösen. Fehlenden Händlergrundpreis explizit anzeigen und Zahlung sperren, nicht als0€ darstellen oder einen Ersatzpreis erfinden. Schalterposition in Händlerpreise verwalten und Pfandausnahme erhalten.

## Prozentmodus ohne separate Händlerpreise — Screenshot12.11.2026
Die bisherige Pflicht zu einem Händlergrundpreis ab Menge1 blockiert die gewünschten Prozentverkäufe. Neuester Fehlerauftrag präzisiert: Wenn kein eigener Händlergrundpreis ab Menge1 vorhanden ist, im Prozentmodus den bestehenden normalen Artikelpreis verwenden. Kein Preis wird geraten oder produktiv neu angelegt. Ein expliziter Händlergrundpreis behält Vorrang. Mengenmodus bleibt ausschließlich staffelbasiert; nie zusätzliche Mengenstaffel plus Prozent. Clientanzeige und Serverberechnung müssen dieselbe Priorität verwenden, Server liest den aktuellen Produktpreis und speichert den Originalpreis im Beleg. Auch ohne jegliche Händlerstaffel muss Hinzufügen möglich sein.


## Personalergänzungen und Livefreigabe — 12.11.2026
- Neuester ausdrücklicher Auftrag erlaubt nach bestandenen Prüfungen die Livebereitstellung dieser Ergänzungen. Bestehende Kellner-App für alle beibehalten; keine zweite App oder separate Küchen-/Kassenansicht bauen.
- Krankmeldung als irrtümlich zurücknehmen (`cancel-sick`) getrennt vom Gesundmelden; nur eigene aktive Meldung, Historie als cancelled erhalten, priorisierte sichtbare Inhabermeldung und transaktionale E-Mail, identische Wiederholung ohne doppelte Meldung.
- Vorhandene roster-auto-Planung weiterverwenden. Betriebsweit explizit konfigurierbare automatische Veröffentlichung und automatische Aufnahme neuer aktiver Mitarbeiter; bisheriger Freigabemodus bleibt als Wahl erhalten. Keine Öffnungs-/Personalbedarfe erfinden. Bei automatischer Aufnahme gelten für neue Mitarbeiter ohne Profil die ausdrücklich angezeigten Standard-Verfügbarkeiten (Besetzungstage ganztägig, keine erfundenen Kenntnisse); individuelle Profile/Ausschlüsse gewinnen.
- Tatsächliche Dienste/Festregeln des Inhabers erhalten. Vollautomatischer Worker prüft aktuelle und zwei kommende Wochen spätestens minütlich, veröffentlicht passende konfliktfreie Dienste atomar und sendet persönliche Änderungsnachrichten mit Link zum aktuellen Dienstplan. Unbesetzbare oder widersprüchliche Dienste bleiben als offener Vorschlag sichtbar zur Klärung und blockieren andere passende Einteilungen nicht. Kein stilles globales Aktivieren vorhandener Betriebe, keine Stempelbuchungen und keine Änderung echter Personaldaten zur Abnahme.

## Online-Kassen-ID und Assistenzzugriff — 13.11.2026
- Eigentümer beauftragt feste Online-Kassen-ID in geschützten Einstellungen und Adminsuche, widerrufbare Kundenfreigabe, Menü-/Einstellungs-/Diagnosezugriff auch für Assistenz über angemeldete Adminverwaltung. ID allein nie als Berechtigung verwenden. Keine Kundensitzung imitieren oder Geheimnisse ausgeben.
- `online-registers.js` verwendet bestehende Geräte-UUID, separate unveränderliche Betriebszuordnung, einstündige Inhaberfreigabe und aktuelle Plattform-/Sitzungsprüfung. Eigene Adminoberfläche und API, Änderungen/Lesen protokolliert. Assistenz kann die Oberfläche mit tatsächlich verfügbarer Browsersitzung nutzen; kein automatisch installierter externer Connector oder unbeaufsichtigter Zugang behaupten.
- Browserfernsteuerung ergänzt bestehendes Fernhilfeprotokoll, benötigt ausdrückliche Tabfreigabe und verifizierten eigenen Capture Handle. Kein universeller Safari-/iPad-/OS-Zugriff und keine tatsächlich getestete Zwei-Geräte-Verbindung ohne Nachweis. Umfang/Restgrenzen in docs/online-register-access.md.

## Fortsetzung Kassenfernverwaltung — 12.11.2026
- Bestehende Kassen-ID/Kundenfreigabe beibehalten. Erweiterte Menüpflege (Bilder, Extras/Varianten, Sprachtexte/Zutaten/Allergene, Kategoriesortierung/-status, Betriebslogo), lesende Diagnose und bestätigte Neuladeanforderung gehören zum autorisierten nächsten Block. Keine willkürlichen Server-/OS-Befehle und keine automatischen Finanz-/Personal-/Belegkorrekturen.
- Wartung braucht aktuelle Kundenfreigabe plus gültige Initiator-Sitzung/Plattformmitgliedschaft. requested/accepted/completed unterscheiden; erst neu gestartete Kassenseite meldet Abschluss, nicht das Akzeptieren. Lokale Bestätigung darf nicht über Browserfernsteuerung ausgelöst werden. Warenkorb, ungeklärte Zahlung, offene Dialoge und Verlassensperren blockieren Neuladen. Geräte-/Konto-/Freigabewechsel und Entzug beenden offene Aufträge. Keine echte Zwei-Geräte-Abnahme aus simulierten Medientests ableiten.

## Speisekartenimport (13.11.2026)
- Neue Dateien server/menu-import*.js und apps/web/public/pos/menu-import*. Bereits gebündelten lokalen OCR-Worker wiederverwenden; keinen neuen KI-Dienst einführen. Vorschau schreibt nichts, Kategorie/Name/Bruttopreis/MwSt. müssen ausdrücklich geprüft und bestätigt werden. Keine Zutaten/Allergene/Steuern raten, keine vorhandenen Artikel überschreiben. Plattformzugriff nur über aktive Kundenfreigabe zur Kassen-ID.
- Prüfen mit node server/ai-tests/menu-import.mjs und node server/ai-tests/menu-import-ocr.mjs; native Browser-CI server/menu-import-browser.mjs. Anleitung docs/menu-import.md. Produktive Kundenkataloge nicht zu Testzwecken verändern.

## Geführte Kundeneinrichtung — 13.11.2026
- Kundenauftrag bestätigt sechs Schritte: Betrieb/Rechnungsdaten, Speisekarte, Module, Geräte/Displays, Zahlung/TSE, Abschluss. Einstieg in bestehenden geschützten Einstellungen sowie Importhilfe; Fortschritt serverseitig je Betrieb. Keine automatische Buchung/Kündigung, Anbieteraktivierung, echte Testzahlung oder Änderung von Verkaufs-/Personal-/Belegdaten.
- Implementierung server/pos-setup*.js und /pos/setup*. Vorhandene Formulare, Geräte-Prüfprotokolle und Lizenzregeln wiederverwenden; Kundennachweise nicht als Hardwarediagnose darstellen. Versions-/Vorgangskennung und an tatsächliche Daten gebundene Fingerprints bewahren. Änderungen öffnen betroffene Prüfungen und alten Abschluss wieder.
- Vorhandener Fiskalstatus meldet weiterhin keine produktive Signierung/DSFinV-K-Freigabe. readFiscalSetupStatus muss diese Grenze erhalten; niemals zur bloßen Freigabe des Assistenten ready=true setzen. Eine spätere echte Produktionsintegration gemeinsam mit maßgeblichem Fiskalstatus verifizieren. Anleitung und Prüfungen docs/pos-setup.md; keine produktiven Kundeneinrichtungen zur Abnahme anlegen.

## Teilzahlungen, direkte Extras und Barstorno — 13.11.2026
- Neuester Auftrag erlaubt diese Finanz-/Warenkorbabläufe; TSE und DSFinV-K ausdrücklich bis zur Anbieterwahl zurückstellen. Keine unbestätigten Karten-/Terminalzahlungen oder Kartenrückzahlungen als abgeschlossen darstellen.
- Implementierung `partial-settlement.js`, `cash-reversal.js`, `checkout-extras.js` und zugehörige POS-Dateien. Teilzahlungen bleiben am Originalauftrag; Zahlungsjournal mit Positionszuordnung und stabiler Kennung. Bestellungs-/Tischsperren, endgültiger Gesamtbeleg erst nach Vollzahlung, bezahlte Positionen gegen Änderung gesperrt. Unklare Antworten mit derselben Kennung abgleichen.
- Barstorno erhält Originale, erzeugt negative Buchhaltungsbestellung und ST-Gegenbeleg sowie genau eine verknüpfte Kassenentnahme. Bestehende Verwaltungs-PIN/Inhaberrolle, Grund, tatsächliche Barauszahlung, ausreichende offene Barkasse erforderlich. Keine automatische Lagerrückbuchung. Bereits zurückgenommenes/verrechnetes Pfand oder begonnene/unklare TSE-Vorgänge blockieren den Vollstorno.
- Vorbereiteter Original-TSE-Vorgang wird bei Barstorno atomar in reversal_pending geparkt, Gegenbeleg aus altem TSE-Vorbereitungstrigger ausgenommen. Nicht als fertige Fiskalintegration bezeichnen. Spätere Anbieterintegration muss Original und Gegenbeleg gemeinsam berücksichtigen.
- Extraspreise serverseitig aus aktiven produktgebundenen Extras, Auswahl im Bon erhalten, keine Veränderung alter Request-Fingerprints ohne Extras. Auswahl gilt für gesamte Menge einer Einzelhandels-Warenkorbposition; Händler bleibt separat.
- Anleitung `docs/partial-payments-and-cash-reversal.md`. Prüfen: `npm test`, `node server/ai-tests/partial-cash.mjs` (auch PostgreSQL über SETTLEMENT_TEST_DATABASE_URL), `partial-cash-ui.mjs`, native `pos-payment-browser.test.js` sowie bestehende Checkout-/Tisch-/Pfand-/Kassen-/Händlerprüfungen. Keine echten Produktivumsätze zur Abnahme anlegen.

## Shop-Startseite: zusätzliche Anmeldezeile entfernt — 13.11.2026
- Neuer ausdrücklicher Inhaberauftrag ersetzt die frühere account-entry-strip-Gestaltung: komplette `.portal-account-strip` unter den Startseitenbildern entfernen; Kontozugang im Header erhalten. Nur diese Zeile entfernen, übrige Shop-/Kassenansichten und Anmeldeabläufe bewahren.
- PR311, Featurea97d267b1724795861c9e0bfe9bd0ea5aef9e9c8, Quellbaum32234e6207fe5f24f30d9fbc04117c2cdcb50de0. Lokale Themen-/Karussellprüfungen bestanden. Alle vier PR-CI erfolgreich: Checks43503557473, Release43503557624, isoliert43503557462, Shop43503557444; native Produktionsprüfung bestätigt entfernte Zeile und sichtbaren Header-Kontolink bei390/768/1280/1600px.
- Merge62d0a37b5fdab8cc5ddb0c2836f4c794251320a3 über Netcup43504579804/job132158757026 veröffentlicht, vorheriger Container und Datenbanksicherung behalten. Live `/` und `/shop/` jeweils200: Zusatzzeile und alter Bannertext fehlen, Header-Kontolink erhalten. Health200/status:ok/database:ok. Keine echten Kunden-/Bestell-/Zahlungsdaten verändert. Weitere Shop-Verbesserungen wurden nur vorgeschlagen, nicht pauschal beauftragt.

## Dauerhafte Marktplatz-Vergleichsvorgabe und Shop-Ausbau — 13.11.2026
- Inhaber wünscht bei weiterer Bringness-Marktplatz-Arbeit einen Vergleich mit Amazon, Alibaba, CHECK24, Otto und weiteren passenden Verkaufsplattformen. Relevante Lösungen für Suche/Preisvergleich, Angebote, Verkäuferstart, Lieferung/Rückgabe und Kaufabschluss berücksichtigen; Bringness-Gestaltung, Modul-/Rechte-/Anbieterentscheidungen erhalten. Aktuelle Aussagen mit primären Anbieterquellen prüfen, sinnvolle Unterschiede dokumentieren. Keine fremden Garantien, Bewertungen, Rechtszusagen oder Funktionen als eigene Fähigkeiten ausgeben.
- Die vier vorgeschlagenen Shop-Verbesserungen sind jetzt beauftragt: echte öffentliche Händlerangebote auf der Startseite, einfacherer Verkäuferstart, klare Verkäufer-/Liefer-/Rückgabeinformationen und frühzeitige Gesamtkosten/Prüfung des Gasteinstiegs. Bestehende Abläufe übernehmen; kein Wiederaufbau der entfernten Anmeldezeile, keine erfundenen Produkte/Bestände, keine automatische Verkäuferfreigabe oder Zahlungsaktivierung.
- Die bestehende anonyme Server-Preisprüfung bleibt der maßgebliche Kostenweg. Bestellung/Reservierung erfordert weiterhin das vorhandene Konto; Gastprüfung ist keine Bestellung. Anbieter-/Vertrags-/Zahlungssperren und unbezahlte Aufträge bewahren. Rückgabeinformationen nicht erfinden; tatsächlichen öffentlichen Verkäuferkontakt anbieten.

## Shop-Suche, CSV-Import und Abschlussberichte — 14.11.2026
- Inhaber bestätigt Preis-/Kategorie-/Verfügbarkeits-/Erhaltfilter und einfacheren CSV-Produktimport mit automatischer Spaltenzuordnung, Fehlerhinweisen und Vorschau. Vorhandene Entwurfs-/Freigabe-/Bestellregeln erhalten; keine automatische Veröffentlichung.
- Preisfilter serverseitig über alle öffentlichen Angebote vor Pagination: inklusive MwSt. pro passender Variante, ohne Versand; bei verfügbar=1 muss dieselbe Variante Bestand haben. Keine globale Sortierung aus nur geladenen Seiten behaupten.
- CSV lokal bis4MB/200Zeilen, 50 lokale Entwürfe insgesamt. Nettopreise, echte Kategorien/Lieferdaten, Art/Zustand prüfen; Steuer bei fehlender Angabe review, keine erratenen Steuersätze. Änderungen der Zuordnung verwerfen Auswahl; ausdrückliche Bestätigung, neue Kennungen, kein Überschreiben und kein automatischer Kontoupload.
- Dauerhafter Nutzerwunsch: Nach abgeschlossener Arbeit kurz erklären, welcher nächste sinnvolle Schritt empfohlen wird und warum; Vorschlag nicht als bereits ausgeführte Arbeit darstellen.

## Kundendisplay und fünf Einstellungsgruppen — 14.11.2026
- Eigentümer beauftragt reines Mitlaufen auf zweitem Kundenmonitor: Artikel/Mengen/Rabatt/Pfand/Gesamtbetrag, kein Zahlbestätigen oder Kundenbedienen. Aktivierung in geschützten Einstellungen je Betreiber/Betrieb/Browserprofil speichern; Anzeigefenster ausdrücklich öffnen, manuell auf zweiten Monitor verschieben. Keine automatische Browser-/OS-Monitorsteuerung oder separate Tabletverbindung behaupten.
- Einstellungskacheln in fünf standardmäßig geschlossene Gruppen zusammenfassen: Betrieb & Produkte, Geräte & Anzeigen, Mitarbeiter & Zugriff, Zahlung & Buchhaltung, Konto & Module. Formularzustände, Rechte/PIN, Geräteschutz und bestehende Module erhalten.
- Eigentümer hat die Livebereitstellung beider Änderungen ausdrücklich freigegeben, nach bestandenen erforderlichen Prüfungen über vorhandenen Netcup-Weg mit Sicherung und Live-Abgleich. Anleitung docs/customer-display-settings.md. Keine produktiven Kunden-/Finanzdaten zur Abnahme anlegen.


## Händlerangebotsvergleich beauftragt — 14.11.2026
- Neuester Auftrag: bis zu drei ausdrücklich ausgewählte Händlerangebotsvarianten mit Verkäufer, Bruttopreis, Versand und Gesamtpreis gegenüberstellen. Bestehenden Bringness-Lizenzvergleich erhalten. Konkrete SKU vergleichen, keine automatische Produktgleichwertigkeit oder marktweite Bestpreisbehauptung.
- Bestehende anonyme öffentliche Angebots-/Quote-APIs nutzen; ein Stück je Spalte als getrennte Händlerbestellung. Vergleich erzeugt weder Reservierung noch Bestellung/Zahlung. Bei veraltetem/unverfügbarem Angebot keinen bestätigten Gesamtpreis zeigen. Nur IDs/SKUs im Tab speichern; aktuelle Preise erneut prüfen.
- Anleitung und Vergleichsquellen: docs/shop-offer-comparison.md. Bestehende entfernte Anmeldezeile bleibt entfernt; Screenshot allein beweist keine aktuell ausgelieferte Version.


## Wiederbestellung geprüft live — 14.11.2026
- Eigentümer hat die Umsetzung ausdrücklich beauftragt. Vorhandene unveränderliche `shop_market_allocations` liefern bereits exakte Angebots-ID/SKU/Menge; nicht erneut planen oder eine doppelte Referenzmigration bauen.
- In eigenen Käuferbestellungen „Erneut auswählen“: lesende Vorschau mit aktuellen öffentlichen Angeboten, exaktem Händler/Variante, Menge/Bestand/Erhaltart. Fehlende Referenzen/Angebote nicht raten, keine Ersatzware oder Mengenreduzierung. Übernahme ausdrücklich nur in leere Auswahl; ungeklärte Übergabe zuerst abgleichen. Bestehende Serverquote und neue ausdrückliche Bestellung mit neuer Kennung bleiben erforderlich; keine automatische Bestellung/Zahlung.
- PR323/Mergeaae10a5758deb1eaed64b3cfff0f10fb73dee482 über Netcup43620650330/job132525345422 erfolgreich veröffentlicht; Sicherung und vorheriger Container erhalten. 734 allgemeine und865 Shoptests sowie alle fünf PR-CI einschließlich echtem PostgreSQL/Browser390/768/1280 erfolgreich. Fünf Live-Dateien bytegleich, Health200/status:ok/database:ok. Details docs/shop-reorder-plan.md. Keine produktiven Testkäufe.


## Bezeichnungen je Betrieb: Tisch / Zimmer
- Neuer bestätigter Inhaberauftrag: Betrieb wählt bei der Einrichtung selbst einmalig Einzahl und Mehrzahl (Standard Tisch/Tische, Hotel z. B. Zimmer/Zimmer). Nach ausdrücklichem Speichern bleibt die Wahl für sämtliche Betriebsnutzer gesperrt; spätere Änderungen ausschließlich über die gebundene Bringness-Plattformverwaltung nach Absprache, mit Grund und Audit. Bereiche bleiben unabhängig frei benennbar. Keine Änderung durch einen gewöhnlichen Betriebsadmin und keine automatische Auswahl für bestehende Betriebe.
- Einstieg im Einrichtungsassistenten Schritt1; spätere Plattformänderung unter `/admin/`, Tab POS, Bezeichnungen je Betrieb. Implementierung und Grenzen: `docs/place-terminology.md`, `server/place-terminology.js`, `pos/place-terminology.*`. IDs, QR-Links, Bereiche, Bestellungen/Finanzdaten bleiben erhalten. Keine Hotelbuchungs-/Zimmerabrechnungsintegration behaupten.
- PR330/Featurebaafdf733f0bdc6bbb2940fb3809024a743cabbf, Merge98c814ac141a276dc7f4388f7f8b2b658612a4e9 über Netcup43659663773/job132645911766 erfolgreich veröffentlicht; vorheriger Container und Datenbanksicherung bestätigt erhalten. Alle7 PR-CI erfolgreich einschließlich nativer Chromium/WebKit-Abnahme und tatsächlicher Anwendung mit PostgreSQL. 736 Unit-Tests und gezielte SQL-/DOM-/Kellner-/Tisch-/Team-/Einrichtungsprüfungen bestanden; Legacy-Schema liest sicher Tisch-Standard.
- Live8 JavaScript-Dateien bytegleich geprüft; neue Einstellungsseite200, POS/Service laden neue Version, geschützte Einstellungs-API ohne Sitzung401. Health200/status:ok/database:ok. Keine produktiven Betriebsbezeichnungen, Bestellungen oder Zahlungen für die Abnahme verändert.

## POS-Anmeldung und Wiederherstellung — 15.11.2026
- Ein bereits angemeldeter Browser beweist nicht, dass neue Anmeldung oder Passwort-Wiederherstellung funktioniert. Bei Fehlerberichten ohne bestehende Sitzung und mit vollständiger POS-Skriptkette prüfen.
- Eigenständige frühe Anmeldelogik in `apps/web/public/pos/auth.js`; Wiederherstellung darf nicht vom erfolgreichen Start sämtlicher Kassenmodule abhängen. Formular niemals als nativen GET mit Kennwort absenden lassen. Standard-Avatar AK ist kein Sitzungsnachweis.
- Veraltete Bootstrap-Antworten dürfen eine inzwischen neue Anmeldung weder löschen noch ausblenden. Dokumentation: `docs/pos-login-recovery-20261115.md`.

## POS-Fehlerdiagnose beauftragt — 15.11.2026
- Inhaber autorisiert verständliche, kopierbare Fehlercodes für Anmeldung, Wiederherstellung, Speichern und Verbindung. Erster Umfang: unabhängige `pos/auth.js`, gemeinsame `api()` und bestehende Health-Prüfung; Kundendisplay-CD-Codes bewahren. Keine Behauptung flächendeckender Abdeckung eigenständiger Erweiterungen.
- Kopie enthält ausschließlich feste Codekategorie, UTC-Zeit, Komponentenversion und Onlineflag; keine Eingaben, Konten-/Betriebs-/Vorgangskennungen, Tokens, URLs, Rohfehler oder automatische Übertragung. Flüchtig, bei Schließen/Kontextwechsel löschen; Clipboardfallback. Unklare Schreibantwort ist kein Fehlschlagsbeweis und darf keine neue Buchung auslösen. Bestehende Wiederholungskennungen/Metadaten erhalten.
- Anleitung/Abnahme: `docs/pos-diagnostic-codes.md`, `server/ai-tests/pos-diagnostics.mjs` und nativer Fall in `server/pos-payment-browser.test.js`. Praktischen Inhabertest ausdrücklich auf später verschoben; technische Pflichtprüfungen bleiben erforderlich.

## Eigenständige POS-Moduldiagnosen — 16.11.2026
- Beauftragte Fortsetzung: JSON-Helfer in displays/personnel/restaurant-owner/availability/tax-export nutzen opt-in `bnPosDiagnostics.jsonRequest`. Feste Bereiche DISPLAY/PERSONNEL/CATALOG/AVAILABILITY/TAX, gleiche vier privaten Diagnosefelder. Vorhandene Anfragen/Personal-Unlock-Header/Rechte bewahren, keine globalen Fetch-Patches für Diagnosen, keine automatischen Wiederholungen oder neuen Zeitlimits.
- Verlorene Schreibantworten/Serverfehler: Speicherstatus unklar, bestehenden Stand abgleichen. Alte Sitzungs-/Betriebsanfragen dürfen kein neues Diagnosefeld erzeugen. Direkte Binärdownloads und separate Seiten bleiben außerhalb dieses Umfangs. Anleitung docs/pos-diagnostic-codes.md; gemeinsame Regression server/ai-tests/pos-diagnostics.mjs und nativer POS-support-codes-Test.

## Bestands-/Händlerdiagnose — 16.11.2026
- Die separate `pos/operations.html` lädt die private Diagnose selbst. STOCK für Bestand/Historiendaten, TRADE für Händler-API und Händlerrechnungs-PDF; bestehende Geräteprüfungen behalten LOAD/SAVE.
- Keine automatischen Wiederholungen, neuen Buchungskennungen oder Änderungen der Freigabe-/Zahlungsregeln. Verlorene/fehlerhafte Bestandsbestätigungen bleiben zum Abgleich offen; Fachfehler behalten Status und definitive-Eigenschaft. Nur Code/Zeit/feste Version/Onlineflag werden kopiert.
- Scope und Grenzen in `docs/pos-diagnostic-codes.md`; synthetische Bestands-Replay-/PDF-Browserfälle in `server/pos-payment-browser.test.js` und Bestandstests in `ops/shop/pos-inventory-workflow.test.mjs`. Inhaber-Praxistest weiterhin verschoben.


## Automatische technische POS-Adminmeldungen — 16.11.2026
- Neuester ausdrücklicher Inhaberauftrag ergänzt die bisher nur lokale Diagnose um automatische interne Meldungen angemeldeter Kassen. Fehlercodes weiterhin nur bei tatsächlichen Fehlern; lokale Kopie weiterhin nur Code/Zeit/Version/Onlineflag. Keine Rohfehler, Formulare, Kundendaten oder Beleginhalte senden.
- Separates diagnostic-delivery.js sendet nur technische Kategorien und optionale serverseitig geprüfte Betriebs-UUID. Flüchtig20/15min, gleiche Kategorie2min gedrosselt, maximal3 Versuche derselben Ereigniskennung; keine Wiederholung von Finanz-/Geschäftsanfragen. Vor Anmeldung/blockiertem Sitzungsspeicher nur lokal. Kein Ersatz für Kundenfreigaben zur Fernwartung.
- server/pos-diagnostic-reports.js prüft aktuelle Sitzung/Mandant, Rate-Limits, Ereignis-Deduplizierung, Aggregation und Plattformadminrechte. Admin unter POS: Anzahl, Filter, in Bearbeitung/behoben mit Revision und Audit; neue Meldung öffnet behobenen Fall wieder. Ereignisse24h/Fälle30Tage, stündliche Bereinigung. Keine automatische Reparatur, keine externen Benachrichtigungen oder garantierte Erkennung vor Bedienerwirkung. Anleitung docs/pos-diagnostic-codes.md.

## Geschützte Lieferabrechnung als interne Vorschau — 16.12.2026
- Bestätigter Auftrag: Abrechnung unter Mehr → Einstellungen → Zahlung & Buchhaltung; ausschließlich Betriebsinhaber/Admin mit Verwaltungs-PIN, auch API-Direktaufruf prüfen. Anschließend ausdrücklicher Eigentümerauftrag: veröffentlichen. Nach bestandenen Prüfungen bestehenden Netcup-POS-Ablauf verwenden.
- `server/delivery-accounting.js` liest vorhandene Liefer-Provisionsdaten; keine neuen Einzüge, Monatsabschlüsse oder Steuerrechnungen. Aktive Provision bleibt 0 %. Marktplatz/AI und Windows/Offline bleiben außerhalb dieses Auftrags.
- Anleitung und Prüfgrenzen: `docs/delivery-accounting-20261216.md`. Gezielt `node server/ai-tests/delivery-accounting.mjs`, allgemeine Regression `npm test`.


## Bestehende Lieferdienst-Shops sichtbar halten — 17.12.2026
Neueste ausdrückliche Eigentümervorgabe: bestehende Shops dürfen bei der Veröffentlichung keinesfalls verschwinden. Freien Einstieg ohne PLZ-Seite daher separat ausliefern; die neue Händlerprüfpflicht aus PR526 bleibt im Entwurf. Keine automatische rechtliche Freigabe und keine Migration bestehender Shops in einen unsichtbaren Zustand. Veröffentlichung beauftragt, nach Tests über bestehenden Netcup-POS-Weg und mit Live-Abgleich. Details: docs/free-discovery-preserve-shops-20261217.md.
