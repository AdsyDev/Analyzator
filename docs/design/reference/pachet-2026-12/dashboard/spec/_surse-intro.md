# Surse de date

Documentul leagă fiecare indicator din machetă de sursa lui. Prima parte descrie sursele și ce trebuie verificat la fiecare. A doua parte, generată din machetă, arată unde este folosită fiecare sursă.

Am pornit de la ce afișează aplicația actuală (app.analyzator.ro), unde sursele apar pe carduri și în textele ecranelor. Nu am avut acces la cod sau la baza de date, deci denumirile de câmpuri sunt cele din documentația publică a fiecărei surse sau propuneri. Tot ce este marcat „de confirmat” trebuie verificat pe un răspuns real al sursei.

## Regulă nouă: sursele nu se afișează utilizatorilor platformei

Numele instrumentelor din care colectăm datele (SEOmonitor, Search Console, GA4, Microsoft Clarity, Planable, Planable Listening, Awario) nu apar nicăieri în interfața văzută de client. Acest document și notele pentru dezvoltator sunt singurele locuri în care apar.

Ce înseamnă concret:

- Cardurile nu mai afișează sursa sub valoare. Rămân eticheta de acoperire și, unde este cazul, data până la care există date.
- Etichetele tehnice nu mai conțin numele sursei: „Clicks”, nu „Clicks, Search Console”.
- Textele vorbesc despre canale: „Căutări Google”, „Trafic pe site”, „Mențiuni”.
- Tabelele nu au coloană de sursă. Unde era utilă, a devenit coloana Canal.
- Ecranul nou se numește Starea datelor și listează canale, nu surse.
- Mesajele de eroare spun „Colectarea nu a răspuns”, fără numele furnizorului.
- Exporturile CSV și rapoartele PDF urmează aceeași regulă.

Rămân vizibile numele platformelor măsurate, pentru că ele sunt subiectul analizei: ChatGPT, Gemini, Perplexity, Copilot, AI Overviews, AI Mode, Instagram, Facebook, Meta Ads, Google Ads, TikTok Ads.

Rolul de agenție poate vedea numele sursei în ecranul Starea datelor, pentru depanare.

| Canal afișat utilizatorului | Sursa din spate |
|---|---|
| Răspunsuri AI | SEOmonitor, răspunsuri AI |
| Poziții în căutări | SEOmonitor, rank tracker |
| Căutări Google | Google Search Console |
| Trafic pe site | Google Analytics 4 |
| Comportament pe site | Microsoft Clarity |
| Social media | Planable |
| Mențiuni | Planable Listening |
| Publicitate | Exporturile platformelor de publicitate |

## Regulile care rămân din aplicația actuală

Aplicația tratează deja corect lipsa datelor. Macheta păstrează aceste reguli pe toate ecranele:

- O valoare lipsă se explică, nu se înlocuiește cu zero.
- Fiecare indicator are o etichetă de acoperire: Complet, Parțial (cu procent) sau Indisponibil.
- Când lipsesc zile, variația compară aceleași prime N zile din fiecare perioadă și spune acest lucru.
- N/A înseamnă că metrica nu se aplică, nu că este zero.
- Sentimentul afișat ca procent vine doar din mențiunile verificate de un om.
- Definițiile neconfirmate sunt marcate Provizoriu.

## Sursele existente

| Sursă | Ce alimentează azi | Frecvență observată | De verificat |
|---|---|---|---|
| SEOmonitor, răspunsuri AI | Vizibilitate în AI, cardurile AI din Imagine de ansamblu, Competiție | Săptămânal | Azi sunt colectate Gemini și AI Overviews. ChatGPT, Perplexity, Copilot și AI Mode trebuie activate ca să apară. Competitorii au 0 răspunsuri valide pe unele subiecte. |
| SEOmonitor, poziții | Căutări și SEO, Competiție | Zilnic | Unitatea indicatorului Visibility este marcată provizorie în aplicație. Competitorii nu apar încă pe cuvintele urmărite. |
| Google Search Console | Căutări și SEO, Indexare și crawling | Zilnic, cu întârzierea de 2 până la 3 zile a sursei | Dimensiunea `query` nu este folosită azi; este necesară pentru interogările de top și pentru împărțirea brand și generic. |
| Google Analytics 4 | Trafic și conversii | Zilnic | Lipsesc: utilizatorii activi pe intervalul întreg și definiția ratei de implicare în registrul de metrici. |
| Microsoft Clarity | Experiența pe site | Zilnic | Trei din patru indicatori apar Fără date. API-ul de export întoarce doar ultimele zile, deci istoricul trebuie păstrat în baza de date. |
| Planable | Social media, competiția publică pe social | Zilnic | Reach-ul nu are total pe perioadă. Formatul și topicul postărilor nu sunt disponibile azi. |
| Planable Listening | Social listening | Zilnic | La data verificării sursa nu răspundea. Multe mențiuni de pe web vin fără text și fără link. |
| Exporturi de publicitate (Meta Ads) | Paid media | La import | Conversiile și costul pe conversie nu sunt raportate de campaniile curente. Nu există buget aprobat introdus. |
| Baza de date Analyzator | Analize, acțiuni, revizuiri de sentiment, documente aprobate, politica AdSy AI, registrul de metrici | La editare | Tabelele noi propuse sunt listate mai jos. |

## Detalii pe sursă

### SEOmonitor

