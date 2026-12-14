# Restaurant-Geschenkkarten – erster Entwicklungsblock
Status: isolierte fachliche Grundlage, keine Aktivierung oder echten Zahlungen.
- POS Einstellungen: Entwürfe mit Betrag, Anzahl, Logo, Vorschau, Veröffentlichung ohne Lieferdienstpflicht.
- Öffentlich: Restaurants unter Geschenkkarten, ausschließlich freigegebene Angebote.
- 5 % vom Gutschein-Verkaufswert, nicht die vorhandene Netto-Warenprovision. Keine Einstellgebühr, kein Bringness-Kundengeldkonto. Zahlungsanbieter-Aufteilung, Gebühren, Steuern, Rückabwicklung und tatsächliche Händlerfreigabe vor Aktivierung prüfen.
- Standardfrist bis Ende des dritten Folgejahrs; keine pauschalen kürzeren Fristen; rechtliche Sonderfälle nicht automatisch abweisen.
- QR-Code pro bezahltem Gutschein, getrennt vom Angebotsdesign. Guthaben nur nach verifizierter Zahlung, Einlösung nur beim ausstellenden Betrieb, Teilbetrag möglich.
- Erinnerungen 90/30/7 Tage, keine bei vollständig eingelösten Gutscheinen; bestehendes Mailsystem, persistente deduplizierte Aufträge, sichere Gutscheinlinks.
- Hilfe-Dialog mit Text und Datei, vorhandener Supportbereich und Benachrichtigung an info@bringness.de; Admin-Entwurf im Namen des Betriebs, Betreiberfreigabe. Dateien privat, Größen-/Typprüfung.
- Nächste Blöcke: persistente Angebote/Revisionen und Rollen; Anbieter-/Zahlungsverknüpfung; unveränderlicher Einlösungsjournal mit transaktionaler Sperre und Idempotenz; Supportanhänge; POS/Admin/öffentliche Oberfläche; End-to-End-Tests. Kein produktiver Gutscheinverkauf bis zur geprüften Gesamtintegration.
Die reine Policy prüft Rechenlogik, Datumsgrenzen, Mandantenparameter und Erinnerungszeitpunkte. Sie ersetzt weder Authentifizierung noch Datenbanktransaktionen, Zahlungsbestätigung, Rechtsprüfung oder echte Mailzustellung.
