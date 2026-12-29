import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const source=fs.readFileSync(new URL('../apps/web/public/fahrer/navigation.js',import.meta.url),'utf8');
const context={window:{}};
vm.runInNewContext(source,context);
const nav=context.window.BringnessDriverNavigation;

test('Navigationssätze werden auf Deutsch mit sinnvollen Schwellen formuliert',()=>{
 assert.equal(nav.maneuverSentence('left',200,'Hauptstraße',true),'In 200 Meter links abbiegen in Hauptstraße');
 assert.equal(nav.maneuverSentence('right',80,'',false),'Jetzt rechts abbiegen');
 assert.equal(nav.maneuverSentence('straight',300,'',true),'In 300 Meter geradeaus weiter');
});

test('Manöverwarnung wird einmalig pro Schwelle und kein GPS-Duplikat angesagt',()=>{
 const seen=new Set();
 const first=nav.maneuverAnnouncement({distanceMeters:250,direction:'left',street:'Hauptstraße',announcedSteps:seen,stepKey:'1:13,52'});
 assert.match(first,/In 250 Meter links abbiegen/);
 assert.equal(nav.maneuverAnnouncement({distanceMeters:245,direction:'left',street:'Hauptstraße',announcedSteps:seen,stepKey:'1:13,52'}),null);
 assert.match(nav.maneuverAnnouncement({distanceMeters:90,direction:'left',street:'Hauptstraße',announcedSteps:seen,stepKey:'1:13,52'}),/Jetzt links abbiegen/);
 assert.equal(nav.maneuverAnnouncement({distanceMeters:88,direction:'left',street:'Hauptstraße',announcedSteps:seen,stepKey:'1:13,52'}),null);
});

test('Ziel erreicht wird einmal angesagt und starke Abweichung verlangt Neuberechnung',()=>{
 const seen=new Set();
 assert.equal(nav.maneuverAnnouncement({arrived:true,announcedSteps:seen}),'Sie haben Ihr Ziel erreicht');
 assert.equal(nav.maneuverAnnouncement({arrived:true,announcedSteps:seen}),null);
 assert.equal(nav.routeDeviation(149),false);
 assert.equal(nav.routeDeviation(150),true);
});
