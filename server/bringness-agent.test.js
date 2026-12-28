import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { FAQ_CATALOG, answerBringnessQuestion, handleBringnessAgent } from "./bringness-agent.js";

const FORBIDDEN = ["Ah", "met"].join("");

test("FAQ-Katalog ist umfangreich und nennt keinen Personennamen", () => {
  assert.ok(FAQ_CATALOG.length >= 35, "mindestens 35 FAQ-Antworten");
  for (const entry of FAQ_CATALOG) {
    assert.ok(entry.answer.length > 20, entry.id);
    assert.ok(!entry.answer.includes(FORBIDDEN), entry.id);
    assert.ok(!entry.question.includes(FORBIDDEN), entry.id); assert.ok(!/\b(aktion|angebot|provision|rabatt)\b/i.test(entry.answer), entry.id);
  }
});

test("haeufige Fragen werden ohne Uebergabe beantwortet", () => {
  const cases = [
    ["Wie kann ich bestellen?", "bestellen"],
    ["Was kostet die Lieferung?", "lieferkosten"],
    ["Kann ich bar bezahlen?", "barzahlung"],
    ["Wie loese ich einen Gutschein ein?", "gutschein"],
    ["Gibt es vegane Gerichte?", "vegan"],
    ["Ich brauche Hilfe fuer mein Restaurant", "restaurant-hilfe"], ["Hast du Tipps fuer meine Bestellung?", "tipps"], ["Das Essen war kalt, ich habe eine Beschwerde", "beschwerde"],
    ["Ich habe mein Passwort vergessen", "passwort"],
    ["Kann ich selbst abholen?", "abholung"], ["Apps versenden", "apps-versenden"], ["QR", "qr-code"], ["Display", "display"], ["Name aendern", "betrieb-name"], ["Zeiten", "oeffnungszeiten-betrieb"], ["Standort", "standort"], ["Einrichtung", "einrichtung"], ["Verwaltung", "verwaltung"], ["Produkte", "produkte"], ["Personal", "personal"], ["Marktplaetze", "marktplaetze"], ["Geraete", "geraete"],
  ];
  for (const [question, intent] of cases) {
    const result = answerBringnessQuestion(question);
    assert.equal(result.intent, intent, question);
    assert.equal(result.handover, false, question);
    assert.ok(!result.answer.includes(FORBIDDEN));
  }
});

test("Uebergabe nur wenn noetig", () => {
  assert.equal(answerBringnessQuestion("Ich moechte mit einem Menschen sprechen").handover, true);
  assert.equal(answerBringnessQuestion("Das Essen war kalt, ich habe eine Beschwerde").handover, false);
  assert.equal(answerBringnessQuestion("Ich wurde doppelt abgebucht und will eine Erstattung").handover, true);
  const unknown = answerBringnessQuestion("blabla xyz");
  assert.equal(unknown.handover, false);
  assert.equal(unknown.needsClarification, true);
  assert.equal(answerBringnessQuestion("blabla xyz", { attempts: 1 }).handover, true);
});

async function call(method, url, body, env = {}, headers = {}) {
  const raw = body === undefined ? "" : (typeof body === "string" ? body : JSON.stringify(body));
  const req = Readable.from(raw ? [Buffer.from(raw)] : []);
  req.method = method; req.url = url;
  req.headers = { "content-type": "application/json", ...headers };
  const res = { status: 0, headers: {}, body: "",
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(chunk) { this.body = chunk || ""; } };
  const handled = await handleBringnessAgent(req, res, env, async () => ({ ok: true, status: 200 }));
  return { handled, res, json: () => JSON.parse(res.body) };
}

