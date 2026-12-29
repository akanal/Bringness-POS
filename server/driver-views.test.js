import test from "node:test";
import assert from "node:assert/strict";
import { parseDriverLocation } from "./driver-views.js";

test("parseDriverLocation akzeptiert echte Koordinaten", () => {
  assert.deepEqual(parseDriverLocation({ latitude: 52.52, longitude: 13.405, accuracy: 12 }), { latitude: 52.52, longitude: 13.405, accuracy: 12 });
  assert.deepEqual(parseDriverLocation({ latitude: "52.52", longitude: "13.405" }), { latitude: 52.52, longitude: 13.405, accuracy: null });
});

test("parseDriverLocation lehnt ungültige Koordinaten ab", () => {
  assert.equal(parseDriverLocation({ latitude: 91, longitude: 13 }), null);
  assert.equal(parseDriverLocation({ latitude: 52, longitude: 181 }), null);
  assert.equal(parseDriverLocation({ latitude: "x", longitude: 13 }), null);
  assert.equal(parseDriverLocation(null), null);
});
