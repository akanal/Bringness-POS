(()=>{
 const form=document.querySelector('#pay-options');
 const way=()=>form.elements.namedItem('way').value;
 const choice=document.querySelector('#choice');
 function refresh(){
  choice.textContent=way()==='Eigener Anbieter'?'Anbindung prüfen lassen':way()+' anfragen';
 }
 form.addEventListener('change',refresh);
 window.addEventListener('pageshow',refresh);
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const subject='Bringness Pay – '+way();
  const body=['Hallo Bringness,','','ich interessiere mich unverbindlich für folgende Lösung.',
   'Einsatz: '+way(),'Anzahl: '+document.querySelector('#units').value,'Betrieb und Ort: ',
   'Bisheriger Zahlungsanbieter (optional): ','Gerätemodell oder Betriebssystem (optional): ',
   'Weitere Wünsche: ','','Bitte informiert mich über Verfügbarkeit und Kosten.','','Viele Grüße'].join('\r\n');
  location.href='mailto:info@bringness.de?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
 });
})();
