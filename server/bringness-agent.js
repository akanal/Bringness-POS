// Bringness KI-Agent: deterministisches Grundgeruest fuer Telefon und WhatsApp.
// Bewusst ohne externen KI-Dienst: keine Kosten, keine Vertraege, keine Secrets im Repo.
// Antworten sind kuratierte FAQ-Texte. An einen Menschen uebergeben wird nur,
// wenn es wirklich noetig ist (ausdruecklicher Wunsch, Erstattung,
// Sicherheit/Gesundheit, Zahlungsstreit oder zweimal unverstanden).
import { createHmac, timingSafeEqual } from "node:crypto";

const SITE = "https://bringness.de";
const ORDER = SITE + "/bestellen/";

// [id, Frage, Stichwoerter, Antwort]
const RAW_FAQ = [
  ["begruessung", "Hallo", "hallo hi hey guten tag servus moin", "Hallo und willkommen bei Bringness! Ich bin der digitale Bringness-Assistent. Wobei darf ich helfen: Bestellproblem, Beschwerde, Restaurant-Hilfe oder Tipps?"],
  ["bestellen", "Wie bestelle ich?", "bestellen bestellung order essen kaufen", "Am schnellsten geht es auf " + ORDER + " : Restaurant auswaehlen, Gerichte in den Warenkorb legen, Adresse und Zahlungsart waehlen und Bestellung absenden. Du erhaeltst danach eine Bestaetigung."],
  ["whatsapp-bestellen", "Kann ich per WhatsApp bestellen?", "whatsapp bestellen chat nachricht", "Ueber WhatsApp beantworte ich Fragen und helfe bei Problemen. Die eigentliche Bestellung laeuft sicher ueber " + ORDER + " , damit Adresse, Zahlung und Allergene korrekt erfasst werden."],
  ["liefergebiet", "Liefern Sie in mein Gebiet?", "liefergebiet plz postleitzahl gebiet ort adresse liefern", "Ob ein Restaurant zu dir liefert, siehst du direkt auf " + ORDER + " nach Eingabe deiner Adresse oder Postleitzahl. Dort werden nur Restaurants angezeigt, die dein Gebiet beliefern."],
  ["lieferzeit", "Wie lange dauert die Lieferung?", "lieferzeit dauer minuten schnell wann kommt lieferung", "Die voraussichtliche Lieferzeit steht beim jeweiligen Restaurant und wird nach der Bestellung in der Bestaetigung angezeigt. Sie haengt von Zubereitung, Entfernung und Auslastung ab."],
  ["verspaetung", "Meine Bestellung ist verspaetet", "verspaetet verspaetung spaet wartet lange nicht da", "Das tut mir leid. Bitte pruefe zuerst den Bestellstatus in deiner Bestaetigung. Ist die angezeigte Zeit deutlich ueberschritten, schreibe mir bitte deine Bestellnummer, dann kuemmert sich unser Team gezielt darum."],
  ["status", "Wo ist meine Bestellung?", "status wo ist bestellung tracking verfolgen lieferstatus", "Den aktuellen Stand deiner Bestellung findest du ueber den Link in deiner Bestellbestaetigung beziehungsweise in deinem Kundenkonto auf " + SITE + " ."],
  ["mindestbestellwert", "Gibt es einen Mindestbestellwert?", "mindestbestellwert mindestbetrag minimum", "Ein Mindestbestellwert kann je nach Restaurant gelten. Er wird auf der Restaurantseite und im Warenkorb angezeigt, bevor du die Bestellung abschickst."],
  ["lieferkosten", "Was kostet die Lieferung?", "lieferkosten liefergebuehr versandkosten gebuehr kosten kostet preis lieferung", "Die Lieferkosten legt jedes Restaurant fest. Den genauen Betrag siehst du vor dem Absenden im Warenkorb, ohne versteckte Kosten."],
  ["oeffnungszeiten", "Wann haben Sie geoeffnet?", "oeffnungszeiten geoeffnet offen uhrzeit wann", "Die Oeffnungszeiten unterscheiden sich je nach Restaurant und stehen auf der jeweiligen Restaurantseite auf " + ORDER + " . Geschlossene Restaurants sind dort entsprechend markiert."],
  ["feiertag", "Ist an Feiertagen geoeffnet?", "feiertag sonntag weihnachten silvester ostern", "An Feiertagen koennen die Zeiten abweichen. Massgeblich sind die auf der Restaurantseite angezeigten Zeiten fuer den jeweiligen Tag."],
  ["zahlung", "Welche Zahlungsarten gibt es?", "zahlung bezahlen zahlungsart karte paypal kreditkarte", "Die verfuegbaren Zahlungsarten werden dir im Bestellschritt angezeigt und koennen je nach Restaurant variieren, zum Beispiel Karte oder Barzahlung bei Lieferung beziehungsweise Abholung."],
  ["barzahlung", "Kann ich bar bezahlen?", "bar bargeld barzahlung bezahlen", "Ob Barzahlung moeglich ist, siehst du im Bestellschritt beim jeweiligen Restaurant. Falls angeboten, halte den Betrag nach Moeglichkeit passend bereit."],
  ["gutschein", "Wie loese ich einen Gutschein ein?", "gutschein rabattcode coupon promo code einloesen", "Gib den Gutscheincode im Warenkorb beziehungsweise im Bestellschritt in das dafuer vorgesehene Feld ein. Der Betrag wird vor dem Absenden angezeigt; Bedingungen und Gueltigkeit stehen beim jeweiligen Gutschein."],
  ["tipps", "Hast du Tipps fuer meine Bestellung?", "tipps tipp rat hilfe bestellung", "Gern: Pruefe Adresse und Telefonnummer vor dem Absenden, trage Allergien und Lieferhinweise direkt in die Bestellung ein und halte die Bestellbestaetigung bereit. So laeuft alles ohne Rueckfragen."],
  ["storno", "Kann ich meine Bestellung stornieren?", "storno stornieren abbrechen rueckgaengig widerruf", "Eine Stornierung ist nur moeglich, solange das Restaurant die Bestellung noch nicht angenommen beziehungsweise zubereitet hat. Schreibe mir bitte sofort deine Bestellnummer, damit unser Team das schnell pruefen kann."],
  ["aenderung", "Kann ich meine Bestellung aendern?", "aendern aenderung falsch adresse korrigieren zusatz", "Kleine Aenderungen sind nur vor Beginn der Zubereitung moeglich. Nenne mir bitte Bestellnummer und gewuenschte Aenderung, dann prueft unser Team das umgehend."],
  ["abholung", "Kann ich selbst abholen?", "abholung abholen selbst holen pickup", "Wenn das Restaurant Abholung anbietet, kannst du diese Option im Bestellschritt waehlen. Die Abholadresse und die voraussichtliche Zeit stehen in der Bestaetigung."],
  ["allergene", "Wo finde ich Allergene und Zusatzstoffe?", "allergen allergie zusatzstoffe inhaltsstoffe gluten laktose nuss", "Allergene und Zusatzstoffe stehen bei den Gerichten auf der Speisekarte des Restaurants. Bei einer schweren Allergie bestelle bitte nicht auf Verdacht, sondern lass dich vorab von unserem Team beziehungsweise dem Restaurant beraten."],
  ["vegan", "Gibt es vegane oder vegetarische Gerichte?", "vegan vegane vegetarisch vegetarische pflanzlich fleischlos", "Viele Restaurants kennzeichnen vegane und vegetarische Gerichte auf ihrer Speisekarte auf " + ORDER + " . Nutze dort die Filter beziehungsweise die Gerichtbeschreibungen."],
  ["halal", "Ist das Essen halal?", "halal schweinefleisch", "Ob Gerichte halal sind, entscheidet das jeweilige Restaurant und ist auf dessen Seite beziehungsweise Speisekarte angegeben. Im Zweifel frage bitte vor der Bestellung nach, dann klaeren wir es mit dem Restaurant."],
  ["glutenfrei", "Gibt es glutenfreie Gerichte?", "glutenfrei zoeliakie gluten", "Glutenfreie Gerichte sind, sofern angeboten, auf der Speisekarte gekennzeichnet. Bei Zoeliakie weise bitte zusaetzlich im Bestellkommentar darauf hin."],
  ["reservierung", "Kann ich einen Tisch reservieren?", "reservierung tisch reservieren platz", "Reservierungen nimmt in der Regel das jeweilige Restaurant direkt entgegen. Die Kontaktdaten findest du auf der Restaurantseite auf " + SITE + " ."],
  ["beschwerde", "Ich habe eine Beschwerde", "beschwerde beschweren unzufrieden kalt falsch fehlte gefehlt kaputt eklig schlecht", "Das tut mir leid, ich nehme das gern auf. Nenne mir bitte deine Bestellnummer und kurz, was nicht gestimmt hat. Geht es um eine Erstattung oder deine Gesundheit, uebergebe ich dich direkt an unser Team."],
  ["rechnung", "Ich brauche eine Rechnung", "rechnung beleg quittung mwst steuer", "Deine Bestellbestaetigung enthaelt die wichtigsten Angaben. Brauchst du eine formelle Rechnung mit Firmenangaben, schreibe mir bitte Bestellnummer und Rechnungsdaten, dann kuemmert sich unser Team darum."],
  ["konto", "Wie erstelle ich ein Konto?", "konto registrieren anmelden account profil", "Ein Konto kannst du auf " + SITE + " erstellen. Damit siehst du deine Bestellungen und musst Adresse und Kontaktdaten nicht jedes Mal neu eingeben."],
  ["passwort", "Ich habe mein Passwort vergessen", "passwort vergessen login zugang", "Nutze auf " + SITE + " die Funktion zum Zuruecksetzen des Passworts. Du erhaeltst dann eine E-Mail mit einem Link. Bitte gib dein Passwort niemals in diesem Chat oder am Telefon weiter."],
  ["adresse", "Wie aendere ich meine Lieferadresse?", "lieferadresse adresse aendern strasse hausnummer", "Die Lieferadresse kannst du im Bestellschritt und in deinem Kundenkonto aendern. Fuer eine bereits laufende Bestellung nenne mir bitte sofort die Bestellnummer."],
  ["kontaktlos", "Ist kontaktlose Lieferung moeglich?", "kontaktlos abstellen klingeln lieferhinweis", "Trage den Wunsch bitte als Lieferhinweis in der Bestellung ein, zum Beispiel wo die Bestellung abgestellt werden soll. Der Fahrer beziehungsweise die Fahrerin beruecksichtigt das nach Moeglichkeit."],
  ["trinkgeld", "Kann ich Trinkgeld geben?", "trinkgeld tip geben", "Trinkgeld kannst du, sofern im Bestellschritt angeboten, direkt mitgeben oder dem Lieferpersonal vor Ort geben. Es kommt dem Team zugute und ist freiwillig."],
  ["restaurant-hilfe", "Hilfe fuer mein Restaurant", "restaurant hilfe gastronom betrieb problem unterstuetzung", "Gern helfe ich deinem Restaurant weiter. Beschreibe bitte kurz das Problem und nenne Restaurantname und Ort. Nur wenn ich es nicht loesen kann, uebergebe ich an unser Team."],
  ["restaurant-daten", "Speisekarte oder Zeiten aendern", "speisekarte oeffnungszeiten aendern preise restaurant daten", "Gern helfe ich bei Aenderungen an Speisekarte, Preisen oder Zeiten. Nenne mir bitte Restaurantname und was genau geaendert werden soll."],
  ["kasse-hilfe", "Problem mit Kasse oder Drucker", "kasse kassensystem tse bon drucker terminal stoerung", "Beschreibe bitte kurz die Fehlermeldung und nenne dein Restaurant. Ich gehe die ersten Schritte mit dir durch; nur wenn es noetig ist, uebergebe ich an unser Team."],
  ["bestellproblem", "Ich habe ein Problem mit meiner Bestellung", "bestellproblem problem fehler fehlgeschlagen seite app geht nicht", "Beschreibe bitte kurz, was passiert ist, und nenne, falls vorhanden, deine Bestellnummer. Ich helfe dir Schritt fuer Schritt und uebergebe nur an unser Team, wenn es noetig ist."],
  ["datenschutz", "Wie werden meine Daten verwendet?", "datenschutz daten privatsphaere dsgvo loeschen auskunft", "Informationen zum Datenschutz findest du auf " + SITE + " in der Datenschutzerklaerung. Fuer Auskunft oder Loeschung deiner Daten hilft dir unser Team weiter; bitte sende keine Passwoerter oder Zahlungsdaten in diesem Chat."],
  ["telefon", "Wie erreiche ich Sie telefonisch?", "telefon anrufen nummer hotline erreichen kontakt", "Du erreichst uns ueber diese Nummer beziehungsweise diesen Chat. Ich beantworte die meisten Fragen sofort; wenn ein Mensch noetig ist, verbinde ich dich mit unserem Team."],
  ["sprache", "Welche Sprachen sprechen Sie?", "sprache english englisch tuerkisch arabisch", "Ich antworte auf Deutsch und verstehe auch einfache englische Fragen. Schreibe oder sprich einfach in deiner bevorzugten Sprache weiter."],
  ["einrichtung", "Hilfe bei der Einrichtung meines Betriebs", "einrichtung einrichten setup onboarding start betrieb", "Gern gehen wir die Einrichtung Schritt fuer Schritt durch: Betriebsdaten, Speisekarte, Oeffnungszeiten, Zahlungsarten und Liefergebiet. Sage mir bitte, an welcher Stelle du gerade bist oder was nicht funktioniert."], ["verwaltung", "Hilfe bei der Verwaltung", "verwaltung verwalten benutzer rechte zugang mitarbeiterkonto", "In der Verwaltung pflegst du Betriebsdaten, Benutzer und Rechte. Nenne mir bitte dein Anliegen und deinen Betrieb; Passwoerter bitte niemals weitergeben. Nur wenn es noetig ist, uebergebe ich an unser Team."], ["produkte", "Produkte und Speisekarte pflegen", "produkte artikel sortiment kategorie varianten extras", "Produkte pflegst du in der Speisekarte: Name, Beschreibung, Preis, Kategorie, Varianten und Allergene. Sage mir bitte, ob du ein Produkt anlegen, aendern oder ausblenden moechtest."], ["oeffnungszeiten-betrieb", "Oeffnungszeiten meines Betriebs aendern", "oeffnungszeiten betrieb zeiten schliessen urlaub pause", "Die Oeffnungszeiten deines Betriebs kannst du in den Betriebsdaten pflegen, inklusive Pausen und Urlaub. Nenne mir bitte Betrieb und die gewuenschten Zeiten, dann helfe ich dir weiter."], ["zahlung-betrieb", "Zahlung und Auszahlung fuer Betriebe", "auszahlung abrechnung zahlungseingang gutschrift betrieb", "Bei Fragen zu Zahlungseingaengen oder Auszahlungen nenne mir bitte Betrieb und Zeitraum. Ich schaue mir das mit dir an; bei einer doppelten Abbuchung uebergebe ich direkt an unser Team."], ["bestellung-betrieb", "Bestellungen im Betrieb bearbeiten", "bestellung annehmen ablehnen zubereitung fertig betrieb", "Neue Bestellungen bestaetigst du im System und meldest die Zubereitungszeit zurueck. Sage mir bitte, ob eine Bestellung nicht ankommt, sich nicht annehmen laesst oder storniert werden muss."], ["lieferung-betrieb", "Lieferung im Betrieb organisieren", "lieferung organisieren fahrer zuweisen liefergebiet betrieb", "Fuer die Lieferung sind Liefergebiet, Mindestbestellwert und Lieferkosten in den Betriebsdaten wichtig. Beschreibe bitte kurz dein Problem, zum Beispiel Fahrer-Zuweisung oder falsches Liefergebiet."], ["betrieb-name", "Name meines Betriebs aendern", "betriebsname name aendern firmenname anzeigename", "Den Namen deines Betriebs aenderst du in den Einstellungen unter Name. Nenne mir bitte Betrieb und gewuenschten Namen; achte darauf, dass er mit deinen Unterlagen uebereinstimmt."], ["standort", "Standort und Adresse meines Betriebs", "standort adresse betrieb karte pin filialen", "Standort und Adresse pflegst du in den Einstellungen unter Standort. Pruefe Strasse, Hausnummer und Postleitzahl; sage mir bitte, was dort falsch angezeigt wird."], ["display", "Hilfe zum Display", "display bildschirm anzeige helligkeit kuechenmonitor", "Beim Display pruefe zuerst Strom, Kabel und Helligkeit und starte die Anzeige neu. Beschreibe mir bitte, was du siehst: schwarz, eingefroren oder eine Fehlermeldung."], ["qr-code", "Hilfe zum QR-Code", "qr qr-code code scannen tischkarte", "QR-Codes findest du in den Einstellungen unter QR; dort kannst du sie anzeigen und neu erstellen. Sage mir bitte, ob der Code nicht scannt oder auf eine falsche Seite fuehrt."], ["apps-versenden", "Apps versenden oder einladen", "apps versenden einladen app link download mitarbeiter", "Unter Apps versenden schickst du Einladungen beziehungsweise Links an dein Team. Nenne mir bitte, an wen die Einladung gehen soll; Passwoerter bitte niemals mitsenden."], ["personal", "Personal verwalten", "personal mitarbeiter team rollen schichten pin", "Unter Personal legst du Mitarbeiter, Rollen und Zugriffe an. Sage mir bitte, ob du jemanden hinzufuegen, Rechte aendern oder einen Zugang sperren moechtest."], ["marktplaetze", "Marktplaetze verbinden", "marktplatz marktplaetze portal lieferando uber eats verbindung", "Unter Marktplaetze siehst du verbundene Portale und deren Status. Nenne mir bitte Portal und Fehlermeldung; nur wenn noetig, uebergebe ich an unser Team."], ["geraete", "Geraete verwalten", "geraete geraet tablet drucker terminal verbinden", "Unter Geraete siehst du Tablets, Drucker und Terminals deines Betriebs. Beschreibe bitte Geraet und Problem; pruefe zuerst Strom und Verbindung."], ["konto-betrieb", "Konto und Zugang meines Betriebs", "konto betrieb zugang login email sperre", "Unter Konto pflegst du E-Mail und Zugang deines Betriebs. Bei einer Sperre oder falscher E-Mail nenne mir bitte Betrieb und Anliegen; Passwoerter bitte niemals weitergeben."], ["danke", "Danke", "danke vielen dank super toll", "Sehr gern! Wenn noch etwas ist, schreibe oder sage es einfach. Guten Appetit und bis bald bei Bringness."],
  ["tschuss", "Tschuess", "tschuess auf wiedersehen bye", "Auf Wiedersehen und danke fuer deine Nachricht an Bringness!"],
];

