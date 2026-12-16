(()=>{
 const setup=document.querySelector('.setup.compactsetup');if(!setup)return;
 const parking=document.createElement('div');parking.hidden=true;parking.id='posBusinessParking';document.body.append(parking);parking.append(setup);
 const moveHome=()=>{if(setup.parentNode!==parking)parking.append(setup)};
 document.addEventListener('bringness:pos-view',moveHome);
 window.bnRenderBusinessManagement=host=>{
  const title=document.getElementById('moduleView')?.querySelector('h2');if(title)title.textContent='Betriebe';
  host.replaceChildren();const card=document.createElement('section');card.className='modulecard';
  const heading=document.createElement('h3');heading.textContent='Betrieb auswählen oder anlegen';
  const note=document.createElement('p');note.textContent='Ein neuer Betrieb wird nach dem Speichern automatisch ausgewählt.';
  card.append(heading,note,setup);host.append(card);setup.querySelector('#restaurantName').placeholder='Name des neuen Betriebs';
 };
 function mount(){
  if(document.body.dataset.posView!=='einstellungen')return;
  const host=document.getElementById('moduleBody');if(!host||host.querySelector('#businessManagementOpen'))return;
  const card=document.createElement('section');card.className='modulecard';card.dataset.settingsGroup='business';
  const heading=document.createElement('h3');heading.textContent='Betriebe';const button=document.createElement('button');button.type='button';button.id='businessManagementOpen';button.textContent='Betriebe verwalten';button.onclick=()=>showModule('betriebe');card.append(heading,button);host.prepend(card);
 }
 const nav=document.getElementById('moreMenu');if(nav){const button=document.createElement('button');button.type='button';button.textContent='Betriebe';button.onclick=()=>showModule('betriebe');nav.append(button);}
 new MutationObserver(mount).observe(document.getElementById('workspace'),{subtree:true,childList:true});mount();
})();
