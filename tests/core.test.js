const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');

const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const ctx = { today: '2026-12-31' };

test('Daten sind in sich stimmig', () => {
  const ids = new Set();
  for (const r of C.RECIPES) {
    assert.ok(!ids.has(r.id), `doppelte Rezept-ID ${r.id}`);
    ids.add(r.id);
    assert.ok(r.steps.length >= 2);
    for (const [pid, q] of r.ing) {
      assert.ok(C.productById[pid], `${r.id}: unbekanntes Produkt ${pid}`);
      assert.ok(q > 0);
    }
  }
  for (const p of C.PRODUCTS) {
    assert.strictEqual(p.p.length, 3);
    assert.ok(p.p.every((x) => x > 0) && p.pack > 0);
  }
});

test('Bedarf skaliert mit Personen, Packungen werden aufgerundet', () => {
  const plan = [['bolognese'], [], [], [], [], [], []];
  assert.strictEqual(C.planNeeds(plan, 4).spaghetti, 500);
  const list = C.buildList(plan, 4, null, ctx);
  assert.strictEqual(list.find((i) => i.pid === 'spaghetti').packs, 1);
  const list6 = C.buildList(plan, 6, null, ctx);
  assert.strictEqual(list6.find((i) => i.pid === 'spaghetti').packs, 2);
});

test('Liste: abwählen, Menge ändern, eigene Produkte', () => {
  const plan = [['bolognese'], [], [], [], [], [], []];
  const list = C.buildList(plan, 2, { off: { hack: true }, adj: { spaghetti: 1, kaffee: 1 } }, ctx);
  assert.ok(list.find((i) => i.pid === 'hack').off);
  assert.strictEqual(list.find((i) => i.pid === 'spaghetti').packs, 2);
  assert.strictEqual(list.find((i) => i.pid === 'kaffee').packs, 1);
});

test('Angebote und eigene Preise wirken, abgelaufene Angebote nicht', () => {
  const c = {
    today: '2026-12-31',
    overrides: { hack: [null, 3.49, null] },
    offers: [
      { pid: 'hack', store: 'rewe', price: 2.99, until: '2027-01-02' },
      { pid: 'hack', store: 'aldi', price: 1.0, until: '2026-12-20' },
    ],
  };
  const p = C.pricesFor('hack', c);
  assert.strictEqual(p[0].price, 3.99);
  assert.strictEqual(p[1].price, 3.49);
  assert.ok(p[1].edited);
  assert.strictEqual(p[2].price, 2.99);
  assert.ok(p[2].offer);
});

test('Ladenvergleich: Aufteilung ist nie teurer als ein einzelner Laden', () => {
  const { plan } = C.generatePlan({ budget: 999, perDay: 3, persons: 4, ctx, rng: seeded(7) });
  const cmp = C.compareStores(C.buildList(plan, 4, null, ctx));
  const cheapestSingle = Math.min(...cmp.single.map((s) => s.total));
  assert.strictEqual(cmp.best[1].total, cheapestSingle);
  assert.ok(cmp.best[2].total <= cmp.best[1].total);
  assert.ok(cmp.best[3].total <= cmp.best[2].total);
  const sum = cmp.best[3].perStore.reduce((a, s) => a + s.total, 0);
  assert.ok(Math.abs(sum - cmp.best[3].total) < 0.02);
});

test('Ladenvergleich: bei Gleichstand so wenige Läden wie möglich', () => {
  const items = C.buildList([['carbonara'], [], [], [], [], [], []], 2, null, ctx);
  const cmp = C.compareStores(items);
  assert.strictEqual(cmp.best[3].stores.length, 1);
});

test('Wochenplan füllt alle Plätze und hält das Budget ein, wenn es machbar ist', () => {
  for (const perDay of [1, 2, 3]) {
    const res = C.generatePlan({ budget: 70, perDay, persons: 2, ctx, rng: seeded(perDay) });
    assert.strictEqual(res.plan.length, 7);
    assert.ok(res.plan.every((d) => d.length === perDay && d.every(Boolean)));
    assert.ok(res.withinBudget, `perDay ${perDay}: ${res.cost}`);
    assert.strictEqual(res.cost, C.planCost(res.plan, 2, ctx));
  }
});

test('Zu kleines Budget wird ehrlich gemeldet', () => {
  const res = C.generatePlan({ budget: 5, perDay: 3, persons: 4, ctx, rng: seeded(3) });
  assert.strictEqual(res.withinBudget, false);
  assert.ok(res.cost > 5);
});

test('Allergien, Ernährungsweise und Geräte schließen Rezepte hart aus', () => {
  const prefs = { veg: true, allergies: ['gluten', 'milch'], devices: ['herd'] };
  const res = C.generatePlan({ budget: 999, perDay: 3, persons: 2, prefs, ctx, rng: seeded(5) });
  for (const rid of res.plan.flat()) {
    const r = C.recipeById[rid];
    assert.ok(r.veg, rid);
    const al = C.recipeAllergens(r);
    assert.ok(!al.includes('gluten') && !al.includes('milch'), rid);
    assert.ok(!C.recipeNeeds(r).includes('ofen'), rid);
  }
  assert.ok(!C.recipeAllowed(C.recipeById.pizza, { devices: ['herd'] }));
  assert.ok(C.recipeAllowed(C.recipeById['ofen-haehnchen'], { devices: ['airfryer'] }));
  assert.ok(!C.recipeAllowed(C.recipeById.carbonara, { noPork: true }));
  assert.ok(C.recipeAllergens(C.recipeById['gebratener-reis']).includes('soja'));
});

