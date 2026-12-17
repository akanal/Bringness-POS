(() => {
  const query = new URLSearchParams(location.search);
  if (document.documentElement.dataset.bringnessEdition === 'download' || query.get('desktop') === '1' || query.get('edition') === 'download' || window.offlinePOS) return;
  // External channels remain unavailable until their real server connector exists.
  // Never infer an account connection from local form fields or a portal visit.
  const providers = Object.freeze([
    Object.freeze({id:'amazon', name:'Amazon', portal:'https://sellercentral.amazon.de/',
      questions:[
        'Haben Sie ein verifiziertes Amazon-Verkäuferkonto?',
        'Für welche Amazon-Länder möchten Sie Artikel anbieten?',
        'Ist Ihr Auszahlungskonto in Amazon Seller Central eingerichtet?'
      ],
      note:'Die Kontoeinrichtung, Bankdaten und Korrespondenz erledigen Sie direkt bei Amazon. Kategorieabhängige Artikelangaben werden mit der späteren Anbindung geprüft.'}),
    Object.freeze({id:'otto', name:'OTTO', portal:'https://portal.otto.market/',
      questions:[
        'Ist Ihr Händlerkonto bei OTTO Market freigeschaltet?',
        'Sind Ihre Versand- und Rücksendeangaben bei OTTO eingerichtet?',
        'Ist Ihr Auszahlungskonto bei OTTO eingerichtet?'
      ],
      note:'Die Kontoeinrichtung, Bankdaten und Korrespondenz erledigen Sie direkt bei OTTO. Kategorieabhängige Artikelangaben werden mit der späteren Anbindung geprüft.'})
  ]);

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  window.bnRenderPosMarketplaces = area => {
    if (!area || document.body.dataset.posView !== 'einstellungen') return;
    for (const provider of providers) {
      if (area.querySelector('[data-pos-marketplace="'+provider.id+'"]')) continue;
      const card = element('section');
      card.className = 'modulecard';
      card.dataset.settingsGroup = 'marketplaces';
      card.dataset.posMarketplace = provider.id;
      const details = element('details');
      details.append(element('summary', provider.name));
      details.append(element('p', 'Noch nicht angebunden. Artikelübertragung, Bestandsabgleich und Zahlungsabgleich sind für diesen Marktplatz noch nicht verfügbar.'));
      details.append(element('h3', 'Einrichtung vorbereiten'));
      const questions = element('ul');
      for (const question of provider.questions) questions.append(element('li', question));
      details.append(questions, element('p', provider.note));
      const link = element('a', provider.name+'-Händlerportal öffnen');
      link.href = provider.portal;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      details.append(link);
      const status = element('p', 'Kontoverbindung: noch nicht verfügbar. Ein Besuch im Händlerportal bestätigt keine Verbindung zu Bringness.');
      const publish = element('button', 'Artikel auswählen und inserieren');
      publish.type = 'button';
      publish.disabled = true;
      publish.setAttribute('aria-describedby', 'marketplace-'+provider.id+'-status');
      status.id = 'marketplace-'+provider.id+'-status';
      details.append(status, publish);
      card.append(details);
      area.append(card);
    }
  };
})();
