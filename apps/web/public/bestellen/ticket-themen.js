'use strict';
for (const section of document.querySelectorAll('.ticket-offers-category')) {
  const offers = section.querySelector('.ticket-theme-offers');
  const title = offers.querySelector('h2');
  const buttons = section.querySelectorAll('.ticket-topic-card');
  function showOffers(topic) {
    title.textContent = topic ? 'Aktuelle Angebote: ' + topic : 'Aktuelle Angebote';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
    offers.focus({preventScroll:true});
    offers.scrollIntoView({block:'nearest'});
  }
  section.querySelector('.ticket-theme-cta').addEventListener('click',()=>showOffers(''));
  for (const button of buttons) {
    button.setAttribute('aria-pressed','false');
    button.addEventListener('click',()=>showOffers(button.dataset.topic));
  }
}
const search = document.querySelector('.ticket-header-search');
const status = document.querySelector('.ticket-search-status');
const sections = [...document.querySelectorAll('.ticket-offers-category')];
search.addEventListener('submit', event => {
  event.preventDefault();
  const query = search.querySelector('input').value.trim().toLocaleLowerCase('de');
  if (!query) return;
  const matches = sections.filter(section => (section.querySelector('h1').textContent + ' ' + section.querySelector('.ticket-theme-copy p').textContent + ' ' + section.querySelector('.ticket-topic-grid').textContent).toLocaleLowerCase('de').includes(query));
  status.hidden = false;
  if (matches.length === 1) {
    location.hash=matches[0].id;
    status.textContent='Passende Kategorie: '+matches[0].querySelector('h1').textContent;
  } else if (matches.length) {
    status.textContent='Passende Kategorien: '+matches.map(section=>section.querySelector('h1').textContent).join(', ')+'. Wähle oben eine Kategorie.';
  } else {
    status.textContent='Keine passende Ticketkategorie gefunden.';
  }
});
