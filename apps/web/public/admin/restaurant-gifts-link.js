(()=>{
const guide=document.getElementById('platformQuickGuide');if(!guide)return;
let token=null,checking=false,denied=false;
async function mount(){
 const current=localStorage.getItem('bringness-pos-token');
 if(current!==token){token=current;denied=false;guide.querySelector('[data-admin-gift-link]')?.remove()}
 if(!token||guide.style.display==='none'||checking||denied||guide.querySelector('[data-admin-gift-link]'))return;
 const snapshot=token;checking=true;
 try{const r=await fetch('/api/v1/restaurant-gifts/admin',{headers:{authorization:'Bearer '+snapshot},cache:'no-store'});if(snapshot!==localStorage.getItem('bringness-pos-token'))return;if(!r.ok){denied=true;return}const d=await r.json();if(d.paymentMode!=='test'){denied=true;return}const link=document.createElement('a');link.dataset.adminGiftLink='true';link.href='/admin/restaurant-gifts.html';link.textContent='Geschenkkarten und Gestaltungsanfragen';guide.append(link)}catch{}finally{checking=false}
}
new MutationObserver(()=>void mount()).observe(guide,{attributes:true,attributeFilter:['style'],childList:true});window.addEventListener('storage',()=>void mount());void mount();
})();
