# Funcționalități noi

Toate elementele marcate „Nou” în machetă, grupate după efort. Încadrarea este o estimare făcută din afara codului și trebuie confirmată de dezvoltator.

- **A:** se construiește doar din date deja colectate.
- **B:** datele există, dar este nevoie de o configurare nouă, de o tabelă nouă sau de păstrarea istoricului.
- **C:** cere o sursă sau un colector nou.

## Grupa A: Doar date deja colectate (43)

| Ecran | Element | Sursă | De ce contează sau ce trebuie |
|---|---|---|---|
| Portofoliu | Card: Rata medie de mențiune în AI | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | Media aritmetică a indicatorului ai_mention_rate pe brandurile vizibile. Nu se ponderează cu numărul de răspunsuri. |
| Portofoliu | Card: Branduri cu scădere | Baza de date Analyzator | Număr de branduri cu minimum 2 din cei 4 indicatori de portofoliu în scădere. |
| Portofoliu | Card: Acțiuni deschise | Baza de date Analyzator | COUNT acțiuni cu stare Deschis sau În lucru, pe toate brandurile vizibile. |
| Portofoliu | Rata de mențiune în AI, pe branduri | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | ai_mention_rate pe brand, perioada aleasă, sortat descrescător. |
| Imagine de ansamblu | Harta brandului pe canale | Indicatori existenți, câte unul pe modul | Singurul indicator care nu există azi este cota de căutare; vezi ecranul Căutări și SEO. |
| Vizibilitate în AI | Întrebări pierdute | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) (răspunsuri) + SEOmonitor, rank tracker (importul existent) (volume) + Google Search Console API, searchanalytics.query (pagini) | Starea este editabilă de agenție și se leagă de o acțiune din Analize și acțiuni. Aceeași logică alimentează secțiunea Unde apare competiția și noi lipsim din ecranul Competiție. |
| Căutări și SEO | Card: Poziția medie | Google Search Console API, searchanalytics.query | Scăderea este favorabilă: culoarea verde se aplică la variație negativă. |
| Căutări și SEO | Clickuri din căutări | Google Search Console API, searchanalytics.query | Nou: graficul cu comutator de indicator și suprapunerea perioadei de comparație. |
| Căutări și SEO | Distribuția pozițiilor | SEOmonitor, rank tracker (importul existent) | La ultima observație a fiecărei săptămâni, COUNT cuvinte pe intervalele de rank mobil: 1-3, 4-10, 11-20, peste 20, fără rank. |
| Căutări și SEO | Căutări de brand și căutări generice | Google Search Console API, searchanalytics.query, dimensiunea query | Search Console ascunde o parte din interogări. Diferența față de totalul de clickuri se afișează ca Nespecificat, nu se redistribuie. |
| Căutări și SEO | Ce caută oamenii | Google Search Console API, searchanalytics.query, dimensiunea query | Primele interogări după clickuri, cu tipul calculat prin aceeași expresie regulată de brand. |
| Indexare și crawling | Card: Accesate recent | Google Search Console API, urlInspection.index.inspect | COUNT unde lastCrawlTime este mai recent de 14 zile față de data inspecției. |
| Indexare și crawling | Prospețimea accesării | Google Search Console API, urlInspection.index.inspect, câmpul lastCrawlTime | Diferența în zile între data inspecției și lastCrawlTime, grupată pe patru intervale. |
| Indexare și crawling | Sitemap și date structurate | Google Search Console API: sitemaps.list și sitemaps.get; urlInspection (richResultsResult) | Sitemap: lastDownloaded, errors, warnings și numărul de adrese. Date structurate: COUNT URL-uri cu richResultsResult.verdict = PASS și lista tipurilor detectate. |
| Trafic și conversii | Sesiuni pe zi | GA4 Data API, runReport | sessions pe dimensiunea date, două serii aliniate pe ziua din interval. |
| Trafic și conversii | Dispozitive | GA4 Data API, runReport | sessions pe dimensiunea deviceCategory. |
| Trafic și conversii | De la vizită la acțiune | GA4 Data API, runReport | sessions, engagedSessions și sesiuni cu cel puțin un eveniment cheie (metrica sessionKeyEventRate × sessions, sau COUNT sesiuni cu keyEvents peste 0). |
| Trafic și conversii | Vizite din asistenții AI | GA4 Data API, runReport, dimensiunea sessionSource, filtrată cu regulile de clasificare v1 | sessions pe săptămână și pe sursă, pentru sursele din lista de domenii AI. |
| Experiența pe site | Card: Timp activ mediu | Microsoft Clarity, Data Export API | Se confirmă pe payload că metrica este disponibilă pentru proiect. |
| Experiența pe site | Pagini cu cele mai multe semne de frustrare | Microsoft Clarity, Data Export API, dimensiunea URL | Se sortează implicit după clickuri fără efect și se afișează doar paginile cu peste 50 de sesiuni. |
| Social media | Card: Interacțiuni pe postare | Planable, importul de analytics existent | SUM(interacțiuni) / COUNT(postări). Postările mai noi de 7 zile sunt excluse din medie. |
| Social media | Evoluția urmăritorilor | Planable, importul de analytics existent | Urmăritori la sfârșitul fiecărei săptămâni, pe platformă. |
| Social media | Când reacționează publicul | Planable, importul de analytics existent | Celulele cu mai puțin de 2 postări afișează Fără date. |
| Social listening | Card: De revizuit | Baza de date Analyzator | Pentru rolul de client cardul este doar informativ. Pentru rolul de agenție, cardul duce la coada de revizuire. |
| Social listening | Card: Timp până la revizuire | Baza de date Analyzator | Mediana diferenței dintre momentul revizuirii și momentul importului, pe mențiunile revizuite în interval. |
| Paid media | Cheltuială pe platformă | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | Azi se importă doar Meta Ads. Google Ads și TikTok Ads apar după adăugarea importurilor lor; până atunci graficul arată o singură platformă. |
| Paid media | Campanii, pe toată perioada | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | Aceleași rânduri zilnice ca în Performanță pe zi, agregate pe campanie: SUM pentru cost, afișări și clickuri; ratele se recalculează din totaluri. Numele afișat este o etichetă scurtă introdusă de agenție; numele tehnic al campaniei rămâne dedesubt. |
| Competiție | Card: Locul în căutări | SEOmonitor, rank tracker (importul existent) | Rang după share_of_search. |
| Competiție | Card: Locul în conversații | Planable Listening, importul existent | Rang după numărul de mențiuni eligibile. |
| Competiție | Card: Locul în social media | Planable, importul de analytics existent | Rang după interacțiuni pe postare, doar entitățile cu date. |
| Competiție | Cota de voce pe canale | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent); SEOmonitor, rank tracker (importul existent); Planable Listening, importul existent; Planable, importul de analytics existent | Aceleași formule ca în blocul Cota de voce pe canale din Imagine de ansamblu, afișate pentru toate entitățile. |
| Competiție | Evoluția cotei de voce în AI | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | ai_sov pe entitate și pe colectare. |
| Competiție | Setul de competitori | Baza de date Analyzator, setul de competitori validat | Listă cu data de intrare în vigoare. Schimbarea setului se marchează ca adnotare pe grafice. |
| Analize și acțiuni | Card: Acțiuni în lucru | Baza de date Analyzator | COUNT acțiuni cu stare În lucru. |
| Analize și acțiuni | Card: Acțiuni încheiate | Baza de date Analyzator | COUNT acțiuni cu stare Încheiat și dată de încheiere în ultimele 90 de zile. |
| Rapoarte | Secțiunile raportului | Baza de date Analyzator, preferințe de raport pe brand | Vederea de tipărire folosește aceleași componente ca ecranele, cu regulile de tipărire din foaia de stil. |
| AdSy AI | Întrebări sugerate | Calcul intern peste indicatorii perioadei | Trei întrebări predefinite, alese din 10 șabloane după indicatorii cu cele mai mari variații. |
| Starea datelor | Card: Canale la zi | Baza de date Analyzator, jurnalul de importuri | O sursă este la zi dacă ultimul import reușit este mai recent decât frecvența ei plus o toleranță. |
| Starea datelor | Card: Acoperire medie | Baza de date Analyzator | Media acoperirii pe sursă: zile cu date / zile din interval. |
| Starea datelor | Card: Indicatori cu definiție provizorie | Baza de date Analyzator, registrul de metrici | COUNT indicatori cu stare Provizoriu sau Nedefinit. |
| Starea datelor | Card: Ultima actualizare | Baza de date Analyzator | MAX(momentul importului) pe toate sursele. |
| Starea datelor | Canalele brandului | Baza de date Analyzator, jurnalul de importuri | Rolul de client vede doar numele canalului, niciodată numele sursei. Rolul de agenție vede în plus numele sursei, mesajul de eroare și butonul Reîncearcă importul. |
| Starea datelor | Registrul de indicatori | Baza de date Analyzator, registrul de metrici existent | Textul definiției este același cu cel din butonul cu semnul întrebării de pe fiecare card, ca să existe o singură sursă de adevăr. |

