/* Menu live
 * Aggiunge al menu i prodotti inseriti dal portale di gestione con la spunta "menu QR".
 * Il menu già scritto in questa pagina NON viene toccato: i prodotti nuovi si aggiungono in fondo
 * alla sezione indicata dal portale. Se il portale non risponde, il menu resta com'è.
 */
(function () {
  'use strict';

  var FEED = 'https://gestionale-menu.vercel.app/api/menu/skalette';
  var SUPPORTED = ['it', 'en', 'es', 'fr', 'de', 'ru', 'pt'];
  var LANGS_WITH_DATA = ['en', 'es', 'fr', 'de', 'ru', 'pt'];
  var labels = {};

  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  // Lingua corrente: usa la funzione del sito, altrimenti la preferenza salvata.
  function currentLang() {
    try {
      if (typeof getLinguaCorrente === 'function') return getLinguaCorrente();
    } catch (e) {}
    var saved = null;
    try { saved = localStorage.getItem('preferredLang'); } catch (e) {}
    return SUPPORTED.indexOf(saved) >= 0 ? saved : 'it';
  }

  // Traduzione di un campo: lingua richiesta → inglese → italiano (il portale non ha il portoghese: usa l'inglese).
  function pick(tr, lang, field, itValue) {
    var t = tr && tr[lang] && tr[lang][field];
    if (t) return t;
    t = tr && tr.en && tr.en[field];
    return t || itValue;
  }

  function priceText(n) {
    if (n === null || n === undefined) return '';
    return (Math.round(n) === n ? String(n) : n.toFixed(2)) + '€';
  }

  function label(group, lang, fallback) {
    var g = labels[group];
    return (g && (g[lang] || g.en || g.it)) || fallback;
  }

  function makeItem(p) {
    var it = p.name;
    var tr = p.translations || {};
    var item = el('div', 'menu-item live-item');
    item.setAttribute('data-live-id', p.id);

    var details = el('div', 'item-details');
    var name = el('h3', 'item-name');
    name.setAttribute('data-it', it);
    LANGS_WITH_DATA.forEach(function (l) { name.setAttribute('data-' + l, pick(tr, l, 'name', it)); });
    details.appendChild(name);

    var itTrans = el('span', 'item-translation-it');
    details.appendChild(itTrans);

    var hasDesc = !!(p.description || LANGS_WITH_DATA.some(function (l) { return tr[l] && tr[l].description; }));
    if (hasDesc) {
      var desc = el('p', 'item-description');
      desc.setAttribute('data-it', p.description || '');
      LANGS_WITH_DATA.forEach(function (l) { desc.setAttribute('data-' + l, pick(tr, l, 'description', p.description || '')); });
      details.appendChild(desc);
    }

    var note = el('p', 'item-description live-allergen-note');
    details.appendChild(note);

    item.appendChild(details);
    var price = el('span', 'item-price');
    price.textContent = priceText(p.price);
    item.appendChild(price);
    return item;
  }

  // Applica la lingua agli elementi aggiunti da qui (il sito legge i suoi una sola volta, all'apertura).
  function applyLang() {
    var lang = currentLang();
    var items = document.querySelectorAll('.live-item');
    Array.prototype.forEach.call(items, function (item) {
      var name = item.querySelector('.item-name');
      var itTrans = item.querySelector('.item-translation-it');
      var desc = item.querySelector('.item-description:not(.live-allergen-note)');
      var note = item.querySelector('.live-allergen-note');
      if (name) name.textContent = name.getAttribute('data-' + lang) || name.getAttribute('data-en') || name.getAttribute('data-it');
      if (itTrans && name) {
        itTrans.textContent = lang !== 'it' ? name.getAttribute('data-it') : '';
        itTrans.style.display = lang !== 'it' ? 'block' : 'none';
      }
      if (desc) desc.textContent = desc.getAttribute('data-' + lang) || desc.getAttribute('data-en') || desc.getAttribute('data-it') || '';
      if (note) {
        var text = item.getAttribute('data-ask-staff') === '1' ? label('askStaff', lang, 'Allergeni: chiedi al personale') : '';
        note.textContent = text;
        note.style.display = text ? '' : 'none';
      }
    });
  }

  function render(feed) {
    if (!feed || !feed.categories) return;
    labels = feed.labels || {};
    var added = 0;

    feed.categories.forEach(function (cat) {
      var section = cat.siteSection && document.getElementById(cat.siteSection);
      if (!section || !section.classList.contains('menu-section')) return;
      var fresh = [];

      cat.products.forEach(function (p) {
        if (document.querySelector('[data-live-id="' + p.id + '"]')) return;

        // Allergeni: il sito li disegna cercando il nome italiano del piatto nel suo elenco.
        // Non sovrascriviamo piatti già presenti con lo stesso nome.
        if (typeof allergeniPiatti !== 'undefined' && p.allergensConfirmed !== false && !(p.name in allergeniPiatti)) {
          allergeniPiatti[p.name] = (p.allergens || []).filter(function (a) {
            return typeof traduzioniAllergeni === 'undefined' || traduzioniAllergeni[a];
          });
        }
        var item = makeItem(p);
        if (p.allergensConfirmed === false) item.setAttribute('data-ask-staff', '1');
        section.appendChild(item);
        fresh.push(item);
        added++;
      });

      if (fresh.length) {
        // L'ultima voce di una sezione non ha il bordo: lo spostiamo sull'ultima voce aggiunta.
        var all = section.querySelectorAll('.menu-item');
        Array.prototype.forEach.call(all, function (m) { m.classList.remove('no-border'); });
        fresh[fresh.length - 1].classList.add('no-border');
      }
    });

    if (added) {
      applyLang();
      if (typeof aggiungiAllergeni === 'function') aggiungiAllergeni(currentLang());
    }
  }

  // Cambio lingua: aggiorna i nostri elementi poco dopo che il sito ha aggiornato i suoi.
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('.lang-btn')) setTimeout(applyLang, 150);
  });

  function start() {
    if (!window.fetch) return;
    fetch(FEED)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* il portale non risponde: il menu resta com'è */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