- Modulul de răspunsuri AI dă, pe fiecare răspuns: platforma, întrebarea, grupul, dacă brandul este menționat, dacă este recomandat, domeniile citate. Din aceste câmpuri se calculează toate ratele din ecranul Vizibilitate în AI, inclusiv pâlnia nouă.
- Rank tracker-ul dă, pe cuvânt-cheie: volumul lunar, poziția pe mobil și pe desktop, pagina care rankează, competitorii prezenți.
- Cota de căutare (nouă) are nevoie de o listă de cuvinte de brand pentru brand și pentru fiecare competitor, urmărite în SEOmonitor.
- Denumirile exacte ale câmpurilor se iau din importul existent.

### Google Search Console API

- `searchanalytics.query`: metricile `clicks`, `impressions`, `ctr`, `position`, pe dimensiunile `date`, `page`, `query`, `device`. Folosit pentru carduri, grafice, pagini de destinație și, nou, interogări.
- `urlInspection.index.inspect`: `verdict`, `coverageState`, `lastCrawlTime`, `googleCanonical`, `userCanonical`, `richResultsResult`. Folosit pentru starea indexării și, nou, pentru prospețimea accesării și datele structurate.
- `sitemaps.list` și `sitemaps.get`: `lastDownloaded`, `errors`, `warnings`, `contents`. Nou.
- Poziția medie se calculează ponderat cu afișările, nu ca medie a valorilor zilnice.
- Search Console ascunde o parte din interogări. Diferența față de total se afișează ca Nespecificat.

### GA4 Data API

- `runReport` cu metricile `sessions`, `activeUsers`, `engagedSessions`, `engagementRate`, `keyEvents` și dimensiunile `date`, `sessionDefaultChannelGroup`, `deviceCategory`, `landingPage`, `sessionSource`.
- `activeUsers` nu se adună între zile. Trebuie un apel separat, fără dimensiunea `date`, pentru fiecare dintre cele două perioade.
- Rata de implicare se calculează din totaluri: sesiuni cu implicare împărțite la sesiuni.
- Canalul AI Assistant și tabelul de surse AI folosesc regulile de clasificare existente (v1, din 11 noiembrie 2026).

### Microsoft Clarity, Data Export API

- Întoarce date agregate pentru ultimele 1 până la 3 zile, cu cel mult trei dimensiuni pe cerere și cu o limită zilnică de cereri. De confirmat limitele pe contul folosit.
- Metrici folosite: `ScrollDepth`, `RageClickCount`, `DeadClickCount`, `QuickbackClick`, `EngagementTime`, `Traffic`. Dimensiuni: `Device`, `URL`. Denumirile se confirmă pe payload.
- Consecință: colectarea rulează zilnic și salvează valorile. Fără istoric salvat nu există grafic de evoluție și nici comparație între perioade.

### Planable și Planable Listening

- Analytics: postări, urmăritori, interacțiuni, afișări, pe cont și pe postare. Folosit pentru Social media.
- Listening: mențiuni cu autor, rețea, text, link, interacțiuni, sentiment automat, plus topicurile urmărite. Folosit pentru Social listening.
- Formatul postării (video, carusel, imagine, text) trebuie fie etichetat în Planable, fie dedus din tipul de media. Fără el, blocul Interacțiuni pe postare, după format rămâne în stare goală.

### Exporturile de publicitate

- Azi: Meta Ads, cu rânduri pe zi, cont și campanie.
- Propus: aceeași structură pentru Google Ads și TikTok Ads, ca Paid media să arate toate platformele.
- Bugetul aprobat se introduce de agenție, pe perioadă și platformă.

## Surse și colectoare noi

| Ce | Pentru ce | Dependență |
|---|---|---|
| Citirea fișierului `robots.txt` | Accesul roboților AI, în Indexare și crawling | Niciuna. Colector propriu, săptămânal. |
| Search Console, sitemaps și rezultate îmbogățite | Sitemap și date structurate | Aceeași autorizare ca azi. |
| Awario | A doua sursă pentru mențiunile de pe web și din presă, cu text complet | Trebuie confirmat că abonamentul permite accesul prin API. Până atunci, blocul folosește doar Planable Listening. |
| Meta Ad Library | Reclamele competitorilor, în Competiție | Trebuie verificat ce date sunt disponibile pentru România. |
| Google Ads și TikTok Ads | Paid media pe toate platformele | Importuri noi, pe modelul celui de Meta Ads. |

## Tabele noi propuse în baza de date

| Tabelă | Câmpuri principale | Folosită în |
|---|---|---|
| `domain_type` | domeniu, tip (propriu, competitor, retailer, publicație, forum, altele), brand | Cine este citat în răspunsuri, Surse citate |
| `brand_terms` | brand sau competitor, termen de brand | Cota de căutare, brand și generic |
| `annotations` | brand, dată, etichetă, module, autor | Adnotările de pe grafice |
| `actions` (extinsă) | stare cu trei valori, responsabil, termen, prioritate, dovadă, efect observat | Tabla de acțiuni |
| `alert_rules` | brand, tip, prag, fereastră, destinatari, stare | Alerte, în Social listening |
| `report_schedules` | brand, frecvență, destinatari, formate, condiție de publicare | Trimitere programată |
| `generated_reports` | brand, perioadă, dată, destinatari, fișiere, versiunea analizei | Istoricul rapoartelor |
| `ai_crawler_access` | brand, dată, robot, stare, regulă | Accesul roboților AI |
| `clarity_daily` | brand, dată, dispozitiv, URL, metrici | Experiența pe site, cu istoric |
| `budgets` | brand, perioadă, platformă, sumă, monedă | Buget și ritm de cheltuire |

Numele tabelelor sunt propuneri. Se adaptează la convențiile din cod.