## Grupa B: Date existente, plus configurare sau tabelă nouă (13)

| Ecran | Element | Sursă | De ce contează sau ce trebuie |
|---|---|---|---|
| Portofoliu | Acțiuni deschise pe branduri | Baza de date Analyzator, tabela de acțiuni din Analize și acțiuni | Acțiuni cu stare diferită de Încheiat, ordonate după termen. Întârziat = termen depășit. |
| Imagine de ansamblu | Cota de voce pe canale | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent); Planable, importul de analytics existent (competiție publică); Planable Listening, importul existent; SEOmonitor, rank tracker (importul existent) (volume de căutare) | Dacă un competitor nu are date pe un canal, canalul apare cu eticheta Parțial și cu lista competitorilor incluși. |
| Vizibilitate în AI | De la răspuns la recomandare | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | Folosește câmpurile care alimentează deja cele trei rate. Nu cere date noi. |
| Vizibilitate în AI | Cine este citat în răspunsuri | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) (domeniile citate) + Baza de date Analyzator (clasificarea domeniilor) | Azi există doar eticheta Terță parte. Trebuie adăugată tabela domain_type (domeniu, tip, brand_id opțional) și un ecran simplu de administrare pentru domeniile neclasificate. |
| Căutări și SEO | Cota de căutare | SEOmonitor, rank tracker (importul existent) (volumele de căutare lunare) | Cere o listă de cuvinte de brand pentru brand și pentru fiecare competitor, adăugată în configurarea brandului și urmărită în SEOmonitor. Fără ea, blocul afișează starea goală cu explicație. |
| Experiența pe site | Evoluția semnelor de frustrare | Microsoft Clarity, Data Export API + istoricul păstrat în Baza de date Analyzator | Posibil doar dacă valorile zilnice sunt salvate, pentru că API-ul nu dă istoric. |
| Social media | Interacțiuni pe postare, după format | Planable, importul de analytics existent, etichetele de format din Planable | Azi apare mesajul că nu există date pentru Topic și format. Cere ca postările să aibă etichetă de format în Planable sau ca formatul să fie dedus din tipul de media. |
| Social listening | Alerte | Baza de date Analyzator, tabelă nouă de reguli de alertă | Prima versiune: patru tipuri fixe de reguli, cu prag și destinatari editabili de agenție. Trimiterea prin e-mail, cu link către mențiune. |
| Analize și acțiuni | Tabla de acțiuni | Baza de date Analyzator, tabela de acțiuni | Agenția mută cardurile între coloane. Clientul vede tabla, fără drept de editare. Câmpul efect observat este ce face legătura dintre recomandare și rezultat. |
| Analize și acțiuni | Adnotări pe grafice | Baza de date Analyzator, tabelă nouă de adnotări | Câmpuri: dată, etichetă scurtă (maximum 30 de caractere), module pe care apare, autor. |
| Rapoarte | Trimitere programată | Baza de date Analyzator, tabelă nouă de programări | Condiția Trimite doar după publicarea analizei previne trimiterea unui raport fără interpretare. |
| Rapoarte | Istoricul rapoartelor | Baza de date Analyzator, tabelă nouă de rapoarte generate | Raportul salvat nu se recalculează: arată datele așa cum erau la momentul generării. |
| Starea datelor | Ce lipsește acum | Baza de date Analyzator, jurnalul de importuri și configurarea brandului | Listă generată din reguli: sursă cu eșec, sursă întârziată peste toleranță, modul fără sursă conectată. |

## Grupa C: Sursă sau colector nou (2)

| Ecran | Element | Sursă | De ce contează sau ce trebuie |
|---|---|---|---|
| Indexare și crawling | Accesul roboților AI | Colector nou: citirea fișierului /robots.txt al domeniului brandului | Nu depinde de nicio sursă plătită. Lista de roboți trebuie să poată fi extinsă fără cod. Se păstrează istoricul, ca o schimbare să apară în Ce s-a schimbat. |
| Social listening | De unde vin mențiunile | Planable Listening, importul existent | Multe mențiuni de pe web vin azi fără text și fără link. De evaluat Awario ca a doua sursă pentru web și presă, cu text complet, dacă abonamentul permite accesul prin API. |

## Ordinea recomandată

1. Grupa A, împreună cu noul aspect și noile texte: se livrează valoare vizibilă fără dependențe.
2. Ecranul Starea datelor și definițiile lipsă din registrul de metrici (rata de implicare, utilizatori activi pe interval).
3. Grupa B, în ordinea: clasificarea domeniilor citate, cuvintele de brand pentru cota de căutare, tabla de acțiuni și adnotările, rapoartele programate, alertele.
4. Grupa C, după confirmarea accesului la fiecare sursă.
