# Service-App: gezielte Korrekturen am bestehenden Aufbau

Auftrag: Zusätzliche Startseiten-Buttons „Alle ansehen“ und „Schicht tauschen“ entfernen; Schichttausch unter Mehr erhalten. Passwort-/Stempel-PIN-Wiederherstellung und Mitarbeiterübersicht korrigieren, Browser-/Android-Zurück für geöffnete App-Bereiche ermöglichen. Bestehende Gestaltung und operative Abläufe erhalten.

Die Wiederherstellung schrieb ihre Antwort bisher ausschließlich in unsichtbare Login-/POS-Nachrichten. Sie zeigt Erfolg, Wartezustand und Fehler jetzt unter Mein Zugang, sperrt doppelte Anforderungen während der Antwort und bindet die Ausgabe an die aktuelle Sitzung. Für angemeldete Nutzer wird ausschließlich die E-Mail der aktuellen Bootstrap-Antwort verwendet. Die bestehenden serverseitigen E-Mail-/Reset-/PIN-Regeln bleiben maßgeblich; keine Passwörter oder PINs werden automatisch geändert.

Die Mitarbeiterkachel verwendete die komplette Schichttauschabfrage, einschließlich Personallizenz und Kalender-/Tauschanfragen. Ein eigener ausschließlich lesender directory-Modus liefert aktive Servicekollegen des autorisierten Betriebs mit Kennung/Anzeigename, ohne fremde Dienstpläne, Abwesenheiten, Anwesenheitsbehauptungen oder Schreibaktionen. Vorhandene Sitzung, Rolle, aktiver Mitarbeiter und gültiger Service-/Tischzugang bleiben erforderlich. Kein neues Personalverwaltungsrecht.

Die Navigation speichert ausschließlich kurzlebige UI-Kennungen in der Browserhistorie, keine Zugangsdaten, Formulare oder API-Anfragen. Zurück schließt geöffnete Menüs/Teamdialoge, Tischdetails und Produktoptionen; der POS-Schnellzugriff kann zur Startseite zurückrollen. Vorherige Konten dürfen nicht wieder geöffnet werden. Keine Bestell-/Finanzanfrage wird wiederholt.

„Display mehrfach“ ist in der Service-Startseite nicht reproduziert: dort gibt es keinen Display-Menüeintrag. Der genaue Ort wurde beim Inhaber erfragt. Keine spekulative Entfernung von Kassen-/Kundenbildschirmfunktionen oder individuellen QR-Bestellaktionen.

Prüfungen: 904 allgemeine Unit-Tests; service-home-ui, service-repair-ui (sichtbare Recovery-Erfolge/Fehler, Kontobindung, Doppelklickschutz, Zurück und Sitzungswechsel), service-auth-submit, service-team-ui sowie tatsächlicher directory-/Rechte-/Modul-/Off-duty-/Mandantentest in service-team.mjs. Nativer Chromium-/WebKit-Lauf in der bestehenden CI vor Merge erforderlich. Lokales Chromium-Paket hat keinen ausführbaren Browser; daraus keine Browserabnahme ableiten. Keine produktiven Mitarbeiter, Reset-E-Mails, Stempelungen, Bestellungen oder Zahlungen zu Testzwecken anlegen. Livebereitstellung erst nach erfolgreicher CI und authentifiziertem Netcup-deploy; anschließend Quellvergleich.


## Verifizierte Veröffentlichung

PR556, endgültiger Feature-Kopf `8c7d4e7bccdaa6c74163658345f6f56a5e8ed2e6`. Alle fünf PR-Prüfläufe erfolgreich: Bringness checks51268753691, POS release51268753695, isolierte Anwendung51268753722, Center Chromium/WebKit51268753848 und POS/AI51268753677. Der native Service-Test lief bei390/768/1280px in beiden Browsern einschließlich sichtbarer Recovery-Antworten, Teamliste und Browser-Zurück. Ein zunächst mehrdeutiger Namensselektor im Test wurde auf die Teamliste begrenzt; anschließend beide vollständigen Browserläufe erfolgreich.

Squash-Merge `0203389bbc16233078f17dac5d417d42a805cf2b` über Netcup51269977579/job158372178466 am23.12.2026 um07:55 Uhr Europe/Berlin erfolgreich authentifiziert veröffentlicht. Serverprotokoll bestätigt genau diese Revision und aufbewahrten vorherigen Container sowie Datenbankbackup. Lokaler Indexbaum und Mergebaum sind identisch: `bff5f44b3df94e1060afbd9c6c4661e6851d2af3`.

Live `/service/` liefert200 mit neuen Skriptreferenzen, ohne „Alle ansehen“/zusätzlichen Schichttauschknopf und mit genau einem Passwort-/PIN-Eintrag unter Mein Zugang. `app.js`, `home.js` und `navigation.js` sind bytegleich mit dem geprüften Quellstand. Health200/status:ok/database:ok/waiterPush:ready. Die directory-API verweigert ohne Sitzung den Zugriff mit401. Keine authentifizierten produktiven Mitarbeiteraktionen, echten Reset-E-Mails, Stempelungen, Bestellungen oder Zahlungen zu Testzwecken ausgeführt. Tatsächlicher E-Mail-Empfang und physischer Handy-Zurückknopf bleiben beim Inhaber zu prüfen. Bereits geöffnete App einmal aktualisieren.

Die gemeldete Display-Dopplung bleibt ohne eindeutigen Ort offen; hierzu wurde während der unabhängigen Korrekturen eine Rückfrage gestellt. Keine vollständige App-Neugestaltung.
