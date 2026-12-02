# Analyzator: pachet complet pentru dezvoltator

Pachetul acoperă cele două lucruri de construit: **site-ul de prezentare** (analyzator.ro) și **dashboardul** (app.analyzator.ro). Ambele folosesc aceeași cheie vizuală și aceleași reguli de text.

## De unde se începe

1. Deschide `site/prototype/index.html` și `dashboard/prototype/index.html` în browser. Ambele merg fără server.
2. În dashboard, apasă **Note pentru dezvoltator** din bara de sus: sub fiecare card și bloc apare sursa datelor, formula de calcul și frecvența de actualizare.
3. Citește documentele din fiecare folder `spec/`, în ordinea numerotării.

## Conținut

| Folder | Ce este |
|---|---|
| `site/prototype/` | Macheta site-ului, un singur fișier HTML |
| `site/spec/01-specificatie-site.md` | Structura paginii, comportament, cerințe tehnice, ce mai trebuie construit |
| `site/spec/02-texte-site.csv` | Toate textele site-ului, pe secțiuni, cu o cheie pentru fiecare |
| `site/spec/03-de-confirmat-inainte-de-lansare.md` | Presupuneri și decizii deschise, cu responsabil propus |
| `site/screenshots/` | Capturi la 1440 px și la 390 px |
| `dashboard/README.md` | Ghidul pachetului de dashboard |
| `dashboard/prototype/` | Macheta dashboardului, 15 ecrane |
| `dashboard/spec/` | Specificație pe ecrane, surse de date, texte, funcționalități noi, maparea față de aplicația actuală |
| `dashboard/design/` | Ghid de design și tokenuri, valabile și pentru site |
| `dashboard/screenshots/` | Câte două capturi pe ecran, cu și fără note |
| `context/` | Cercetarea de piață pe care se sprijină textele site-ului. Doar pentru context |

## Reguli comune

- **Adresare la „tu”** în toate textele.
- **Sursele datelor nu se afișează utilizatorilor.** Numele instrumentelor din care colectăm apar doar în notele pentru dezvoltator și în `dashboard/spec/02-surse-de-date.md`. În interfață și pe site apar canale: Căutări Google, Trafic pe site, Mențiuni. Rămân vizibile doar platformele măsurate, cum sunt ChatGPT, Gemini sau Instagram.
- **Datele din machete sunt ilustrative.** Niciuna nu provine de la un client real.
- **O valoare lipsă se explică, nu se înlocuiește cu zero.** Regula există deja în aplicație și se păstrează.
- **Fără linie de pauză lungă în texte.**
- **Machetele sunt referințe, nu cod de producție.** Structura, textele, culorile și comportamentul se preiau; implementarea se face în tehnologia existentă.
- **Specificațiile au fost scrise din interfață, fără acces la cod.** Numele de câmpuri și de tabele sunt propuneri, iar tot ce este marcat „de confirmat” trebuie verificat.

## Un punct care leagă site-ul de aplicație

Site-ul listează șase platforme AI urmărite. În aplicație sunt colectate azi două. Înainte de lansarea site-ului, fie se activează celelalte patru, fie lista de pe site se scurtează. Detalii în `site/spec/03-de-confirmat-inainte-de-lansare.md`, punctul 6.

## Ordinea de lucru recomandată

1. Site: structură și stiluri, apoi textele din CSV, apoi ce lipsește din machetă (meniul de mobil, formularul, datele structurate).
2. Dashboard: tokenurile și structura, apoi textele noi, apoi funcționalitățile noi în ordinea din `dashboard/spec/04-functionalitati-noi.md`.