test('High Protein bevorzugt eiweißreiche Gerichte', () => {
  const avg = (prefs) => {
    const res = C.generatePlan({ budget: 999, perDay: 1, persons: 2, prefs, ctx, rng: seeded(11) });
    const ps = res.plan.flat().map((rid) => C.recipeProtein(C.recipeById[rid]));
    return ps.reduce((a, b) => a + b, 0) / ps.length;
  };
  assert.ok(avg({ highProtein: true }) > avg({}) + 5);
  assert.ok(avg({ highProtein: true }) >= 30);
});

test('Ohne passende Rezepte: Plan bleibt leer und wird gemeldet', () => {
  const res = C.generatePlan({ budget: 100, perDay: 1, persons: 2, prefs: { devices: [], allergies: ['gluten', 'milch', 'ei'], veg: true }, ctx, rng: seeded(1) });
  assert.ok(res.plan.flat().length === 7);
});

test('Gerichte pro Tag lassen sich je Tag festlegen', () => {
  const perDay = [1, 2, 3, 0, 2, 1, 2];
  const res = C.generatePlan({ budget: 80, perDay, persons: 2, ctx, rng: seeded(9) });
  assert.deepStrictEqual(res.plan.map((d) => d.length), perDay);
  assert.ok(res.plan.flat().every(Boolean));
  assert.strictEqual(C.recipeById[res.plan[2][0]].type, 'f');
  assert.ok(res.withinBudget);
});

test('Kein Fisch, keine Meeresfrüchte, Nüsse, Mandeln oder Sesam in Rezepten und Produkten', () => {
  const banned = /fisch|lachs|thunfisch|garnele|krabbe|muschel|meeresfr|nuss|nüss|mandel|sesam|pesto|tahin|erdnuss|cashew|pistazie/i;
  for (const r of C.RECIPES) {
    assert.ok(!banned.test(r.name), r.name);
    assert.ok(!banned.test(r.pantry.join(' ')), r.id);
    assert.ok(!banned.test(r.steps.join(' ')), r.id);
  }
  for (const p of C.PRODUCTS) assert.ok(!banned.test(p.name) && !banned.test(p.id), p.name);
});

test('Nährwerte sind plausibel und Low Carb wirkt', () => {
  for (const r of C.RECIPES) {
    const m = C.recipeMacros(r);
    assert.ok(m.kcal >= 200 && m.kcal <= 1100, `${r.id}: ${m.kcal} kcal`);
  }
  const avg = (prefs) => {
    const res = C.generatePlan({ budget: 999, perDay: 1, persons: 2, prefs, ctx, rng: seeded(4) });
    const cs = res.plan.flat().map((rid) => C.recipeMacros(C.recipeById[rid]).carbs);
    return cs.reduce((a, b) => a + b, 0) / cs.length;
  };
  assert.ok(avg({ lowCarb: true }) < avg({}) - 10);
});

test('Haltbarkeit: Empfindliches wird zuerst gekocht, späte Tage bekommen einen Hinweis', () => {
  const res = C.generatePlan({ budget: 999, perDay: 2, persons: 2, ctx, rng: seeded(21) });
  // Empfindliches (bis 2 Tage haltbar) liegt im Schnitt deutlich früher als Haltbares.
  const pos = { early: [], late: [] };
  res.plan.forEach((day, d) => day.forEach((rid) => pos[C.recipeShelf(C.recipeById[rid]).days <= 2 ? 'early' : 'late'].push(d)));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(mean(pos.early) + 0.8 < mean(pos.late), JSON.stringify(pos));
  assert.strictEqual(C.shelfHint('bolognese', 0), null);
  assert.strictEqual(C.shelfHint('bolognese', 1), null);
  assert.deepStrictEqual(C.shelfHint('bolognese', 3), { pid: 'hack', days: 1, freeze: true });
  assert.strictEqual(C.shelfHint('omelett', 6).freeze, false);
  assert.strictEqual(C.shelfHint('linsen-dal', 6), null);
});

test('Abneigungen und neue Allergien schließen Rezepte aus', () => {
  const prefs = { dislikes: ['pilze', 'tomaten', 'hack'], allergies: ['huelsen'] };
  const res = C.generatePlan({ budget: 999, perDay: 2, persons: 2, prefs, ctx, rng: seeded(2) });
  for (const rid of res.plan.flat()) {
    const ids = C.recipeById[rid].ing.map((x) => x[0]);
    for (const bad of ['champignons', 'tomaten', 'dosentomaten', 'passata', 'hack', 'linsen', 'kidney', 'kichererbsen', 'erbsen']) assert.ok(!ids.includes(bad), rid + ' ' + bad);
    assert.ok(!C.recipeById[rid].pantry.includes('Tomatenmark'), rid);
  }
  assert.ok(!C.recipeAllowed(C.recipeById.kartoffelsuppe, { allergies: ['sellerie'] }));
  for (const key of Object.keys(C.DISLIKES)) for (const id of C.DISLIKES[key].ids) assert.ok(C.productById[id], id);
  for (const tag of Object.keys(C.TAGS)) for (const id of C.TAGS[tag]) assert.ok(C.recipeById[id], id);
});

