# POS: Marktplätze unter Einstellungen

## Umgesetzter Navigationsumfang

Die vorhandene geschützte Einstellungsansicht erhält die zusätzliche geschlossene Gruppe **Marktplätze**. **Bringness-Liefershop** öffnet die bestehende Lieferdienstmaske samt Artikel-/Kategorieauswahl, Liefergebiet, Gebühren, Bildern, Öffnungszeiten und vorhandenen Zahlungs-/PIN-Prüfungen. Fahrerfunktionen bleiben am bisherigen Liefershop-Einstieg erhalten.

Amazon und OTTO erhalten eigene ausklappbare Vorbereitungsbereiche mit Einrichtungsfragen, direktem Händlerportal und ausdrücklich noch nicht verfügbarer Kontoverbindung/Inserierung. Kein Passwort-/Bankdatenformular, keine erfundene Verbindung und keine externe Veröffentlichung. Weitere Anbieter können später nach Prüfung ihrer Anbindung ergänzt werden. Neue externe Bereiche bleiben in Windows-/Offlineansichten deaktiviert.

## Verbindlicher weiterer Funktionsumfang aus dem Eigentümerauftrag

- Je Händler und Marktplatz eigene autorisierte Verbindung; Anbieterzugänge serverseitig geschützt, keine Passwörter im Browser speichern.
- Produkte/Varianten einzeln auswählen; Pflichtangaben anhand tatsächlicher Plattform-/Kategorieregeln ergänzen. Veröffentlichung und Fehlermeldungen nachvollziehbar darstellen.
- Stabile Zuordnung von Betrieb, Verbindung, externer Bestellung und Position. Dauerhafte eindeutige Vorgangskennungen plus transaktionale Verarbeitung verhindern doppelte Bestands-/Umsatz-/Zahlungswirkung auch bei parallelen Meldungen und verlorener Antwort.
- Bestätigte Käuferzahlung, Verkaufsbetrag, Gebühren, Erstattungen und Sammelauszahlungen getrennt führen. Auszahlung nicht nochmals als Umsatz erfassen. Finanzielle Erstattung bedeutet nicht automatisch Warenrücknahme.
- Verkaufsansicht zeigt Herkunft und externen Bestell-/Zahlungsstatus. Kontoeingänge nur mit wirklichem Kontonachweis als eingegangen markieren; Abrechnungsdaten allein beweisen keinen Bankeingang.
- Auszahlungskonto direkt beim Anbieter einrichten und bestätigen lassen. Ein Mollie-PSP-Zugang ist kein Auszahlungskonto; konkrete Mollie-Business-IBAN-Akzeptanz nicht unterstellen.
- Vom Anbieter tatsächlich übermittelte Probleme verständlich mit Zuständigkeit und Portalzugang anzeigen. Händler führt Kontoprüfung, Bankdatenklärung und Korrespondenz selbst. Bringness betreut Fehler der eigenen Software/Anbindung. Keine Amazon-Korrespondenzfunktion aufbauen.

Diese externen Connectoren und Finanz-/Bestandsabgleiche sind **noch nicht implementiert**. Dieser Navigationsstand ändert keine Umsätze, Bestände, Zahlungen, Preise, Verträge oder vorhandene Shopveröffentlichungen und darf nicht als fertige Amazon-/OTTO-Anbindung bezeichnet werden.

## Prüfung

`node server/ai-tests/pos-marketplaces.mjs` mit den bestehenden JSDOM-Testabhängigkeiten prüft tatsächliche Controller, Gruppierung, doppelfreies erneutes Rendern, ursprünglichen Liefershopdialog, fehlende Sitzung, deaktivierte externe Schreibaktionen, Skriptreihenfolge und Desktopgrenzen. Kein Nachweis echter Marktplatzverbindung, Finanzverarbeitung oder Livebereitstellung.
