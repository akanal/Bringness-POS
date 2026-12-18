# Apps: Betreiber-Einstieg und Mitarbeitereinladungen

Eigentümerauftrag vom 18.12.2026: Die Betreiber-App springt beim Öffnen zurück zur Kasse/Passwortabfrage. Kellner- und Fahrer-App müssen vom Betreiber an andere Personen per E-Mail verteilt werden können.

## Änderung

- Kein automatischer Wechsel aus der Betreiber-App in die POS-Kasse mehr. Die geschützte Betreiberübersicht bleibt geöffnet; Kasse und weitere Bereiche bleiben ausdrücklich verlinkt. Bestehende Inhaberprüfung und gespeicherte autorisierte Betriebsauswahl bleiben erhalten.
- Bei fehlender Sitzung führt der Anmeldelink zur POS-Anmeldung mit festem Rücksprung zur Betreiber-App. Keine frei wählbare Rücksprungadresse und kein Token im Link. Die konkrete Abmeldung auf dem Nutzergerät wurde nicht unabhängig reproduziert; der im Code nachgewiesene erzwungene Kassensprung ist entfernt.
- Einstellungen → Apps bietet direkt je ein Einladungsformular für Kellner und Fahrer. Kellner: E-Mail. Fahrer: Name und E-Mail gemäß bestehendem Fahrerzugangsvertrag. Vorhandene APIs `/api/v1/waiters` und `/api/v1/driver/invite` mit bestehender Inhaber-/Betriebs-/Rollenprüfung und Mailwarteschlange verwenden.
- Persönliche einmalige Links, 48 Stunden gültig; Mitarbeiter wählen ihr eigenes Passwort. Betreiberkennwörter werden nicht weitergegeben. Bestehende Fahrerfreigabe/SMTP-Konfiguration wird nicht umgangen oder neu gesetzt.
- Erfolg bezeichnet nur die bestätigte Aufnahme in den E-Mail-Versand, keine bestätigte Zustellung. Während Versand keine zweite Anfrage; bei Netzwerkfehler, unlesbarer Antwort oder Serverfehler unklaren Status anzeigen und erneutes Senden sperren. Keine automatische Wiederholung. Veraltete Antworten nach Betriebs-/Sitzungswechsel nicht anzeigen.

## Prüfungen

`npm test` (850 erfolgreich), `node server/ai-tests/pos-auth.mjs` einschließlich `pos-workflow-ui.mjs`, `node --test tests/owner-app-hub.test.mjs`: App bleibt offen, feste Anmelderückkehr, richtige Rollenroute/Betrieb, kein Betreiberkennwort, einmaliges Absenden, Warteschlangenhinweis, unklarer Versand und Betriebswechsel.

Native Chromium/WebKit-Prüfung ergänzt in `server/pos-payment-browser.test.js`, Testname `Apps keeps owner entry open, returns from login and invites each staff role from settings`. Läuft im vorhandenen Center-CI mit 390/1280px und synthetischen API-Antworten. Lokale native Ausführung benötigt einen lauffähigen Browser; Repository-/CI-/Deploymentbelege gesondert prüfen. Kein Versand an echte Mitarbeiter und keine produktiven Personal-/Bestell-/Zahlungsänderungen zur Abnahme.
