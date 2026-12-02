# Ghid de design

Dashboardul folosește aceeași cheie vizuală ca site-ul de prezentare și ca prezentarea Disease Intelligence: hârtie caldă, verde foarte închis, un singur accent cărămiziu, titluri cu serif. Valorile exacte sunt în `tokens.json` și în `tokens.css`. Implementarea de referință este `prototype/app.css`.

## Culori

| Rol | Token | Valoare | Folosire |
|---|---|---|---|
| Fundal | `--paper` | #F6F2EA | Fundalul paginii |
| Fundal secundar | `--paper-2` | #ECE5D8 | Șinele graficelor, zone marcate „fără colectare” |
| Suprafață | `--surface` | #FBF8F2 | Carduri și blocuri |
| Text | `--ink` | #1D2B2A | Text principal, butoane pline |
| Text secundar | `--ink-soft` | #4A5553 | Descrieri |
| Text discret | `--ink-mute` | #6B7572 | Etichete tehnice, axe |
| Verde | `--green` | #1F3A36 | Bara laterală, blocul „Ce s-a schimbat” |
| Accent | `--accent` | #A63F18 | Brandul în grafice, supratitluri, focus |
| Accent deschis | `--accent-light` | #E9B08F | Accent pe fundal verde |
| Linie | `--rule` | #CFC7B8 | Borduri, separatoare |

Culori de stare, separate de accent:

| Stare | Token | Valoare |
|---|---|---|
| În regulă, Complet, pozitiv | `--ok` | #2F6B4F |
| De urmărit, Parțial | `--warn` | #9A6A12 |
| Indisponibil, neutru | `--off` | #6B7572 |
| Problemă, negativ | `--bad` | #A63F18 |

Starea nu se transmite niciodată doar prin culoare: fiecare etichetă are și text (Complet, Parțial 71 %, Indisponibil), iar variațiile au semn.

Serii în grafice, în această ordine: `--c1` #A63F18 (întotdeauna brandul), `--c2` #1F3A36, `--c3` #5B8278, `--c4` #C9B08A, `--c5` #8A938F, `--c6` #C58B2A. Perioada de comparație este gri, cu linie punctată.

## Tipografie

- Titluri și valori mari: EB Garamond, greutate 500.
- Text și cifre din tabele: DM Sans, 400, 500, 600 și 700.
- Cifrele din tabele și carduri folosesc `font-variant-numeric: tabular-nums`.

| Element | Mărime | Familie |
|---|---|---|
| Titlul paginii | 44 px | EB Garamond |
| Valoarea de pe card | 34 px | EB Garamond |
| Titlul blocului | 25 px | EB Garamond |
| Textul introductiv | 17 px | DM Sans |
| Text de bază | 15 px | DM Sans |
| Tabele | 13,5 px | DM Sans |
| Supratitluri și antete de tabel | 11 până la 12 px, majuscule, spațiere 0,1 până la 0,16 em | DM Sans 600 sau 700 |

Aplicația actuală folosește Sora, Onest și JetBrains Mono. Ele se înlocuiesc cu cele două familii de mai sus. Ambele au diacritice românești.

## Așezare

- Bară laterală fixă de 248 px, pe fundal verde. Sub 820 px trece deasupra conținutului.
- Bară de sus lipită, cu selectorul de brand, starea surselor și contul.
- Conținut pe o grilă de 12 coloane, cu spațiu de 20 px. Blocurile ocupă 4, 5, 6, 7, 8 sau 12 coloane. Sub 1100 px toate blocurile trec pe toată lățimea.
- Raza colțurilor: 14 px la blocuri și carduri, 999 px la butoane și etichete.
- Spațiere interioară a blocului: 22 px sus și jos, 24 px lateral.

## Componente

1. **Card de indicator.** Etichetă, etichetă tehnică, buton cu semnul întrebării, valoare, variație, linie de evoluție, etichetă de acoperire, data până la care există date, link. Numele sursei nu se afișează. Stare goală: titlu scurt și explicație, fără valoare.
2. **Bloc.** Titlu, text sub titlu, link opțional în dreapta, conținut, notă opțională dedesubt. Eticheta „Nou” este doar pentru machetă și nu se implementează.
3. **Grafic de evoluție.** Linii, cu prima serie mai groasă și cu suprafață discretă. Golurile de date rup linia. Săptămânile fără colectare apar ca bandă cu textul „Fără colectare”. Adnotările sunt linii verticale punctate, cu etichetă.
4. **Bare orizontale.** Etichetă la stânga, șină, bară, valoare la dreapta. Brandul este în culoarea de accent.
5. **Bare stivuite.** Pentru distribuții în timp.
6. **Inel.** Cu total în centru și legendă cu procente.
7. **Pâlnie.** Bare orizontale descrescătoare, cu procentul față de pasul anterior.
8. **Hartă de intensitate.** Tabel cu celule colorate după valoare. Coloana brandului în accent, restul în verde. „Fără date” pe fundal neutru.
9. **Tabel.** Antet cu majuscule mici și linie groasă, coloane numerice aliniate la dreapta, paginare și export CSV în subsol. Celule speciale: text principal cu text secundar, variație, etichetă, bară, linie de evoluție.
10. **Etichetă.** Contur colorat și text. Variante: în regulă, de urmărit, indisponibil, problemă, plină.
11. **Tablă de acțiuni.** Trei coloane: Deschise, În lucru, Încheiate.
12. **Listă de verificări.** Titlu, explicație, etichetă de stare la dreapta.

## Mișcare

Aceleași animații discrete ca pe site:

- Blocurile și cardurile intră de jos în sus, 16 px, în 0,5 secunde, decalate cu 60 până la 70 ms.
- Liniile graficelor se desenează în 1,4 secunde.
- Barele cresc din stânga sau de jos în 0,8 secunde.
- Punctul din linia ondulată de sub bara de sus urmărește derularea paginii.
- Cardurile se ridică 3 px la trecerea cu mouse-ul.

Toate se opresc când sistemul cere mișcare redusă (`prefers-reduced-motion`). Nimic nu rămâne ascuns în așteptarea unei animații.

## Accesibilitate

- Contrast de cel puțin 4,5 la 1 pentru text. Culoarea de accent este folosită pentru text doar pe fundal deschis.
- Fiecare grafic are `aria-label` și, ca în aplicația actuală, o alternativă în tabel prin butonul „Vezi ca tabel”.
- Focusul de la tastatură este vizibil: contur de 3 px în culoarea de accent.
- Explicația indicatorului este disponibilă și la tastatură, nu doar la trecerea cu mouse-ul.

## Tipărire

Foaia de stil ascunde bara laterală, bara de sus, filtrele și butoanele, și oprește ruperea blocurilor între pagini. Rapoartele PDF se generează din aceeași vedere.

## Tema închisă

Aplicația are comutator de temă. Macheta acoperă tema deschisă. `tokens.json` conține o propunere pentru tema închisă, construită pe verdele din bara laterală. Propunerea nu a fost verificată vizual și trebuie testată pe contrast înainte de folosire.
