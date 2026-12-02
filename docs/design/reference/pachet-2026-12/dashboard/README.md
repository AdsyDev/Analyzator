# Analyzator dashboard: pachet pentru implementare

Pachetul conține macheta noului dashboard și tot ce are nevoie dezvoltatorul ca să o implementeze în aplicația existentă (app.analyzator.ro).

## Cum se folosește

1. Deschideți `prototype/index.html` într-un browser. Nu are nevoie de server și nu folosește biblioteci externe, în afară de două fonturi Google.
2. Navigați prin meniul din stânga. Sunt 15 ecrane: cele 14 existente și unul nou, Starea datelor.
3. Apăsați butonul **Note pentru dezvoltator** din bara de sus. Sub fiecare card și fiecare bloc apare o notă galbenă cu sursa datelor, formula de calcul, frecvența de actualizare și observații.
4. Citiți documentele din `spec/` în ordinea numerotării.

## Ce conține

| Cale | Ce este |
|---|---|
| `prototype/index.html` | Macheta, cu toate ecranele |
| `prototype/app.css` | Foaia de stil: tokenuri, structură, componente, animații, tipărire |
| `prototype/app.js` | Motorul de afișare și graficele SVG, fără dependențe |
| `prototype/screens.js` | Definiția fiecărui ecran: texte, blocuri, date ilustrative și notele pentru dezvoltator |
| `spec/01-specificatie-ecrane.md` | Fiecare ecran, bloc cu bloc: componentă, așezare, sursă, calcul, actualizare |
| `spec/02-surse-de-date.md` | Sursele, ce trebuie verificat la fiecare, surse noi, tabele noi, și unde este folosită fiecare sursă |
| `spec/03-texte.csv` | Toate textele din interfață, cu o cheie propusă pentru fiecare |
| `spec/04-functionalitati-noi.md` | Elementele noi, grupate după efort, cu ordinea recomandată |
| `spec/05-mapare-ecrane.md` | Ce se păstrează, ce se redenumește și ce se adaugă față de aplicația actuală |
| `design/design.md` | Ghidul de design: culori, tipografie, așezare, componente, mișcare, accesibilitate |
| `design/tokens.json` și `design/tokens.css` | Tokenurile de design, gata de preluat |
| `screenshots/` | Câte o captură pentru fiecare ecran, cu și fără notele pentru dezvoltator |
| `build_spec.js` | Scriptul care generează documentele 01, 02, 03 și 04 din `screens.js` |

## Ce trebuie știut înainte

- **Datele sunt ilustrative.** Brandul din machetă se numește Brand Demo, iar competitorii sunt Competitor A, B și C. Nicio cifră nu provine de la un client real.
- **Macheta este o referință de aspect și de conținut, nu cod de producție.** Graficele sunt scrise de mână în SVG ca macheta să nu depindă de nimic. În aplicație se pot folosi componentele de grafice existente, cu aceleași culori și aceleași reguli.
- **Structura și rutele aplicației rămân.** Se schimbă aspectul, textele și gruparea meniului, și se adaugă grafice și funcționalități.
- **Specificația a fost scrisă din interfață, fără acces la cod.** Denumirile de câmpuri și de tabele sunt propuneri. Ce este marcat „de confirmat” trebuie verificat pe date reale.
- **Utilizatorii platformei nu văd sursele datelor.** Numele instrumentelor din care colectăm apar doar în notele pentru dezvoltator și în `spec/02-surse-de-date.md`. În interfață apar canale: Căutări Google, Trafic pe site, Mențiuni.
- **Adresarea este la „tu”,** ca în aplicația actuală.
- **Eticheta „Nou”** din machetă marchează ce nu există azi. Nu se implementează ca element de interfață.
- **Butoanele din machetă nu fac nimic,** cu excepția navigării și a comutatorului de note. Filtrele sunt statice.

## Dacă se schimbă macheta

Textele, blocurile și notele sunt toate în `prototype/screens.js`. După orice modificare, rulați:

```
node build_spec.js
```

Documentele din `spec/` se regenerează, deci macheta și specificația rămân sincronizate.

## Ordinea de lucru recomandată

1. Tokenurile de design și structura (bară laterală, bară de sus, grilă), aplicate pe ecranele existente.
2. Textele noi din `03-texte.csv`.
3. Funcționalitățile din grupa A (doar date deja colectate).
4. Ecranul Starea datelor și definițiile lipsă din registrul de metrici.
5. Grupele B și C, în ordinea din `04-functionalitati-noi.md`.
