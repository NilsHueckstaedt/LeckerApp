/* LeckerApp – Oberfläche. Rechnen passiert in core.js. */
(function () {
  'use strict';
  const C = window.LECKER_CORE;
  const { STORES, PRODUCTS, RECIPES, productById, recipeById } = C;
  const CATS = window.LECKER_DATA.CATS;
  const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const KEY = 'lecker-v1';
  // Die Woche beginnt am Einkaufstag: Tag 0 ist der Einkaufstag selbst.
  const dayName = (d) => DAYS[(state.shopDay + d) % 7];
  function shelfNote(rid, d) {
    const h = C.shelfHint(rid, d);
    if (!h) return '';
    const name = productById[h.pid].name;
    return h.freeze
      ? `❄️ ${name} nach dem Einkauf einfrieren, am Vortag auftauen`
      : `⏳ ${name} hält meist nur ${h.days} Tage – lieber früher kochen`;
  }
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  // ---------- Zustand ----------
  const defaults = () => ({
    onboarded: false,
    persons: 2,
    plz: '',
    budget: 70,
    perDay: 2,
    days: [2, 2, 2, 2, 2, 2, 2],
    shopDay: 5,
    prefs: { veg: false, noPork: false, allergies: [], highProtein: false, quick: false, lowCarb: false, lowCal: false, lowFat: false, cheap: false, veggie: false, plant: false, meat: false, family: false, soul: false, prep: false, dislikes: [], favs: [], devices: ['herd', 'ofen'] },
    plan: null,
    list: { adj: {}, off: {} },
    overrides: {},
    maxStores: 2,
    bought: {},
    custom: [],
    tab: 'week',
  });
  let state = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) state = Object.assign(defaults(), saved, { prefs: Object.assign(defaults().prefs, saved.prefs) });
  } catch (e) { /* kaputter Speicher: mit Standardwerten starten */ }
  if (!Array.isArray(state.days) || state.days.length !== 7) state.days = Array(7).fill(state.perDay);
  C.setCustomRecipes(state.custom);
  let offers = [];
  let offersMeta = null;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* privater Modus */ }
    syncChanged();
  }
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const ctx = () => ({ overrides: state.overrides, offers, today: today() });

  // ---------- Helfer ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (n) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const SWAP = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2"/><path d="M20 4v4h-4M4 20v-4h4"/></svg>';

  function photo(rid, cls) {
    const r = recipeById[rid];
    const src = r && r.custom ? r.img : `img/${rid}.jpg`;
    if (!src) return `<div class="ph failed ${cls || ''}"><span class="ph-emoji" aria-hidden="true">🍽️</span></div>`;
    return `<div class="ph ${cls || ''}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"><span class="ph-emoji" aria-hidden="true">🍽️</span></div>`;
  }
  // Bilder blenden ein, sobald sie geladen sind; fehlt eines, bleibt ein ruhiger Platzhalter.
  function wirePhotos(root) {
    for (const img of $$('.ph img', root)) {
      const done = () => img.parentNode && img.parentNode.classList.add('loaded');
      const fail = () => { if (img.parentNode) { img.parentNode.classList.add('failed'); img.remove(); } };
      if (img.complete) (img.naturalWidth ? done : fail)();
      else { img.addEventListener('load', done); img.addEventListener('error', fail); }
    }
  }

  function countUp(el, to) {
    const from = parseFloat(el.dataset.v || '0');
    el.dataset.v = to;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) { el.textContent = eur(to); return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 600);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = eur(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function qty(q, unit) {
    const frac = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
    if (unit === 'Stk') {
      const whole = Math.floor(q);
      const rest = Math.round((q - whole) * 100) / 100;
      if (frac[rest]) return (whole ? whole + ' ' : '') + frac[rest] + ' Stk';
      return q.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Stk';
    }
    if (q >= 1000) return (q / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + (unit === 'g' ? ' kg' : ' l');
    return Math.round(q) + ' ' + unit;
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  // ---------- Abgeleitete Werte ----------
  const slots = (d) => C.SLOTS[state.days[d]];
  const types = (d) => C.slotTypes(state.days[d]);
  const allSame = () => state.days.every((n) => n === state.days[0]);
  const items = () => C.buildList(state.plan, state.persons, state.list, ctx());
  const compare = (its) => C.compareStores(its || items());
  const weekTotal = (its) => compare(its).best[state.maxStores].total;

  // ---------- Plan ----------
  function makePlan(done) {
    const loader = $('#loader');
    loader.hidden = false;
    // kurz warten, damit die Animation sichtbar startet, bevor gerechnet wird
    setTimeout(() => {
      const res = C.generatePlan({ budget: state.budget, perDay: state.days, persons: state.persons, prefs: state.prefs, ctx: ctx(), maxStores: state.maxStores, avoid: (state.plan || []).flat() });
      state.plan = res.plan;
      state.list = { adj: {}, off: {} };
      state.bought = {};
      save();
      setTimeout(() => {
        loader.hidden = true;
        render(true);
        if (res.short) toast('Zu deinen Angaben passen zu wenige Rezepte – lockere die Auswahl in den Einstellungen.');
        else if (!res.withinBudget) toast(`Günstiger als ${eur(res.cost)} geht es mit diesen Angaben nicht.`);
        if (done) done();
      }, 650);
    }, 60);
  }

  // ---------- Ansichten ----------
  function render(animate) {
    const v = $('#view');
    for (const b of $$('.tab')) {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    $('#fab').hidden = !state.plan || state.tab !== 'week';
    if (!state.plan) { v.innerHTML = ''; return; }
    v.innerHTML = state.tab === 'week' ? viewWeek() : state.tab === 'list' ? viewList() : viewStores();
    v.classList.toggle('view-anim', !!animate);
    if (animate) { void v.offsetWidth; window.scrollTo(0, 0); }
    wirePhotos(v);
    afterRender(v);
  }

  function afterRender(root) {
    for (const el of $$('[data-count]', root)) countUp(el, parseFloat(el.dataset.count));
    requestAnimationFrame(() => {
      for (const el of $$('[data-w]', root)) el.style.width = el.dataset.w + '%';
    });
    for (const r of $$('input[type=range]', root)) fillRange(r);
  }
  function fillRange(r) {
    r.style.setProperty('--fill', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
  }

  function budgetCard() {
    const total = weekTotal();
    const over = total > state.budget + 1e-9;
    const diff = Math.abs(state.budget - total);
    const pct = Math.min(100, (total / state.budget) * 100);
    return `
    <section class="card budget-card ${over ? 'over' : ''}" id="budget-card">
      <div class="row">
        <div class="grow">
          <div class="small muted">Wocheneinkauf für ${state.persons} ${state.persons === 1 ? 'Person' : 'Personen'}</div>
          <div class="total num" data-count="${total}" data-v="${lastTotal}">${eur(lastTotal)}</div>
        </div>
      </div>
      <div class="bar"><i data-w="${pct}"></i></div>
      <div class="small"><span class="state">${over ? eur(diff) + ' über' : eur(diff) + ' unter'}</span> <span class="muted">deinem Budget von ${eur(state.budget)}</span></div>
      ${over ? '<button class="btn block sm" style="margin-top:12px" data-act="regen">An Budget anpassen</button>' : ''}
      <div class="sliders">
        <div>
          <div class="slider-head"><label for="s-budget" class="small muted">Budget pro Woche</label><b class="num" id="o-budget">${state.budget} €</b></div>
          <input id="s-budget" type="range" min="20" max="250" step="5" value="${state.budget}">
        </div>
        <div>
          <div class="slider-head"><label for="s-perday" class="small muted">Gerichte pro Tag – für alle Tage</label><b class="num" id="o-perday">${allSame() ? state.days[0] : 'gemischt'}</b></div>
          <input id="s-perday" type="range" min="1" max="3" step="1" value="${allSame() ? state.days[0] : state.perDay}">
          <p class="small muted">Einzelne Tage stellst du direkt am Tag ein.</p>
        </div>
      </div>
    </section>`;
  }
  let lastTotal = 0;

  function mealMeta(r) {
    const m = C.recipeMacros(r);
    return `<span>${eur(C.recipeCost(r.id, ctx()))} / Portion</span><span>${r.min} Min</span><span>${m.kcal} kcal</span><span>${m.protein} g Eiweiß</span>`;
  }

  function viewWeek() {
    let i = 0;
    const days = state.plan.map((day, d) => `
      <div class="day-head" data-d="${d}"><b class="grow">${dayName(d)}</b>
        <span class="small muted">${state.days[d] === 1 ? '1 Gericht' : state.days[d] + ' Gerichte'}</span>
        <span class="stepper"><button data-act="day-minus" aria-label="${dayName(d)}: ein Gericht weniger" ${state.days[d] <= 0 ? 'disabled' : ''}>−</button><button data-act="day-plus" aria-label="${dayName(d)}: ein Gericht mehr" ${state.days[d] >= 3 ? 'disabled' : ''}>+</button></span>
      </div>
      ${day.length ? '' : '<div class="card muted small">An diesem Tag wird nicht gekocht.</div>'}
      ${day.map((rid, s) => {
        const r = recipeById[rid];
        if (!r) return `<div class="card muted small">Kein passendes Rezept für ${slots(d)[s]} gefunden.</div>`;
        return `<div class="meal" style="--i:${Math.min(i++, 12)}" data-d="${d}" data-s="${s}">
          <button class="row grow" style="gap:0;align-items:stretch;text-align:left" data-act="detail" aria-label="${esc(r.name)} ansehen">
            ${photo(r.id)}
            <span class="body">
              <span class="slot">${slots(d)[s]}</span>
              <span class="name">${state.prefs.favs.includes(r.id) ? '<span class="fav-mark" aria-label="Favorit">♥</span> ' : ''}${esc(r.name)}</span>
              <span class="meta">${mealMeta(r)}</span>
              ${shelfNote(r.id, d) ? `<span class="shelf">${esc(shelfNote(r.id, d))}</span>` : ''}
            </span>
          </button>
          <button class="swap" data-act="swap" aria-label="Anderes Gericht wählen">${SWAP}</button>
        </div>`;
      }).join('')}`).join('');
    const issues = C.varietyIssues(state.plan);
    const issueNote = issues.length ? `<div class="note" style="margin-top:14px">Abwechslung: ${[...new Set(issues.map((x) => `${esc(x.name)} am ${dayName(x.day)}`))].join(', ')} kommt öfter vor als geplant. „Neu mischen“ verteilt die Woche wieder gleichmäßig.</div>` : '';
    const html = `<div class="stack">${budgetCard()}</div>${issueNote}
      <p class="small muted" style="margin:14px 4px 0">Einkauf am ${DAYS[state.shopDay]} (oder am Abend davor). Gerichte mit empfindlichen Zutaten stehen am Anfang der Woche.</p>${days}
      <div style="margin-top:22px"><button class="btn block" data-act="goto" data-tab="list">Weiter zur Einkaufsliste</button></div>
      <h2 class="h2">Gemeinsam planen</h2>
      ${shareCard()}`;
    lastTotal = weekTotal();
    return html;
  }

  function viewList() {
    const its = items();
    const total = weekTotal(its);
    const byCat = {};
    for (const it of its) (byCat[it.cat] = byCat[it.cat] || []).push(it);
    const onList = new Set(its.filter((x) => x.packs > 0).map((x) => x.pid));
    const pantry = C.planPantry(state.plan).filter((x) => x.pid && !onList.has(x.pid));
    let i = 0;
    const groups = Object.keys(CATS).filter((c) => byCat[c]).map((c) => `
      <h2 class="h2">${CATS[c]}</h2>
      <div class="card" style="padding:4px 16px">
        ${byCat[c].map((it) => {
          const min = Math.min(...it.prices.map((p) => p.price));
          const offer = it.prices.some((p) => p.offer);
          return `<div class="item ${it.off ? 'off' : ''}" style="--i:${Math.min(i++, 20)}" data-pid="${it.pid}">
            <button class="check ${it.off ? '' : 'on'}" data-act="toggle" role="checkbox" aria-checked="${!it.off}" aria-label="${esc(it.name)} einkaufen">${CHECK}</button>
            <div class="grow txt"><b>${esc(it.name)}</b><span class="small muted">${esc(it.label)} · ab ${eur(min)}${offer ? ' <span class="badge warm">Angebot</span>' : ''}</span></div>
            <div class="stepper"><button data-act="minus" aria-label="Weniger">−</button><span class="num">${it.packs}</span><button data-act="plus" aria-label="Mehr">+</button></div>
          </div>`;
        }).join('')}
      </div>`).join('');
    lastTotal = total;
    return `
      <h1 class="h1">Einkaufsliste</h1>
      <p class="muted" style="margin:4px 0 14px">Haken weg bei allem, was du schon zu Hause hast.</p>
      <section class="card row">
        <div class="grow"><div class="small muted">Aktuell ${its.filter((x) => !x.off).length} Produkte</div><div class="h1 num" data-count="${total}" data-v="${total}">${eur(total)}</div></div>
        <button class="btn sm ghost" data-act="add">+ Produkt</button>
      </section>
      ${groups || '<div class="empty"><span class="big">🧺</span>Die Liste ist leer.</div>'}
      ${pantry.length ? `<h2 class="h2">Salz, Öl und Gewürze</h2>
      <p class="small muted" style="margin:-2px 4px 8px">Braucht ihr für die Rezepte in kleinen Mengen und habt ihr wahrscheinlich da. Hake an, was fehlt – dann kommt es auf die Einkaufsliste.</p>
      <div class="card" style="padding:4px 16px">
        ${pantry.map((x) => `<div class="item" data-pid="${x.pid}">
            <button class="check" data-act="pantry-add" role="checkbox" aria-checked="false" aria-label="${esc(x.name)} einkaufen">${CHECK}</button>
            <div class="grow txt"><b>${esc(x.name)}</b><span class="small muted">für ${x.count} ${x.count === 1 ? 'Gericht' : 'Gerichte'} · ${esc(productById[x.pid].label)} ab ${eur(Math.min(...C.pricesFor(x.pid, ctx()).map((p) => p.price)))}</span></div>
          </div>`).join('')}
      </div>` : ''}
      <div style="margin-top:22px"><button class="btn block" data-act="goto" data-tab="stores">Günstigsten Einkauf berechnen</button></div>`;
  }

  function viewStores() {
    const its = items();
    const active = its.filter((x) => !x.off);
    if (!active.length) return `<div class="empty"><span class="big">🧺</span>Deine Einkaufsliste ist leer.</div>`;
    const cmp = compare(its);
    const best = cmp.best[state.maxStores];
    const maxSingle = Math.max(...cmp.single.map((s) => s.total));
    const cheapestSingle = cmp.best[1];
    const over = best.total > state.budget + 1e-9;
    const saveVsWorst = C.round2(maxSingle - best.total);
    const offerCount = active.filter((it) => best.stores.some((s) => it.prices[s].offer)).length;

    let hint = '';
    if (state.maxStores === 1 && cmp.best[2].total < best.total - 0.005) {
      hint = `Mit einem zweiten Laden würdest du weitere ${eur(C.round2(best.total - cmp.best[2].total))} sparen.`;
    } else if (state.maxStores > 1 && best.stores.length === 1) {
      hint = `Ein weiterer Laden bringt bei dieser Liste keinen Preisvorteil – ${STORES[best.stores[0]].name} reicht.`;
    } else if (state.maxStores > 1) {
      hint = `Gegenüber nur ${STORES[cheapestSingle.stores[0]].name} sparst du ${eur(C.round2(cheapestSingle.total - best.total))}.`;
    }

    const rows = cmp.single.map((s) => {
      const st = STORES[s.stores[0]];
      const isBest = s.total === cheapestSingle.total;
      return `<div class="cmp-row ${isBest ? 'best' : ''}"><span class="small" style="font-weight:700">${st.name}</span><div class="track"><i data-w="${(s.total / maxSingle) * 100}"></i></div><b class="num">${eur(s.total)}</b></div>`;
    }).join('');

    let i = 0;
    const lists = best.stores.filter((s) => best.perStore[s].items.length).map((s) => {
      const st = STORES[s];
      const q = encodeURIComponent(st.name + ' ' + (state.plz || 'in der Nähe'));
      return `<section class="card">
        <div class="store-head">
          <span class="store-logo ${st.id}">${st.name}</span>
          <div class="grow"><h3>${st.name}</h3><a class="small" style="color:var(--accent);font-weight:600" href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">Märkte in der Nähe zeigen</a></div>
          <span class="sum num">${eur(best.perStore[s].total)}</span>
        </div>
        ${best.perStore[s].items.map((it) => {
          const p = it.prices[s];
          const b = !!state.bought[it.pid];
          return `<div class="item ${b ? 'bought' : ''}" style="--i:${Math.min(i++, 20)}" data-pid="${it.pid}">
            <button class="check ${b ? 'on' : ''}" data-act="bought" role="checkbox" aria-checked="${b}" aria-label="${esc(it.name)} im Wagen">${CHECK}</button>
            <div class="grow txt"><b>${esc(it.name)}</b><span class="small muted">${it.packs} × ${esc(it.label)}${p.offer ? ' <span class="badge warm">Angebot</span>' : ''}${p.edited ? ' <span class="badge">eigener Preis</span>' : ''}</span></div>
            <button class="price-btn" data-act="price" aria-label="Preis für ${esc(it.name)} ändern"><span class="price num">${eur(p.price * it.packs)}</span><small class="small muted">Preis ändern</small></button>
          </div>`;
        }).join('')}
      </section>`;
    }).join('');

    lastTotal = best.total;
    return `
      <h1 class="h1">Dein günstigster Einkauf</h1>
      <p class="muted" style="margin:4px 0 14px">Wie viele Läden willst du höchstens anfahren?</p>
      <div class="seg" role="group" aria-label="Anzahl Läden">
        ${[1, 2, 3].map((n) => `<button data-act="max" data-n="${n}" class="${state.maxStores === n ? 'on' : ''}" aria-pressed="${state.maxStores === n}">${n} ${n === 1 ? 'Laden' : 'Läden'}</button>`).join('')}
      </div>
      <div class="stack" style="margin-top:14px">
        <section class="card budget-card ${over ? 'over' : ''}">
          <div class="row"><div class="small muted grow">${best.stores.map((s) => STORES[s].name).join(' + ')}</div><span class="badge">${offersMeta ? 'Richtpreise + Angebote' : 'Richtpreise'}</span></div>
          <div class="total num" data-count="${best.total}" data-v="${best.total}">${eur(best.total)}</div>
          <div class="bar"><i data-w="${Math.min(100, (best.total / state.budget) * 100)}"></i></div>
          <div class="small"><span class="state">${eur(Math.abs(state.budget - best.total))} ${over ? 'über' : 'unter'}</span> <span class="muted">Budget${saveVsWorst > 0.005 ? ` · ${eur(saveVsWorst)} günstiger als der teuerste Laden` : ''}${offerCount ? ` · ${offerCount} Angebote genutzt` : ''}</span></div>
          ${hint ? `<p class="small muted" style="margin-top:8px">${hint}</p>` : ''}
        </section>
        <section class="card">
          <div class="small muted" style="margin-bottom:10px">Alles in einem Laden gekauft</div>
          <div class="cmp">${rows}</div>
        </section>
        ${lists}
        <button class="btn block ghost" data-act="share">Liste teilen</button>
        <div class="note">${offersMeta
          ? `Angebote zuletzt aktualisiert am ${new Date(offersMeta.updated).toLocaleDateString('de-DE')}${offersMeta.zip ? ' für PLZ ' + esc(offersMeta.zip) : ''}. `
          : ''}Die Grundpreise sind geschätzte Richtwerte für Eigenmarken, keine abgefragten Ladenpreise. Stimmt ein Preis nicht, tippe auf „Preis ändern“ – die App rechnet sofort neu und merkt sich deinen Wert.</div>
      </div>`;
  }

  function shareList() {
    const best = compare().best[state.maxStores];
    const lines = ['Einkaufsliste – ' + eur(best.total)];
    for (const s of best.stores) {
      if (!best.perStore[s].items.length) continue;
      lines.push('', STORES[s].name + ' (' + eur(best.perStore[s].total) + ')');
      for (const it of best.perStore[s].items) lines.push('• ' + it.packs + ' × ' + it.name + ' (' + it.label + ')');
    }
    const text = lines.join('\n');
    if (navigator.share) navigator.share({ title: 'Einkaufsliste', text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Liste kopiert – jetzt einfügen und verschicken.'), () => toast('Kopieren hat nicht geklappt.'));
    else toast('Teilen wird von diesem Browser nicht unterstützt.');
  }

  // ---------- Plan teilen ----------
  // Der ganze Plan steckt im Code selbst (kein Server): Wochenplan, Liste, Abgehaktes, Einstellungen.
  const b64 = {
    enc: (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (code) => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))),
  };

  function planCode() {
    const data = {
      v: 1, persons: state.persons, budget: state.budget, perDay: state.perDay, days: state.days, shopDay: state.shopDay, maxStores: state.maxStores,
      prefs: state.prefs, plan: state.plan, list: state.list, bought: state.bought, overrides: state.overrides,
      custom: state.custom.map((r) => Object.assign({}, r, { img: undefined })),
    };
    return b64.enc(JSON.stringify(data));
  }

  /** Liest einen Code oder Link; gibt die geprüften Daten zurück oder null. */
  function readPlanCode(text) {
    try {
      const m = String(text || '').match(/#plan=([A-Za-z0-9_-]{40,})/) || String(text || '').match(/^\s*([A-Za-z0-9_-]{40,})\s*$/);
      if (!m) return null;
      const d = JSON.parse(b64.dec(m[1]));
      if (d.v !== 1 || !Array.isArray(d.plan) || d.plan.length !== 7 || !Array.isArray(d.days) || d.days.length !== 7) return null;
      if (!d.plan.every((day) => Array.isArray(day) && day.every((id) => typeof id === 'string'))) return null;
      return d;
    } catch (e) { return null; }
  }

  /** Übernimmt fremde Plandaten in den eigenen Stand (Favoriten und eigene Fotos bleiben). */
  function adopt(d) {
    const base = defaults();
    const favs = [...new Set([...(state.prefs.favs || []), ...((d.prefs || {}).favs || [])])];
    state.custom = (Array.isArray(d.custom) ? d.custom : []).map((r) => {
      const own = state.custom.find((x) => x.id === r.id);
      return own && own.img ? Object.assign({}, r, { img: own.img }) : r;
    });
    C.setCustomRecipes(state.custom);
    const num = (v, lo, hi, def) => (Number.isFinite(v) && v >= lo && v <= hi ? v : def);
    Object.assign(state, {
      onboarded: true,
      persons: num(d.persons, 1, 8, base.persons), budget: num(d.budget, 20, 250, base.budget), perDay: num(d.perDay, 1, 3, base.perDay),
      shopDay: num(d.shopDay, 0, 6, base.shopDay), maxStores: num(d.maxStores, 1, 3, base.maxStores),
      prefs: Object.assign(base.prefs, d.prefs || {}, { favs }),
      plan: d.plan.map((day) => day.filter((id) => recipeById[id])),
      list: { adj: Object.assign({}, (d.list || {}).adj), off: Object.assign({}, (d.list || {}).off) },
      overrides: Object.assign({}, d.overrides),
    });
    state.days = state.plan.map((day) => day.length);
    if (d.bought) state.bought = Object.assign({}, d.bought);
  }

  function applyPlan(d) {
    adopt(d);
    state.tab = 'week';
    save();
    if (wiz) closeWizard();
    closeSheet();
    render(true);
    toast('Plan übernommen.');
  }

  // ---------- Live-Abgleich ----------
  // Ein gemeinsamer Plan liegt unter einem zufälligen, nicht erratbaren Code in der Online-Datenbank.
  // Aufbau dort: { main: { s: '<Plan als JSON-Text>', by, t }, bought: { <Produkt>: true } }
  const SYNC_URL = String(window.LECKER_SYNC_URL || '').replace(/\/+$/, '');
  const sync = { es: null, timer: null, pullTimer: null, remoteSeen: null, localSent: null, boughtSent: {}, ok: true, busy: null };
  const clientId = Math.random().toString(36).slice(2, 10);
  const syncOn = () => !!(SYNC_URL && state.sync && state.sync.code);
  const syncPath = (sub) => `${SYNC_URL}/h/${state.sync.code}${sub || ''}.json`;
  const keyOk = (k) => /^[A-Za-z0-9_-]+$/.test(k);

  function mainPayload() {
    const prefs = Object.assign({}, state.prefs, { favs: [] });
    return JSON.stringify({
      v: 1, persons: state.persons, budget: state.budget, perDay: state.perDay, days: state.days, shopDay: state.shopDay, maxStores: state.maxStores,
      prefs, plan: state.plan, list: state.list, overrides: state.overrides, custom: state.custom.map((r) => Object.assign({}, r, { img: undefined })),
    });
  }
  const boughtKeys = (o) => Object.keys(o || {}).filter((k) => o[k] && keyOk(k)).sort();

  function setSyncOk(ok) {
    if (sync.ok === ok) return;
    sync.ok = ok;
    const el = $('#sync-state');
    if (el) el.textContent = syncLabel();
  }
  const syncLabel = () => (sync.ok ? '● Live verbunden' : '○ Keine Verbindung – Änderungen werden nachgereicht');

  async function pushNow() {
    clearTimeout(sync.timer); sync.timer = null;
    if (!syncOn() || !state.plan) return;
    try {
      const cur = mainPayload();
      if (cur !== sync.localSent) {
        const r = await fetch(syncPath('/main'), { method: 'PUT', body: JSON.stringify({ s: cur, by: clientId, t: Date.now() }) });
        if (!r.ok) throw new Error('put');
        sync.localSent = cur; sync.remoteSeen = cur;
      }
      const diff = {};
      for (const k of boughtKeys(state.bought)) if (!sync.boughtSent[k]) diff[k] = true;
      for (const k of Object.keys(sync.boughtSent)) if (!state.bought[k]) diff[k] = null;
      if (Object.keys(diff).length) {
        const r = await fetch(syncPath('/bought'), { method: 'PATCH', body: JSON.stringify(diff) });
        if (!r.ok) throw new Error('patch');
        sync.boughtSent = Object.fromEntries(boughtKeys(state.bought).map((k) => [k, true]));
      }
      setSyncOk(true);
    } catch (e) { setSyncOk(false); }
  }

  function syncChanged() {
    if (!syncOn() || sync.applying) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(() => { sync.busy = pushNow(); }, 400);
  }

  async function pull() {
    if (!syncOn()) return;
    try {
      if (sync.timer) await pushNow();
      if (sync.busy) await sync.busy;
      const r = await fetch(syncPath(), { cache: 'no-store' });
      if (!r.ok) throw new Error('get');
      const doc = await r.json();
      setSyncOk(true);
      if (!doc || !doc.main || typeof doc.main.s !== 'string') { sync.busy = pushNow(); return; }
      let changed = false;
      sync.applying = true;
      if (doc.main.s !== sync.remoteSeen) {
        const d = readPlanData(doc.main.s);
        if (d) { adopt(d); changed = true; }
        sync.remoteSeen = doc.main.s;
        sync.localSent = mainPayload();
      }
      const remote = boughtKeys(doc.bought);
      if (remote.join() !== boughtKeys(state.bought).join()) {
        state.bought = Object.fromEntries(remote.map((k) => [k, true]));
        changed = true;
      }
      sync.boughtSent = Object.fromEntries(remote.map((k) => [k, true]));
      if (changed) { save(); if (!wiz) render(); }
      sync.applying = false;
    } catch (e) { sync.applying = false; setSyncOk(false); }
  }
  const schedulePull = () => { clearTimeout(sync.pullTimer); sync.pullTimer = setTimeout(pull, 120); };

  function syncConnect() {
    if (sync.es) { sync.es.close(); sync.es = null; }
    if (!syncOn()) return;
    if (window.EventSource) {
      sync.es = new EventSource(syncPath());
      sync.es.addEventListener('put', schedulePull);
      sync.es.addEventListener('patch', schedulePull);
      sync.es.onerror = () => setSyncOk(false);
      sync.es.onopen = () => setSyncOk(true);
    } else schedulePull();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && syncOn()) { if (!sync.es || sync.es.readyState === 2) syncConnect(); schedulePull(); } });
  window.addEventListener('online', () => { if (syncOn()) { syncConnect(); schedulePull(); } });

  function readPlanData(json) {
    try {
      const d = JSON.parse(json);
      if (d.v !== 1 || !Array.isArray(d.plan) || d.plan.length !== 7) return null;
      if (!d.plan.every((day) => Array.isArray(day) && day.every((id) => typeof id === 'string'))) return null;
      return d;
    } catch (e) { return null; }
  }

  async function syncStart() {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    state.sync = { code: btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_') };
    sync.localSent = null; sync.remoteSeen = null; sync.boughtSent = {};
    await pushNow();
    if (!sync.ok) { state.sync = null; sync.ok = true; toast('Keine Verbindung – bitte später noch einmal versuchen.'); return; }
    save(); syncConnect(); render();
    shareInvite();
  }

  function shareInvite() {
    const url = location.origin + location.pathname + '#join=' + state.sync.code;
    const text = 'Unser gemeinsamer Wochenplan in der LeckerApp. Diese Nachricht kopieren und in der App unter „Einladung einfügen“ einsetzen:';
    if (navigator.share) navigator.share({ title: 'Gemeinsamer Wochenplan', text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('Einladung kopiert – jetzt einfügen und verschicken.'), () => toast('Kopieren hat nicht geklappt.'));
    else toast('Teilen wird von diesem Browser nicht unterstützt.');
  }

  const readJoin = (text) => { const m = String(text || '').match(/#join=([A-Za-z0-9_-]{20,})/); return m ? m[1] : null; };

  async function syncJoin(code) {
    if (!SYNC_URL) { toast('Der Live-Abgleich ist in dieser App noch nicht eingerichtet.'); return; }
    try {
      const r = await fetch(`${SYNC_URL}/h/${code}.json`, { cache: 'no-store' });
      const doc = r.ok ? await r.json() : null;
      const d = doc && doc.main ? readPlanData(doc.main.s) : null;
      if (!d) { toast('Diese Einladung gibt es nicht (mehr).'); return; }
      state.sync = { code };
      sync.applying = true;
      adopt(d);
      state.bought = Object.fromEntries(boughtKeys(doc.bought).map((k) => [k, true]));
      sync.applying = false;
      sync.remoteSeen = doc.main.s; sync.localSent = mainPayload(); sync.boughtSent = Object.assign({}, state.bought);
      state.tab = 'week';
      save();
      if (wiz) closeWizard();
      closeSheet();
      render(true);
      syncConnect();
      toast('Verbunden – ihr plant jetzt gemeinsam.');
    } catch (e) { toast('Keine Verbindung – bitte später noch einmal versuchen.'); }
  }

  function syncLeave() {
    state.sync = null;
    if (sync.es) { sync.es.close(); sync.es = null; }
    save(); render();
    toast('Abgleich beendet. Dein Plan bleibt auf diesem Gerät.');
  }

  function shareCard() {
    if (syncOn()) return `<div class="card" style="padding:16px">
        <p style="margin:0 0 4px;font-weight:800" id="sync-state">${syncLabel()}</p>
        <p class="small muted" style="margin:0 0 12px">Alle mit dieser Einladung sehen denselben Plan und dieselbe Einkaufsliste. Änderungen und abgehakte Artikel erscheinen bei allen nach wenigen Sekunden.</p>
        <div style="display:flex;gap:10px"><button class="btn sm grow" data-act="sync-invite">Einladung teilen</button><button class="btn sm ghost grow" data-act="sync-leave">Abgleich beenden</button></div>
      </div>`;
    if (SYNC_URL) return `<div class="card" style="padding:16px">
        <p class="small muted" style="margin:0 0 12px">Plant und kauft zu zweit: Beide sehen denselben Wochenplan und dieselbe Einkaufsliste, Änderungen erscheinen live.</p>
        <div style="display:flex;gap:10px"><button class="btn sm grow" data-act="sync-start">Gemeinsamen Plan starten</button><button class="btn sm ghost grow" data-act="plan-import">Einladung einfügen</button></div>
      </div>`;
    return `<div class="card" style="padding:16px">
        <p class="small muted" style="margin:0 0 12px">Schick deinen Plan samt Einkaufsliste an jemanden, der die App auch hat. Das ist eine Kopie vom jetzigen Stand: Spätere Änderungen musst du erneut teilen.</p>
        <div style="display:flex;gap:10px"><button class="btn sm grow" data-act="plan-share">Plan teilen</button><button class="btn sm ghost grow" data-act="plan-import">Plan übernehmen</button></div>
      </div>`;
  }

  function sharePlan() {
    const url = location.origin + location.pathname + '#plan=' + planCode();
    const text = 'Unser Wochenplan in der LeckerApp. Link antippen – oder alles kopieren und in der App unter „Plan übernehmen“ einfügen:';
    if (navigator.share) navigator.share({ title: 'Wochenplan', text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('Link kopiert – jetzt einfügen und verschicken.'), () => toast('Kopieren hat nicht geklappt.'));
    else toast('Teilen wird von diesem Browser nicht unterstützt.');
  }

  function sheetImport(prefill) {
    const join = prefill ? readJoin(prefill) : null;
    const d = prefill && !join ? readPlanCode(prefill) : null;
    const count = d ? d.plan.flat().length : 0;
    openSheet(`<div class="sheet-head"><h2 class="h2" style="margin:0">Plan übernehmen</h2><button class="close" data-act="close" aria-label="Schließen">×</button></div>
      ${join ? '<p class="lead">Du wurdest zu einem gemeinsamen Wochenplan eingeladen. Danach seht ihr beide denselben Plan.</p>' : d ? `<p class="lead">Du hast einen Wochenplan mit ${count} Gerichten für ${d.persons} Personen bekommen.</p>`
        : '<p class="lead">Füge hier den Link oder Code ein, den du bekommen hast.</p>'}
      <textarea id="imp-code" rows="4" placeholder="Link oder Code einfügen" aria-label="Link oder Code" style="width:100%;padding:12px 14px;border-radius:14px;border:1.5px solid var(--line);background:var(--card);${d || join ? 'display:none' : ''}">${d || join ? esc(prefill) : ''}</textarea>
      ${state.plan ? '<p class="small muted" style="margin:10px 0">Dein bisheriger Plan, deine Liste und deine Einstellungen werden ersetzt. Deine Favoriten bleiben.</p>' : ''}
      <button class="btn block" style="margin-top:12px" data-act="import-apply">Plan übernehmen</button>`, 'Plan übernehmen');
  }

  // ---------- Sheets ----------
  function openSheet(html, label) {
    const sh = $('#sheet');
    const bd = $('#sheet-backdrop');
    sh.classList.remove('closing'); bd.classList.remove('closing');
    sh.innerHTML = html;
    sh.setAttribute('aria-label', label || '');
    sh.hidden = false; bd.hidden = false;
    sh.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    wirePhotos(sh);
    afterRender(sh);
    const c = $('.close', sh);
    if (c) c.focus({ preventScroll: true });
  }
  function closeSheet() {
    const sh = $('#sheet');
    const bd = $('#sheet-backdrop');
    if (sh.hidden) return;
    sh.classList.add('closing'); bd.classList.add('closing');
    setTimeout(() => { sh.hidden = true; bd.hidden = true; sh.innerHTML = ''; document.body.style.overflow = ''; }, 230);
  }

  function sheetDetail(d, s) {
    const r = recipeById[state.plan[d][s]];
    const f = state.persons / 2;
    const al = C.recipeAllergens(r).map((a) => C.ALLERGENS[a].name);
    const m = C.recipeMacros(r);
    const fav = state.prefs.favs.includes(r.id);
    const mk = m.protein * 4 + m.carbs * 4 + m.fat * 9 || 1;
    openSheet(`
      ${photo(r.id, 'hero')}
      <button class="close" data-act="close" aria-label="Schließen">✕</button>
      <button class="fav-btn ${fav ? 'on' : ''}" data-act="fav" data-rid="${r.id}" aria-pressed="${fav}" aria-label="Als Favorit merken">♥</button>
      <div class="stack">
        <div>
          <div class="small" style="color:var(--warm);font-weight:700;letter-spacing:.05em;text-transform:uppercase">${dayName(d)} · ${slots(d)[s]}</div>
          <h2 class="h1">${esc(r.name)}</h2>
          <div class="chips" style="margin-top:8px;gap:6px">
            ${r.veg ? '<span class="badge green">vegetarisch</span>' : ''}
            ${C.recipeProtein(r) >= C.HIGH_PROTEIN[r.type] ? '<span class="badge green">High Protein</span>' : ''}
            ${r.min <= 20 ? '<span class="badge">schnell</span>' : ''}
            ${r.custom ? '<span class="badge warm">eigenes Rezept</span>' : ''}
          </div>
        </div>
        <div class="facts">
          <div class="fact"><b>${eur(C.recipeCost(r.id, ctx()))}</b><span>pro Portion</span></div>
          <div class="fact"><b>${r.min} Min</b><span>Zubereitung</span></div>
          <div class="fact"><b>${m.kcal}</b><span>kcal / Portion</span></div>
        </div>
        <section class="card">
          <div class="macro-bar" aria-hidden="true"><i class="mp" data-w="${(m.protein * 4 / mk) * 100}"></i><i class="mc" data-w="${(m.carbs * 4 / mk) * 100}"></i><i class="mf" data-w="${(m.fat * 9 / mk) * 100}"></i></div>
          <div class="macros"><span><b>${m.protein} g</b> Eiweiß</span><span><b>${m.carbs} g</b> Kohlenhydrate</span><span><b>${m.fat} g</b> Fett</span></div>
          <p class="small muted" style="margin-top:6px">Näherungswerte je Portion, aus den Zutaten berechnet.</p>
        </section>
        ${shelfNote(r.id, d) ? `<div class="note">${esc(shelfNote(r.id, d))}.</div>` : ''}
        <section class="card">
          <div class="small muted" style="margin-bottom:4px">Zutaten für ${state.persons} ${state.persons === 1 ? 'Portion' : 'Portionen'}</div>
          ${r.ing.map(([pid, q]) => `<div class="ing"><span>${esc(productById[pid].name)}</span><b class="num">${qty(q * f, productById[pid].unit)}</b></div>`).join('')}
          ${C.recipePantry(r).map((x) => `<div class="ing"><span>${esc(x.name)}</span><span class="muted num">${esc(x.amount)}</span></div>`).join('')}
        </section>
        ${r.steps.length ? `<section class="card"><ol class="steps">${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>` : ''}
        ${al.length ? `<p class="small muted">Enthält: ${al.join(', ')}. Angaben ohne Gewähr – bitte immer die Zutatenliste auf der Packung prüfen.</p>` : ''}
        <button class="btn block ghost" data-act="swap-from-detail" data-d="${d}" data-s="${s}">${SWAP} Anderes Gericht wählen</button>
        ${r.custom ? `<button class="btn block plain" style="color:var(--danger)" data-act="recipe-delete" data-rid="${r.id}">Eigenes Rezept löschen</button>` : ''}
      </div>`, r.name);
  }

  function sheetSwap(d, s) {
    const type = types(d)[s];
    const cur = state.plan[d][s];
    const c = ctx();
    const list = RECIPES
      .filter((r) => r.type === type && C.recipeAllowed(r, state.prefs))
      .map((r) => ({ r, w: C.wishScore(r, state.prefs), cost: C.recipeCost(r.id, c), m: C.recipeMacros(r) }))
      .sort((a, b) => b.w - a.w || a.cost - b.cost);
    openSheet(`
      <div class="sheet-head"><h2>${dayName(d)} · ${slots(d)[s]}</h2><button class="close" data-act="close" aria-label="Schließen">✕</button></div>
      <p class="muted small" style="margin:-6px 0 12px">Tippe ein Gericht an. Es passen ${list.length} Rezepte zu deinen Angaben.</p>
      <button class="btn block ghost sm" style="margin-bottom:14px" data-act="recipe-new" data-d="${d}" data-s="${s}">+ Eigenes Rezept anlegen</button>
      <input class="search" id="pick-search" type="search" placeholder="Gericht suchen, z. B. Hähnchen" autocomplete="off" aria-label="Gericht suchen" style="margin-bottom:14px">
      <div class="grid">
        ${list.map(({ r, cost, m }, i) => `<button class="pick ${r.id === cur ? 'current' : ''}" style="--i:${Math.min(i, 14)}" data-act="pick" data-d="${d}" data-s="${s}" data-rid="${r.id}">
          ${photo(r.id)}
          ${r.id === cur ? '<span class="badge tag">gewählt</span>' : ''}
          <span class="body" style="display:block"><span class="name" style="display:block">${state.prefs.favs.includes(r.id) ? '<span class="fav-mark">♥</span> ' : ''}${esc(r.name)}</span><span class="meta" style="display:block">${eur(cost)} · ${r.min} Min · ${m.kcal} kcal · ${m.protein} g Eiweiß</span></span>
        </button>`).join('')}
      </div>
      <p class="muted small" id="pick-none" hidden style="padding:14px 0">Kein Gericht gefunden.</p>`, 'Gericht wählen');
    $('#pick-search').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      let n = 0;
      for (const el of $$('#sheet .pick')) {
        const hit = !q || $('.name', el).textContent.toLowerCase().includes(q);
        el.hidden = !hit;
        if (hit) n++;
      }
      $('#pick-none').hidden = n > 0;
    });
  }

  function sheetAdd() {
    openSheet(`
      <div class="sheet-head"><h2>Produkt hinzufügen</h2><button class="close" data-act="close" aria-label="Schließen">✕</button></div>
      <input class="search" id="add-search" type="search" placeholder="Suchen, z. B. Kaffee" autocomplete="off" aria-label="Produkt suchen">
      <div class="card" style="padding:4px 16px;margin-top:12px" id="add-results"></div>`, 'Produkt hinzufügen');
    const draw = () => {
      const q = ($('#add-search').value || '').trim().toLowerCase();
      const hits = PRODUCTS.filter((p) => !q || p.name.toLowerCase().includes(q));
      $('#add-results').innerHTML = hits.map((p) => `<div class="item" data-pid="${p.id}">
        <div class="grow txt"><b>${esc(p.name)}</b><span class="small muted">${esc(p.label)} · ab ${eur(Math.min(...C.pricesFor(p.id, ctx()).map((x) => x.price)))}</span></div>
        <button class="btn sm ghost" data-act="add-one">+ Hinzufügen</button></div>`).join('') || '<p class="muted small" style="padding:14px 0">Nichts gefunden.</p>';
    };
    $('#add-search').addEventListener('input', draw);
    draw();
  }

  function sheetPrice(pid) {
    const p = productById[pid];
    const pr = C.pricesFor(pid, ctx());
    openSheet(`
      <div class="sheet-head"><h2>${esc(p.name)}</h2><button class="close" data-act="close" aria-label="Schließen">✕</button></div>
      <p class="muted small" style="margin:-6px 0 8px">Preis je Packung (${esc(p.label)}), so wie er bei dir im Laden steht.</p>
      <form id="price-form" data-pid="${pid}">
        ${STORES.map((s, i) => `<div class="field"><label for="pr-${i}">${s.name}</label><input id="pr-${i}" inputmode="decimal" value="${pr[i].price.toFixed(2).replace('.', ',')}" aria-describedby="pr-h-${i}"><span class="small muted" id="pr-h-${i}" style="width:74px">${pr[i].offer ? 'Angebot' : pr[i].edited ? 'eigener' : 'Richtwert'}</span></div>`).join('')}
        <div class="row" style="margin-top:14px"><button type="button" class="btn plain" data-act="price-reset">Zurücksetzen</button><button class="btn grow" type="submit">Speichern</button></div>
      </form>`, 'Preis ändern');
  }

  // ---------- Eigenes Rezept ----------
  const productOptions = () => Object.keys(CATS).map((c) => `<optgroup label="${CATS[c]}">${PRODUCTS.filter((p) => p.cat === c).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
  const unitLabel = (pid) => (productById[pid].unit === 'Stk' ? 'Stück' : productById[pid].unit);
  function ingRow() {
    return `<div class="ingrow"><select aria-label="Zutat">${productOptions()}</select><input inputmode="decimal" placeholder="Menge" aria-label="Menge"><span class="small muted unit">${unitLabel(PRODUCTS[0].id)}</span><button type="button" class="close" data-act="ing-drop" aria-label="Zutat entfernen">✕</button></div>`;
  }
  let newPhoto = '';
  function sheetRecipeForm(d, s) {
    newPhoto = '';
    const type = types(d)[s];
    openSheet(`
      <div class="sheet-head"><h2>Eigenes Rezept</h2><button class="close" data-act="close" aria-label="Schließen">✕</button></div>
      <form id="recipe-form" data-d="${d}" data-s="${s}" data-type="${type}" class="stack">
        <div><label class="label-sm" for="rf-name">Name</label><input class="search" id="rf-name" maxlength="60" placeholder="z. B. Omas Linsensuppe"></div>
        <div class="row">
          <div class="grow"><label class="label-sm" for="rf-min">Minuten</label><input class="search" id="rf-min" inputmode="numeric" value="30"></div>
          <button type="button" class="chip" id="rf-veg" aria-pressed="false" data-act="chip-toggle" style="margin-top:22px">vegetarisch</button>
        </div>
        <div>
          <div class="label-sm">Zutaten für 2 Portionen</div>
          <div id="rf-ings">${ingRow()}${ingRow()}</div>
          <button type="button" class="btn sm ghost" style="margin-top:8px" data-act="ing-add">+ Zutat</button>
          <p class="small muted" style="margin-top:6px">Die App rechnet daraus Preis, Eiweiß und Einkaufsmenge – für deine Personenzahl.</p>
        </div>
        <div><label class="label-sm" for="rf-steps">Zubereitung (ein Schritt pro Zeile, freiwillig)</label><textarea class="search" id="rf-steps" rows="4" style="padding:12px 16px;height:auto"></textarea></div>
        <div><label class="label-sm" for="rf-photo">Foto (freiwillig)</label><input id="rf-photo" type="file" accept="image/*"></div>
        <button class="btn block" type="submit">Speichern und einplanen</button>
      </form>`, 'Eigenes Rezept');
  }
  $('#sheet').addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('.ingrow select')) $('.unit', t.parentNode).textContent = unitLabel(t.value);
    if (t.id === 'rf-photo' && t.files && t.files[0]) {
      const img = new Image();
      const url = URL.createObjectURL(t.files[0]);
      img.onload = () => {
        const k = Math.min(1, 640 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        newPhoto = cv.toDataURL('image/jpeg', 0.72);
        URL.revokeObjectURL(url);
      };
      img.onerror = () => { toast('Das Foto konnte nicht gelesen werden.'); URL.revokeObjectURL(url); };
      img.src = url;
    }
  });
  function saveRecipeForm(f) {
    const name = $('#rf-name').value.trim();
    const merged = {};
    for (const row of $$('.ingrow', f)) {
      const q = parseFloat($('input', row).value.replace(',', '.'));
      if (q > 0) merged[$('select', row).value] = (merged[$('select', row).value] || 0) + q;
    }
    const ing = Object.entries(merged);
    if (!name) { toast('Gib dem Rezept einen Namen.'); return; }
    if (!ing.length) { toast('Trage mindestens eine Zutat mit Menge ein.'); return; }
    const r = {
      id: 'eigen-' + Date.now().toString(36), name, type: f.dataset.type, veg: $('#rf-veg').getAttribute('aria-pressed') === 'true',
      min: parseInt($('#rf-min').value, 10) || 30, ing,
      steps: $('#rf-steps').value.split('\n').map((x) => x.trim()).filter(Boolean), img: newPhoto,
    };
    state.custom.push(r);
    state.plan[Number(f.dataset.d)][Number(f.dataset.s)] = r.id;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {
      // Speicher voll (meist wegen des Fotos): ohne Foto sichern
      r.img = ''; toast('Das Foto war zu groß und wurde weggelassen.');
    }
    C.setCustomRecipes(state.custom);
    save(); closeSheet(); render();
    toast('Rezept gespeichert und eingeplant.');
  }
  function dropRecipe(rid) {
    state.custom = state.custom.filter((r) => r.id !== rid);
    C.setCustomRecipes(state.custom);
    state.plan = state.plan.map((day, d) => day.map((x, s) => (x === rid ? C.pool(types(d)[s], state.prefs)[0] || null : x)));
    save(); closeSheet(); render();
    toast('Rezept gelöscht.');
  }

  // ---------- Startabfrage ----------
  const ALLERGY_ORDER = ['gluten', 'milch', 'ei', 'soja', 'senf', 'sellerie', 'huelsen'];
  const DEVICE_INFO = { herd: ['🔥', 'Herd', 'Kochfeld mit Topf und Pfanne'], ofen: ['♨️', 'Backofen', 'für Aufläufe, Pizza, Ofengemüse'], airfryer: ['🌬️', 'Heißluftfritteuse', 'ersetzt bei manchen Gerichten den Ofen'], mixer: ['🥣', 'Pürierstab oder Mixer', 'für cremige Suppen'] };
  let wiz = null;

  function openWizard(isEdit) {
    wiz = { step: 0, edit: !!isEdit, draft: JSON.parse(JSON.stringify({ persons: state.persons, plz: state.plz, budget: state.budget, perDay: state.perDay, shopDay: state.shopDay, prefs: state.prefs })) };
    // Gerichte je Wochentag (0 = Montag), unabhängig vom Einkaufstag
    wiz.draft.wd = DAYS.map((_, i) => state.days[(i - state.shopDay + 7) % 7]);
    const w = $('#wizard');
    const ids = RECIPES.map((r) => r.id);
    const half = Math.ceil(ids.length / 2);
    const rowHtml = (arr) => arr.concat(arr).map((id) => photo(id)).join('');
    w.innerHTML = `
      <div class="wiz-hero" aria-hidden="true">
        <div class="marquee">${rowHtml(ids.slice(0, 8))}</div>
        <div class="marquee rev">${rowHtml(ids.slice(half, half + 8))}</div>
      </div>
      <div class="wiz-body"><div id="wiz-step"></div></div>
      <div class="wiz-foot">
        <div class="dots" id="wiz-dots"></div>
        <div class="row"><button class="btn plain" id="wiz-back">Zurück</button><button class="btn" id="wiz-next">Weiter</button></div>
      </div>`;
    w.hidden = false;
    document.body.style.overflow = 'hidden';
    wirePhotos(w);
    drawWizard();
  }

  const chip = (key, val, label, on) => `<button class="chip" data-key="${key}" data-val="${val}" aria-pressed="${on}">${label}</button>`;

  const wdHint = (n) => ['kein Kochen', 'Abend', 'Mittag + Abend', 'Früh + Mittag + Abend'][n];

  function drawWd() {
    const d = wiz.draft;
    for (const row of $$('.wd-row')) {
      const n = d.wd[Number(row.dataset.wd)];
      $('.wd-n', row).textContent = n;
      $('.wd-hint', row).textContent = wdHint(n);
      $('[data-wdstep="-1"]', row).disabled = n <= 0;
      $('[data-wdstep="1"]', row).disabled = n >= 3;
    }
  }

  function wizardSteps() {
    const d = wiz.draft;
    return [
      () => `<h1 class="h1">${wiz.edit ? 'Deine Angaben' : 'Willkommen bei LeckerApp'}</h1>
        <p class="lead">${wiz.edit ? 'Passe an, was sich geändert hat.' : 'Ein paar kurze Fragen, dann steht dein Wochenplan – samt Einkaufsliste und dem günstigsten Laden.'}</p>
${wiz.edit ? '' : '<button class="btn sm ghost" data-import="1" style="margin-bottom:6px">Ich habe einen Plan bekommen</button>'}
        <div class="label">Für wie viele Personen kochst du?</div>
        <div class="stepper big"><button data-step="-1" aria-label="Weniger Personen">−</button><span class="num" id="w-persons">${d.persons}</span><button data-step="1" aria-label="Mehr Personen">+</button></div>
        <div class="label"><label for="w-plz">Deine Postleitzahl</label></div>
        <input class="search" id="w-plz" inputmode="numeric" maxlength="5" placeholder="z. B. 50667" value="${esc(d.plz)}" autocomplete="postal-code">
        <p class="small muted" style="margin-top:8px">Damit findest du später mit einem Tipp die Märkte in deiner Nähe. Die Angabe bleibt auf deinem Gerät.</p>`,
      () => `<h1 class="h1">Gibt es Allergien?</h1>
        <p class="lead">Rezepte mit diesen Zutaten schlage ich gar nicht erst vor.</p>
        <div class="chips">${ALLERGY_ORDER.map((a) => chip('allergy', a, C.ALLERGENS[a].name, d.prefs.allergies.includes(a))).join('')}</div>
        <div class="label">Was soll nicht auf den Teller?</div>
        <div class="chips">${chip('flag', 'veg', 'Kein Fleisch', d.prefs.veg)}${chip('flag', 'noPork', 'Kein Schweinefleisch', d.prefs.noPork)}</div>
        <p class="small muted" style="margin-top:14px">Gerichte mit Fisch, Meeresfrüchten, Nüssen, Mandeln und Sesam gibt es in dieser App grundsätzlich nicht.</p>`,
      () => `<h1 class="h1">Was magst du nicht?</h1>
        <p class="lead">Tippe an, was nicht in deinen Gerichten vorkommen soll.</p>
        <div class="chips">${Object.keys(C.DISLIKES).map((k) => chip('dislike', k, C.DISLIKES[k].name, d.prefs.dislikes.includes(k))).join('')}</div>
        <p class="small muted" id="w-left" style="margin-top:14px"></p>`,
      () => `<h1 class="h1">Was ist dir wichtig?</h1>
        <p class="lead">Wünsche bevorzuge ich bei der Auswahl.</p>
        <div class="chips">${chip('flag', 'highProtein', '💪 High Protein', d.prefs.highProtein)}${chip('flag', 'quick', '⏱️ Schnell fertig', d.prefs.quick)}${chip('flag', 'cheap', '💶 Besonders günstig', d.prefs.cheap)}${chip('flag', 'veggie', '🥕 Viel Gemüse', d.prefs.veggie)}${chip('flag', 'lowCarb', '🥦 Low Carb', d.prefs.lowCarb)}${chip('flag', 'lowCal', '🪶 Kalorienarm', d.prefs.lowCal)}${chip('flag', 'lowFat', '🍋 Fettarm', d.prefs.lowFat)}${chip('flag', 'plant', '🌱 Pflanzenbetont', d.prefs.plant)}${chip('flag', 'meat', '🥩 Fleischliebhaber', d.prefs.meat)}${chip('flag', 'family', '👨‍👩‍👧 Familienlieblinge', d.prefs.family)}${chip('flag', 'soul', '🍲 Soulfood', d.prefs.soul)}${chip('flag', 'prep', '🍱 Gut zum Vorkochen', d.prefs.prep)}</div>
        <p class="small muted" style="margin-top:14px">Je Portion beim Hauptgericht: High Protein ab etwa ${C.HIGH_PROTEIN.m} g Eiweiß, Low Carb bis ${C.LOW_CARB.m} g Kohlenhydrate, kalorienarm bis ${C.LOW_CAL.m} kcal, fettarm bis ${C.LOW_FAT.m} g Fett, viel Gemüse ab ${C.VEG_GRAMS} g, günstig bis ${eur(C.CHEAP.m)}, schnell bis 20 Minuten. Je mehr du auswählst, desto weniger streng wird jeder einzelne Wunsch. Gerichte mit ♥ kommen außerdem öfter dran.</p>`,
      () => `<h1 class="h1">Welche Küchengeräte hast du?</h1>
        <p class="lead">Ich plane nur Gerichte, die du damit auch kochen kannst.</p>
        ${Object.keys(DEVICE_INFO).map((k) => `<button class="device" data-key="device" data-val="${k}" aria-pressed="${d.prefs.devices.includes(k)}"><span class="emo" aria-hidden="true">${DEVICE_INFO[k][0]}</span><span><b>${DEVICE_INFO[k][1]}</b><br><span class="small muted">${DEVICE_INFO[k][2]}</span></span><span class="check">${CHECK}</span></button>`).join('')}`,
      () => `<h1 class="h1">Budget und Gerichte</h1>
        <p class="lead">Beides kannst du später jederzeit verschieben.</p>
        <div class="card stack">
          <div>
            <div class="slider-head"><label for="w-budget" class="small muted">Budget pro Woche</label><b class="num" id="w-o-budget">${d.budget} €</b></div>
            <input id="w-budget" type="range" min="20" max="250" step="5" value="${d.budget}">
          </div>
        </div>
        <div class="label">Wie viele Gerichte an welchem Tag?</div>
        <div class="chips" style="margin-bottom:10px">
          <button class="chip" data-preset="1,1,1,1,1,1,1">Jeden Tag 1</button>
          <button class="chip" data-preset="2,2,2,2,2,2,2">Jeden Tag 2</button>
          <button class="chip" data-preset="1,1,1,1,1,2,2">Wochenende 2</button>
          <button class="chip" data-preset="1,1,1,1,1,3,3">Wochenende 3</button>
        </div>
        <div class="card" style="padding:4px 16px" id="w-days">
          ${DAYS.map((n, i) => `<div class="wd-row" data-wd="${i}"><b>${n}</b><span class="small muted wd-hint grow">${wdHint(d.wd[i])}</span>
            <span class="stepper"><button data-wdstep="-1" aria-label="${n}: ein Gericht weniger" ${d.wd[i] <= 0 ? 'disabled' : ''}>−</button><span class="num wd-n">${d.wd[i]}</span><button data-wdstep="1" aria-label="${n}: ein Gericht mehr" ${d.wd[i] >= 3 ? 'disabled' : ''}>+</button></span></div>`).join('')}
        </div>
        <p class="small muted" style="margin-top:8px">0 heißt: an dem Tag wird nicht gekocht. Ändern kannst du das später auch direkt im Wochenplan.</p>
        <div class="label">An welchem Tag kaufst du ein?</div>
        <div class="chips">${DAYS.map((n, i) => `<button class="chip" data-key="shop" data-val="${i}" aria-pressed="${d.shopDay === i}">${n.slice(0, 2)}</button>`).join('')}</div>
        <p class="small muted" style="margin-top:10px">Kaufst du am Abend davor ein, wähle den Tag danach. Die Woche beginnt am Einkaufstag, und was schnell verdirbt, wird zuerst gekocht.</p>`,
    ];
  }

  function drawWizard(back) {
    const steps = wizardSteps();
    const el = $('#wiz-step');
    el.className = 'wiz-step' + (back ? ' back' : '');
    el.innerHTML = steps[wiz.step]();
    void el.offsetWidth;
    $('#wiz-dots').innerHTML = steps.map((_, i) => `<i class="${i === wiz.step ? 'on' : ''}"></i>`).join('');
    $('#wiz-back').textContent = wiz.step === 0 ? (wiz.edit ? 'Abbrechen' : '') : 'Zurück';
    $('#wiz-back').style.visibility = wiz.step === 0 && !wiz.edit ? 'hidden' : '';
    $('#wiz-next').textContent = wiz.step === steps.length - 1 ? (wiz.edit ? 'Wochenplan neu erstellen' : 'Wochenplan erstellen') : 'Weiter';
    $('.wiz-body').scrollTop = 0;
    for (const r of $$('input[type=range]', el)) fillRange(r);
    showLeft();
  }

  // Zeigt in der Startabfrage, wie viele Gerichte mit den bisherigen Ausschlüssen noch übrig sind.
  function showLeft() {
    const el = $('#w-left');
    if (!el || !wiz) return;
    const n = RECIPES.filter((r) => r.type === 'm' && C.recipeAllowed(r, wiz.draft.prefs)).length;
    el.textContent = n < 7 ? `Achtung: Damit bleiben nur ${n} Hauptgerichte übrig – die Woche wiederholt sich dann.` : `Es bleiben ${n} Hauptgerichte zur Auswahl.`;
    el.style.color = n < 7 ? 'var(--danger)' : '';
  }

  function closeWizard() {
    $('#wizard').hidden = true;
    $('#wizard').innerHTML = '';
    document.body.style.overflow = '';
    wiz = null;
  }

  $('#wizard').addEventListener('click', (e) => {
    if (!wiz) return;
    const d = wiz.draft;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'wiz-next') {
      const plz = $('#w-plz');
      if (plz) d.plz = plz.value.replace(/\D/g, '').slice(0, 5);
      if ($('.device') && d.prefs.devices.length === 0) { toast('Wähle mindestens ein Gerät – oder es bleiben nur kalte Gerichte.'); }
      if (wiz.step < wizardSteps().length - 1) { wiz.step++; drawWizard(); return; }
      if (d.wd.every((n) => n === 0)) { toast('Wähle für mindestens einen Tag ein Gericht.'); return; }
      const days = DAYS.map((_, i) => d.wd[(d.shopDay + i) % 7]);
      delete d.wd;
      d.perDay = Math.max(1, ...days);
      Object.assign(state, d, { onboarded: true, tab: 'week', days });
      closeWizard();
      makePlan();
      return;
    }
    if (b.id === 'wiz-back') {
      const plz = $('#w-plz');
      if (plz) d.plz = plz.value.replace(/\D/g, '').slice(0, 5);
      if (wiz.step === 0) { if (wiz.edit) closeWizard(); return; }
      wiz.step--; drawWizard(true); return;
    }
    if (b.dataset.import) { sheetImport(); return; }
    if (b.dataset.preset) { d.wd = b.dataset.preset.split(',').map(Number); drawWd(); return; }
    if (b.dataset.wdstep) {
      const i = Number(b.closest('.wd-row').dataset.wd);
      d.wd[i] = Math.max(0, Math.min(3, d.wd[i] + Number(b.dataset.wdstep)));
      drawWd();
      return;
    }
    if (b.dataset.step) {
      d.persons = Math.max(1, Math.min(8, d.persons + Number(b.dataset.step)));
      $('#w-persons').textContent = d.persons;
      return;
    }
    const { key, val } = b.dataset;
    if (!key) return;
    let on;
    if (key === 'shop') {
      d.shopDay = Number(val);
      for (const c of $$('[data-key=shop]')) c.setAttribute('aria-pressed', c === b);
      return;
    }
    if (key === 'flag') on = d.prefs[val] = !d.prefs[val];
    else {
      const arr = key === 'allergy' ? d.prefs.allergies : key === 'dislike' ? d.prefs.dislikes : d.prefs.devices;
      const i = arr.indexOf(val);
      if (i >= 0) arr.splice(i, 1); else arr.push(val);
      on = i < 0;
    }
    b.setAttribute('aria-pressed', on);
    showLeft();
  });
  $('#wizard').addEventListener('input', (e) => {
    if (!wiz) return;
    const t = e.target;
    if (t.id === 'w-budget') { wiz.draft.budget = Number(t.value); $('#w-o-budget').textContent = t.value + ' €'; fillRange(t); }
  });

  // ---------- Ereignisse ----------
  function setTab(tab) {
    state.tab = tab;
    save();
    render(true);
    $('#view').focus({ preventScroll: true });
  }
  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b && b.dataset.tab !== state.tab) setTab(b.dataset.tab);
  });
  $('#btn-settings').addEventListener('click', () => openWizard(true));
  $('#sheet-backdrop').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  // Ein Tag bekommt ein Gericht mehr oder weniger; die übrigen Gerichte bleiben, wie sie sind.
  function changeDay(d, delta) {
    const n = Math.max(0, Math.min(3, state.days[d] + delta));
    if (n === state.days[d]) return;
    const before = C.slotTypes(state.days[d]);
    const after = C.slotTypes(n);
    const day = state.plan[d].slice();
    if (after.length > before.length) {
      const type = after[0];
      const used = state.plan.flat();
      const cands = C.pool(type, state.prefs);
      const c = ctx();
      // Neues Gericht: noch nicht im Plan und möglichst günstig dazu
      const fresh = cands.filter((id) => !used.includes(id));
      const pick = (fresh.length ? fresh : cands).slice(0, 8).sort((a, b) => C.recipeCost(a, c) - C.recipeCost(b, c))[0] || null;
      day.unshift(pick);
    } else day.shift();
    state.days[d] = n;
    state.plan[d] = day;
    save();
    render();
  }

  function refreshBudgetCard() {
    const old = $('#budget-card');
    if (!old) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = budgetCard();
    lastTotal = weekTotal();
    const neu = tmp.firstElementChild;
    $('.bar i', neu).style.width = $('.bar i', old).style.width;
    old.replaceWith(neu);
    afterRender(neu);
  }

  $('#view').addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 's-budget') { $('#o-budget').textContent = t.value + ' €'; fillRange(t); }
    if (t.id === 's-perday') { $('#o-perday').textContent = t.value; fillRange(t); }
  });
  $('#view').addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 's-budget') { state.budget = Number(t.value); save(); refreshBudgetCard(); }
    if (t.id === 's-perday') {
      const n = Number(t.value);
      if (!allSame() || n !== state.days[0]) { state.perDay = n; state.days = Array(7).fill(n); makePlan(); }
    }
  });

  function onAction(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const meal = b.closest('.meal');
    const item = b.closest('[data-pid]');
    const pid = item && item.dataset.pid;
    switch (act) {
      case 'regen': makePlan(); break;
      case 'day-minus':
      case 'day-plus': changeDay(Number(b.closest('.day-head').dataset.d), act === 'day-plus' ? 1 : -1); break;
      case 'goto': setTab(b.dataset.tab); break;
      case 'detail': sheetDetail(Number(meal.dataset.d), Number(meal.dataset.s)); break;
      case 'swap': sheetSwap(Number(meal.dataset.d), Number(meal.dataset.s)); break;
      case 'swap-from-detail': sheetSwap(Number(b.dataset.d), Number(b.dataset.s)); break;
      case 'close': closeSheet(); break;
      case 'pick': {
        const d = Number(b.dataset.d);
        const s = Number(b.dataset.s);
        state.plan[d][s] = b.dataset.rid;
        save();
        closeSheet();
        render();
        const el = $(`.meal[data-d="${d}"][data-s="${s}"]`);
        if (el) { el.classList.add('swapped'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        break;
      }
      case 'toggle': {
        const it = items().find((x) => x.pid === pid);
        if (it.packs === 0) { state.list.adj[pid] = (state.list.adj[pid] || 0) + 1; delete state.list.off[pid]; }
        else if (state.list.off[pid]) delete state.list.off[pid];
        else state.list.off[pid] = true;
        save(); render(); break;
      }
      case 'plus':
      case 'minus': {
        const it = items().find((x) => x.pid === pid);
        const next = Math.max(0, it.packs + (act === 'plus' ? 1 : -1));
        state.list.adj[pid] = next - it.basePacks;
        if (state.list.adj[pid] === 0) delete state.list.adj[pid];
        if (next > 0) delete state.list.off[pid];
        save(); render(); break;
      }
      case 'add': sheetAdd(); break;
      case 'pantry-add':
        state.list.adj[pid] = 1;
        delete state.list.off[pid];
        save(); render();
        toast(productById[pid].name + ' steht auf der Einkaufsliste.');
        break;
      case 'fav': {
        const favs = state.prefs.favs;
        const i = favs.indexOf(b.dataset.rid);
        if (i >= 0) favs.splice(i, 1); else favs.push(b.dataset.rid);
        b.classList.toggle('on', i < 0);
        b.setAttribute('aria-pressed', i < 0);
        save(); render();
        break;
      }
      case 'share': shareList(); break;
      case 'plan-share': sharePlan(); break;
      case 'plan-import': sheetImport(); break;
      case 'sync-start': syncStart(); break;
      case 'sync-invite': shareInvite(); break;
      case 'sync-leave': syncLeave(); break;
      case 'import-apply': {
        const join = readJoin($('#imp-code').value);
        if (join) { syncJoin(join); break; }
        const data = readPlanCode($('#imp-code').value);
        if (!data) { toast('Das ist kein gültiger Plan-Link. Bitte den ganzen Link einfügen.'); break; }
        applyPlan(data);
        break;
      }
      case 'recipe-new': sheetRecipeForm(Number(b.dataset.d), Number(b.dataset.s)); break;
      case 'recipe-delete': dropRecipe(b.dataset.rid); break;
      case 'ing-add': $('#rf-ings').insertAdjacentHTML('beforeend', ingRow()); break;
      case 'ing-drop': if ($$('.ingrow').length > 1) $('#rf-ings').removeChild(b.parentNode); break;
      case 'chip-toggle': b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); break;
      case 'add-one': {
        const it = items().find((x) => x.pid === pid);
        if (it && it.off) { delete state.list.off[pid]; if (it.packs === 0) state.list.adj[pid] = (state.list.adj[pid] || 0) + 1; }
        else state.list.adj[pid] = (state.list.adj[pid] || 0) + 1;
        save();
        toast(productById[pid].name + ' steht auf der Liste.');
        render();
        break;
      }
      case 'max': state.maxStores = Number(b.dataset.n); save(); render(); break;
      case 'bought':
        if (state.bought[pid]) delete state.bought[pid]; else state.bought[pid] = true;
        save();
        item.classList.toggle('bought', !!state.bought[pid]);
        b.classList.toggle('on', !!state.bought[pid]);
        b.setAttribute('aria-checked', !!state.bought[pid]);
        break;
      case 'price': sheetPrice(pid); break;
      case 'price-reset': {
        const f = $('#price-form');
        delete state.overrides[f.dataset.pid];
        save(); closeSheet(); render(); toast('Richtpreise wiederhergestellt.');
        break;
      }
    }
  }
  $('#view').addEventListener('click', onAction);
  $('#fab').addEventListener('click', onAction);
  $('#sheet').addEventListener('click', onAction);
  $('#sheet').addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'recipe-form') { saveRecipeForm(e.target); return; }
    if (e.target.id !== 'price-form') return;
    const pid = e.target.dataset.pid;
    const base = productById[pid].p;
    const vals = STORES.map((_, i) => parseFloat($('#pr-' + i).value.replace(',', '.')));
    if (vals.some((v) => !(v > 0) || v > 999)) { toast('Bitte gültige Preise eingeben, z. B. 1,29.'); return; }
    const ov = vals.map((v, i) => (Math.abs(v - base[i]) < 0.005 ? null : C.round2(v)));
    if (ov.every((v) => v === null)) delete state.overrides[pid]; else state.overrides[pid] = ov;
    save(); closeSheet(); render(); toast('Preis gespeichert – neu berechnet.');
  });

  // ---------- Start ----------
  function start() {
    if (!state.onboarded || !state.plan) openWizard(false);
    else render(true);
    // Geteilter Plan im Link: nachfragen, dann übernehmen.
    if (location.hash.startsWith('#plan=') || location.hash.startsWith('#join=')) {
      const link = location.href;
      history.replaceState(null, '', location.pathname);
      if (readJoin(link) || readPlanCode(link)) sheetImport(link); else toast('Der Link ist unvollständig.');
    }
    if (syncOn()) { sync.localSent = mainPayload(); syncConnect(); }
  }
  // Aktuelle Angebote (falls die Datei bereitsteht) unterbieten die Richtpreise.
  fetch('offers.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (j && Array.isArray(j.offers)) { offers = j.offers.filter((o) => productById[o.pid]); offersMeta = { updated: j.updated, zip: j.zip }; if (state.plan && !wiz) render(); }
    })
    .catch(() => {});
  start();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
