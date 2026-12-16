# Automatische Profilinitialen im POS — 16.12.2026

Gemeldeter Fehler: Bei einem anderen angemeldeten Nutzer steht neben dessen
korrektem Namen weiterhin das fremde Kürzel „AK“. Die Online-POS-Seite enthält „AK“ als festen
HTML-Standard, und der bisherige Profilabruf aktualisiert nur vorhandene Fotos.

Die Initialen werden nun aus dem Namen des aktuell angemeldeten Nutzers
gebildet: erster und letzter Namensbestandteil, bei einem einzelnen Namen ein
Zeichen. Unicode und zusätzliche Leerzeichen werden berücksichtigt. Ohne
bekannten Nutzer steht ein neutrales Fragezeichen statt fremder Initialen.
Name und Initialen werden gemeinsam aus dem erfolgreichen Bootstrap erneuert.

Ein eigenes gespeichertes PNG/JPEG/WebP-Foto bleibt erhalten. Der DOM-Baum
wird mit Text-/Bildknoten statt Profilbild-HTML aufgebaut. Fehlende, unzulässige
oder nicht ladbare Bilder führen zu den eigenen Initialen zurück. Beim Wechsel
der Sitzung oder Abmelden wird die alte Profilanzeige sofort entfernt.

Verspätete Profilantworten müssen Sitzung, Bootstrap-Generation, Nutzer-ID und
Avatarstand weiterhin treffen. Eine ältere Leseantwort darf ein neueres
Profilfoto nicht ersetzen. Profilfenster, Dateilesen und Uploadantworten sind
zusätzlich an dieselbe Sitzung, Nutzer-ID und das noch aktuelle Formular
gebunden. Ein nach Kontowechsel fertig gelesenes Foto wird nicht mit den
Zugangsdaten des neuen Kontos hochgeladen.

Die App-Skriptversion in der POS-Seite wurde geändert, damit eine neu geladene
Seite den korrigierten Code erhält. Farben, Lizenz-/Zahlungslogik, Benutzer-
und Fotodaten bleiben erhalten; keine Avatar- oder Kundendatenmigration.

Prüfung: `node server/ai-tests/pos-auth.mjs` prüft die tatsächliche Register-
Skriptkette einschließlich Initialen, Namenwechsel, eigenen/fehlenden/defekten
Fotos und verspäteten Konto-/Uploadantworten. `npm test` prüft die allgemeine
Regression. Produktionskonten oder echte Profilbilder werden nicht zu
Testzwecken geändert. GitHub-Prüfung, Bereitstellung und Live-Abgleich werden
getrennt nach ihren tatsächlichen Ergebnissen bestätigt.
