import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const personnel=readFileSync(new URL("../apps/web/public/pos/personnel.js",import.meta.url),"utf8");
const saveTaste=readFileSync(new URL("../apps/web/public/pos/save-taste.js",import.meta.url),"utf8");