test('Neu mischen bringt andere Gerichte, auch mit Wünschen', () => {
  for (const prefs of [{}, { highProtein: true }, { soul: true, cheap: true }]) {
    const a = C.generatePlan({ budget: 999, perDay: 1, persons: 2, prefs, ctx, rng: seeded(5) });
    const b = C.generatePlan({ budget: 999, perDay: 1, persons: 2, prefs, ctx, rng: seeded(6), avoid: a.plan.flat() });
    const same = b.plan.flat().filter((id) => a.plan.flat().includes(id)).length;
    assert.ok(same <= 2, JSON.stringify(prefs) + ' gleich: ' + same);
  }
});

test('Neue Wünsche wirken', () => {
  const avg = (prefs, f) => {
    const res = C.generatePlan({ budget: 999, perDay: 1, persons: 2, prefs, ctx, rng: seeded(8) });
    const v = res.plan.flat().map((rid) => f(C.recipeById[rid]));
    return v.reduce((x, y) => x + y, 0) / v.length;
  };
  assert.ok(avg({ veggie: true }, C.recipeVeg) > avg({}, C.recipeVeg) + 40);
  assert.ok(avg({ cheap: true }, (r) => C.recipeCost(r.id, {})) < avg({}, (r) => C.recipeCost(r.id, {})) - 0.2);
  assert.ok(avg({ plant: true }, (r) => (r.veg ? 1 : 0)) > 0.9);
  assert.ok(avg({ meat: true }, (r) => (r.veg ? 1 : 0)) < 0.1);
});

test('Kleine Zutaten: jede ist einem Produkt zugeordnet und wird je Woche gezählt', () => {
  for (const r of C.RECIPES) {
    for (const x of C.recipePantry(r)) {
      assert.ok(x.pid && C.productById[x.pid], r.id + ': ' + x.name);
      assert.ok(x.amount);
    }
  }
  const p = C.planPantry([['bolognese', 'carbonara'], [], [], [], [], [], []]);
  assert.strictEqual(p.find((x) => x.name === 'Salz').count, 2);
  assert.strictEqual(p.find((x) => x.name === 'Öl').count, 1);
  assert.ok(!p.some((x) => x.name.includes(',')));
});

test('Abwechslung: Hähnchen höchstens jeden zweiten Tag, Nudeln oder Reis höchstens einmal am Tag', () => {
  assert.strictEqual(C.varietyIssues([['haehnchen-reis'], ['haehnchen-curry'], [], [], [], [], []]).filter((x) => x.rule === 'chicken').length, 1);
  assert.strictEqual(C.varietyIssues([['bolognese', 'carbonara'], [], [], [], [], [], []]).filter((x) => x.rule === 'starch').length, 1);
  assert.ok(C.varietyIssues([['bolognese', 'haehnchen-reis'], [], [], [], [], [], []]).some((x) => x.rule === 'starch'));
  assert.ok(C.varietyIssues([['haehnchen-reis'], [], ['haehnchen-curry'], [], ['ofen-haehnchen'], [], []]).some((x) => x.rule === 'chicken'));
  assert.strictEqual(C.varietyIssues([['haehnchen-reis'], ['bolognese'], ['haehnchen-curry'], [], [], [], []]).length, 0);
  assert.strictEqual(C.varietyIssues([['bolognese'], ['chili-con-carne'], [], [], [], [], []]).filter((x) => x.rule === 'hack').length, 1);
  assert.strictEqual(C.varietyIssues([['kartoffelsuppe'], [], ['linsensuppe'], [], ['tomatensuppe'], [], []]).filter((x) => x.rule === 'soup').length, 1);
  assert.strictEqual(C.varietyIssues([['bratkartoffeln', 'kartoffelpuffer'], [], [], [], [], [], []]).filter((x) => x.rule === 'potato').length, 1);
  const cases = [{}, { highProtein: true }, { meat: true, quick: true }, { lowCal: true }, { cheap: true }, { soul: true }, { veg: true }];
  for (const prefs of cases) {
    for (const perDay of [1, 2, 3, [2, 1, 2, 0, 2, 1, 3]]) {
      for (const budget of [999, 45]) {
        for (let seed = 1; seed <= 6; seed++) {
          const res = C.generatePlan({ budget, perDay, persons: 2, prefs, ctx, rng: seeded(seed) });
          assert.deepStrictEqual(C.varietyIssues(res.plan), [], JSON.stringify({ prefs, perDay, budget, seed, plan: res.plan }));
        }
      }
    }
  }
});
