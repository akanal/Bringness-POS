import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {PGlite} from '@electric-sql/pglite';
import {languageConnection,seedLanguages,readLanguages,catalogFor} from '../language-catalog-core.js';
const root=fileURLToPath(new URL('../../',import.meta.url));
const catalog=JSON.parse(fs.readFileSync(root+'apps/web/public/shared-language-catalog.json','utf8'));
const read=path=>fs.readFileSync(root+'apps/web/public/'+path,'utf8');
const db=new PGlite();
const query=async(sql,args=[])=>{if(sql.includes('pg_advisory_xact_lock'))return {rows:[],rowCount:0};if(sql.includes('CREATE TABLE')){await db.exec(sql);return {rows:[],rowCount:0}}return db.query(sql,args)};
const pool={query,connect:async()=>({query,release(){}})};
const original='postgresql://user:password@localhost:5432/bringness_pos';
assert.equal(new URL(languageConnection({DATABASE_URL:original})).pathname,'/bringness_languages');
assert.equal(new URL(original).pathname,'/bringness_pos');
assert.throws(()=>languageConnection({DATABASE_URL:original,LANGUAGE_DATABASE_URL:original}));
assert.throws(()=>catalogFor(catalog,'unknown'));
await seedLanguages(pool,catalog);
const pos=await readLanguages(pool,'pos'),ai=await readLanguages(pool,'ai');
assert.equal(pos.dictionary.Anmelden.en,'Sign in');assert.equal(ai.dictionary.Anmelden.en,'Sign in');
assert.equal(pos.dictionary.Kasse.tr,'Kasa');assert(!ai.dictionary.Kasse);assert(!pos.dictionary['Rezept speichern']);
await db.query("UPDATE ui_translations SET translations=jsonb_set(translations,'{en}',to_jsonb('Central sign in'::text)) WHERE namespace='common' AND source='Anmelden'");
assert.equal((await readLanguages(pool,'pos')).dictionary.Anmelden.en,'Central sign in');assert.equal((await readLanguages(pool,'ai')).dictionary.Anmelden.en,'Central sign in');
await seedLanguages(pool,catalog);assert.equal((await readLanguages(pool,'ai')).dictionary.Anmelden.en,'Central sign in');
await seedLanguages(pool,{...catalog,version:catalog.version-1});assert.equal((await readLanguages(pool,'pos')).dictionary.Anmelden.en,'Central sign in');
const count=(await db.query('SELECT count(*) n FROM ui_translations')).rows[0].n;await seedLanguages(pool,catalog);assert.equal((await db.query('SELECT count(*) n FROM ui_translations')).rows[0].n,count);
await db.close();
for(const system of ['ai','pos']){
 const dom=new JSDOM(system==='pos'?read('pos/index.html'):'<header></header><button data-i18n>Anmelden</button><label data-i18n>Passwort</label><p data-no-i18n><button data-i18n>Anmelden</button></p><input value="Anmelden"><table><tr><td>Anmelden</td></tr></table>',{url:'https://example.org/',runScripts:'outside-only'}),w=dom.window;
 w.localStorage.setItem('bringness-'+system+'-language','de');w.fetch=async()=>{throw Error('Offline')};
 w.eval(read('shared-language-snapshot.js'));assert.deepEqual(JSON.parse(JSON.stringify(w.BringnessLanguageCatalog)),catalog);
 w.eval(read('shared-language.js'));w.eval(read(system==='ai'?'ai-language.js':'pos/language.js'));
 const selector=w.document.getElementById(system+'-language');assert(selector);selector.value='en';selector.dispatchEvent(new w.Event('change'));
 const button=w.document.querySelector(system==='ai'?'button[data-i18n]':'#loginTab');assert.equal(button.textContent.trim(),'Sign in');
 if(system==='ai'){assert.equal(w.document.querySelector('[data-no-i18n] button').textContent,'Anmelden');assert.equal(w.document.querySelector('input').value,'Anmelden');assert.equal(w.document.querySelector('td').textContent,'Anmelden')}
 selector.value='tr';selector.dispatchEvent(new w.Event('change'));assert.equal(button.textContent.trim(),'Giriş yap');selector.value='de';selector.dispatchEvent(new w.Event('change'));assert.equal(button.textContent.trim(),'Anmelden');
 const dynamic=w.document.createElement('button');dynamic.setAttribute('data-i18n','');dynamic.textContent='Anmelden';w.document.body.append(dynamic);selector.value='en';selector.dispatchEvent(new w.Event('change'));assert.equal(dynamic.textContent,'Sign in');
 assert.equal(w.localStorage.getItem('bringness-'+system+'-language'),'en');
 if(system==='pos'){
  const section=w.document.createElement('section');section.className='license-overview';
  const heading=w.document.createElement('h3');heading.textContent='Grundkasse';section.append(heading);const moduleView=w.document.getElementById('moduleView');assert(moduleView);const moduleBody=w.document.createElement('div');moduleBody.id='moduleBody';moduleView.append(moduleBody);moduleBody.append(section);
  selector.value='tr';selector.dispatchEvent(new w.Event('change'));assert.equal(heading.textContent,'Temel kasa');
  selector.value='de';selector.dispatchEvent(new w.Event('change'));assert.equal(heading.textContent,'Grundkasse');
 }
 w.close();
}
const online=new JSDOM('<header></header><button data-i18n>Anmelden</button>',{url:'https://example.org/',runScripts:'outside-only'}),w=online.window;
w.localStorage.setItem('bringness-ai-language','en');w.fetch=async url=>{assert.equal(url,'/api/languages/catalog?system=ai');return {ok:true,json:async()=>({...ai,dictionary:{...ai.dictionary,Anmelden:{de:'Anmelden',en:'Central sign in',tr:'Giriş yap'}}})}};
w.eval(read('shared-language-snapshot.js'));w.eval(read('shared-language.js'));w.eval(read('ai-language.js'));
await new Promise(resolve=>setTimeout(resolve,30));assert.equal(w.document.querySelector('button').textContent,'Central sign in');assert(w.localStorage.getItem('bringness-ui-catalog-ai'));w.close();
console.log('Shared language checks passed: dedicated DB name, common records across both namespaces, isolated system text, idempotent/rolling seeds, central updates, offline fallback, language switching, private business content and cached live catalog.');
