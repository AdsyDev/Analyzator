# De la aplicația actuală la machetă

Structura și direcția aplicației rămân. Se schimbă aspectul, textele și gruparea meniului, și se adaugă grafice și funcționalități. Rutele existente nu se modifică.

## Meniul

Azi există o listă de 13 module sub titlul „Module”. Macheta le grupează după cele șase straturi ale serviciului, ca meniul să spună aceeași poveste ca site-ul de prezentare.

| Grup nou | Nume în machetă | Nume actual | Rută | Schimbare |
|---|---|---|---|---|
| Portofoliu | Portofoliu | Portofoliu | `/portfolio` | Păstrat |
| Sinteză | Imagine de ansamblu | Overview | `/brands/{id}/overview` | Redenumit |
| Vizibilitate | Vizibilitate în AI | AI Visibility | `/brands/{id}/ai` | Redenumit |
| Vizibilitate | Căutări și SEO | SEO și Search | `/brands/{id}/seo` | Redenumit |
| Vizibilitate | Indexare și crawling | Indexare | `/brands/{id}/indexing` | Redenumit, extins |
| Site | Trafic și conversii | Trafic și conversii | `/brands/{id}/traffic` | Păstrat |
| Site | Experiența pe site | User experience | `/brands/{id}/ux` | Redenumit |
| Comunicare | Social media | Social | `/brands/{id}/social` | Redenumit |
| Comunicare | Social listening | Listening | `/brands/{id}/listening` | Redenumit |
| Comunicare | Paid media | Paid Media | `/brands/{id}/paid` | Mutat lângă social |
| Piață | Competiție | Competiție | `/brands/{id}/competition` | Păstrat |
| Decizii | Analize și acțiuni | Analize și acțiuni | `/brands/{id}/insights` | Păstrat, extins |
| Decizii | Rapoarte | Rapoarte | `/brands/{id}/reports` | Păstrat, extins |
| Decizii | AdSy AI | AdSy AI | `/brands/{id}/assistant` | Păstrat |
| Administrare | Starea datelor | (nu există) | `/brands/{id}/sources` | **Ecran nou** |

## Termeni

Aplicația amestecă româna cu engleza. Macheta folosește româna pe etichetă și păstrează termenul tehnic dedesubt, cu literă mică, pentru cine îl caută.

| Azi | În machetă | Etichetă tehnică păstrată |
|---|---|---|
| AI Share of Voice | Cota de voce în AI | AI SoV în setul urmărit |
| AI Mention Rate | Rata de mențiune | AI Mention Rate |
| AI Recommendation Rate | Rata de recomandare | AI Recommendation Rate |
| Owned Citation Rate | Citarea site-ului propriu | Owned Citation Rate |
| Engine | Platformă | (în filtre: Platformă) |
| Clicks | Clickuri | Clicks |
| Impressions | Afișări | Impressions |
| CTR | Rata de click | CTR |
| Keywords | Cuvinte-cheie | (fără) |
| Landing pages | Pagini de destinație | (fără) |
| Content gaps | Subiecte acoperite de competitori | (fără) |
| Key events | Evenimente cheie | Key events |
| Engagement rate | Rata de implicare | Engagement rate |
| Tracking quality | Calitatea măsurării | (fără) |
| AI referrals | Vizite din asistenții AI | (fără) |
| Rage clicks | Clickuri repetate | Rage clicks |
| Dead clicks | Clickuri fără efect | Dead clicks |
| Quick backs | Întoarcere rapidă | Quick backs |
| Scroll depth | Adâncimea de derulare | Scroll depth |
| Spend | Cost | Spend |
| Pacing | Ritm de cheltuire | (fără) |
| Followers | Urmăritori | (fără) |
| Mention feed | Mențiuni | (fără) |
| Topicuri | Teme urmărite | (fără) |

Rămân în engleză doar numele proprii: Answer Explorer, AdSy AI și numele platformelor măsurate.

## Adresarea

Macheta păstrează adresarea la persoana a doua singular, „tu”, la fel ca aplicația actuală și ca site-ul de prezentare.

## Sursele nu se mai afișează

Aplicația actuală afișează pe carduri numele sursei (de exemplu Search Console sau SEOmonitor). În machetă, utilizatorii platformei nu mai văd de unde colectăm datele: apar doar canalele. Regula completă și corespondența dintre canal și sursă sunt în `02-surse-de-date.md`.

## Ce se păstrează neschimbat ca logică

- Filtrele de perioadă și de comparație, cu aceleași intervale.
- Etichetele de acoperire și toate stările goale cu explicație, fără numele sursei.
- Regulile de eligibilitate a mențiunilor: fără conturile proprii, doar limba română, sentiment doar după revizuire.
- Marcarea pentru farmacovigilență.
- Politica brandului pentru AdSy AI.
- Exportul CSV pe fiecare tabel și vederea de tipărire.
- Comutatorul de temă. Macheta definește tema deschisă; pentru tema închisă există o propunere de culori în `design/tokens.json`, neverificată vizual.

## Ce se schimbă pe fiecare ecran

Lista completă, bloc cu bloc, este în `01-specificatie-ecrane.md`. Pe scurt:

- **Imagine de ansamblu:** se adaugă harta brandului pe canale și cota de voce pe canale; cardurile primesc linii de evoluție; graficul primește adnotări.
- **Vizibilitate în AI:** se adaugă pâlnia de la răspuns la recomandare, tipurile de surse citate și întrebările pierdute.
- **Căutări și SEO:** se adaugă poziția medie, distribuția pozițiilor, cota de căutare, brand și generic, interogările reale.
- **Indexare și crawling:** se adaugă prospețimea accesării, accesul roboților AI, sitemap și date structurate.
- **Trafic și conversii:** se adaugă graficul de sesiuni, dispozitivele, pâlnia de implicare, evoluția vizitelor din AI; se repară două carduri care azi nu afișează valori.
- **Experiența pe site:** se adaugă carduri, evoluția în timp și paginile cu probleme.
- **Social media:** se adaugă evoluția urmăritorilor, formatele, cele mai bune momente de publicare.
- **Social listening:** se adaugă coada de revizuire, sursele pe tip și alertele.
- **Paid media:** se adaugă textul introductiv care lipsește, împărțirea pe platforme și tabelul pe campanie.
- **Competiție:** se adaugă cota de voce pe canale, evoluția și setul de competitori; matricea primește rânduri.
- **Analize și acțiuni:** se adaugă tabla de acțiuni cu trei stări și adnotările.
- **Rapoarte:** se adaugă alegerea secțiunilor, trimiterea programată și istoricul.
- **AdSy AI:** se adaugă întrebările sugerate și dovezile sub răspuns.
- **Starea datelor:** ecran nou, pe canale, fără numele surselor.