test("Health und Ask Endpunkte", async () => {
  const health = await call("GET", "/api/agent/health");
  assert.equal(health.res.status, 200);
  assert.equal(health.json().ok, true);
  assert.ok(health.json().faqCount >= 35); const hilfe = await call("GET", "/agent-hilfe"); assert.equal(hilfe.res.status, 200); assert.match(hilfe.res.body, /1 Kunden/); assert.match(hilfe.res.body, /2 Betriebe/); assert.match(hilfe.res.body, /SpeechRecognition/); assert.match(hilfe.res.body, /Apps versenden/); const knopf = await call("GET", "/agent-hilfe.js"); assert.match(knopf.res.body, /bringness-hilfe-knopf/);
  const ask = await call("POST", "/api/agent/ask", { message: "Wie lange dauert die Lieferung?" });
  assert.equal(ask.json().intent, "lieferzeit");
  assert.equal(ask.json().handover, false);
});

test("WhatsApp Webhook Verifizierung und Nachricht", async () => {
  const env = { WHATSAPP_VERIFY_TOKEN: "test-token" };
  const verify = await call("GET", "/api/agent/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test-token&hub.challenge=42", undefined, env);
  assert.equal(verify.res.status, 200);
  assert.equal(verify.res.body, "42");
  const denied = await call("GET", "/api/agent/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=falsch&hub.challenge=42", undefined, env);
  assert.equal(denied.res.status, 403);
  const payload = { entry: [{ changes: [{ value: { messages: [{ from: "491700000000", id: "wamid.1", text: { body: "Kann ich bar bezahlen?" } }] } }] }] };
  const msg = await call("POST", "/api/agent/whatsapp/webhook", payload, {});
  assert.equal(msg.res.status, 200);
  assert.equal(msg.json().replies[0].intent, "barzahlung");
  assert.equal(msg.json().replies[0].delivery.sent, false);
});

test("Telefon Webhook: Begruessung, Antwort, Uebergabe per TwiML", async () => {
  const env = { VOICE_WEBHOOK_SECRET: "geheim", AGENT_HANDOVER_NUMBER: "+491700000001" };
  const headers = { "x-bringness-secret": "geheim" };
  const greet = await call("POST", "/api/agent/voice/webhook?format=twiml", {}, env, headers);
  assert.match(greet.res.body, /Bringness/);
  assert.match(greet.res.body, /Gather input="dtmf speech" numDigits="1"/); assert.match(greet.res.body, /Taste 1/); assert.match(greet.res.body, /Taste 2/); const kunde = await call("POST", "/api/agent/voice/webhook", { Digits: "1" }, env, headers); assert.equal(kunde.json().intent, "menu-kunde"); assert.equal(kunde.json().audience, "kunde"); const betrieb = await call("POST", "/api/agent/voice/webhook", { Digits: "2" }, env, headers); assert.equal(betrieb.json().intent, "menu-betrieb"); assert.equal(betrieb.json().audience, "betrieb"); const eigeneAnsage = await call("POST", "/api/agent/voice/webhook", {}, { ...env, AGENT_MENU_ANNOUNCEMENT: "Eigene Ansage Taste 1 Kunden Taste 2 Betriebe" }, headers); assert.match(eigeneAnsage.json().answer, /Eigene Ansage/); const falsch = await call("POST", "/api/agent/voice/webhook", { Digits: "9" }, env, headers); assert.equal(falsch.json().intent, "menu-ungueltig");
  const faq = await call("POST", "/api/agent/voice/webhook", { SpeechResult: "Was kostet die Lieferung?" }, env, headers);
  assert.equal(faq.json().intent, "lieferkosten");
  const human = await call("POST", "/api/agent/voice/webhook?format=twiml", { SpeechResult: "Ich moechte mit einem Menschen sprechen" }, env, headers);
  assert.match(human.res.body, /<Dial>\+491700000001<\/Dial>/);
  const bad = await call("POST", "/api/agent/voice/webhook", {}, env, { "x-bringness-secret": "falsch" });
  assert.equal(bad.res.status, 401);
});

test("Produktion ohne Webhook-Secret wird nicht offen betrieben", async () => {
  const res = await call("POST", "/api/agent/voice/webhook", {}, { NODE_ENV: "production" });
  assert.equal(res.res.status, 503);
});
