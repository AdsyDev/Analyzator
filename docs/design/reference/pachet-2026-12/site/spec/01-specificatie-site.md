# Specificație pentru site-ul analyzator.ro

Site-ul prezintă un singur serviciu: Brand Intelligence. Macheta din `prototype/index.html` este referința de conținut, de aspect și de comportament. Este un singur fișier HTML, fără dependențe în afară de două fonturi Google, și se deschide direct în browser.

## Ce trebuie știut înainte

- **Disease Intelligence nu apare pe site.** Serviciul se prezintă doar direct companiilor farma.
- **Fără prețuri și fără pachete.** Oferta se face după o discuție.
- **Adresarea este la „tu”.** Întrebările din secțiunea de întrebări frecvente sunt puse echipei și rămân la plural („Ce surse acoperiți?”).
- **Numele instrumentelor din care colectăm datele nu apar pe site.** Apar doar platformele măsurate: ChatGPT, Gemini, Perplexity, Copilot, AI Overviews, AI Mode.
- **Cifrele din carduri sunt exemple** și sunt etichetate „Date ilustrative” sau „Exemplu ilustrativ”. Eticheta rămâne și în producție.
- **Cheia vizuală** este aceeași cu a dashboardului. Tokenurile sunt în `dashboard/design/tokens.json`; site-ul folosește aceleași culori și aceleași două fonturi.

## Structura paginii

O singură pagină, cu ancore. Ordinea secțiunilor este cea de mai jos și face parte din argument: problema, definiția, ce cartografiem, dovada, metoda, publicul, diferența, încrederea, obiecțiile, contactul.

| Nr. | Ancoră | Fundal | Rol | Conținut |
|---|---|---|---|---|
| 0 | antet | hârtie, lipit sus | Navigare | Siglă text, 6 linkuri, „Intră în cont”, „Solicită o prezentare”, linia ondulată de progres |
| 1 | `#acasa` | hârtie | Promisiunea | Supratitlu, titlu, text, două butoane, mențiunea AdSymphony, ilustrația animată a traseului |
| 2 | `#context` | verde | De ce acum | Titlu, text, trei argumente numerotate |
| 3 | `#ce-este` | hârtie | Definiția | Titlu, definiție, trei părți: percepție, competiție, acțiune |
| 4 | `#ce-cartografiem` | hârtie 2 | Oferta | Șase carduri, câte unul pe strat, fiecare cu întrebarea la care răspunde |
| 5 | `#imagine` | hârtie | Dovada | Trei carduri ilustrative și lista celor șase indicatori |
| 6 | `#cum-lucram` | hârtie 2 | Metoda | Patru pași pe o linie ondulată și trei livrabile |
| 7 | `#pentru-cine` | hârtie | Publicul | Trei carduri: product manager, brand manager, marketing manager |
| 8 | `#de-ce` | hârtie 2 | Diferența | Patru argumente și tabelul de comparație |
| 9 | `#incredere` | verde | Încrederea | Cinci certificări ISO, NIS2, parteneriate, declarația de etică AI (`#etica-ai`) |
| 10 | `#intrebari` | hârtie | Obiecțiile | Zece întrebări, prima deschisă |
| 11 | `#contact` | hârtie 2 | Conversia | Text, date de contact, formular |
| 12 | subsol | verde | Navigare secundară | Descriere, linkuri de platformă, linkuri de conformitate, date legale |

Toate textele, cu o cheie pentru fiecare, sunt în `02-texte-site.csv`.

## Comportament

### Antet
- Rămâne lipit sus, cu fundal semitransparent și estompare.
- Linkurile de meniu derulează lin la secțiune. Secțiunile au `scroll-margin-top` de 84 px, ca titlul să nu intre sub antet.
- Sub antet este o linie ondulată pe toată lățimea. Un punct colorat se mișcă pe ea în funcție de cât s-a derulat pagina.
- **De construit:** sub 960 px macheta ascunde meniul și păstrează doar butonul principal. În producție este nevoie de un meniu de mobil, cu aceleași șase linkuri și cu „Intră în cont”.

### Ilustrația din primul ecran
- Un traseu curb, cu cinci opriri (Site și web, Căutări, Răspunsuri AI, Conversații, Presă) și un punct final, „Decizii de marketing”.
- La încărcare: linia se desenează în 2,2 secunde, opririle apar pe rând, apoi un punct mic parcurge traseul în buclă de 10 secunde.
- Este un SVG scris direct în pagină. Etichetele sunt elemente `<text>` și trebuie să rămână text, nu imagine.

