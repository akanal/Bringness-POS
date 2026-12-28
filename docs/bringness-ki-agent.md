# Bringness KI-Agent (Telefon und WhatsApp)

Stand: Grundgeruest, ohne Kosten und ohne Vertrag. Es ist kein externer KI-Dienst angebunden; der Agent antwortet mit kuratierten FAQ-Texten aus `server/bringness-agent.js`. In allen Antworten tritt nur "Bringness" beziehungsweise "unser Team" auf, kein Personenname.

## Endpunkte (live nach Deploy auf netcup)

- `GET https://bringness.de/api/agent/health` Status, FAQ-Anzahl, Konfigurationsstand (ohne Secret-Werte)
- `GET https://bringness.de/api/agent/faq` alle FAQ-Fragen und Antworten
- `POST https://bringness.de/api/agent/ask` Testfrage als JSON, z. B. `{"message":"Was kostet die Lieferung?"}`
- `GET/POST https://bringness.de/api/agent/whatsapp/webhook` Meta-WhatsApp-Webhook (Verifizierung und Nachrichten)
- `POST https://bringness.de/api/agent/voice/webhook` Telefon-Webhook, JSON oder mit `?format=twiml` TwiML fuer Sprach-Anbieter

## Verhalten

- Ueber 35 FAQ-Antworten: Bestellen, Liefergebiet, Lieferzeit, Verspaetung, Status, Mindestbestellwert, Lieferkosten, Oeffnungszeiten, Feiertage, Zahlung, Barzahlung, Gutschein, Tipps, Storno, Aenderung, Abholung, Allergene, vegan, halal, glutenfrei, Reservierung, Beschwerde-Aufnahme, Rechnung, Konto, Passwort, Adresse, kontaktlose Lieferung, Trinkgeld, Restaurant-Hilfe, Speisekarte/Zeiten, Kasse/Drucker-Hilfe, Bestellprobleme, Datenschutz, Telefon, Sprachen. Keine Werbung und kein Verkauf.
- Telefonmenue: natuerliche Anrede, Taste 1 Kunden (Bestellung, Beschwerde, Lieferproblem), Taste 2 Betriebe (Einrichtung, Verwaltung, Technik). Voice-Stichworte wie Apps, QR, Display, Name, Zeiten und Standort werden erkannt und erklaert. Hilfe zu allen Einstellungen: Name, Oeffnungszeiten, Standort, Display, QR, Apps versenden, Produkte, Zahlung, Personal, Marktplaetze, Geraete, Konto (DTMF, zusaetzlich Sprache moeglich). Beschwerden nimmt der Agent zuerst selbst auf. Team-Uebergabe nur wenn noetig: ausdruecklicher Wunsch nach einem Menschen, Erstattung oder doppelte Abbuchung, Gesundheits-/Sicherheitsfall, Rechtliches, oder zweimal hintereinander unverstanden. Beim ersten Unverstaendnis fragt der Agent nach.
- Keine erfundenen Preise, Zeiten oder Nummern: Wo Werte restaurantabhaengig sind, verweist die Antwort auf die Restaurantseite.
- Der Agent stellt sich als digitaler Assistent vor (Transparenz) und fragt nie nach Passwoertern oder Zahlungsdaten.

## Nummer verbinden: vorbereitet, noch nicht aktiviert

Es wurde bewusst nichts gebucht, portiert oder weitergeleitet. Drei Wege, sobald eine Entscheidung und ein Anbieter feststehen:

1. **Weiterleitung (einfachster Start):** Bestehende Nummer beim bisherigen Anbieter auf die Nummer eines Sprach-Anbieters weiterleiten (bedingungslos oder nur bei Nichtannahme). Der Anbieter ruft `POST /api/agent/voice/webhook?format=twiml` auf und sendet den Header `x-bringness-secret`. Rueckgaengig jederzeit durch Abschalten der Weiterleitung.
2. **SIP-Trunk:** Nummer als SIP-Trunk bei einem Anbieter terminieren und eingehende Anrufe per SIP-URI beziehungsweise Webhook an den Agenten geben. Benoetigt: SIP-Zugangsdaten, Codec G.711/Opus, TLS/SRTP wenn moeglich, Notruf- und Standortdaten klaeren. Zugangsdaten nur in der Server-Umgebung, nie im Repo.
3. **WhatsApp Business Platform:** Eigene oder bestehende Nummer in der Meta-App registrieren, Webhook-URL oben eintragen, Verify-Token setzen, Nachrichten-Feld abonnieren. Achtung: Eine Nummer, die in der normalen WhatsApp-App aktiv ist, muss fuer die Platform migriert werden; das ist eine bewusste Entscheidung und wurde hier nicht vorgenommen.

## Umgebungsvariablen (nur auf dem netcup-Server setzen, nie committen)

```text
AGENT_WEBHOOK_SECRET=        # gemeinsames Secret fuer Telefon-/WhatsApp-Adapter
VOICE_WEBHOOK_SECRET=        # alternativ nur Telefon
AGENT_HANDOVER_NUMBER=       # Team-Nummer fuer die Uebergabe, Format +49... AGENT_MENU_ANNOUNCEMENT=     # Menue-Ansage im System aenderbar (optional) AGENT_MENU_CUSTOMER_TEXT=    # Ansage nach Taste 1 Kunden (optional) AGENT_MENU_BUSINESS_TEXT=    # Ansage nach Taste 2 Betriebe (optional)
WHATSAPP_VERIFY_TOKEN=       # frei waehlbares Token fuer die Meta-Verifizierung
WHATSAPP_APP_SECRET=         # fuer die Signaturpruefung x-hub-signature-256
WHATSAPP_ACCESS_TOKEN=       # erst nach Meta-Freigabe, zum Senden von Antworten
WHATSAPP_PHONE_NUMBER_ID=    # erst nach Meta-Freigabe
WHATSAPP_GRAPH_VERSION=v21.0 # optional
```

Sicherheit: In Produktion (`NODE_ENV=production`) antworten die Webhooks mit `503`, solange kein Secret beziehungsweise keine Signaturpruefung konfiguriert ist. Sie laufen also nie offen.

## Tests

- `node --test server/bringness-agent.test.js` (laeuft auch ueber `npm test` und die PR-Checks)
- Live nach Deploy: `GET /api/agent/health`, `GET /api/agent/faq`, `POST /api/agent/ask`

## Naechste Schritte fuer die Aktivierung (braucht eine Entscheidung)

1. Welche Nummer soll der Agent bekommen (bestehende Nummer oder neue)?
2. Weg waehlen: Weiterleitung oder SIP-Trunk, und Anbieter (Kosten erst nach Freigabe).
3. Team-Uebergabe-Nummer und Erreichbarkeit festlegen, `AGENT_HANDOVER_NUMBER` setzen.
4. WhatsApp: Meta-App und Nummer registrieren, Tokens setzen, Testnachricht senden.
5. Datenschutz: Verarbeitungsverzeichnis, Auftragsverarbeitung mit dem Anbieter, Aufzeichnung nur mit Einwilligung, Loeschfristen fuer Transkripte festlegen.
