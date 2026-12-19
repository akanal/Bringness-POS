# POS: bezahlter Zugang und manuelle kostenlose Testphase

Eigentümerkorrektur 19.12.2026: Die in `docs/merchant-trial-payment-readiness-20261214.md` festgehaltene manuelle Freigabe gilt. Die spätere automatische Freigabe bei POS-Registrierung aus b506c501 wird entfernt.

- Registrierung erzeugt Konto, Unternehmen und Sitzung, keine Testlizenz, keine freigeschalteten Module und keinen Beginn der 90 Tage. Auch mit alten oder manipulierten `trialProfile`-/Bestätigungsfeldern kann der Kunde keinen Testzugang selbst anlegen. Der nur für diesen automatischen Weg gedachte Helfer wird entfernt.
- Der bestehende Plattformadmin wählt den Kunden, Branchenumfang und bestätigt die kostenlose 90-Tage-Freigabe. Die vorhandene Transaktion setzt Beginn/Ende erst bei dieser Freigabe; Wiederholung verlängert die Frist nicht. Nicht autorisierte Benutzer können den Weg nicht nutzen.
- Reguläre kostenpflichtige Buchungen bleiben verfügbar. Die vorhandene serverseitige Zahlungsbestätigung schaltet die gebuchten Rechte frei; keine zusätzliche manuelle Freigabe für zahlende Kunden. Anmeldung und bloße Checkout-Rückkehr sind keine Zahlung. Ein vorhandener aktiver Test bleibt gegen versehentliche Abo-Buchung geschützt.
- Registrierung und Lizenzseite erläutern die beiden Wege. Die bisher den automatischen Test startende Branchenauswahl entfällt aus der Registrierung; die maßgebliche Auswahl für kostenlose Tests bleibt im Adminbereich.
- Keine pauschale Änderung/Entziehung bereits bestehender Test-/Bezahlrechte. Keine Änderung von Preisen, Zahlungsanbietern oder produktiven Kunden-/Umsatzdaten.

Prüfungen: tatsächlicher Registrierungsroutentext gegen PGlite mit manipulierten Zusatzfeldern, keine Features/kein Trial nach Registrierung, verweigerte Fremdfreigabe und 90 Tage erst nach Adminfreigabe; vorhandene Wiederholungs-/Zahlungs-/Mandantenregeln, Admin-UI und Lizenzdarstellung. Diese drei Trialprüfungen laufen künftig im bestehenden POS/AI-CI. Allgemeine Unit-, POS-Anmelde- und native Kassenbrowserprüfungen sowie CI/Deployment/Live-Abgleich separat nachweisen.

Lokaler Prüfstand: 861 Unit-Tests, SQL-Registrierung/Trial-Freigabe, Admin-UI, Trial-Lizenzanzeige und POS-Anmeldeabläufe bestanden. Vier native Chromium-Fälle für Anmeldung, Module, rechtsbündiges Menü und iPhone-Installationsdialog erfolgreich. Keine produktiven Testkonten oder Zahlungen erzeugt. CI, Deployment und Live-Kontrolle folgen getrennt.