export const FAQ_CATALOG = RAW_FAQ.map(([id, question, keywords, answer]) => ({ id, question, keywords: keywords.split(" "), answer }));

const HANDOVER_RULES = [
  ["mensch", /\b(menschen?|mitarbeiter|mitarbeiterin|person|jemand|team|weiterverbinden|verbinden|rueckruf|rückruf|operator|agent sprechen|persoenlich|persönlich)\b/],
  
  ["erstattung", /(erstattung|geld zurueck|geld zurück|rueckerstattung|rückerstattung|chargeback|doppelt abgebucht|doppelt bezahlt)/],
  ["sicherheit", /(lebensmittelvergiftung|vergiftung|allergische reaktion|notarzt|krankenhaus|fremdkoerper|fremdkörper|glas im|haare im)/],
  ["rechtliches", /(anwalt|klage|rechtlich|betrug|polizei|anzeige)/],
];

function normalize(text) {
  return String(text || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/ae/g, "ae").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}
// Umlaute in den Stichwoertern sind bereits ausgeschrieben; Eingaben werden angeglichen.
function fold(text) {
  return normalize(String(text || "").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss"));
}

export function answerBringnessQuestion(input, options = {}) {
  const raw = typeof input === "string" ? input : (input && (input.message || input.text)) || "";
  const text = fold(raw);
  const channel = options.channel || "chat";
  if (/\b(notfall|112|110)\b/.test(text) && /(unfall|feuer|bewusstlos|atemnot)/.test(text)) {
    return { answer: "Bei einem akuten Notfall rufe bitte sofort die 112 an. Danach hilft dir unser Team gern weiter.", intent: "notfall", handover: false, confidence: 1, channel };
  }
  for (const [reason, pattern] of HANDOVER_RULES) {
    if (pattern.test(text)) {
      return { answer: "Das schaue ich mir nicht allein an: Ich uebergebe dich jetzt an unser Team. Bitte halte, falls vorhanden, deine Bestellnummer bereit.", intent: "uebergabe", handover: true, handoverReason: reason, confidence: 1, channel };
    }
  }
  let best = null;
  for (const entry of FAQ_CATALOG) {
    let score = 0;
    for (const keyword of entry.keywords) {
      if (keyword.length > 1 && text.split(" ").includes(keyword)) score += Math.max(keyword.length, 4);
      else if (keyword.length > 4 && text.includes(keyword)) score += Math.min(keyword.length, 6);
    }
    if (!best || score > best.score) best = { entry, score };
  }
  if (best && best.score >= 4) {
    return { answer: best.entry.answer, intent: best.entry.id, handover: false, confidence: Math.min(1, best.score / 12), channel };
  }
  const attempts = Number(options.attempts || 0);
  if (attempts >= 1) {
    return { answer: "Damit du nicht im Kreis laeufst, uebergebe ich dich jetzt an unser Team. Bitte beschreibe dein Anliegen kurz und nenne, falls vorhanden, die Bestellnummer.", intent: "uebergabe", handover: true, handoverReason: "unverstanden", confidence: 0, channel };
  }
  return { answer: "Das habe ich noch nicht sicher verstanden. Geht es um ein Bestellproblem, eine Beschwerde, Hilfe fuer dein Restaurant oder Tipps? Formuliere es gern kurz anders.", intent: "rueckfrage", handover: false, needsClarification: true, confidence: 0, channel };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(payload);
  return true;
}
function sendText(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
  return true;
}
async function readRaw(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 262144) throw new Error("payload_too_large"); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function parseBody(raw, contentType) {
  const text = raw.toString("utf8");
  if (!text) return {};
  if (String(contentType || "").includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text); } catch { return { text }; }
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")); const y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
function sharedSecretOk(req, env, names) {
  const secrets = names.map((n) => env[n]).filter(Boolean);
  if (!secrets.length) return null; // nicht konfiguriert
  const given = req.headers["x-bringness-secret"] || req.headers["x-webhook-secret"] || "";
  return secrets.some((s) => safeEqual(given, s));
}
function whatsappSignatureOk(req, raw, env) {
  if (!env.WHATSAPP_APP_SECRET) return null;
  const given = String(req.headers["x-hub-signature-256"] || "").replace(/^sha256=/, "");
  const expected = createHmac("sha256", env.WHATSAPP_APP_SECRET).update(raw).digest("hex");
  return safeEqual(given, expected);
}
function extractWhatsAppMessages(body) {
  const out = [];
  for (const entry of body.entry || []) for (const change of entry.changes || []) {
    for (const msg of (change.value && change.value.messages) || []) {
      out.push({ from: msg.from || "", id: msg.id || "", text: (msg.text && msg.text.body) || msg.button?.text || msg.interactive?.button_reply?.title || "" });
    }
  }
  if (!out.length && (body.text || body.message)) out.push({ from: body.from || body.wa_id || "", id: body.id || "", text: body.text || body.message });
  return out.filter((m) => m.text);
}
async function sendWhatsApp(env, to, text, fetchImpl) {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !to) return { sent: false, reason: "not_configured" };
  const version = env.WHATSAPP_GRAPH_VERSION || "v21.0";
  const response = await fetchImpl("https://graph.facebook.com/" + version + "/" + env.WHATSAPP_PHONE_NUMBER_ID + "/messages", {
    method: "POST",
    headers: { authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
  });
  return { sent: response.ok, status: response.status };
}
function xmlEscape(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function voiceTwiml(result, env) {
  const say = '<Say language="de-DE">' + xmlEscape(result.answer) + "</Say>";
  if (result.handover && env.AGENT_HANDOVER_NUMBER) {
    return '<?xml version="1.0" encoding="UTF-8"?><Response>' + say + "<Dial>" + xmlEscape(env.AGENT_HANDOVER_NUMBER) + "</Dial></Response>";
  }
  if (result.handover) return '<?xml version="1.0" encoding="UTF-8"?><Response>' + say + '<Say language="de-DE">Unser Team meldet sich bei dir. Auf Wiederhoeren.</Say><Hangup/></Response>';
  const gather = (result.intent === "menu" || result.intent === "menu-ungueltig") ? '<Gather input="dtmf speech" numDigits="1" language="de-DE" speechTimeout="auto" action="/api/agent/voice/webhook?format=twiml" method="POST"/>' : '<Gather input="speech" language="de-DE" speechTimeout="auto" action="/api/agent/voice/webhook?format=twiml" method="POST"/>'; return '<?xml version="1.0" encoding="UTF-8"?><Response>' + say + gather + '</Response>';
}

function helpPageHtml() { const chips = ["Name","Oeffnungszeiten","Standort","Display","QR","Apps versenden","Produkte","Zahlung","Personal","Marktplaetze","Geraete","Konto","Einrichtung","Verwaltung","Bestellung","Beschwerde","Lieferung"].map((c) => '<button class="chip" data-q="' + c + '">' + c + '</button>').join(""); return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bringness Hilfe</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:20px;max-width:760px}button{font-size:17px;padding:12px 16px;margin:6px;border-radius:12px;border:1px solid #ccc;background:#fff;cursor:pointer}.big{background:#111;color:#fff}.chip{font-size:15px;padding:8px 12px}#out{white-space:pre-wrap;background:#f5f5f5;padding:16px;border-radius:12px;min-height:80px}input{font-size:17px;padding:12px;width:70%}</style></head><body><h1>Bringness Hilfe</h1><p>Hallo, schoen dass du da bist. Ich helfe dir direkt hier im Browser, ohne Telefonkosten und ohne Werbung.</p><button class="big" data-q="Kunde Bestellung Beschwerde Lieferproblem">1 Kunden: Bestellung, Beschwerde, Lieferproblem</button><button class="big" data-q="Betrieb Einrichtung Verwaltung Technik">2 Betriebe: Einrichtung, Verwaltung, Technik</button><p>Stichwort antippen oder sprechen:</p><div>' + chips + '</div><p><button id="mic">🎤 Sprechen</button> <input id="q" placeholder="Frage eingeben"> <button id="send">Fragen</button></p><div id="out">Wobei darf ich helfen?</div><script>const out=document.getElementById("out");async function ask(q){out.textContent="Einen Moment …";const r=await fetch("/api/agent/ask",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({message:q,channel:"browser"})});const d=await r.json();out.textContent=d.answer;try{const u=new SpeechSynthesisUtterance(d.answer);u.lang="de-DE";speechSynthesis.speak(u);}catch(e){}}document.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>ask(b.dataset.q));document.getElementById("send").onclick=()=>ask(document.getElementById("q").value);document.getElementById("mic").onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){out.textContent="Sprache wird in diesem Browser nicht unterstuetzt. Bitte tippen oder Stichwort antippen.";return;}const rec=new SR();rec.lang="de-DE";rec.onresult=e=>ask(e.results[0][0].transcript);rec.start();};</script></body></html>'; } function helpButtonJs() { return '(()=>{const menu=document.getElementById("moreMenu");if(!menu||document.getElementById("bringness-hilfe-knopf"))return;const a=document.createElement("a");a.id="bringness-hilfe-knopf";a.href="/agent-hilfe";a.textContent="🎤 Hilfe";a.style.cssText="display:block;padding:10px 14px;margin-top:8px;border-top:1px solid rgba(0,0,0,.08);color:inherit;font:500 14px system-ui,sans-serif;text-decoration:none;opacity:.85";menu.appendChild(a);})();'; } export async function handleBringnessAgent(req, res, env = process.env, fetchImpl = globalThis.fetch) {
  let url; try { url = new URL(req.url || "/", "http://bringness.local"); } catch { return false; }
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/agent-hilfe" && req.method === "GET") return sendText(res, 200, helpPageHtml(), "text/html; charset=utf-8"); if (path === "/agent-hilfe.js" && req.method === "GET") return sendText(res, 200, helpButtonJs(), "text/javascript; charset=utf-8"); if (!path.startsWith("/api/agent")) return false;
  const configured = {
    whatsappVerify: Boolean(env.WHATSAPP_VERIFY_TOKEN),
    whatsappSend: Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID),
    whatsappSignature: Boolean(env.WHATSAPP_APP_SECRET),
    voiceSecret: Boolean(env.VOICE_WEBHOOK_SECRET || env.AGENT_WEBHOOK_SECRET),
    handoverNumber: Boolean(env.AGENT_HANDOVER_NUMBER),
  };
  if (path === "/api/agent/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, service: "bringness-agent", channels: ["telefon", "whatsapp", "chat"], faqCount: FAQ_CATALOG.length, configured, handover: "nur wenn noetig" });
  }
  if (path === "/api/agent/faq" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, faq: FAQ_CATALOG.map(({ id, question, answer }) => ({ id, question, answer })) });
  }
  if (path === "/api/agent/whatsapp/webhook" && req.method === "GET") {
    if (!env.WHATSAPP_VERIFY_TOKEN) return sendJson(res, 503, { ok: false, error: "whatsapp_verify_not_configured" });
    if (url.searchParams.get("hub.mode") === "subscribe" && safeEqual(url.searchParams.get("hub.verify_token"), env.WHATSAPP_VERIFY_TOKEN)) {
      return sendText(res, 200, url.searchParams.get("hub.challenge") || "");
    }
    return sendJson(res, 403, { ok: false, error: "verify_token_mismatch" });
  }
  if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "method_not_allowed" });
  let raw; try { raw = await readRaw(req); } catch { return sendJson(res, 413, { ok: false, error: "payload_too_large" }); }
  const body = parseBody(raw, req.headers["content-type"]);
  if (path === "/api/agent/ask") {
    const result = answerBringnessQuestion(body.message || body.text || "", { channel: body.channel || "chat", attempts: body.attempts });
    return sendJson(res, 200, { ok: true, ...result });
  }
  if (path === "/api/agent/whatsapp/webhook") {
    const signature = whatsappSignatureOk(req, raw, env);
    const secret = sharedSecretOk(req, env, ["WHATSAPP_WEBHOOK_SECRET", "AGENT_WEBHOOK_SECRET"]);
    if (signature === false || secret === false) return sendJson(res, 401, { ok: false, error: "invalid_signature" });
    if (signature === null && secret === null && env.NODE_ENV === "production") return sendJson(res, 503, { ok: false, error: "whatsapp_webhook_not_configured" });
    const replies = [];
    for (const msg of extractWhatsAppMessages(body)) {
      const result = answerBringnessQuestion(msg.text, { channel: "whatsapp", attempts: body.attempts });
      let delivery = { sent: false, reason: "not_configured" };
      try { delivery = await sendWhatsApp(env, msg.from, result.answer, fetchImpl); } catch { delivery = { sent: false, reason: "send_failed" }; }
      replies.push({ to: msg.from, messageId: msg.id, ...result, delivery });
    }
    return sendJson(res, 200, { ok: true, replies });
  }
  if (path === "/api/agent/voice/webhook") {
    const secret = sharedSecretOk(req, env, ["VOICE_WEBHOOK_SECRET", "AGENT_WEBHOOK_SECRET"]);
    if (secret === false) return sendJson(res, 401, { ok: false, error: "invalid_secret" });
    if (secret === null && env.NODE_ENV === "production") return sendJson(res, 503, { ok: false, error: "voice_webhook_not_configured" });
    const spoken = body.SpeechResult || body.speech || body.transcript || body.text || body.message || "";
    const digits = String(body.Digits || body.digits || "").trim(); const menuText = env.AGENT_MENU_ANNOUNCEMENT || "Hallo, schoen dass du bei Bringness anrufst. Ich bin dein digitaler Assistent und helfe dir direkt weiter. Fuer Kunden mit Bestellung, Beschwerde oder Lieferproblem druecke bitte die Taste 1. Fuer Betriebe mit Einrichtung, Verwaltung oder Technik druecke bitte die Taste 2. Du kannst mir dein Anliegen auch einfach sagen."; const customerText = env.AGENT_MENU_CUSTOMER_TEXT || "Alles klar, ich helfe dir als Kundin oder Kunde weiter. Geht es um deine Bestellung, eine Beschwerde oder ein Lieferproblem? Erzaehl es mir einfach kurz."; const businessText = env.AGENT_MENU_BUSINESS_TEXT || "Alles klar, du rufst fuer einen Betrieb an. Geht es um Einrichtung, Verwaltung oder Technik? Erzaehl mir kurz, wobei ich helfen kann."; digits === "1" ? { answer: customerText, intent: "menu-kunde", audience: "kunde", handover: false, confidence: 1, channel: "telefon" } : digits === "2" ? { answer: businessText, intent: "menu-betrieb", audience: "betrieb", handover: false, confidence: 1, channel: "telefon" } : digits ? { answer: "Das habe ich nicht verstanden. " + menuText, intent: "menu-ungueltig", handover: false, confidence: 1, channel: "telefon" } : !spoken ? { answer: menuText, intent: "menu", menu: { "1": "kunde", "2": "betrieb" }, handover: false, confidence: 1, channel: "telefon" } : answerBringnessQuestion(spoken, { channel: "telefon", attempts: body.attempts });
    const result = digits === "1" ? { answer: customerText, intent: "menu-kunde", audience: "kunde", handover: false, confidence: 1, channel: "telefon" } : digits === "2" ? { answer: businessText, intent: "menu-betrieb", audience: "betrieb", handover: false, confidence: 1, channel: "telefon" } : digits ? { answer: "Das habe ich nicht verstanden. " + menuText, intent: "menu-ungueltig", handover: false, confidence: 1, channel: "telefon" } : !spoken
      ? { answer: menuText, intent: "menu", menu: { "1": "kunde", "2": "betrieb" }, handover: false, confidence: 1, channel: "telefon" }
      : answerBringnessQuestion(spoken, { channel: "telefon", attempts: body.attempts });
    if (url.searchParams.get("format") === "twiml" || String(req.headers.accept || "").includes("text/xml")) {
      return sendText(res, 200, voiceTwiml(result, env), "text/xml; charset=utf-8");
    }
    return sendJson(res, 200, { ok: true, callId: body.CallSid || body.callId || null, from: body.From || body.from || null, ...result, handoverNumberConfigured: configured.handoverNumber });
  }
  return sendJson(res, 404, { ok: false, error: "unknown_agent_route" });
}
