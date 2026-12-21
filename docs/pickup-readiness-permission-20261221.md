# Abholstatus und Benachrichtigungsfreigabe — 21.12.2026

## Fehler und Korrektur

Der Küchenweg `requestPosStockAction(..., {status:'ready'})` setzte nur `orders.status`. Die Abholanzeige wertete `status='ready'` zwar korrekt aus, verlor diesen Nachweis aber nach der Tischabrechnung mit `status='paid'`. Die Küchen-Fertigmeldung setzt jetzt bei vorhandenem Abholbildschirm zusätzlich `qr_ready_at`, in derselben gesperrten Bestelltransaktion. Vorhandene Zeitstempel bleiben gleich; ausgeblendete oder abgeholte Aufträge werden nicht neu als abholbereit markiert. Bestehende Center-/Tresen-, Rollen-, Lager- und Zahlungsregeln bleiben bestehen.

Bei `Notification.permission='denied'` konnte der Gastknopf keinen neuen Browserdialog öffnen. Die Seite erklärt jetzt die notwendige Browser-/Android-Freigabe und bietet eine erneute Prüfung über denselben Knopf. Nach manueller Freigabe wird dieselbe Bestellung registriert; erst die bestätigte Serverregistrierung zeigt „Mitteilungen aktiviert“. Ein nur geschlossener Freigabedialog wird von einer tatsächlichen Sperre unterschieden. Keine SMS, Installation oder Umgehung von Browserberechtigungen.

## Prüfungen und Grenzen

- Vorherige Implementierung reproduziert den Fehler im neuen Küchen-/Tischabrechnungsfall: `qr_ready_at` bleibt leer.
- Korrigierter Weg: echte Küchenaktion, echte Tisch-Barabrechnung mit identischer Wiederholung und tatsächliche Display-API; Nummer 081 bleibt abholbereit.
- Gast-Push: explizite Zustimmung, blockierter Browser ohne Scheindialog, manuelle Freigabe und anschließende Serverregistrierung, Widerruf, Wiederholungen und Zustellung an simulierten Push-Anbieter.
- Vorhandene Lager-/Abhol-/Pfandprüfungen lokal erfolgreich; 904 allgemeine Tests erfolgreich vor dem zusätzlichen nativen Browserfall.
- Nativer Chromium-/WebKit-Fall im bestehenden Kassenbrowserlauf prüft Tippen, Sperrhinweis, geschlossenen Freigabedialog und erneute Aktivierung. Lokaler Browserstart nicht möglich (fehlende Binary, Download abgewiesen); native Abnahme muss im bestehenden GitHub-Lauf bestehen.
- Keine produktiven Bestell-, Händler-, Zahlungs- oder Personaldaten für Tests verändert; keine historische Fertigmeldung nachträglich geraten.
- Physischer Samsung-Sperrbildschirm und Ton müssen am Handy nach erlaubter Browser-/Android-Benachrichtigung bestätigt werden. Erfolgreicher Anbietertransport garantiert keinen hörbaren Ton.

## Veröffentlichung

Noch nicht veröffentlicht. GitHub-Prüfungen, authentifiziertes Netcup-Deployment und Live-Dateiabgleich müssen getrennt bestätigt werden.

Offizielle Anleitung für die manuelle Android-/Chrome-Freigabe: https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=de