### Animații la derulare
- Elementele cu clasa `reveal` intră de jos în sus (22 px, 0,6 secunde) când ajung în ecran, decalate prin variabila `--d`.
- Starea de repaus este vizibilă: fără JavaScript, tot conținutul se vede. Nimic nu rămâne ascuns în așteptarea unei animații.
- Barele din cardul de cotă de voce cresc din stânga la intrarea în ecran.
- Cardurile de strat și cardurile de public se ridică 4 px la trecerea cu mouse-ul.
- Toate animațiile se opresc când sistemul cere mișcare redusă (`prefers-reduced-motion`).

### Întrebări frecvente
- Elemente `<details>` native, fără script. Prima este deschisă.
- Se pot deschide mai multe în același timp.

### Formular
- Câmpuri: Nume (obligatoriu), Companie (obligatoriu), E-mail de serviciu (obligatoriu), Brandul sau categoria, Ce ai vrea să afli.
- În machetă formularul nu trimite nimic și afișează un mesaj care spune acest lucru.
- **De construit:** trimiterea reală. Trebuie decis unde ajung cererile (adresă de e-mail, CRM), mesajul de confirmare, protecția împotriva spamului și textul de informare privind datele personale, cu link către politica de confidențialitate.

## Linkuri

| Element | Destinație | Observație |
|---|---|---|
| Intră în cont | `https://analyzator.ro/auth/login` | De confirmat: aplicația rulează acum la `app.analyzator.ro/login` |
| Conformitate NIS2 | `https://adsymphony.ro/conformitate-nis2-la-adsymphony/` | Pagină externă |
| Termeni și condiții | `https://adsymphony.ro/termeni-si-conditii/` | Pagină externă |
| AdSymphony | `https://adsymphony.ro/` | Pagină externă |
| E-mail | `hi@adsymphony.ro` | Preluat de pe site-ul actual |
| Telefon | `+40 725 933 033` | Preluat de pe site-ul actual |

## Cerințe tehnice

### SEO și vizibilitate în AI
Site-ul vinde vizibilitate în căutări și în răspunsurile AI, deci trebuie să fie el însuși un exemplu.

- Titlul paginii și descrierea meta sunt în machetă. Pe site-ul actual, titlul și `og:site_name` conțin textul „Payload Website Template”, rămas din șablon: trebuie înlocuite.
- Un singur `h1`, ierarhie corectă de titluri, atribut `lang="ro"`.
- Date structurate de adăugat: `Organization`, `Service` și `FAQPage` pentru cele zece întrebări.
- Etichete Open Graph și o imagine de previzualizare.
- `robots.txt` care permite roboții de căutare și roboții asistenților AI, plus `sitemap.xml`.
- Conținutul principal trebuie să fie în HTML la încărcare, nu generat doar prin JavaScript.

### Performanță
- Macheta nu are imagini raster. Toate ilustrațiile sunt SVG scris în pagină.
- Fonturile se încarcă cu `display=swap`. Se pot găzdui local, pentru viteză și pentru a evita o cerere către un terț.
- Țintă: scor bun la Core Web Vitals pe mobil.

### Accesibilitate
- Contrast de cel puțin 4,5 la 1 pentru text.
- Focus vizibil la tastatură: contur de 3 px în culoarea de accent.
- Fiecare câmp de formular are etichetă legată prin `for` și `id`.
- Ilustrațiile au `aria-label`; graficele ilustrative au și textul valorilor.
- Tabelul de comparație are `caption` și antete de rând și de coloană.

### Adaptare la ecran
- Peste 960 px: grile de două, trei, patru sau cinci coloane.
- Între 520 și 960 px: o coloană pentru majoritatea secțiunilor, două pentru pași, certificări și argumente.
- Sub 520 px: o singură coloană peste tot.
- Tabelul de comparație derulează orizontal în propriul container. Pagina nu derulează niciodată lateral.
- Verificat vizual la 1440 px și la 390 px. Capturile sunt în `screenshots/`.

### Conținut editabil
Dacă site-ul rămâne pe un CMS, merită făcute editabile fără cod: textele din primul ecran, cele șase straturi, întrebările frecvente, lista de certificări, principiile declarației de etică și datele de contact. Cardurile ilustrative și ilustrația animată pot rămâne în cod.

### Măsurare
- Eveniment la trimiterea formularului și la apăsarea pe „Solicită o prezentare”.
- Banner de consimțământ pentru cookie-uri, dacă se folosesc instrumente de analiză.

## Ce nu este în machetă și trebuie construit

1. Meniul de mobil.
2. Trimiterea reală a formularului și mesajul de confirmare.
3. Datele structurate, Open Graph, `robots.txt` și `sitemap.xml`.
4. Bannerul de cookie-uri și politica de confidențialitate.
5. O pagină de eroare 404 în același stil.
6. Favicon și siglă: identitatea vizuală este în lucru; macheta folosește numele scris cu litere și un punct colorat.
