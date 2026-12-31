#!/usr/bin/env python3
"""Holt die aktuellen Wochenangebote von Aldi, Penny und Rewe für eine Postleitzahl
und schreibt sie als offers.json neben die App.

Quelle ist die Angebotssuche des Prospektportals marktguru.de – dieselbe, die dessen
Webseite im Browser benutzt. Das ist keine offiziell dokumentierte Schnittstelle: Sie kann
sich jederzeit ändern, und der Abruf ist nur für den privaten Gebrauch in kleinem Umfang
gedacht (ein Lauf pro Woche, eine Anfrage pro Produkt mit Pause dazwischen).

Aufruf:  python3 scripts/fetch_offers.py 50667        (oder PLZ über die Umgebungsvariable PLZ)

Angebote werden über den Grundpreis (je kg bzw. Liter) auf die Packungsgröße der App
umgerechnet, damit sie mit den Richtpreisen vergleichbar sind.
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.marktguru.de/'
API = 'https://api.marktguru.de/api/v1/offers/search?'
UA = 'Mozilla/5.0 (LeckerApp, privater Wochenabruf)'

# Produkt-ID -> (Suchbegriff, muss vorkommen, darf nicht vorkommen); geprüft wird Produktname + Beschreibung.
TERMS = {
    'zwiebeln': ('zwiebeln', r'zwiebel', r'lauch|frühling|röst|rot|schalott|suppe|ringe|kuchen|mett|wurst'),
    'kartoffeln': ('speisekartoffeln', r'kartoffel', r'süß|chips|püree|kloß|klöß|puffer|salat|rösti|pommes|gratin|wedges|suppe|brot'),
    'moehren': ('möhren', r'möhren|karotten', r'saft|salat|erbsen|kuchen|baby'),
    'paprika': ('paprika', r'paprika', r'pulver|chips|wurst|gewürz|sauce|soße|lyoner|aufstrich|käse|gefüllt|mark'),
    'tomaten': ('rispentomaten', r'tomaten', r'mark|passiert|gehackt|ketchup|sauce|soße|suppe|dose|getrocknet|saft|mozzarella'),
    'gurke': ('salatgurke', r'gurke', r'gewürz|cornichon|glas|mini|snack|salat mit'),
    'zucchini': ('zucchini', r'zucchini', r'antipasti|gegrillt'),
    'brokkoli': ('brokkoli', r'brokkoli|broccoli', r'tiefk|tk|suppe|creme'),
    'champignons': ('champignons', r'champignon', r'dose|glas|geschnitten 1\.|pizza|suppe|sauce|soße|rahm'),
    'salat': ('eisbergsalat', r'eisberg', r'mix|mischung'),
    'bananen': ('bananen', r'banane', r'chips|saft|nektar|milch|joghurt|quark|brot|baby|brei'),
    'aepfel': ('äpfel', r'äpfel|apfel', r'saft|mus|schorle|kuchen|strudel|essig|mark|ringe|chips|tasche|wein|schnaps|tee|brei|joghurt'),
    'haehnchen': ('hähnchenbrustfilet', r'hähnchen.*brust|hähnchenbrust', r'aufschnitt|scheiben|paniert|mariniert|gebraten|streifen|nuggets|schnitzel|salat|wurst|geräuchert'),
    'hack': ('hackfleisch gemischt', r'hackfleisch', r'rinder|rind\b(?!.*schwein)|bio|burger|patties|hähnchen|pute|vegan|veget|bällchen|zubereitung'),
    'bratwurst': ('bratwurst', r'bratwurst', r'vegan|veget|geflügel|curry|brät|nürnberg|mini|schnecke'),
    'speck': ('speckwürfel', r'speck.*würfel|schinkenwürfel|baconwürfel', r'vegan|veget'),
    'wiener': ('wiener würstchen', r'wiener', r'vegan|veget|geflügel|mini|schnitzel|glas|dose'),
    'schinken': ('kochschinken', r'kochschinken|hinterkochschinken', r'vegan|veget|würfel|pizza|salat'),
    'milch': ('frische vollmilch', r'vollmilch|milch.*3,[58]', r'schokolade|kondens|kaffee|reis|laktosefrei|hafer|mandel|soja|kokos|pulver|shake|drink|eis'),
    'butter': ('butter', r'butter', r'keks|kuchen|croissant|schmalz|milch|toast|brezel|käse|gemüse|erdnuss|kräuter|misch|streichzart|spritz|stollen|gebäck|pflanz|margarine'),
    'sahne': ('schlagsahne', r'schlagsahne|schlagrahm', r'sprüh|pflanz|vegan|steif|soja|hafer'),
    'schmand': ('schmand', r'schmand', r'vegan|kräuter'),
    'quark': ('speisequark', r'speisequark|magerquark', r'frucht|vanille|kräuter|dessert|creme'),
    'joghurt': ('naturjoghurt', r'joghurt', r'frucht|erdbeer|vanille|schoko|griech|skyr|trink|drink|dressing|müsli|gum|eis|bonbon|kirsch|pfirsich|stracciatella|kokos'),
    'frischkaese': ('frischkäse', r'frischkäse', r'ziege|kräuter|vegan|lachs|paprika|körnig|ringe|taler|gefüllt|meerrettich'),
    'streukaese': ('reibekäse', r'gerieben|reibekäse|streukäse', r'parmesan|grana|pecorino|vegan|hartkäse'),
    'gouda': ('gouda scheiben', r'gouda', r'stück|alt|ziege|vegan|würfel|gerieben|snack|mini'),
    'mozzarella': ('mozzarella', r'mozzarella', r'gerieben|mini|büffel|sticks|pizza|light|salat|baguette|tortell|ravioli'),
    'feta': ('hirtenkäse', r'hirtenkäse|feta', r'würfel|öl|creme|vegan|salat|gefüllt|peperoni|oliven'),
    'eier': ('eier bodenhaltung', r'\b10\b.*eier|eier.*\b10\b', r'nudel|likör|waffel|salat|spätzle|schoko'),
    'gnocchi': ('gnocchi', r'gnocchi', r'gefüllt|pfanne|sauce|fertig'),
    'schupfnudeln': ('schupfnudeln', r'schupfnudel', r'pfanne|sauerkraut'),
    'spinat': ('blattspinat', r'blattspinat', r'rahm|frisch|baby|pizza|lasagne|tortell'),
    'erbsen': ('erbsen tiefgekühlt', r'erbsen', r'möhren|dose|glas|suppe|eintopf|kicher|wasabi|schoten'),
    'spaghetti': ('spaghetti', r'spaghetti', r'sauce|soße|bolognese|carbonara|fertig|eis|dinkel|vollkorn|bio|frisch|glutenfrei|linsen'),
    'penne': ('penne', r'penne', r'sauce|soße|fertig|vollkorn|bio|frisch|glutenfrei|linsen|arrabbiata|salat'),
    'reis': ('langkornreis', r'langkorn|parboiled', r'beutel|express|mikrowelle|fertig|wild|pfanne'),
    'linsen': ('rote linsen', r'rote linsen', r'suppe|chips|nudel|penne|fusilli|aufstrich'),
    'haferflocken': ('haferflocken', r'haferflocken', r'keks|müsli|riegel|drink|brot'),
    'mehl': ('weizenmehl', r'weizenmehl|mehl type 405', r'dinkel|roggen|vollkorn|spätzle|pizza'),
    'passata': ('passierte tomaten', r'passiert', r'kräuter|basilikum|knoblauch'),
    'kokosmilch': ('kokosmilch', r'kokosmilch|kokosnussmilch', r'drink|light|pulver|reis|eis'),
    'brot': ('vollkornbrot', r'vollkornbrot|vollkorn.*brot', r'toast|knäcke|chips|brötchen|mischung|backmischung'),
}

STORES = {'aldi': 'aldi', 'penny': 'penny', 'rewe': 'rewe'}  # Präfix des Händlernamens -> Laden der App


def get(url, headers):
    req = urllib.request.Request(url, headers=dict(headers, **{'User-Agent': UA}))
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode('utf-8', 'replace')


def products():
    """Packungsgröße, Einheit und Richtpreise aus data.js lesen."""
    src = open(os.path.join(ROOT, 'data.js'), encoding='utf-8').read()
    out = {}
    for m in re.finditer(r"P\('([\w-]+)', '[^']*', '\w+', ([\d.]+), '(\w+)', '[^']*', \[([\d., ]+)\]\)", src):
        out[m.group(1)] = {'pack': float(m.group(2)), 'unit': m.group(3), 'base': [float(x) for x in m.group(4).split(',')]}
    return out


def main():
    zip_code = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get('PLZ', '')).strip()
    if not re.fullmatch(r'\d{5}', zip_code):
        sys.exit('Bitte eine fünfstellige Postleitzahl angeben: python3 scripts/fetch_offers.py 50667')
    verbose = os.environ.get('VERBOSE') == '1'

    page = get(SITE, {})
    cfg = json.loads(re.search(r'<script\s+type="application/json">(.*?)</script>', page, re.S).group(1))['config']
    headers = {'x-apikey': cfg['apiKey'], 'x-clientkey': cfg['clientKey']}

    prods = products()
    today = datetime.date.today().isoformat()
    offers = []
    for pid, (query, must, nots) in TERMS.items():
        p = prods.get(pid)
        if not p:
            continue
        q = urllib.parse.urlencode({'as': 'web', 'limit': 40, 'offset': 0, 'q': query, 'zipCode': zip_code})
        try:
            res = json.loads(get(API + q, headers)).get('results', [])
        except Exception as e:  # ein Produkt ohne Antwort soll den Lauf nicht abbrechen
            print(f'{pid}: Abruf fehlgeschlagen ({e})', file=sys.stderr)
            continue
        best = {}
        for o in res:
            name = ((o.get('product') or {}).get('name') or '')
            text = (name + ' ' + (o.get('description') or '')).lower()
            if not re.search(must, text) or re.search(nots, text) or o.get('requiresLoyalityMembership'):
                continue
            until = max((v.get('to') or '' for v in o.get('validityDates') or []), default='')[:10]
            if until and until < today:
                continue
            unit = ((o.get('unit') or {}).get('shortName') or '').lower()
            ref = o.get('referencePrice') or 0
            if p['unit'] in ('g', 'ml') and unit in ('kg', 'l') and ref > 0:
                price = round(ref * p['pack'] / 1000, 2)
            elif p['unit'] == 'Stk' and (o.get('price') or 0) > 0:
                price = round(o['price'], 2)
            else:
                continue
            for adv in o.get('advertisers') or []:
                key = (adv.get('uniqueName') or adv.get('name') or '').lower()
                store = next((s for pre, s in STORES.items() if key.startswith(pre)), None)
                if not store:
                    continue
                base = p['base'][['aldi', 'penny', 'rewe'].index(store)]
                # Unplausibles aussortieren: weit unter dem Richtpreis heißt meist anderes Produkt
                if price < base * 0.4 or price >= base:
                    if verbose:
                        print(f'  verworfen {pid} {store} {price} (Richtpreis {base}): {name} – {o.get("description")}')
                    continue
                if store not in best or price < best[store]['price']:
                    best[store] = {'pid': pid, 'store': store, 'price': price, 'title': (name + ' – ' + (o.get('description') or '')).strip(' –')[:120], 'until': until}
        for b in best.values():
            offers.append(b)
            print(f"{pid:14} {b['store']:6} {b['price']:6.2f}  bis {b['until']}  {b['title']}")
        time.sleep(0.5)

    out = {'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'zip': zip_code, 'offers': offers}
    with open(os.path.join(ROOT, 'offers.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f'{len(offers)} Angebote für PLZ {zip_code} gespeichert.')


if __name__ == '__main__':
    main()
