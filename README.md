# LeckerApp

Wochenplan mit Rezepten nach Budget – und die Einkaufsliste dort, wo sie bei Aldi, Penny und Rewe am günstigsten ist.
Eine Web-App ohne Server und ohne Konto: Alle Angaben bleiben auf dem eigenen Gerät.

## Was die App macht

1. **Startabfrage:** Personen, Postleitzahl, Allergien, Ernährungsweise, Wünsche (High Protein, schnell), vorhandene Küchengeräte.
2. **Woche:** Budget und Gerichte pro Tag per Schieberegler. Die App schlägt für 7 Tage passende Gerichte vor und bleibt im Budget. Jedes Gericht lässt sich antippen (Zutaten, Zubereitung) und gegen ein anderes tauschen. Eigene Rezepte können angelegt werden; Preis, Eiweiß und Einkaufsmenge rechnet die App.
   Die Woche beginnt am Einkaufstag (voreingestellt Samstag); Gerichte mit empfindlichen Zutaten werden zuerst gekocht, sonst gibt es einen Einfrier-Hinweis. Die Zahl der Gerichte lässt sich für jeden Tag einzeln einstellen (0–3). Zu jedem Gericht gibt es Kalorien, Eiweiß, Kohlenhydrate und Fett sowie Favoriten.
3. **Liste:** Aus dem Plan entsteht die Einkaufsliste in ganzen Packungen. Vorhandenes abhaken, Mengen ändern, weitere Produkte hinzufügen.
4. **Einkauf:** Vergleich „alles in einem Laden“ und die günstigste Aufteilung auf höchstens 1, 2 oder 3 Läden, mit Abhakliste je Laden und „Liste teilen“.

## Woher die Preise kommen

Die Grundpreise in `data.js` sind **geschätzte Richtwerte für Eigenmarken**, keine abgefragten Ladenpreise. Aldi, Penny und Rewe bieten keine öffentliche Preis-Schnittstelle.

- In der App lässt sich jeder Preis je Laden korrigieren („Preis ändern“); die App merkt sich den Wert.
- Liegt neben der App eine Datei `offers.json`, unterbieten gültige Angebote daraus die Richtpreise:

```json
{
  "updated": "2027-01-04T06:00:00Z",
  "zip": "50667",
  "offers": [
    { "pid": "hack", "store": "rewe", "price": 2.99, "title": "Hackfleisch gemischt 500 g", "until": "2027-01-09" }
  ]
}
```

`pid` ist die Produkt-ID aus `data.js`, `store` ist `aldi`, `penny` oder `rewe`, `price` der Preis je Packung.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `data.js` | Läden, Produkte mit Richtpreisen, Rezepte (Mengen für 2 Portionen) |
| `core.js` | Rechenkern: Filter, Wochenplan, Einkaufsliste, Ladenvergleich |
| `app.js`, `styles.css`, `index.html` | Oberfläche |
| `img/` | Fotos der Gerichte (KI-generiert) |
| `sw.js`, `manifest.webmanifest` | Offline-Betrieb und „Zum Home-Bildschirm“ |
| `tests/` | Tests für den Rechenkern |

## Starten und testen

```sh
python3 -m http.server 8000   # dann http://localhost:8000 öffnen
node --test tests/core.test.js
```

Auf dem iPhone: Adresse in Safari öffnen → Teilen → „Zum Home-Bildschirm“.

## Hinweise

Gerichte und Produkte mit Fisch, Meeresfrüchten, Nüssen, Mandeln oder Sesam sind bewusst nicht enthalten.

Allergen-, Nährwert- und Haltbarkeitsangaben sind Näherungen aus den Zutaten. Bei Allergien immer die Zutatenliste auf der Packung prüfen.

## Gemeinsamer Plan mit Live-Abgleich

Mehrere Geräte können denselben Wochenplan und dieselbe Einkaufsliste nutzen. Dafür braucht die App
eine Online-Datenbank (Firebase Realtime Database, kostenloser Tarif genügt):

1. Auf https://console.firebase.google.com ein Projekt anlegen.
2. „Build → Realtime Database → Datenbank erstellen“, Standort Europa.
3. Unter „Regeln“ eintragen und veröffentlichen:

   ```json
   {
     "rules": {
       "h": {
         "$code": {
           ".read": "$code.length >= 20",
           ".write": "$code.length >= 20"
         }
       }
     }
   }
   ```

4. Die Adresse der Datenbank in `config.js` bei `LECKER_SYNC_URL` eintragen.

Ein gemeinsamer Plan liegt unter einem zufälligen Code. Wer die Einladung (den Code) hat, kann den Plan
lesen und ändern; ohne Code lässt sich nichts auflisten. Gespeichert werden Plan, Einkaufsliste,
Abgehaktes und Einstellungen (Personen, Budget, Allergien, Wünsche). Favoriten, Postleitzahl und Fotos
eigener Rezepte bleiben auf dem Gerät. Ohne eingetragene Adresse bleibt der Abgleich aus,
Pläne lassen sich dann als Kopie per Link teilen.
