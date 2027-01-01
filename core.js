/* LeckerApp – Rechenkern (ohne DOM, läuft im Browser und in Node-Tests). */
(function (root) {
  const DATA = typeof module !== 'undefined' && module.exports ? require('./data.js') : root.LECKER_DATA;
  const { STORES, PRODUCTS, RECIPES } = DATA;

  const productById = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
  const recipeById = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

  // ---------- Nährwerte, Allergene, Geräte ----------

  // Eiweiß in g je 100 g/ml, bei Stückware je Stück (Näherungswerte).
  const PROTEIN = {
    zwiebeln: 1.2, kartoffeln: 2, moehren: 1, paprika: 1, tomaten: 1, gurke: 3, zucchini: 1.6, brokkoli: 3.3,
    champignons: 2.7, lauch: 3, salat: 4, bananen: 1.1, aepfel: 0.3, zitronen: 0.5, blumenkohl: 15, spitzkohl: 14, suesskartoffeln: 1.6,
    pute: 24, spaetzle: 6, couscous: 12,
    haehnchen: 23, hack: 18, bratwurst: 13, speck: 15, wiener: 13, schinken: 20,
    milch: 3.4, butter: 0.7, sahne: 2.4, schmand: 2.5, quark: 12, joghurt: 4, frischkaese: 6, streukaese: 25,
    gouda: 24, mozzarella: 18, feta: 17, parmesan: 33, eier: 7, gnocchi: 4, schupfnudeln: 5, pizzateig: 28,
    spinat: 2.8, erbsen: 6, tkgemuese: 2.5,
    spaghetti: 12.5, penne: 12.5, mie: 12, reis: 7, linsen: 24, haferflocken: 13, mehl: 10, kichererbsen: 17,
    kidney: 19, mais: 9, dosentomaten: 5, passata: 1.5, kokosmilch: 1.5, apfelmus: 2, brot: 8, wraps: 5,
  };

  // [kcal, Kohlenhydrate g, Fett g] je 100 g/ml, bei Stückware je Stück (Näherungswerte).
  const MACROS = {
    zwiebeln: [40, 9, 0.1], kartoffeln: [77, 17, 0.1], moehren: [41, 10, 0.2], paprika: [31, 6, 0.3], tomaten: [18, 3.9, 0.2],
    gurke: [60, 14, 0.4], zucchini: [17, 3, 0.3], brokkoli: [34, 7, 0.4], champignons: [22, 3, 0.3], lauch: [60, 14, 0.6],
    salat: [56, 12, 0.6], bananen: [89, 23, 0.3], aepfel: [52, 14, 0.2], zitronen: [17, 5, 0.2],
    blumenkohl: [200, 40, 2.4], spitzkohl: [200, 40, 1.6], suesskartoffeln: [86, 20, 0.1], pute: [105, 0, 1.5], spaetzle: [165, 30, 2], couscous: [360, 72, 1.5],
    haehnchen: [110, 0, 2], hack: [250, 0, 20], bratwurst: [290, 1, 26], speck: [300, 1, 27], wiener: [280, 1, 25], schinken: [110, 1, 3],
    milch: [64, 4.8, 3.5], butter: [740, 0.6, 82], sahne: [300, 3, 30], schmand: [240, 3, 24], quark: [110, 3.5, 5], joghurt: [62, 4.5, 3.5],
    frischkaese: [250, 3, 24], streukaese: [350, 1, 27], gouda: [350, 0, 28], mozzarella: [250, 1.5, 19], feta: [230, 1, 18],
    parmesan: [400, 0, 29], eier: [80, 0.5, 5.5], gnocchi: [160, 34, 0.5], schupfnudeln: [170, 36, 1], pizzateig: [1000, 190, 14],
    spinat: [25, 1, 0.4], erbsen: [80, 11, 0.5], tkgemuese: [35, 5, 0.4],
    spaghetti: [355, 71, 1.5], penne: [355, 71, 1.5], mie: [350, 70, 2], reis: [350, 78, 0.6], linsen: [340, 50, 1.5],
    haferflocken: [370, 59, 7], mehl: [345, 72, 1], kichererbsen: [290, 40, 6], kidney: [265, 38, 1.5], mais: [230, 40, 4],
    dosentomaten: [90, 14, 0.8], passata: [30, 5, 0.2], kokosmilch: [170, 3, 17], apfelmus: [500, 115, 1], brot: [220, 40, 1.5], wraps: [180, 30, 4],
  };

  /** Nährwerte je Portion: { kcal, protein, carbs, fat }. Bratfett aus dem Vorrat wird pauschal mitgezählt. */
  function recipeMacros(r) {
    let kcal = 0;
    let carbs = 0;
    let fat = 0;
    for (const [pid, q] of r.ing) {
      const m = MACROS[pid] || [0, 0, 0];
      const k = productById[pid].unit === 'Stk' ? q : q / 100;
      kcal += m[0] * k; carbs += m[1] * k; fat += m[2] * k;
    }
    if (r.pantry.some((s) => s === 'Öl' || s === 'Olivenöl')) { kcal += 180; fat += 20; } // 1 EL je Portion
    return { kcal: Math.round(kcal / 20) * 10, protein: recipeProtein(r), carbs: Math.round(carbs / 2), fat: Math.round(fat / 2) };
  }

  const ALLERGENS = {
    gluten: { name: 'Gluten', ids: ['spaghetti', 'penne', 'mie', 'mehl', 'gnocchi', 'schupfnudeln', 'pizzateig', 'brot', 'wraps', 'haferflocken', 'spaetzle', 'couscous'], pantry: ['Sojasauce'] },
    milch: { name: 'Milch / Laktose', ids: ['milch', 'butter', 'sahne', 'schmand', 'quark', 'joghurt', 'frischkaese', 'streukaese', 'gouda', 'mozzarella', 'feta', 'parmesan'], pantry: [] },
    ei: { name: 'Ei', ids: ['eier', 'mie', 'schupfnudeln', 'spaetzle'], pantry: [] },
    soja: { name: 'Soja', ids: [], pantry: ['Sojasauce'] },
    senf: { name: 'Senf', ids: [], pantry: ['Senf'] },
    sellerie: { name: 'Sellerie', ids: [], pantry: ['Brühe'] },
    huelsen: { name: 'Hülsenfrüchte', ids: ['linsen', 'kichererbsen', 'kidney', 'erbsen'], pantry: [] },
  };

  // Zutaten, die man einfach nicht mag: Rezepte damit werden nicht vorgeschlagen.
  const DISLIKES = {
    pilze: { name: 'Pilze', ids: ['champignons'], pantry: [] },
    zwiebeln: { name: 'Zwiebeln', ids: ['zwiebeln'], pantry: [] },
    knoblauch: { name: 'Knoblauch', ids: ['knoblauch'], pantry: ['Knoblauch'] },
    paprika: { name: 'Paprika', ids: ['paprika'], pantry: [] },
    tomaten: { name: 'Tomaten', ids: ['tomaten', 'dosentomaten', 'passata'], pantry: ['Tomatenmark'] },
    zucchini: { name: 'Zucchini', ids: ['zucchini'], pantry: [] },
    brokkoli: { name: 'Brokkoli', ids: ['brokkoli'], pantry: [] },
    blumenkohl: { name: 'Blumenkohl', ids: ['blumenkohl'], pantry: [] },
    kohl: { name: 'Kohl', ids: ['spitzkohl'], pantry: [] },
    spinat: { name: 'Spinat', ids: ['spinat'], pantry: [] },
    lauch: { name: 'Lauch', ids: ['lauch'], pantry: [] },
    mais: { name: 'Mais', ids: ['mais'], pantry: [] },
    bohnen: { name: 'Bohnen', ids: ['kidney'], pantry: [] },
    kichererbsen: { name: 'Kichererbsen', ids: ['kichererbsen'], pantry: [] },
    linsen: { name: 'Linsen', ids: ['linsen'], pantry: [] },
    erbsen: { name: 'Erbsen', ids: ['erbsen'], pantry: [] },
    suesskartoffeln: { name: 'Süßkartoffeln', ids: ['suesskartoffeln'], pantry: [] },
    kokos: { name: 'Kokosmilch', ids: ['kokosmilch'], pantry: [] },
    curry: { name: 'Curry', ids: [], pantry: ['Currypulver'] },
    hirtenkaese: { name: 'Hirtenkäse', ids: ['feta'], pantry: [] },
    quark: { name: 'Quark', ids: ['quark'], pantry: [] },
    eier: { name: 'Eiergerichte', ids: ['eier'], pantry: [] },
    hack: { name: 'Hackfleisch', ids: ['hack'], pantry: [] },
    haehnchen: { name: 'Hähnchen', ids: ['haehnchen'], pantry: [] },
    pute: { name: 'Pute', ids: ['pute'], pantry: [] },
    wurst: { name: 'Würstchen', ids: ['wiener', 'bratwurst'], pantry: [] },
    speck: { name: 'Speck', ids: ['speck'], pantry: [] },
    schinken: { name: 'Kochschinken', ids: ['schinken'], pantry: [] },
    bananen: { name: 'Bananen', ids: ['bananen'], pantry: [] },
    haferflocken: { name: 'Haferflocken', ids: ['haferflocken'], pantry: [] },
  };

  // Zuordnung für Wünsche, die sich nicht aus den Zutaten berechnen lassen.
  const TAGS = {
    family: ['bolognese', 'penne-mozzarella', 'pfannkuchen', 'nudelauflauf', 'pizza', 'kartoffelpuffer', 'kaesespaetzle', 'schinkennudeln',
      'frikadellen', 'bratwurst-stampf', 'gnocchi-auflauf', 'haehnchen-wraps', 'quesadillas', 'tomatensuppe', 'putenschnitzel',
      'haehnchen-nudelsuppe', 'haehnchen-reis', 'bananen-pfannkuchen', 'kokos-milchreis', 'haferbrei', 'ruehrei-brot'],
    soul: ['kaesespaetzle', 'bratkartoffeln', 'frikadellen', 'bratwurst-stampf', 'kartoffelsuppe', 'linsensuppe', 'kraut-hack-pfanne',
      'krautnudeln', 'kaese-lauch-suppe', 'flammkuchen', 'bauernfruehstueck', 'carbonara', 'nudelauflauf', 'chili-con-carne',
      'gefuellte-paprika', 'putengeschnetzeltes', 'bolognese', 'kartoffel-brokkoli-auflauf', 'champignon-rahm', 'strammer-max'],
    prep: ['chili-con-carne', 'chili-sin-carne', 'linsen-dal', 'haehnchen-curry', 'kichererbsen-curry', 'blumenkohl-curry', 'kartoffelsuppe',
      'moehrensuppe', 'linsensuppe', 'tomatensuppe', 'kaese-lauch-suppe', 'suesskartoffel-eintopf', 'bolognese', 'reisfleisch',
      'gefuellte-paprika', 'haehnchen-nudelsuppe', 'kraut-hack-pfanne', 'overnight-oats'],
  };
  const LOW_FAT = { m: 22, f: 14 };
  const CHEAP = { m: 1.5, f: 0.7 };
  const VEG_GRAMS = 200; // Gemüse je Portion ab dem ein Gericht als gemüsereich gilt

  /** Gemüse in Gramm je Portion (Stückware grob mit 300 g gerechnet, Kartoffeln zählen nicht). */
  function recipeVeg(r) {
    let g = 0;
    for (const [pid, q] of r.ing) {
      const p = productById[pid];
      const isVeg = (p.cat === 'gem' && !['kartoffeln', 'bananen', 'aepfel', 'zitronen', 'suesskartoffeln'].includes(pid)) || ['spinat', 'erbsen', 'tkgemuese'].includes(pid);
      if (isVeg) g += p.unit === 'Stk' ? q * 300 : q;
    }
    return Math.round(g / 2);
  }
  const PORK = ['speck', 'schinken', 'wiener', 'bratwurst', 'hack'];

  // Geräte: was ein Rezept zwingend braucht. Ohne Eintrag genügt ein Herd.
  const DEVICES = {
    herd: 'Herd',
    ofen: 'Backofen',
    airfryer: 'Heißluftfritteuse',
    mixer: 'Pürierstab / Mixer',
  };
  const NEEDS = {
    'gnocchi-auflauf': ['ofen'],
    'ofengemuese-feta': ['ofen|airfryer'],
    'kartoffel-brokkoli-auflauf': ['herd', 'ofen'],
    nudelauflauf: ['herd', 'ofen'],
    'ofen-haehnchen': ['ofen|airfryer'],
    'ofen-haehnchen-gemuese': ['ofen|airfryer'],
    'blumenkohl-ueberbacken': ['herd', 'ofen'],
    'suesskartoffel-ofen': ['ofen|airfryer'],
    flammkuchen: ['ofen'],
    'gefuellte-paprika': ['herd', 'ofen'],
    'quarkbrot-tomate': [],
    pizza: ['ofen'],
    moehrensuppe: ['herd', 'mixer'],
    'griechischer-salat': [],
    'joghurt-apfel': [],
    kaesebrot: [],
    'quark-banane': [],
    'schinken-kaese-brot': [],
    'overnight-oats': [],
  };

  function recipeNeeds(r) {
    return NEEDS[r.id] || ['herd'];
  }

  function recipeProtein(r) {
    let g = 0;
    for (const [pid, q] of r.ing) {
      const p = productById[pid];
      g += (PROTEIN[pid] || 0) * (p.unit === 'Stk' ? q : q / 100);
    }
    return Math.round(g / 2); // je Portion
  }

  function recipeAllergens(r) {
    const out = [];
    for (const [key, a] of Object.entries(ALLERGENS)) {
      if (r.ing.some(([pid]) => a.ids.includes(pid)) || r.pantry.some((s) => a.pantry.includes(s))) out.push(key);
    }
    return out;
  }

  /** Harte Ausschlüsse: Allergien, Ernährungsweise, fehlende Geräte. */
  function recipeAllowed(r, prefs) {
    const p = prefs || {};
    if (p.veg && !r.veg) return false;
    if (p.noPork && r.ing.some(([pid]) => PORK.includes(pid))) return false;
    const al = p.allergies || [];
    if (al.length && recipeAllergens(r).some((a) => al.includes(a))) return false;
    for (const key of p.dislikes || []) {
      const d = DISLIKES[key];
      if (d && (r.ing.some(([pid]) => d.ids.includes(pid)) || r.pantry.some((s) => d.pantry.includes(s)))) return false;
    }
    const dev = p.devices || Object.keys(DEVICES);
    for (const need of recipeNeeds(r)) {
      if (!need.split('|').some((d) => dev.includes(d))) return false;
    }
    return true;
  }

  // ---------- Haltbarkeit ----------

  // Typische Haltbarkeit in Tagen ab Einkauf bei richtiger Lagerung. Ohne Eintrag: lange haltbar (trocken, Dose, Tiefkühl).
  const SHELF = {
    hack: 1, haehnchen: 2, pute: 2, bratwurst: 3, blumenkohl: 6, spitzkohl: 10, spaetzle: 14, champignons: 4, brokkoli: 4, brot: 4, salat: 5, schinken: 5,
    tomaten: 6, gurke: 6, zucchini: 6, bananen: 6, paprika: 7, lauch: 7, quark: 8,
    milch: 10, sahne: 10, schmand: 10, joghurt: 10, frischkaese: 10, mozzarella: 10, wiener: 10, pizzateig: 10,
    speck: 14, gnocchi: 14, schupfnudeln: 14, wraps: 14, moehren: 14, zitronen: 14,
  };
  const FREEZABLE = ['hack', 'haehnchen', 'pute', 'bratwurst', 'brot'];

  /** Empfindlichste Zutat eines Rezepts: { days, pid }. */
  function recipeShelf(r) {
    let best = { days: 180, pid: null };
    for (const [pid] of r.ing) {
      const d = SHELF[pid];
      if (d && d < best.days) best = { days: d, pid };
    }
    return best;
  }

  /**
   * Hinweis, wenn ein Gericht später gekocht wird, als seine empfindlichste Zutat typischerweise hält.
   * day: Tage nach dem Einkauf (0 = Einkaufstag). Rückgabe null oder { pid, days, freeze }.
   */
  function shelfHint(rid, day) {
    const r = recipeById[rid];
    if (!r) return null;
    const s = recipeShelf(r);
    if (!s.pid || s.days >= day) return null;
    return { pid: s.pid, days: s.days, freeze: FREEZABLE.includes(s.pid) };
  }

  /** Ordnet die gewählten Gerichte so auf die Tage, dass Empfindliches zuerst gekocht wird. */
  function orderByShelf(plan) {
    for (const type of ['m', 'f']) {
      const places = [];
      plan.forEach((day, d) => day.forEach((rid, s) => {
        if (recipeById[rid] && recipeById[rid].type === type) places.push([d, s]);
      }));
      const ids = places.map(([d, s]) => plan[d][s]);
      const sorted = ids
        .map((id, i) => ({ id, i, days: recipeShelf(recipeById[id]).days }))
        .sort((a, b) => a.days - b.days || a.i - b.i);
      places.forEach(([d, s], i) => (plan[d][s] = sorted[i].id));
    }
    return plan;
  }

  // ---------- Abwechslung ----------
  // Regeln für Hauptgerichte. perDay: höchstens so oft am selben Tag; gap: 2 = höchstens an jedem zweiten Tag;
  // week: höchstens so oft in der Woche.
  const PASTA = ['penne', 'spaghetti', 'mie', 'spaetzle'];
  const has = (r, ids) => r.ing.some(([pid]) => ids.includes(pid));
  const VARIETY = [
    { key: 'chicken', name: 'Hähnchen', gap: 2, perDay: 1, week: 2, test: (r) => has(r, ['haehnchen']) },
    { key: 'poultry', name: 'Geflügel', gap: 2, perDay: 1, week: 3, test: (r) => has(r, ['haehnchen', 'pute']) },
    { key: 'hack', name: 'Hackfleisch', gap: 2, perDay: 1, week: 2, test: (r) => has(r, ['hack']) },
    { key: 'meat', name: 'Fleisch', perDay: 1, test: (r) => !r.veg },
    { key: 'starch', name: 'Nudeln oder Reis', perDay: 1, test: (r) => has(r, PASTA.concat('reis')) },
    { key: 'potato', name: 'Kartoffeln', perDay: 1, test: (r) => has(r, ['kartoffeln', 'suesskartoffeln', 'gnocchi', 'schupfnudeln']) },
    { key: 'soup', name: 'Suppe oder Eintopf', perDay: 1, week: 2, test: (r) => /suppe|eintopf/i.test(r.name) },
    { key: 'wurst', name: 'Wurst, Speck oder Schinken', perDay: 1, week: 3, test: (r) => has(r, ['wiener', 'bratwurst', 'speck', 'schinken']) },
    { key: 'curry', name: 'Curry', perDay: 1, week: 2, test: (r) => r.pantry.includes('Currypulver') },
    { key: 'eggs', name: 'Eiergericht', perDay: 1, week: 3, test: (r) => r.ing.some(([pid, q]) => pid === 'eier' && q >= 3) },
  ];
  const kindCache = {};
  const kinds = (rid) => {
    const r = recipeById[rid];
    if (!r || r.type !== 'm') return [];
    if (!kindCache[rid] || kindCache[rid].r !== r) kindCache[rid] = { r, k: VARIETY.filter((v) => v.test(r)).map((v) => v.key) };
    return kindCache[rid].k;
  };

  /** Verstöße gegen die Abwechslungsregeln: [{ day, rule, name }]. */
  function varietyIssues(plan) {
    const out = [];
    const perDay = (plan || []).map((day) => day.map(kinds));
    for (const v of VARIETY) {
      const counts = perDay.map((day) => day.filter((k) => k.includes(v.key)).length);
      let total = 0;
      counts.forEach((n, d) => {
        for (let i = v.perDay || 9; i < n; i++) out.push({ day: d, rule: v.key, name: v.name });
        if (v.gap && n && d > 0 && counts[d - 1]) out.push({ day: d, rule: v.key, name: v.name });
        for (let i = 0; i < n; i++) if (v.week && ++total > v.week) out.push({ day: d, rule: v.key, name: v.name });
      });
    }
    return out;
  }

  /** Verteilt die Gerichte so auf die Tage, dass die Regeln passen und Empfindliches früh drankommt. */
  function arrange(plan, rng) {
    orderByShelf(plan);
    const places = [];
    plan.forEach((day, d) => day.forEach((rid, s) => { if (recipeById[rid]) places.push([d, s]); }));
    const slots = places.filter(([d, s]) => recipeById[plan[d][s]].type === 'm');
    const mains = slots.map(([d, s]) => plan[d][s]);
    const late = () => places.reduce((sum, [d, s]) => sum + Math.max(0, d + 1 - recipeShelf(recipeById[plan[d][s]]).days), 0);
    const score = () => varietyIssues(plan).length * 1000 + late();

    let best = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      // Aufbau: Platz für Platz das haltbarkeitsmäßig nächste Gericht, das keine Regel verletzt.
      const rest = attempt === 0 ? mains.slice() : shuffle(mains.slice(), rng);
      slots.forEach(([d, s]) => (plan[d][s] = null));
      slots.forEach(([d, s]) => {
        let k = 0;
        for (let i = 0; i < rest.length; i++) {
          plan[d][s] = rest[i];
          if (!varietyIssues(plan).length) { k = i; break; }
        }
        plan[d][s] = rest.splice(k, 1)[0];
      });
      // Nachbessern: Tausch zweier Hauptgerichte, solange es besser wird.
      let cur = score();
      for (let guard = 0; guard < 60 && cur > 0; guard++) {
        let sw = null;
        for (let i = 0; i < slots.length; i++) {
          for (let j = i + 1; j < slots.length; j++) {
            const [p, q] = [slots[i], slots[j]];
            const [x, y] = [plan[p[0]][p[1]], plan[q[0]][q[1]]];
            if (x === y) continue;
            plan[p[0]][p[1]] = y; plan[q[0]][q[1]] = x;
            const sc = score();
            if (sc < cur && (!sw || sc < sw.sc)) sw = { p, q, sc };
            plan[p[0]][p[1]] = x; plan[q[0]][q[1]] = y;
          }
        }
        if (!sw) break;
        const { p, q } = sw;
        [plan[p[0]][p[1]], plan[q[0]][q[1]]] = [plan[q[0]][q[1]], plan[p[0]][p[1]]];
        cur = sw.sc;
      }
      if (!best || cur < best.cur) best = { cur, ids: slots.map(([d, s]) => plan[d][s]) };
      if (cur < 1000) break;
    }
    slots.forEach(([d, s], i) => (plan[d][s] = best.ids[i]));
    return plan;
  }

  const WISH_KEYS = ['highProtein', 'quick', 'lowCarb', 'lowCal', 'lowFat', 'cheap', 'veggie', 'plant', 'meat', 'family', 'soul', 'prep'];
  const HIGH_PROTEIN = { m: 30, f: 20 };
  const LOW_CARB = { m: 45, f: 30 };
  const LOW_CAL = { m: 550, f: 400 };

  /** Weiche Wünsche: je höher, desto besser passt das Rezept. */
  function wishScore(r, prefs) {
    const p = prefs || {};
    let s = 0;
    if (p.highProtein) s += Math.min(recipeProtein(r) / HIGH_PROTEIN[r.type], 1.5);
    if (p.quick) s += r.min <= 20 ? 1 : r.min <= 30 ? 0.4 : 0;
    if (p.lowCarb || p.lowCal) {
      const m = recipeMacros(r);
      if (p.lowCarb) s += m.carbs <= LOW_CARB[r.type] ? 1 : m.carbs <= LOW_CARB[r.type] * 1.4 ? 0.4 : 0;
      if (p.lowCal) s += m.kcal <= LOW_CAL[r.type] ? 1 : m.kcal <= LOW_CAL[r.type] * 1.2 ? 0.4 : 0;
    }
    if (p.lowFat) {
      const fat = recipeMacros(r).fat;
      s += fat <= LOW_FAT[r.type] ? 1 : fat <= LOW_FAT[r.type] * 1.4 ? 0.4 : 0;
    }
    if (p.cheap) {
      const c = recipeCost(r.id, {});
      s += c <= CHEAP[r.type] ? 1 : c <= CHEAP[r.type] * 1.3 ? 0.4 : 0;
    }
    if (p.veggie) s += Math.min(recipeVeg(r) / VEG_GRAMS, 1.2);
    if (p.plant) s += r.veg ? 1 : 0;
    if (p.meat) s += r.veg ? 0 : 1;
    for (const tag of ['family', 'soul', 'prep']) if (p[tag] && TAGS[tag].includes(r.id)) s += 1;
    if ((p.favs || []).includes(r.id)) s += 0.6;
    return s;
  }

  // ---------- Preise ----------

  function round2(x) {
    return Math.round(x * 100) / 100;
  }

  function isOfferValid(o, today) {
    return !o.until || o.until.slice(0, 10) >= today;
  }

  /**
   * Preise je Laden für ein Produkt: Richtpreis, eigene Korrektur, gültiges Angebot.
   * ctx: { overrides: {pid: [a,p,r]}, offers: [{pid, store, price, title, until}], today: 'YYYY-MM-DD' }
   */
  function pricesFor(pid, ctx) {
    const c = ctx || {};
    const base = productById[pid].p;
    const ov = (c.overrides && c.overrides[pid]) || [];
    const out = STORES.map((s, i) => ({
      price: typeof ov[i] === 'number' ? ov[i] : base[i],
      offer: null,
      edited: typeof ov[i] === 'number',
    }));
    const today = c.today || new Date().toISOString().slice(0, 10);
    for (const o of c.offers || []) {
      if (o.pid !== pid || !isOfferValid(o, today)) continue;
      const i = STORES.findIndex((s) => s.id === o.store);
      if (i < 0 || !(o.price > 0)) continue;
      if (o.price < out[i].price) out[i] = { price: o.price, offer: o, edited: false };
    }
    return out;
  }

  // ---------- Bedarf und Einkaufsliste ----------

  /** plan: Array aus 7 Tagen, je Tag ein Array aus Rezept-IDs (oder null). */
  function planNeeds(plan, persons) {
    const f = (persons || 2) / 2;
    const need = {};
    for (const day of plan || []) {
      for (const rid of day || []) {
        const r = recipeById[rid];
        if (!r) continue;
        for (const [pid, q] of r.ing) need[pid] = (need[pid] || 0) + q * f;
      }
    }
    return need;
  }

  /**
   * Einkaufsliste: benötigte Packungen je Produkt.
   * list: { adj: {pid: ±Packungen}, off: {pid: true} }
   */
  function buildList(plan, persons, list, ctx) {
    const l = list || {};
    const adj = l.adj || {};
    const off = l.off || {};
    const need = planNeeds(plan, persons);
    const ids = new Set([...Object.keys(need), ...Object.keys(adj)]);
    const items = [];
    for (const pid of ids) {
      const p = productById[pid];
      if (!p) continue;
      const n = need[pid] || 0;
      const basePacks = n > 0 ? Math.ceil(n / p.pack - 1e-9) : 0;
      const packs = Math.max(0, basePacks + (adj[pid] || 0));
      if (packs === 0 && n === 0) continue;
      items.push({
        pid, name: p.name, cat: p.cat, label: p.label, unit: p.unit,
        need: n, basePacks, packs, off: !!off[pid] || packs === 0,
        prices: pricesFor(pid, ctx),
      });
    }
    const order = PRODUCTS.map((p) => p.id);
    items.sort((a, b) => order.indexOf(a.pid) - order.indexOf(b.pid));
    return items;
  }

  // ---------- Ladenvergleich ----------

  function subsets(n) {
    const out = [];
    for (let m = 1; m < 1 << n; m++) {
      const s = [];
      for (let i = 0; i < n; i++) if (m & (1 << i)) s.push(i);
      out.push(s);
    }
    return out;
  }

  /** Günstigste Aufteilung der Liste, wenn nur die Läden in `stores` besucht werden. */
  function assign(items, stores) {
    const perStore = STORES.map(() => ({ total: 0, items: [] }));
    let total = 0;
    for (const it of items) {
      if (it.off) continue;
      let best = stores[0];
      for (const s of stores) if (it.prices[s].price < it.prices[best].price - 1e-9) best = s;
      const cost = it.prices[best].price * it.packs;
      perStore[best].total += cost;
      perStore[best].items.push(it);
      total += cost;
    }
    perStore.forEach((s) => (s.total = round2(s.total)));
    return { stores, total: round2(total), perStore };
  }

  /**
   * Vergleicht alle Ladenkombinationen.
   * Rückgabe: single (je Laden alles dort), best[k] (beste Kombination mit höchstens k Läden).
   * Bei gleichem Preis gewinnt die Kombination mit weniger Läden.
   */
  function compareStores(items) {
    const all = subsets(STORES.length).map((s) => assign(items, s));
    const single = all.filter((a) => a.stores.length === 1);
    const best = {};
    for (let k = 1; k <= STORES.length; k++) {
      best[k] = all
        .filter((a) => a.stores.length <= k)
        .sort((a, b) => a.total - b.total || a.stores.length - b.stores.length)[0];
      // Läden, in denen am Ende nichts gekauft wird, nicht aufführen.
      const used = best[k].stores.filter((s) => best[k].perStore[s].items.length > 0);
      if (used.length && used.length < best[k].stores.length) best[k] = assign(items, used);
    }
    return { single, best };
  }

  function planCost(plan, persons, ctx, maxStores) {
    return compareStores(buildList(plan, persons, null, ctx)).best[maxStores || STORES.length].total;
  }

  /** Anteiliger Preis eines Rezepts je Portion (günstigster Laden, ohne Packungsreste). */
  function recipeCost(rid, ctx) {
    const r = recipeById[rid];
    let sum = 0;
    for (const [pid, q] of r.ing) {
      const min = Math.min(...pricesFor(pid, ctx).map((x) => x.price));
      sum += (min * q) / productById[pid].pack;
    }
    return round2(sum / 2);
  }

  // ---------- Wochenplan ----------

  const SLOTS = { 0: [], 1: ['Abendessen'], 2: ['Mittagessen', 'Abendessen'], 3: ['Frühstück', 'Mittagessen', 'Abendessen'] };

  function slotTypes(perDay) {
    return perDay >= 3 ? ['f', 'm', 'm'] : perDay === 2 ? ['m', 'm'] : perDay === 1 ? ['m'] : [];
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Zulässige Rezepte eines Typs, die passendsten zuerst (bei gleichem Wert zufällig). */
  function pool(type, prefs, rng) {
    const ok = shuffle(RECIPES.filter((r) => r.type === type && recipeAllowed(r, prefs)), rng || Math.random);
    return ok
      .map((r, i) => ({ r, i, s: wishScore(r, prefs) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.r.id);
  }

  /**
   * Erstellt einen Wochenplan (7 Tage) und drückt ihn – falls nötig – unter das Budget,
   * indem schrittweise der Tausch mit der größten Ersparnis gemacht wird.
   * opts: { budget, perDay, persons, prefs, ctx, rng, maxStores } – perDay: Zahl oder Array mit 7 Zahlen (je Tag 0–3)
   * Rückgabe: { plan, cost, withinBudget, short } – short: zu wenige passende Rezepte.
   */
  function generatePlan(opts) {
    const rng = opts.rng || Math.random;
    const dayTypes = Array.from({ length: 7 }, (_, d) => slotTypes(Array.isArray(opts.perDay) ? opts.perDay[d] : opts.perDay));
    const prefs = opts.prefs || {};
    const pools = { m: pool('m', prefs, rng), f: pool('f', prefs, rng) };
    const short = dayTypes.flat().some((t) => pools[t].length === 0);

    // Hauptgerichte möglichst ohne Wiederholung; Frühstück wechselt zwischen wenigen Sorten.
    // Bei Wünschen kommen nur die passendsten Rezepte in die Auswahl.
    // Damit „Neu mischen“ wirklich Neues bringt: etwas mehr als nötig in die Auswahl, daraus zufällig ziehen,
    // und Gerichte aus dem bisherigen Plan (opts.avoid) erst nehmen, wenn nichts anderes mehr da ist.
    const wishes = WISH_KEYS.some((k) => prefs[k]);
    const avoid = opts.avoid || [];
    const fresh = (ids) => ids.filter((id) => !avoid.includes(id)).concat(ids.filter((id) => avoid.includes(id)));
    const mainCount = dayTypes.flat().filter((t) => t === 'm').length;
    const mainPick = fresh(wishes ? shuffle(pools.m.slice(0, Math.max(mainCount + 6, 12)), rng) : pools.m);
    const breakfastPick = fresh(wishes ? pools.f.slice(0, 5) : pools.f).slice(0, 3);
    // Obergrenzen für die Woche, damit sich die Abwechslungsregeln überhaupt einhalten lassen.
    const mainDays = dayTypes.map((t) => t.includes('m')).filter(Boolean).length;
    const caps = {};
    const used = {};
    for (const v of VARIETY) {
      caps[v.key] = Math.min(v.week || 99, v.gap ? Math.max(1, Math.floor(mainDays / v.gap)) : mainDays * (v.perDay || 9));
      used[v.key] = 0;
    }
    const allFresh = fresh(pools.m);
    const fits = (rid) => kinds(rid).every((k) => used[k] < caps[k]);
    const take = (rid) => { for (const k of kinds(rid)) used[k]++; return rid; };
    let mi = 0;
    let fi = 0;
    const plan = [];
    for (let d = 0; d < 7; d++) {
      plan.push(dayTypes[d].map((t) => {
        if (t === 'f') return breakfastPick.length ? breakfastPick[fi++ % breakfastPick.length] : null;
        if (!mainPick.length) return null;
        // Erst Gerichte, die noch nicht im Plan sind und in die Obergrenzen passen; sonst aus allen erlaubten.
        // Reihenfolge: passende neue Gerichte, dann auch solche aus dem alten Plan, zuletzt Wiederholungen.
        for (const [list, old, repeat] of [[mainPick, false, false], [allFresh, false, false], [mainPick, true, false], [allFresh, true, true]]) {
          for (let n = 0; n < list.length; n++) {
            const rid = list[(mi + n) % list.length];
            if (fits(rid) && (old || !avoid.includes(rid)) && (repeat || !plan.flat().includes(rid))) { if (list === mainPick) mi += n + 1; return take(rid); }
          }
        }
        return take(mainPick[mi++ % mainPick.length]);
      }));
    }

    const persons = opts.persons || 2;
    let cost = planCost(plan, persons, opts.ctx, opts.maxStores);
    const countOf = (rid) => plan.flat().filter((x) => x === rid).length;
    for (let guard = 0; guard < 60 && cost > opts.budget; guard++) {
      let bestSwap = null;
      for (let d = 0; d < 7; d++) {
        const types = dayTypes[d];
        for (let s = 0; s < types.length; s++) {
          const cur = plan[d][s];
          for (const cand of pools[types[s]]) {
            if (cand === cur) continue;
            // Hauptgerichte höchstens zweimal pro Woche, Frühstück beliebig oft.
            if (types[s] === 'm' && countOf(cand) >= 2) continue;
            if (types[s] === 'm') {
              const kc = kinds(cur);
              if (kinds(cand).some((k) => !kc.includes(k) && used[k] >= caps[k])) continue;
            }
            plan[d][s] = cand;
            const c = planCost(plan, persons, opts.ctx, opts.maxStores);
            if (c < cost - 0.005 && (!bestSwap || c < bestSwap.c)) bestSwap = { d, s, cand, c };
          }
          plan[d][s] = cur;
        }
      }
      if (!bestSwap) break;
      for (const [rid, sign] of [[plan[bestSwap.d][bestSwap.s], -1], [bestSwap.cand, 1]]) {
        for (const k of kinds(rid)) used[k] += sign;
      }
      plan[bestSwap.d][bestSwap.s] = bestSwap.cand;
      cost = bestSwap.c;
    }
    arrange(plan, rng);
    return { plan, cost, withinBudget: cost <= opts.budget + 1e-9, short };
  }

  // ---------- Kleine Zutaten (Vorrat) ----------

  // Name im Rezept -> [Produkt-ID, übliche Menge für 2 Portionen]
  const PANTRY = {
    'Öl': ['oel', '2 EL'], 'Olivenöl': ['olivenoel', '2 EL'], 'Salz': ['salz', 'nach Geschmack'], 'Pfeffer': ['pfeffer', 'nach Geschmack'],
    'Brühe': ['bruehe', 'siehe Zubereitung'], 'Tomatenmark': ['tomatenmark', '1 EL'], 'Sojasauce': ['sojasauce', '2 EL'],
    'Zucker': ['zucker', '1 Prise'], 'Currypulver': ['currypulver', '2 TL'], 'Paprikapulver': ['paprikapulver', '1 TL'],
    'Kräuter': ['kraeuter', '1 TL'], 'Knoblauch': ['knoblauch', '1 Zehe'], 'Senf': ['senf', '1 TL'], 'Essig': ['essig', '1 EL'],
    'Zimt': ['zimt', '1 Prise'], 'Honig': ['honig', '1 EL'],
  };

  /** Kleine Zutaten eines Rezepts einzeln: [{ name, pid, amount }]. */
  function recipePantry(r) {
    const out = [];
    for (const raw of r.pantry) {
      const names = raw === 'Salz, Pfeffer' ? ['Salz', 'Pfeffer'] : raw === 'Honig oder Zucker' ? ['Honig'] : [raw];
      for (const name of names) {
        const p = PANTRY[name] || [null, 'nach Geschmack'];
        out.push({ name, pid: p[0], amount: raw === 'Honig oder Zucker' ? '1 EL (oder Zucker)' : p[1] });
      }
    }
    return out;
  }

  /** Kleine Zutaten der ganzen Woche: [{ name, pid, count }] – count: in wie vielen Gerichten. */
  function planPantry(plan) {
    const map = {};
    for (const rid of (plan || []).flat()) {
      const r = recipeById[rid];
      if (!r) continue;
      for (const x of recipePantry(r)) {
        map[x.name] = map[x.name] || { name: x.name, pid: x.pid, count: 0 };
        map[x.name].count++;
      }
    }
    return Object.values(map).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));
  }

  // ---------- Eigene Rezepte ----------

  /** Ersetzt die eigenen Rezepte des Nutzers (Mengen wie überall für 2 Portionen). */
  function setCustomRecipes(list) {
    for (let i = RECIPES.length - 1; i >= 0; i--) {
      if (RECIPES[i].custom) {
        delete recipeById[RECIPES[i].id];
        RECIPES.splice(i, 1);
      }
    }
    for (const c of list || []) {
      const ing = (c.ing || []).filter(([pid, q]) => productById[pid] && q > 0);
      if (!c.id || !c.name || !ing.length || recipeById[c.id]) continue;
      const r = {
        id: c.id, name: String(c.name), type: c.type === 'f' ? 'f' : 'm', veg: !!c.veg,
        min: Math.max(1, Math.round(c.min) || 20), ing, pantry: [], steps: c.steps || [], custom: true, img: c.img || '',
      };
      RECIPES.push(r);
      recipeById[r.id] = r;
    }
  }

  const CORE = {
    STORES, PRODUCTS, RECIPES, productById, recipeById,
    ALLERGENS, DISLIKES, TAGS, WISH_KEYS, LOW_FAT, CHEAP, VEG_GRAMS, recipeVeg, DEVICES, SLOTS, HIGH_PROTEIN, LOW_CARB, LOW_CAL, recipeMacros, recipeShelf, shelfHint, orderByShelf,
    recipeNeeds, recipeProtein, recipeAllergens, recipeAllowed, wishScore, pool,
    pricesFor, planNeeds, buildList, assign, compareStores, planCost, recipeCost,
    slotTypes, generatePlan, round2, setCustomRecipes, PANTRY, recipePantry, planPantry, varietyIssues, VARIETY,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CORE;
  else root.LECKER_CORE = CORE;
})(typeof self !== 'undefined' ? self : this);
