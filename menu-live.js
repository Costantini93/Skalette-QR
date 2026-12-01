/* Menu live
 * Aggiunge al menu i prodotti inseriti dal portale di gestione con la spunta "menu QR".
 * Dei piatti già scritti in questa pagina, il portale può toglierne alcuni dal menu (hiddenSiteDishes)
 * e dà il prezzo che hanno in cassa (siteDishPrices). Se il portale non risponde, il menu resta com'è.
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

  // ---- Dove inserire ogni voce -------------------------------------------------------------
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  // Stesso confronto dei nomi usato dal portale: senza accenti, maiuscole, apostrofi e punteggiatura
  function dishKey(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^[.\s]+/, '')
      .toLowerCase().replace(/['\u2019`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function itName(node) {
    var h = node.querySelector('.item-name');
    return h ? (h.getAttribute('data-it') || h.textContent) : '';
  }

  // Piatti tolti dal portale: si nascondono (anche i vini).
  function hideDishes(hidden) {
    var n = 0;
    Object.keys(hidden || {}).forEach(function (id) {
      var section = document.getElementById(id);
      if (!section) return;
      var keys = (hidden[id] || []).map(dishKey);
      var nodes = section.querySelectorAll('.menu-item:not(.live-item), .wine-item');
      Array.prototype.forEach.call(nodes, function (node) {
        if (keys.indexOf(dishKey(itName(node))) >= 0 && !node.hasAttribute('data-live-hidden')) {
          node.setAttribute('data-live-hidden', '1');
          node.style.display = 'none';
          n++;
        }
      });
    });
    return n;
  }

  // Prezzo della cassa sui piatti scritti nella pagina, solo se il prezzo è un importo unico ("10€", "4.50€"):
  // le voci con più prezzi (es. "4€/5€") e i vini con calice e bottiglia restano com'erano.
  var SINGLE_PRICE = /^\d+([.,]\d{1,2})?€$/;
  function applyPrices(prices) {
    var n = 0;
    Object.keys(prices || {}).forEach(function (id) {
      var section = document.getElementById(id);
      if (!section) return;
      var byKey = {};
      Object.keys(prices[id]).forEach(function (name) { byKey[dishKey(name)] = prices[id][name]; });
      var nodes = section.querySelectorAll('.menu-item:not(.live-item)');
      Array.prototype.forEach.call(nodes, function (node) {
        var el = node.querySelector('.item-price');
        var v = byKey[dishKey(itName(node))];
        if (!el || typeof v !== 'number' || !isFinite(v) || !SINGLE_PRICE.test(el.textContent.trim())) return;
        var text = priceText(v);
        if (el.textContent.trim() !== text) { el.textContent = text; n++; }
      });
    });
    return n;
  }

  // Solo l'ultima voce visibile della sezione non ha il bordo.
  function fixBorders(section) {
    var all = Array.prototype.filter.call(section.querySelectorAll('.menu-item'), function (m) { return m.style.display !== 'none'; });
    Array.prototype.forEach.call(section.querySelectorAll('.menu-item'), function (m) { m.classList.remove('no-border'); });
    if (all.length) all[all.length - 1].classList.add('no-border');
  }

  // Il piatto già presente nel sito, cercato per nome italiano.
  function findExisting(section, name) {
    var target = norm(name);
    var nodes = section.querySelectorAll('.menu-item:not(.live-item)');
    for (var i = 0; i < nodes.length; i++) {
      var h = nodes[i].querySelector('.item-name');
      if (h && norm(h.getAttribute('data-it') || h.textContent) === target) return nodes[i];
    }
    return null;
  }

  // I prodotti arrivano già nell'ordine scelto nel portale: quelli agganciati allo stesso piatto
  // (o messi "in cima") si dispongono uno dopo l'altro, senza scavalcarsi.
  function insertItem(section, item, p, state) {
    var anchorable = !section.querySelector('.wine-list'); // la sezione dei vini ha un'altra struttura: sempre in fondo
    var anchor = anchorable && p.anchor ? findExisting(section, p.anchor) : null;
    if (anchorable && p.placeMode === 'start') {
      if (state.start) { state.start.parentNode.insertBefore(item, state.start.nextSibling); }
      else {
        var first = section.querySelector('.menu-item:not(.live-item)');
        if (first) first.parentNode.insertBefore(item, first); else section.appendChild(item);
      }
      state.start = item;
    } else if (anchor && p.placeMode === 'before') {
      anchor.parentNode.insertBefore(item, anchor);
    } else if (anchor && p.placeMode === 'after') {
      var key = norm(p.anchor);
      var prev = state.after[key] || anchor;
      prev.parentNode.insertBefore(item, prev.nextSibling);
      state.after[key] = item;
    } else {
      section.appendChild(item); // in fondo alla sezione
    }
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
    if (!feed) return;
    var hiddenCount = hideDishes(feed.hiddenSiteDishes);
    applyPrices(feed.siteDishPrices);
    if (hiddenCount) Array.prototype.forEach.call(document.querySelectorAll('.menu-section'), fixBorders);
    if (!feed.categories) return;
    labels = feed.labels || {};
    var added = 0;
    var states = {};

    feed.categories.forEach(function (cat) {
      var section = cat.siteSection && document.getElementById(cat.siteSection);
      if (!section || !section.classList.contains('menu-section')) return;
      var fresh = [];
      // punti di inserimento condivisi fra tutte le categorie che finiscono nella stessa sezione
      var state = states[cat.siteSection] || (states[cat.siteSection] = { start: null, after: {} });

      cat.products.forEach(function (p) {
        if (document.querySelector('[data-live-id="' + p.id + '"]')) return;
        // già scritto nella pagina: non si mostra due volte
        var dup = Array.prototype.some.call(section.querySelectorAll('.menu-item:not(.live-item), .wine-item'), function (node) {
          return dishKey(itName(node)) === dishKey(p.name);
        });
        if (dup) return;

        // Allergeni: il sito li disegna cercando il nome italiano del piatto nel suo elenco.
        // Non sovrascriviamo piatti già presenti con lo stesso nome.
        if (typeof allergeniPiatti !== 'undefined' && p.allergensConfirmed !== false && !(p.name in allergeniPiatti)) {
          allergeniPiatti[p.name] = (p.allergens || []).filter(function (a) {
            return typeof traduzioniAllergeni === 'undefined' || traduzioniAllergeni[a];
          });
        }
        var item = makeItem(p);
        if (p.allergensConfirmed === false) item.setAttribute('data-ask-staff', '1');
        insertItem(section, item, p, state);
        fresh.push(item);
        added++;
      });

      if (fresh.length) fixBorders(section);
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
