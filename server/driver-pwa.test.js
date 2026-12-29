import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','apps/web/public/fahrer');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
test('Fahrer-PWA installierbar',()=>{const m=JSON.parse(read('manifest.webmanifest'));assert.equal(m.id,'/fahrer/');assert.equal(m.scope,'/fahrer/');assert.equal(m.display,'standalone');assert.ok(m.icons.some(i=>i.type==='image/png'&&i.sizes==='192x192'));assert.ok(m.icons.some(i=>i.type==='image/png'&&i.sizes==='512x512'));assert.match(read('sw.js'),/fetch/);assert.match(read('index.html'),/installApp/);const js=read('install.js');assert.match(js,/beforeinstallprompt/);assert.match(js,/serviceWorker/);assert.match(js,/activate\|login/);assert.match(read('sw.js'),/bringness-fahrer-ansichten-20261229-v9/);assert.match(read('sw.js'),/app\.js\?v=fahrer-ansichten-20261229-v9/);assert.match(read('sw.js'),/preferences\.js\?v=fahrer-ansichten-20261229-v9/)});
