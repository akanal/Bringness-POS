(() => {
  const params=new URLSearchParams(location.search),id=params.get('restaurantId');
  const review=params.get('review')==='1',edit=!review&&params.get('edit')==='1';
  const token=()=>localStorage.getItem('bringness-pos-token');
  const session=(review||edit)?token():null;
  const content=document.getElementById('content'),status=document.getElementById('status');
  const labels={legalName:'Rechtlicher Name / Firma',legalForm:'Rechtsform',representative:'Vertretungsberechtigte Person',street:'Straße und Hausnummer',postcode:'Postleitzahl',city:'Ort',country:'Ländercode (z. B. DE)',email:'E-Mail',phone:'Telefon',register:'Register / Registergericht (falls eingetragen)',registerNumber:'Registernummer (falls eingetragen)',vatId:'Umsatzsteuer-ID / Wirtschafts-ID (falls vorhanden)',authority:'Zuständige Aufsichtsbehörde (falls erforderlich)'};
  const endpoint=review?'/api/v1/platform/control/delivery-legal':edit?'/api/v1/pos/delivery/legal':'/api/v1/delivery-legal';
  const current=()=>!(review||edit)||token()===session;
  async function request(body){
    if(!current())throw Error('Anmeldung wurde geändert. Bitte die Seite neu öffnen.');
    const response=await fetch(endpoint+'?'+new URLSearchParams({restaurantId:id||''}),{method:body?'PUT':'GET',headers:{...(session?{authorization:'Bearer '+session}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(!current())throw Error('Anmeldung wurde geändert. Bitte die Seite neu öffnen.');
    if(!response.ok)throw Error(data.error||'Daten konnten nicht geladen werden.');return data;
  }
  function showState(data){status.textContent=({pending:'Prüfung durch Bringness offen. Der Shop ist nicht öffentlich.',approved:'Durch Bringness freigegeben.',rejected:'Nicht freigegeben. Bitte Firmendaten prüfen und korrigieren.',missing:'Noch keine Firmendaten eingereicht.'})[data.state]||'';}
  async function load(){
    content.replaceChildren();
    if((review||edit)&&!session){status.textContent='Bitte zuerst in der POS-Verwaltung anmelden und diese Seite erneut öffnen.';return;}
    const data=await request();if(!current())return;showState(data);
    const details=data.details||{};
    if(!edit){
      const list=document.createElement('dl');
      for(const [key,label]of Object.entries(labels)){if(!details[key])continue;const term=document.createElement('dt'),value=document.createElement('dd');term.textContent=label;value.textContent=details[key];list.append(term,value);}content.append(list);
      if(!review){status.textContent=data.name||'';return;}
    }
    const form=document.createElement('form'),inputs={};
    if(edit){
      const hint=document.createElement('p');hint.textContent='Diese Angaben werden nach Prüfung öffentlich im Shop angezeigt. Jede Änderung setzt die Freigabe zurück. Keine private Steuernummer eintragen. Angaben müssen zum tatsächlichen Betreiber passen; Rechtsform, Vertretung und bedingte Pflichtangaben werden manuell geprüft.';form.append(hint);
      for(const [key,text]of Object.entries(labels)){
        const label=document.createElement('label'),input=document.createElement('input');label.textContent=text;input.maxLength=200;input.value=details[key]||'';input.type=key==='email'?'email':'text';
        input.required=['legalName','legalForm','street','postcode','city','country','email','phone'].includes(key);label.append(input);form.append(label);inputs[key]=input;
      }
    }
    function checkbox(text){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';label.append(input,document.createTextNode(' '+text));form.append(label);return input;}
    const identity=checkbox(review?'Betreiberidentität anhand geeigneter Nachweise geprüft':'Ich bestätige die Richtigkeit und die öffentliche Darstellung dieser Firmendaten.');
    const checked=review?checkbox('Impressumsangaben einschließlich bedingter Pflichtangaben geprüft'):null;
    let note;
    if(review){const label=document.createElement('label');label.textContent='Interner Prüfvermerk';note=document.createElement('input');note.required=true;note.maxLength=1000;label.append(note);form.append(label);}
    const button=document.createElement('button');button.type='submit';button.textContent=review?'Shop ausdrücklich freigeben':'Zur Prüfung einreichen';form.append(button);
    const reject=document.createElement('button');reject.type='button';reject.textContent='Freigabe ablehnen / entziehen';if(review)form.append(reject);
    let busy=false;
    async function save(approve){
      if(busy||!current())return;
      if(!form.reportValidity())return;
      if((!review||approve)&&(!identity.checked||(review&&!checked.checked))){status.textContent='Bitte die erforderlichen Bestätigungen setzen.';return;}
      busy=true;button.disabled=reject.disabled=true;
      status.textContent='Wird gespeichert …';
      try{
        const body=review?{revision:data.revision,state:approve?'approved':'rejected',note:note.value,identityChecked:identity.checked,detailsChecked:checked.checked}:{revision:data.revision,confirmed:identity.checked,details:Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value]))};
        const result=await request(body);if(current()){data.revision=result.revision;showState(result);}
      }catch(error){if(current())status.textContent=error.message+' Bei unklarem Speicherstatus zuerst neu laden und den Stand prüfen.';}
      finally{if(current()){busy=false;button.disabled=reject.disabled=false;}}
    }
    form.onsubmit=event=>{event.preventDefault();void save(true);};reject.onclick=()=>void save(false);content.append(form);
  }
  function clear(){if(!current()){content.replaceChildren();status.textContent='Anmeldung wurde geändert. Bitte die Seite neu öffnen.';}}
  addEventListener('storage',clear);setInterval(clear,2000);
  void load().catch(error=>{content.replaceChildren();status.textContent=error.message;});
})();
