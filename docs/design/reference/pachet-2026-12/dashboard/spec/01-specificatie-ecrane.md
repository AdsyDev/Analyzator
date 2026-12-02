# Specificație pe ecrane

Generată din `prototype/screens.js`. Fiecare bloc are aceeași notă pe care o vedeți în machetă cu butonul „Note pentru dezvoltator”.

Convenții:
- **Existent** înseamnă că blocul există în aplicația actuală și se păstrează, cu textele și aspectul noi.
- **Nou** înseamnă funcționalitate care nu există azi.
- Toate cifrele din machetă sunt ilustrative.


---

## 1. Portofoliu

- **Rută:** `/portfolio`
- **Grup în meniu:** Portofoliu
- **Titlu:** Toate brandurile, pe aceeași perioadă
- **Text introductiv:** Indicatorii principali ai fiecărui brand la care ai acces. Deschide un brand ca să vezi detaliile și dovezile din spatele fiecărei cifre.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Exportă CSV

### 1.1 Carduri de indicatori

- **Așezare:** un rând, 4 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Branduri urmărite | în portofoliul tău | Existent | Baza de date Analyzator | COUNT pe brandurile la care utilizatorul are drept de citire. | la încărcare |
| Rata medie de mențiune în AI | media brandurilor | **Nou** | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | Media aritmetică a indicatorului ai_mention_rate pe brandurile vizibile. Nu se ponderează cu numărul de răspunsuri. | săptămânal |
| Branduri cu scădere | pe cel puțin doi indicatori | **Nou** | Baza de date Analyzator | Număr de branduri cu minimum 2 din cei 4 indicatori de portofoliu în scădere. | la încărcare |
| Acțiuni deschise | din analizele publicate | **Nou** | Baza de date Analyzator | COUNT acțiuni cu stare Deschis sau În lucru, pe toate brandurile vizibile. | la încărcare |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 1.2 Indicatorii brandurilor

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Aceiași indicatori ca pe cardurile din Imagine de ansamblu, pe perioada aleasă. Linia arată evoluția din ultimele 12 săptămâni.
- **Coloane:** Brand; Client; Cota de voce în AI (numeric, aliniat la dreapta); Rata de mențiune în AI (numeric, aliniat la dreapta); Vizibilitate SEO (numeric, aliniat la dreapta); Clickuri organice (numeric, aliniat la dreapta); Evoluție mențiuni AI; Stare
- **Exemplu de rând:** Brand Demo | Client Demo | 45,7 % | +4,4 p.p. | 34,5 | +24,3 % | [grafic] | În creștere
- **Sursă:** Baza de date Analyzator (aceleași valori ca în Imagine de ansamblu)
- **Calcul:** Coloanele existente rămân. Coloane noi: sparkline pe 12 colectări săptămânale și eticheta de stare (În creștere: minimum 3 din 4 indicatori în creștere; De urmărit: minimum 2 în scădere; altfel Stabil).
- **Actualizare:** la încărcare
- **Notă:** Rândul întreg este link către /brands/{id}/overview.

### 1.3 Rata de mențiune în AI, pe branduri (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Comparație rapidă între brandurile din portofoliu.
- **Elemente:** Brand Delta; Brand Gama; Brand Demo; Brand Alfa; Brand Beta
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_mention_rate pe brand, perioada aleasă, sortat descrescător.
- **Actualizare:** săptămânal

### 1.4 Acțiuni deschise pe branduri (nou)

- **Componentă:** Tabel
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Ce așteaptă o decizie sau un răspuns, în tot portofoliul.
- **Coloane:** Brand; Acțiune; Termen; Stare
- **Exemplu de rând:** Brand Demo | Pagină nouă despre întrebările frecvente din categorie | 12 dec. 2026 | Deschis
- **Sursă:** Baza de date Analyzator, tabela de acțiuni din Analize și acțiuni
- **Calcul:** Acțiuni cu stare diferită de Încheiat, ordonate după termen. Întârziat = termen depășit.
- **Actualizare:** la încărcare

---

## 2. Imagine de ansamblu

- **Rută:** `/brands/{brandId}/overview`
- **Grup în meniu:** Sinteză
- **Titlu:** Imaginea completă a brandului
- **Text introductiv:** Vizibilitate, reputație și oportunități într-un singur loc. Apasă pe orice indicator ca să vezi înregistrările din spatele lui.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Exportă raportul, Vezi analizele
- **Față de aplicația actuală:** Structura actuală rămâne. Se adaugă: harta brandului pe canale, cota de voce pe canale, adnotări pe grafic și sparkline pe carduri.

### 2.1 Carduri de indicatori

- **Așezare:** un rând, 6 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Cota de voce în AI | AI SoV în setul urmărit | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | mențiuni brand / (mențiuni brand + mențiuni competitori validați) × 100, pe răspunsurile valide ale perioadei. | săptămânal |
| Rata de mențiune în AI | AI Mention Rate | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | răspunsuri valide care menționează brandul / răspunsuri valide × 100. | săptămânal |
| Vizibilitate în căutări | scor de vizibilitate, ultima observație | Existent | SEOmonitor, rank tracker (importul existent) | Valoarea de la ultima observație din perioadă. Variația compară cu ultima observație din perioada de comparație. *Unitatea (procent sau scor) se confirmă pe payloadul SEOmonitor, ca în aplicația actuală.* | zilnic |
| Sentiment pozitiv | din mențiunile revizuite de echipă | Existent | Planable Listening, importul existent + Baza de date Analyzator (revizuirile) | mențiuni revizuite pozitive / mențiuni revizuite × 100. Mențiunile nerevizuite, cele din conturile proprii și cele în altă limbă nu intră. | la fiecare revizuire |
| Clickuri organice | Clicks | Existent | Google Search Console API, searchanalytics.query | SUM(clicks) pe dimensiunea date. Dacă lipsesc zile, variația compară aceleași prime N zile din fiecare perioadă. | zilnic, cu întârzierea de 2 până la 3 zile a sursei |
| Poziție competitivă | locul în setul de competitori, AI | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | Rang după ai_sov în setul de competitori în vigoare. | săptămânal |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 2.2 Harta brandului pe canale (nou)

- **Componentă:** Harta straturilor
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Cele șase straturi ale cartografierii, fiecare cu indicatorul lui principal. Apasă pe un strat ca să îl deschizi.
- **Sursă:** Indicatori existenți, câte unul pe modul
- **Calcul:** Fiecare card citește un indicator deja calculat: indexing.in_index / indexing.inspected, seo.share_of_search (nou), ai.mention_rate, listening.mentions, social.interactions, competition.rank.
- **Actualizare:** la încărcare
- **Notă:** Singurul indicator care nu există azi este cota de căutare; vezi ecranul Căutări și SEO.

### 2.3 Cota de voce pe canale (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Cât din vizibilitatea categoriei revine brandului, pe fiecare canal, față de competitorii validați.
- **Notă sub conținut:** Fiecare canal are numitorul lui: mențiuni în răspunsuri AI, interacțiuni publice, mențiuni externe, căutări după brand. Cifrele nu se adună între ele.
- **Elemente:** Răspunsuri AI; Social media; Conversații; Căutări
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent); Planable, importul de analytics existent (competiție publică); Planable Listening, importul existent; SEOmonitor, rank tracker (importul existent) (volume de căutare)
- **Calcul:** Pe fiecare canal: valoare brand / (valoare brand + valori competitori validați) × 100. AI: mențiuni. Social: interacțiuni pe postare × postări, din datele publice. Conversații: mențiuni în Listening. Căutări: volum lunar pe cuvintele de brand.
- **Actualizare:** săptămânal
- **Notă:** Dacă un competitor nu are date pe un canal, canalul apare cu eticheta Parțial și cu lista competitorilor incluși.

### 2.4 Evoluția vizibilității în AI

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cota de voce în AI, la fiecare colectare săptămânală. Liniile verticale marchează evenimente notate de echipă.
- **Notă sub conținut:** O săptămână fără colectare apare hașurată, nu ca zero.
- **Link în antet:** Vizibilitate în AI → `/brands/{brandId}/ai`
- **Serii:** Brand Demo; Media competitorilor
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent); adnotările din Baza de date Analyzator
- **Calcul:** ai_sov pe fiecare colectare. Media competitorilor = media ai_sov a competitorilor validați.
- **Actualizare:** săptămânal
- **Notă:** Nou: adnotări pe grafic (dată, etichetă, autor), introduse de echipa agenției din ecranul Analize și acțiuni. Butoanele 28 de zile și 90 de zile și tabelul alternativ rămân.

### 2.5 Ce s-a schimbat

- **Componentă:** Carduri de semnal
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Trei semnale: cea mai mare variație favorabilă, cea mai mare variație nefavorabilă și următoarea decizie.
- **Sursă:** Calcul intern peste indicatorii perioadei; Baza de date Analyzator pentru decizie
- **Calcul:** Oportunitate = indicatorul cu cea mai mare variație favorabilă. Risc = cea mai mare variație nefavorabilă. Decizie = prima acțiune deschisă din ultima analiză publicată.
- **Actualizare:** la încărcare
- **Notă:** Logica există. Nou: fiecare card are un titlu scurt și o propoziție explicativă scrisă de echipă sau generată și apoi aprobată.

### 2.6 Vizibilitate pe platforme AI

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Rata de mențiune pe fiecare platformă, din răspunsurile valide ale perioadei.
- **Link în antet:** Toate platformele → `/brands/{brandId}/ai`
- **Elemente:** Gemini; ChatGPT; Perplexity; Copilot; AI Mode; AI Overviews
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_mention_rate grupat pe engine.
- **Actualizare:** săptămânal
- **Notă:** Azi sunt colectate Gemini și AI Overviews. Celelalte patru platforme apar după activarea lor în SEOmonitor; până atunci rândul afișează Fără date, nu zero.

### 2.7 Căutări și trafic

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Clickuri din rezultatele Google, pe zi, față de perioada anterioară.
- **Notă sub conținut:** Datele despre căutări sosesc cu o întârziere de două până la trei zile. Zilele lipsă apar ca gol.
- **Link în antet:** Căutări și SEO → `/brands/{brandId}/seo`
- **Serii:** Perioada aleasă; Perioada anterioară
- **Sursă:** Google Search Console API, searchanalytics.query
- **Calcul:** clicks pe dimensiunea date, două serii: perioada aleasă și perioada de comparație aliniată pe ziua din interval.
- **Actualizare:** zilnic
- **Notă:** Nou: suprapunerea perioadei de comparație ca linie punctată.

### 2.8 Social listening

- **Componentă:** Grafic inel
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Sentimentul mențiunilor, după revizuirea umană.
- **Notă sub conținut:** 36 de mențiuni așteaptă încă revizuirea și nu intră în procente.
- **Link în antet:** Mențiuni → `/brands/{brandId}/listening`
- **Elemente:** Pozitiv; Neutru; Negativ
- **Sursă:** Planable Listening, importul existent + revizuirile din Baza de date Analyzator
- **Calcul:** Distribuție pe mențiunile cu review_state = revizuit.
- **Actualizare:** la fiecare revizuire

### 2.9 Competitori

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cota de voce în AI, în setul în vigoare.
- **Link în antet:** Toată comparația → `/brands/{brandId}/competition`
- **Elemente:** Brand Demo; Competitor A; Competitor B; Competitor C
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_sov pe fiecare entitate din setul de competitori validat.
- **Actualizare:** săptămânal

### 2.10 Acoperirea datelor

- **Componentă:** Listă de verificări
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cât din perioadă este acoperit de fiecare sursă.
- **Link în antet:** Starea datelor → `/brands/{brandId}/sources`
- **Elemente:** Răspunsuri AI; Căutări Google; Trafic pe site; Mențiuni
- **Sursă:** Baza de date Analyzator, jurnalul de importuri
- **Calcul:** Pe sursă: zile cu date / zile din interval. Stare: Complet la 100 %, Parțial sub 100 %, Indisponibil fără date.
- **Actualizare:** după fiecare import
- **Notă:** Înlocuiește mesajul din bara de sus, Nicio sursă nu a importat date încă, cu o stare pe fiecare sursă.

### 2.11 Prioritățile următoare

- **Componentă:** Listă de carduri
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cel mult trei acțiuni deschise din ultima analiză publicată.
- **Link în antet:** Toate acțiunile → `/brands/{brandId}/insights`
- **Sursă:** Baza de date Analyzator, acțiunile ultimei analize publicate
- **Calcul:** Primele 3 acțiuni cu stare Deschis, ordonate după prioritate, apoi termen.
- **Actualizare:** la încărcare

### 2.12 Interpretarea AdSymphony

- **Componentă:** Text
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cea mai recentă analiză publicată de echipă.
- **Link în antet:** Vezi toate analizele → `/brands/{brandId}/insights`
- **Sursă:** Baza de date Analyzator, analiza publicată cea mai recentă
- **Calcul:** Primele paragrafe ale analizei, cu autor și dată.
- **Actualizare:** la publicare

---

## 3. Vizibilitate în AI

- **Rută:** `/brands/{brandId}/ai`
- **Grup în meniu:** Vizibilitate
- **Titlu:** Vizibilitate în AI
- **Text introductiv:** Cum apare brandul în răspunsurile asistenților AI, pe aceleași întrebări rulate repetat.
- **Filtre:** Perioadă, Comparație, Platformă (implicit: Toate platformele), Grup de întrebări (implicit: Toate grupurile)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, rata pe platformă, tendințele, subiecte și competitori, surse citate, Answer Explorer. Se adaugă: pâlnia de la răspuns la recomandare, tipurile de surse citate și lista întrebărilor pierdute.

### 3.1 Carduri de indicatori

- **Așezare:** un rând, 6 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Rata de mențiune | AI Mention Rate | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | răspunsuri valide cu brandul menționat / răspunsuri valide × 100. | săptămânal |
| Rata de recomandare | AI Recommendation Rate | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | răspunsuri valide în care brandul este marcat ca recomandat / răspunsuri valide × 100. | săptămânal |
| Citarea site-ului propriu | Owned Citation Rate | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | răspunsuri valide care citează un domeniu propriu / răspunsuri valide × 100. Lista domeniilor proprii vine din configurarea brandului. | săptămânal |
| Cota de voce în AI | AI SoV în setul urmărit | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | mențiuni brand / (mențiuni brand + mențiuni competitori validați) × 100. | săptămânal |
| Răspunsuri valide | baza de calcul | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | COUNT răspunsuri cu status valid. Acoperire = valide / așteptate. | săptămânal |
| AI Overviews | rata de mențiune | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | ai_mention_rate filtrat pe engine = AI Overviews. | săptămânal |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 3.2 De la răspuns la recomandare (nou)

- **Componentă:** Pâlnie
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Câte dintre răspunsurile valide ajung să pomenească, să recomande și să citeze brandul.
- **Pași:** Răspunsuri valide → Menționează brandul → Îl recomandă → Citează site-ul propriu
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** Patru numărători pe aceleași răspunsuri valide: total, mentioned = true, recommended = true, owned_citation = true. Procentul afișat este față de pasul anterior.
- **Actualizare:** săptămânal
- **Notă:** Folosește câmpurile care alimentează deja cele trei rate. Nu cere date noi.

### 3.3 Tendințe pe platformă

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Rata de mențiune pe fiecare platformă, la fiecare colectare săptămânală.
- **Notă sub conținut:** O săptămână fără răspunsuri colectate apare ca gol în linie.
- **Serii:** Gemini; ChatGPT; Perplexity; AI Overviews
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_mention_rate pe engine și pe colectare.
- **Actualizare:** săptămânal
- **Notă:** Butonul Vezi ca tabel și selecția de serii rămân.

### 3.4 Rata de mențiune pe platformă

- **Componentă:** Tabel
- **Așezare:** 7 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Apasă pe o platformă ca să filtrezi restul paginii.
- **Coloane:** Platformă; Rată (numeric, aliniat la dreapta); Variație (numeric, aliniat la dreapta); Răspunsuri valide (numeric, aliniat la dreapta); Acoperire
- **Exemplu de rând:** Gemini | 18,8 % | +2,1 p.p. | 261 / 261 | Complet
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_mention_rate, variația în puncte procentuale și valide / așteptate, pe engine.
- **Actualizare:** săptămânal
- **Notă:** Platformele fără colectare afișează starea De activat și Fără date în loc de valori. Cifrele din machetă pentru ele sunt doar de exemplu.

### 3.5 Cine este citat în răspunsuri (nou)

- **Componentă:** Grafic inel
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Tipurile de surse pe care se sprijină răspunsurile AI din categorie.
- **Elemente:** Retaileri; Publicații și presă; Forumuri și comunități; Site-uri ale competitorilor; Site-ul propriu; Altele
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) (domeniile citate) + Baza de date Analyzator (clasificarea domeniilor)
- **Calcul:** Fiecare domeniu citat primește un tip dintr-o tabelă de clasificare întreținută de agenție: propriu, competitor, retailer, publicație, forum, altele. Ponderea = citări ale tipului / total citări.
- **Actualizare:** săptămânal
- **Notă:** Azi există doar eticheta Terță parte. Trebuie adăugată tabela domain_type (domeniu, tip, brand_id opțional) și un ecran simplu de administrare pentru domeniile neclasificate.

### 3.6 Subiecte și competitori

- **Componentă:** Hartă de intensitate
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Rata de mențiune pe fiecare subiect din panel, pentru brand și competitori. Culoarea mai intensă înseamnă o rată mai mare.
- **Notă sub conținut:** Fără date înseamnă că subiectul nu are răspunsuri valide pentru acea entitate. Nu înseamnă zero.
- **Rânduri:** Ingrediente; Beneficii și efecte; Comparații între produse; Unde se cumpără; Preț și oferte; Probleme și reclamații
- **Coloane:** Brand Demo; Competitor A; Competitor B; Competitor C
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_mention_rate pe grup de întrebări și pe entitate. Sub fiecare subiect: n = răspunsuri valide și acoperirea.
- **Actualizare:** săptămânal
- **Notă:** Componenta există. Se păstrează coloana brandului în culoarea de accent și competitorii în verde.

### 3.7 Întrebări pierdute (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Întrebări la care apare cel puțin un competitor, iar brandul nu. Sunt punctul de plecare pentru conținut nou.
- **Coloane:** Întrebare; Platformă; Competitori prezenți; Căutări lunare (numeric, aliniat la dreapta); Pagină proprie potrivită; Stare
- **Exemplu de rând:** care este cel mai bun produs din categorie | Gemini, AI Overviews | Competitor A, Competitor B | 9.900 | Nu există | De acoperit
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) (răspunsuri) + SEOmonitor, rank tracker (importul existent) (volume) + Google Search Console API, searchanalytics.query (pagini)
- **Calcul:** Întrebări cu mentioned(brand) = false și mentioned(oricare competitor) = true în ultima colectare. Volumul vine din cuvântul-cheie asociat. Pagina potrivită = pagina proprie cu cele mai multe afișări pe interogarea respectivă în Search Console; lipsa ei dă Nu există.
- **Actualizare:** săptămânal
- **Notă:** Starea este editabilă de agenție și se leagă de o acțiune din Analize și acțiuni. Aceeași logică alimentează secțiunea Unde apare competiția și noi lipsim din ecranul Competiție.

### 3.8 Surse citate

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Domeniile pe care se sprijină răspunsurile AI, cu numărul de răspunsuri valide în care apar.
- **Coloane:** Domeniu; Tip; Răspunsuri (numeric, aliniat la dreapta); Pondere; Variație (numeric, aliniat la dreapta)
- **Exemplu de rând:** retailer-unu.ro | Retailer | 2.542 | 90 % | +2 %
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** COUNT răspunsuri valide în care apare domeniul, pondere din totalul răspunsurilor valide, variație față de perioada de comparație.
- **Actualizare:** săptămânal
- **Notă:** Coloanele noi sunt Tip (vezi clasificarea domeniilor) și Variație.

### 3.9 Answer Explorer

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Întrebările din panel și răspunsurile primite. Deschide un răspuns ca să vezi textul, brandurile și citările.
- **Coloane:** Întrebare; Platformă; Colectat la; Grup; Brandul; Competitori
- **Exemplu de rând:** ce ingrediente contează la un astfel de produs | Gemini | 23 nov. 2026 | Ingrediente | Recomandat | Competitor A
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** Lista răspunsurilor, cu starea brandului: Recomandat, Menționat sau Nemenționat.
- **Actualizare:** săptămânal
- **Notă:** Componenta există. Nou: coloana Competitori și filtrul rapid Doar întrebările pierdute. Panoul de detaliu (text sanitizat, branduri, citări) rămâne neschimbat.

---

## 4. Căutări și SEO

- **Rută:** `/brands/{brandId}/seo`
- **Grup în meniu:** Vizibilitate
- **Titlu:** Căutări și SEO
- **Text introductiv:** Prezența în Google: cât de căutat este brandul, pe ce poziții apare și ce subiecte acoperă competitorii înaintea lui.
- **Filtre:** Perioadă, Comparație, Cuvinte-cheie (implicit: Toate), Dispozitiv (implicit: Mobil și desktop)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, Keywords urmărite, Landing pages din search, Content gaps. Se adaugă: poziția medie, cota de căutare, brand față de non-brand, distribuția pozițiilor, interogările de top.

### 4.1 Carduri de indicatori

- **Așezare:** un rând, 7 carduri pe două rânduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Clickuri | Clicks | Existent | Google Search Console API, searchanalytics.query | SUM(clicks) pe perioadă. | zilnic |
| Afișări | Impressions | Existent | Google Search Console API, searchanalytics.query | SUM(impressions) pe perioadă. | zilnic |
| Rata de click | CTR | Existent | Google Search Console API, searchanalytics.query | SUM(clicks) / SUM(impressions) × 100. Nu se face media valorilor zilnice. | zilnic |
| Poziția medie | Average position | **Nou** | Google Search Console API, searchanalytics.query | Poziția medie ponderată cu afișările: SUM(position × impressions) / SUM(impressions). *Scăderea este favorabilă: culoarea verde se aplică la variație negativă.* | zilnic |
| Vizibilitate | scor de vizibilitate, ultima observație | Existent | SEOmonitor, rank tracker (importul existent) | Ultima observație din perioadă. *Definiție provizorie, ca în aplicația actuală: unitatea se confirmă pe payloadul SEOmonitor.* | zilnic |
| Cuvinte în Top 3 | ultima observație | Existent | SEOmonitor, rank tracker (importul existent) | COUNT cuvinte cu rank mobil între 1 și 3 la ultima observație. | zilnic |
| Cuvinte în Top 10 | ultima observație | Existent | SEOmonitor, rank tracker (importul existent) | COUNT cuvinte cu rank mobil între 1 și 10 la ultima observație. | zilnic |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 4.2 Clickuri din căutări (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Pe zi, față de perioada anterioară.
- **Serii:** Perioada aleasă; Perioada anterioară
- **Sursă:** Google Search Console API, searchanalytics.query
- **Calcul:** clicks pe date. Comutator între Clickuri, Afișări și Rata de click pe același grafic.
- **Actualizare:** zilnic
- **Notă:** Nou: graficul cu comutator de indicator și suprapunerea perioadei de comparație.

### 4.3 Distribuția pozițiilor (nou)

- **Componentă:** Grafic cu bare stivuite
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Câte cuvinte urmărite sunt în fiecare interval de poziții, săptămână de săptămână.
- **Serii:** Top 3; Pozițiile 4-10; Pozițiile 11-20; Peste 20; Fără poziție
- **Sursă:** SEOmonitor, rank tracker (importul existent)
- **Calcul:** La ultima observație a fiecărei săptămâni, COUNT cuvinte pe intervalele de rank mobil: 1-3, 4-10, 11-20, peste 20, fără rank.
- **Actualizare:** săptămânal

### 4.4 Cota de căutare (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Căutările după brand, raportate la căutările după toate brandurile din set.
- **Notă sub conținut:** Indicator de direcție: arată interesul pentru brand, nu vânzările.
- **Elemente:** Competitor A; Brand Demo; Competitor B; Competitor C
- **Sursă:** SEOmonitor, rank tracker (importul existent) (volumele de căutare lunare)
- **Calcul:** Volum lunar pe cuvintele de brand ale entității / suma volumelor de brand ale tuturor entităților din set × 100.
- **Actualizare:** lunar, la actualizarea volumelor
- **Notă:** Cere o listă de cuvinte de brand pentru brand și pentru fiecare competitor, adăugată în configurarea brandului și urmărită în SEOmonitor. Fără ea, blocul afișează starea goală cu explicație.

### 4.5 Căutări de brand și căutări generice (nou)

- **Componentă:** Grafic inel
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** De unde vin clickurile: de la oameni care caută brandul sau de la oameni care caută un subiect.
- **Elemente:** Căutări de brand; Căutări generice
- **Sursă:** Google Search Console API, searchanalytics.query, dimensiunea query
- **Calcul:** Interogările care conțin unul dintre termenii de brand (expresie regulată din configurarea brandului) sunt de brand; restul sunt generice. Se adună clickurile pe fiecare grup.
- **Actualizare:** zilnic
- **Notă:** Search Console ascunde o parte din interogări. Diferența față de totalul de clickuri se afișează ca Nespecificat, nu se redistribuie.

### 4.6 Cuvinte-cheie urmărite

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Poziția în Google, la ultima observație din perioadă. Cuvintele fără poziție apar ultimele la sortare.
- **Coloane:** Cuvânt-cheie; Volum (numeric, aliniat la dreapta); Poziție mobil (numeric, aliniat la dreapta); Poziție desktop (numeric, aliniat la dreapta); Tendință mobil (numeric, aliniat la dreapta); Competitor prezent
- **Exemplu de rând:** ingredient principal | 9.900 | 4 | 6 | +3 poziții | Competitor A (2)
- **Sursă:** SEOmonitor, rank tracker (importul existent)
- **Calcul:** Tabelul existent. Coloana Competitor prezent arată acum și poziția competitorului, în paranteză.
- **Actualizare:** zilnic

### 4.7 Ce caută oamenii (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Interogările reale care au adus afișări și clickuri din Google.
- **Coloane:** Interogare; Tip; Clickuri (numeric, aliniat la dreapta); Afișări (numeric, aliniat la dreapta); Rata de click (numeric, aliniat la dreapta); Poziție (numeric, aliniat la dreapta)
- **Exemplu de rând:** brand demo | Brand | 512 | 4.210 | 12,2 % | 1,1
- **Sursă:** Google Search Console API, searchanalytics.query, dimensiunea query
- **Calcul:** Primele interogări după clickuri, cu tipul calculat prin aceeași expresie regulată de brand.
- **Actualizare:** zilnic

### 4.8 Pagini de destinație din căutări

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Rezultatele din căutări, pe pagină. Evenimentele cheie apar doar când maparea paginii este validată; altfel Nemapat, nu zero.
- **Coloane:** Pagină; Clickuri (numeric, aliniat la dreapta); Afișări (numeric, aliniat la dreapta); Rata de click (numeric, aliniat la dreapta); Poziție (numeric, aliniat la dreapta); Evenimente cheie
- **Exemplu de rând:** / | 612 | 22.029 | 2,8 % | 3,4 | 41
- **Sursă:** Google Search Console API, searchanalytics.query, dimensiunea page; GA4 Data API, runReport pentru evenimentele cheie
- **Calcul:** Tabelul existent, neschimbat.
- **Actualizare:** zilnic

### 4.9 Subiecte acoperite de competitori

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Cuvinte urmărite pe care un competitor este pe prima pagină, iar brandul nu.
- **Coloane:** Cuvânt-cheie; Volum (numeric, aliniat la dreapta); Competitor; Poziția lui (numeric, aliniat la dreapta); Poziția noastră (numeric, aliniat la dreapta); Recomandare
- **Exemplu de rând:** cel mai bun produs din categorie | 9.900 | Competitor A | 2 | Fără poziție | Pagină nouă de comparație
- **Sursă:** SEOmonitor, rank tracker (importul existent)
- **Calcul:** Cuvinte cu rank competitor între 1 și 10 și rank brand peste 10 sau lipsă. Recomandarea este un câmp text completat de agenție.
- **Actualizare:** zilnic
- **Notă:** Este secțiunea Content gaps, care azi nu are date. Se alimentează după ce competitorii sunt urmăriți pe aceleași cuvinte în SEOmonitor.

---

## 5. Indexare și crawling

- **Rută:** `/brands/{brandId}/indexing`
- **Grup în meniu:** Vizibilitate
- **Titlu:** Indexare și crawling
- **Text introductiv:** Ce pagini pot citi și arăta Google și asistenții AI, după ultima inspecție.
- **Filtre:** Inspecție (implicit: 24 nov. 2026), Listă (implicit: Toate URL-urile)
- **Acțiuni în antet:** Exportă CSV, Adaugă URL prioritar
- **Față de aplicația actuală:** Se păstrează: starea indexării, tabelul de URL-uri inspectate, URL-uri prioritare. Se adaugă: prospețimea accesării, accesul roboților AI, sitemap și date structurate.

### 5.1 Carduri de indicatori

- **Așezare:** un rând, 5 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| URL-uri inspectate | lista agenției și paginile cu cele mai multe clickuri | Existent | Google Search Console API, urlInspection.index.inspect | COUNT URL-uri din lista de inspecție. | săptămânal |
| În index | Google le poate arăta | Existent | Google Search Console API, urlInspection.index.inspect | COUNT cu verdict PASS. | săptămânal |
| În afara indexului | excluse sau cu erori | Existent | Google Search Console API, urlInspection.index.inspect | COUNT cu verdict FAIL sau NEUTRAL și coverageState de excludere. | săptămânal |
| Canonical diferit | Google a ales altă adresă | Existent | Google Search Console API, urlInspection.index.inspect | COUNT unde googleCanonical diferă de userCanonical. | săptămânal |
| Accesate recent | în ultimele 14 zile | **Nou** | Google Search Console API, urlInspection.index.inspect | COUNT unde lastCrawlTime este mai recent de 14 zile față de data inspecției. | săptămânal |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 5.2 Starea indexării

- **Componentă:** Grafic inel
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** După inspecția din 24 noiembrie 2026.
- **Elemente:** În index; În afara indexului; Stare necunoscută
- **Sursă:** Google Search Console API, urlInspection.index.inspect
- **Calcul:** Aceleași trei numărători ca pe carduri.
- **Actualizare:** săptămânal
- **Notă:** Nou ca grafic; datele există.

### 5.3 Prospețimea accesării (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 4 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** De când nu a mai trecut Googlebot pe fiecare pagină.
- **Notă sub conținut:** Paginile neaccesate de peste 30 de zile merită verificate: linkuri interne, sitemap, viteză.
- **Elemente:** În ultimele 7 zile; Între 8 și 14 zile; Între 15 și 30 de zile; Peste 30 de zile
- **Sursă:** Google Search Console API, urlInspection.index.inspect, câmpul lastCrawlTime
- **Calcul:** Diferența în zile între data inspecției și lastCrawlTime, grupată pe patru intervale.
- **Actualizare:** săptămânal

### 5.4 Accesul roboților AI (nou)

- **Componentă:** Listă de verificări
- **Așezare:** 4 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Ce spune fișierul robots.txt al site-ului despre roboții asistenților AI.
- **Elemente:** GPTBot și OAI-SearchBot; Google-Extended; ClaudeBot; PerplexityBot
- **Sursă:** Colector nou: citirea fișierului /robots.txt al domeniului brandului
- **Calcul:** Se descarcă robots.txt, se interpretează grupurile User-agent și regulile Allow și Disallow pentru o listă de roboți AI ținută în configurare. Stare: Permis, Blocat parțial, Blocat, Nespecificat (se aplică regula generală).
- **Actualizare:** săptămânal, odată cu inspecția
- **Notă:** Nu depinde de nicio sursă plătită. Lista de roboți trebuie să poată fi extinsă fără cod. Se păstrează istoricul, ca o schimbare să apară în Ce s-a schimbat.

### 5.5 Sitemap și date structurate (nou)

- **Componentă:** Listă de verificări
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Dacă Google primește lista de pagini și dacă înțelege tipul de conținut.
- **Elemente:** Sitemap trimis și citit; Pagini din sitemap în afara indexului; Date structurate detectate
- **Sursă:** Google Search Console API: sitemaps.list și sitemaps.get; urlInspection (richResultsResult)
- **Calcul:** Sitemap: lastDownloaded, errors, warnings și numărul de adrese. Date structurate: COUNT URL-uri cu richResultsResult.verdict = PASS și lista tipurilor detectate.
- **Actualizare:** săptămânal

### 5.6 URL-uri inspectate

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Ultima inspecție a fiecărei adrese. Motivul este cel raportat de Google, neschimbat.
- **Coloane:** URL; Prioritar; Stare; Motiv (Google); Ultima accesare; Canonical; Date structurate; Inspectat la
- **Exemplu de rând:** / | Da | În index | Trimisă și indexată | 21 nov. 2026 | Același | Organizație | 24 nov. 2026
- **Sursă:** Google Search Console API, urlInspection.index.inspect
- **Calcul:** Tabelul existent. Coloană nouă: Date structurate, din richResultsResult.
- **Actualizare:** săptămânal

### 5.7 URL-uri prioritare

- **Componentă:** Stare goală
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Paginile pe care agenția le urmărește mereu, pe lângă cele cu cele mai multe clickuri. O adresă adăugată intră la următoarea inspecție.
- **Sursă:** Baza de date Analyzator, lista de URL-uri prioritare
- **Calcul:** Listă editabilă de agenție. Textul stării goale existente rămâne când lista este goală.
- **Actualizare:** la editare

---

## 6. Trafic și conversii

- **Rută:** `/brands/{brandId}/traffic`
- **Grup în meniu:** Site
- **Titlu:** Trafic și conversii
- **Text introductiv:** Ce se întâmplă după click: vizite, acțiuni importante și calitatea măsurării.
- **Filtre:** Perioadă, Comparație, Dispozitiv (implicit: Toate)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, Canale, AI referrals, Tracking quality. Se adaugă: graficul de sesiuni, împărțirea pe dispozitive, pâlnia de implicare și evoluția vizitelor din AI.

### 6.1 Carduri de indicatori

- **Așezare:** un rând, 5 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Sesiuni | Sessions | Existent | GA4 Data API, runReport | metrica sessions pe interval. | zilnic |
| Utilizatori activi | Active users | Existent | GA4 Data API, runReport | metrica activeUsers cerută pe intervalul întreg, într-un singur raport. Zilele nu se adună. *Azi lipsește raportul pe intervalul întreg. Trebuie adăugat un apel runReport fără dimensiunea date pentru perioada aleasă și pentru cea de comparație.* | zilnic |
| Sesiuni cu implicare | Engaged sessions | Existent | GA4 Data API, runReport | metrica engagedSessions. | zilnic |
| Rata de implicare | Engagement rate | Existent | GA4 Data API, runReport | SUM(engagedSessions) / SUM(sessions) × 100, calculat din totaluri. *Azi apare ca Indicator nedefinit. Trebuie adăugată definiția în registrul de metrici.* | zilnic |
| Evenimente cheie | Key events | Existent | GA4 Data API, runReport | metrica keyEvents. | zilnic |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 6.2 Sesiuni pe zi (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 8 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Față de perioada anterioară.
- **Serii:** Perioada aleasă; Perioada anterioară
- **Sursă:** GA4 Data API, runReport
- **Calcul:** sessions pe dimensiunea date, două serii aliniate pe ziua din interval.
- **Actualizare:** zilnic

### 6.3 Dispozitive (nou)

- **Componentă:** Grafic inel
- **Așezare:** 4 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** De pe ce vin vizitele.
- **Elemente:** Mobil; Desktop; Tabletă
- **Sursă:** GA4 Data API, runReport
- **Calcul:** sessions pe dimensiunea deviceCategory.
- **Actualizare:** zilnic

### 6.4 Canale

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Sesiunile, pe grupuri de canale.
- **Elemente:** Paid Search; Paid Social; Organic Social; Referral; Organic Search; Direct; AI Assistant
- **Sursă:** GA4 Data API, runReport
- **Calcul:** sessions pe sessionDefaultChannelGroup, plus canalul AI Assistant calculat după regulile de clasificare existente.
- **Actualizare:** zilnic
- **Notă:** Nou ca grafic; tabelul Canale de mai jos rămâne.

### 6.5 De la vizită la acțiune (nou)

- **Componentă:** Pâlnie
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Câte vizite ajung să fie cu implicare și câte se încheie cu un eveniment cheie.
- **Pași:** Sesiuni → Sesiuni cu implicare → Sesiuni cu eveniment cheie
- **Sursă:** GA4 Data API, runReport
- **Calcul:** sessions, engagedSessions și sesiuni cu cel puțin un eveniment cheie (metrica sessionKeyEventRate × sessions, sau COUNT sesiuni cu keyEvents peste 0).
- **Actualizare:** zilnic

### 6.6 Canale

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Sesiuni, pondere și variație față de perioada de comparație.
- **Coloane:** Canal; Sesiuni (numeric, aliniat la dreapta); Pondere; Variație (numeric, aliniat la dreapta); Implicare (numeric, aliniat la dreapta); Evenimente cheie (numeric, aliniat la dreapta)
- **Exemplu de rând:** Paid Search | 2.002 | 60,4 % | −54,8 % | 70,7 % | 135
- **Sursă:** GA4 Data API, runReport
- **Calcul:** Tabelul existent, neschimbat. Nou: bara de pondere în celulă.
- **Actualizare:** zilnic

### 6.7 Vizite din asistenții AI (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Sesiunile venite din linkurile asistenților AI, pe săptămâni.
- **Notă sub conținut:** Arătăm doar partea identificabilă. Traficul fără referrer ajunge în Direct, iar cel din AI Overviews vine ca Google organic.
- **Serii:** chatgpt.com; perplexity.ai; gemini.google.com
- **Sursă:** GA4 Data API, runReport, dimensiunea sessionSource, filtrată cu regulile de clasificare v1
- **Calcul:** sessions pe săptămână și pe sursă, pentru sursele din lista de domenii AI.
- **Actualizare:** zilnic

### 6.8 Surse AI

- **Componentă:** Tabel
- **Așezare:** 5 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Pe perioada aleasă.
- **Coloane:** Sursă; Sesiuni (numeric, aliniat la dreapta); Evenimente cheie (numeric, aliniat la dreapta)
- **Exemplu de rând:** chatgpt.com | 8 | 1
- **Sursă:** GA4 Data API, runReport
- **Calcul:** Tabelul AI referrals existent.
- **Actualizare:** zilnic

### 6.9 Calitatea măsurării

- **Componentă:** Listă de verificări
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Verificări calculate din datele de trafic colectate. Cifrele de mai sus sunt la fel de bune ca măsurarea din spatele lor.
- **Elemente:** Evenimente cheie; Zile cu sesiuni înregistrate; Reconciliere cu totalul sursei; Trafic fără canal; Sesiuni fără pagină de destinație
- **Sursă:** GA4 Data API, runReport
- **Calcul:** Secțiunea Tracking quality existentă, cu aceleași verificări și praguri.
- **Actualizare:** la fiecare import

---

## 7. Experiența pe site

- **Rută:** `/brands/{brandId}/ux`
- **Grup în meniu:** Site
- **Titlu:** Experiența pe site
- **Text introductiv:** Cum folosesc vizitatorii site-ul: unde se blochează, unde renunță și cât citesc.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează tabelul de comportament pe dispozitiv. Se adaugă: carduri, evoluția în timp și paginile cu cele mai multe semne de frustrare.

### 7.1 Carduri de indicatori

- **Așezare:** un rând, 5 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Sesiuni cu clickuri repetate | Rage clicks | Existent | Microsoft Clarity, Data Export API | sesiuni cu RageClickCount peste 0 / sesiuni × 100. *Definiție provizorie, ca în aplicația actuală. API-ul Clarity întoarce doar ultimele 1 până la 3 zile și are o limită zilnică de cereri, deci colectarea trebuie să ruleze în fiecare zi și să păstreze istoricul în baza de date.* | zilnic |
| Sesiuni cu clickuri fără efect | Dead clicks | Existent | Microsoft Clarity, Data Export API | sesiuni cu DeadClickCount peste 0 / sesiuni × 100. | zilnic |
| Sesiuni cu întoarcere rapidă | Quick backs | Existent | Microsoft Clarity, Data Export API | sesiuni cu QuickbackClick peste 0 / sesiuni × 100. | zilnic |
| Adâncimea medie de derulare | Scroll depth | Existent | Microsoft Clarity, Data Export API | media ScrollDepth, ponderată cu numărul de sesiuni. | zilnic |
| Timp activ mediu | Engagement time | **Nou** | Microsoft Clarity, Data Export API | media EngagementTime (timp activ), ponderată cu sesiunile. *Se confirmă pe payload că metrica este disponibilă pentru proiect.* | zilnic |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 7.2 Comportament pe dispozitiv

- **Componentă:** Hartă de intensitate
- **Așezare:** 7 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Aceiași indicatori, pe tipul de dispozitiv.
- **Rânduri:** Sesiuni cu clickuri repetate; Sesiuni cu clickuri fără efect; Sesiuni cu întoarcere rapidă; Adâncimea medie de derulare
- **Coloane:** Toate; Desktop; Mobil; Tabletă
- **Sursă:** Microsoft Clarity, Data Export API, dimensiunea Device
- **Calcul:** Tabelul existent, afișat ca hartă de intensitate.
- **Actualizare:** zilnic

### 7.3 Evoluția semnelor de frustrare (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Ponderea sesiunilor cu clickuri repetate și cu clickuri fără efect, pe săptămâni.
- **Serii:** Clickuri fără efect; Clickuri repetate
- **Sursă:** Microsoft Clarity, Data Export API + istoricul păstrat în Baza de date Analyzator
- **Calcul:** Media săptămânală a valorilor zilnice colectate.
- **Actualizare:** zilnic
- **Notă:** Posibil doar dacă valorile zilnice sunt salvate, pentru că API-ul nu dă istoric.

### 7.4 Pagini cu cele mai multe semne de frustrare (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Unde merită să se uite echipa de site prima dată.
- **Coloane:** Pagină; Sesiuni (numeric, aliniat la dreapta); Clickuri fără efect; Clickuri repetate; Derulare medie (numeric, aliniat la dreapta); De verificat
- **Exemplu de rând:** /de-unde-cumpar | 412 | 21,4 % | 9,1 % | 38 % | Lista de magazine pare un buton, dar nu se poate apăsa
- **Sursă:** Microsoft Clarity, Data Export API, dimensiunea URL
- **Calcul:** Pe pagină: sesiuni, pondere cu DeadClickCount peste 0, pondere cu RageClickCount peste 0, ScrollDepth mediu. Coloana De verificat este text scris de agenție.
- **Actualizare:** zilnic
- **Notă:** Se sortează implicit după clickuri fără efect și se afișează doar paginile cu peste 50 de sesiuni.

---

## 8. Social media

- **Rută:** `/brands/{brandId}/social`
- **Grup în meniu:** Comunicare
- **Titlu:** Social media
- **Text introductiv:** Ce publică brandul pe conturile proprii, cum reacționează publicul și cum arată față de competitori.
- **Filtre:** Perioadă, Comparație, Platformă (implicit: Toate platformele)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, Performanța conținutului, Calendar, Competiție publică. Se adaugă: evoluția urmăritorilor, interacțiunile pe format, cele mai bune momente de publicare și rata de interacțiune pe postare.

### 8.1 Carduri de indicatori

- **Așezare:** un rând, 6 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Postări | publicate în perioadă | Existent | Planable, importul de analytics existent | COUNT postări cu data publicării în interval. | zilnic |
| Urmăritori | toate conturile | Existent | Planable, importul de analytics existent | Valoarea de la ultima zi din interval, însumată pe conturi. | zilnic |
| Creștere netă | urmăritori câștigați minus pierduți | Existent | Planable, importul de analytics existent | urmăritori la sfârșitul intervalului minus urmăritori la început. | zilnic |
| Interacțiuni | reacții, comentarii, distribuiri, salvări | Existent | Planable, importul de analytics existent | SUM(interacțiuni) pe postările publicate în interval. | zilnic |
| Interacțiuni pe postare | media perioadei | **Nou** | Planable, importul de analytics existent | SUM(interacțiuni) / COUNT(postări). Postările mai noi de 7 zile sunt excluse din medie. | zilnic |
| Reach | persoane atinse | Existent | Planable, importul de analytics existent | Fără calcul. *Starea goală existentă rămâne: reach-ul zilnic nu se poate aduna între zile, iar sursa nu dă un total pe perioadă.* | zilnic |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 8.2 Evoluția urmăritorilor (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Pe fiecare platformă, pe săptămâni.
- **Serii:** Instagram; Facebook
- **Sursă:** Planable, importul de analytics existent
- **Calcul:** Urmăritori la sfârșitul fiecărei săptămâni, pe platformă.
- **Actualizare:** zilnic

### 8.3 Interacțiuni pe postare, după format (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Ce tip de conținut strânge cele mai multe reacții.
- **Elemente:** Video scurt; Carusel; Imagine; Text și link
- **Sursă:** Planable, importul de analytics existent, etichetele de format din Planable
- **Calcul:** Media interacțiunilor pe postare, grupată după formatul postării.
- **Actualizare:** zilnic
- **Notă:** Azi apare mesajul că nu există date pentru Topic și format. Cere ca postările să aibă etichetă de format în Planable sau ca formatul să fie dedus din tipul de media.

### 8.4 Când reacționează publicul (nou)

- **Componentă:** Hartă de intensitate
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Interacțiunile medii pe postare, după ziua și intervalul orar al publicării.
- **Notă sub conținut:** Calculat pe ultimele 90 de zile, ca fiecare interval să aibă destule postări. Fără date înseamnă că nu s-a publicat în acel interval.
- **Rânduri:** Luni; Marți; Miercuri; Joi; Vineri; Sâmbătă; Duminică
- **Coloane:** 08-11; 11-14; 14-17; 17-20; 20-23
- **Sursă:** Planable, importul de analytics existent
- **Calcul:** Media interacțiunilor pe postare, grupată pe ziua săptămânii și pe interval de 3 ore al datei de publicare, fus orar Europe/Bucharest. Fereastră fixă de 90 de zile, indiferent de perioada aleasă.
- **Actualizare:** zilnic
- **Notă:** Celulele cu mai puțin de 2 postări afișează Fără date.

### 8.5 Performanța conținutului

- **Componentă:** Listă de carduri
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Postările publicate în perioadă. Postările mai noi de 7 zile sunt marcate: nu au avut încă timp să acumuleze reacții.
- **Sursă:** Planable, importul de analytics existent
- **Calcul:** Componenta existentă, cu vederile Carduri și Tabel. Nou pe card: formatul postării lângă platformă.
- **Actualizare:** zilnic

### 8.6 Competiție publică

- **Componentă:** Tabel
- **Așezare:** 8 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Date publice ale competitorilor. Reach-ul competitorilor nu este public și nu se estimează.
- **Coloane:** Brand; Postări pe săptămână (numeric, aliniat la dreapta); Urmăritori (numeric, aliniat la dreapta); Interacțiuni pe postare (numeric, aliniat la dreapta); La data
- **Exemplu de rând:** Brand Demo | 3,8 | 10.012 | 2.836 | 23 nov. 2026
- **Sursă:** Planable, importul de analytics existent, datele publice ale competitorilor
- **Calcul:** Tabelul existent. Nou: primul rând este brandul, pentru comparație directă.
- **Actualizare:** săptămânal

### 8.7 Calendar

- **Componentă:** Tabel
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Publicările observate, cu data efectivă.
- **Coloane:** Data; Platforme; Postări
- **Exemplu de rând:** 19 nov. | Instagram, Facebook | 3
- **Sursă:** Planable, importul de analytics existent
- **Calcul:** Secțiunea Calendar existentă.
- **Actualizare:** zilnic

---

## 9. Social listening

- **Rută:** `/brands/{brandId}/listening`
- **Grup în meniu:** Comunicare
- **Titlu:** Social listening
- **Text introductiv:** Mențiunile publice despre brand, cu sentimentul verificat de echipa AdSymphony.
- **Filtre:** Perioadă, Comparație, Sentiment (implicit: Toate), Autor (implicit: Toți), Sursă (implicit: Toate sursele)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, Mențiuni pe zi, Voci principale, Distribuția sentimentului, Competiție în Listening, Topicuri, lista de mențiuni cu marcarea pentru farmacovigilență. Se adaugă: coada de revizuire, sursele pe tip și alertele.

### 9.1 Carduri de indicatori

- **Așezare:** un rând, 5 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Mențiuni | externe, în perioadă | Existent | Planable Listening, importul existent | COUNT mențiuni eligibile: externe, în limba română, cu data în interval. *Când sursa nu răspunde, cardul afișează starea existentă: Sursa nu a răspuns la interogare, fără zero.* | zilnic |
| Interacțiuni | la mențiunile externe | Existent | Planable Listening, importul existent | SUM(interacțiuni) pe mențiunile eligibile. | zilnic |
| Sentiment pozitiv | din mențiunile revizuite | Existent | Planable Listening, importul existent + Baza de date Analyzator | revizuite pozitive / revizuite × 100. | la fiecare revizuire |
| De revizuit | mențiuni în așteptare | **Nou** | Baza de date Analyzator | COUNT mențiuni eligibile cu review_state = nerevizuit. *Pentru rolul de client cardul este doar informativ. Pentru rolul de agenție, cardul duce la coada de revizuire.* | la fiecare revizuire |
| Timp până la revizuire | mediana perioadei | **Nou** | Baza de date Analyzator | Mediana diferenței dintre momentul revizuirii și momentul importului, pe mențiunile revizuite în interval. | la fiecare revizuire |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 9.2 Mențiuni pe zi

- **Componentă:** Grafic cu bare stivuite
- **Așezare:** 8 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Pe rețea. Golurile sunt zile pe care colectarea nu le-a citit complet; nu înseamnă zero.
- **Serii:** Instagram; Facebook; Web și presă; Forumuri
- **Sursă:** Planable Listening, importul existent
- **Calcul:** COUNT mențiuni eligibile pe zi și pe rețea. Comutatorul Total și Pe rețea rămâne.
- **Actualizare:** zilnic

### 9.3 Distribuția sentimentului

- **Componentă:** Grafic inel
- **Așezare:** 4 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Doar mențiunile verificate de un om.
- **Notă sub conținut:** Sentimentul automat al sursei, neverificat: 71 % pozitiv, 22 % neutru, 7 % negativ.
- **Elemente:** Pozitiv; Neutru; Negativ
- **Sursă:** Planable Listening, importul existent + revizuirile din Baza de date Analyzator
- **Calcul:** Stânga: distribuția revizuită. Sub grafic: distribuția automată a sursei, pentru comparație, marcată Neverificat.
- **Actualizare:** la fiecare revizuire

### 9.4 De unde vin mențiunile (nou)

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Tipul de sursă, în perioada aleasă.
- **Notă sub conținut:** Mențiunile venite de la sursă fără text și fără link sunt numărate, dar nu pot fi afișate sau revizuite.
- **Elemente:** Rețele sociale; Presă online; Forumuri; Bloguri; Recenzii
- **Sursă:** Planable Listening, importul existent
- **Calcul:** COUNT mențiuni eligibile pe tipul de sursă raportat de Planable.
- **Actualizare:** zilnic
- **Notă:** Multe mențiuni de pe web vin azi fără text și fără link. De evaluat Awario ca a doua sursă pentru web și presă, cu text complet, dacă abonamentul permite accesul prin API.

### 9.5 Teme urmărite

- **Componentă:** Grafic cu bare orizontale
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Conversațiile despre temele categoriei, fără să fie despre brand.
- **Notă sub conținut:** Sentimentul temelor este cel automat și este despre temă, nu despre brand.
- **Elemente:** Problema de bază; Ingredientul principal; Prevenție și stil de viață; Alternative naturale
- **Sursă:** Planable Listening, importul existent, topicurile urmărite
- **Calcul:** COUNT mențiuni pe topic. Secțiunea Topicuri existentă, afișată ca grafic.
- **Actualizare:** zilnic

### 9.6 Voci principale

- **Componentă:** Tabel
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Autorii externi cu cele mai multe mențiuni, apoi cu cele mai multe interacțiuni.
- **Coloane:** Autor; Rețea; Mențiuni (numeric, aliniat la dreapta); Interacțiuni (numeric, aliniat la dreapta)
- **Exemplu de rând:** Cont de sănătate și sport | Instagram | 9 | 1.204
- **Sursă:** Planable Listening, importul existent
- **Calcul:** Secțiunea existentă. Conturile proprii ale brandului nu apar.
- **Actualizare:** zilnic

### 9.7 Competiție în listening

- **Componentă:** Tabel
- **Așezare:** 6 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Brandul și competitorii, pe aceleași cuvinte urmărite și aceeași perioadă.
- **Coloane:** Brand; Mențiuni (numeric, aliniat la dreapta); Cota de voce; Variație (numeric, aliniat la dreapta)
- **Exemplu de rând:** Brand Demo | 124 | 26 % | −9 %
- **Sursă:** Planable Listening, importul existent
- **Calcul:** Secțiunea existentă. Nou: coloana Cota de voce = mențiuni entitate / mențiuni totale ale setului.
- **Actualizare:** zilnic

### 9.8 Mențiuni

- **Componentă:** Listă de carduri
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Cele mai recente mențiuni eligibile. Sentimentul este etichetat de un om; Nerevizuit înseamnă că încă nu a fost verificat.
- **Sursă:** Planable Listening, importul existent + Baza de date Analyzator
- **Calcul:** Lista existentă, cu butonul Marchează pentru farmacovigilență păstrat. Nou: sentimentul și starea revizuirii într-o singură etichetă.
- **Actualizare:** zilnic
- **Notă:** Fluxul de farmacovigilență rămâne neschimbat și se aliniază cu procedura clientului.

### 9.9 Alerte (nou)

- **Componentă:** Listă de verificări
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Reguli care anunță echipa când se întâmplă ceva neobișnuit.
- **Elemente:** Creștere bruscă a mențiunilor; Mențiune negativă cu ecou mare; Mențiune marcată pentru farmacovigilență; Sursa nu a răspuns
- **Sursă:** Baza de date Analyzator, tabelă nouă de reguli de alertă
- **Calcul:** Fiecare regulă are: tip, prag, fereastră, destinatari, canal (e-mail), stare. Evaluarea rulează după fiecare import și după fiecare revizuire.
- **Actualizare:** după fiecare import
- **Notă:** Prima versiune: patru tipuri fixe de reguli, cu prag și destinatari editabili de agenție. Trimiterea prin e-mail, cu link către mențiune.

---

## 10. Paid media

- **Rută:** `/brands/{brandId}/paid`
- **Grup în meniu:** Comunicare
- **Titlu:** Paid media
- **Text introductiv:** Cât s-a cheltuit, ce a adus și cum stă bugetul față de plan.
- **Filtre:** Perioadă, Comparație, Platformă (implicit: Toate platformele), Monedă (implicit: EUR)
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: cardurile, Buget și pacing, Evoluție, Performanță pe zi. Se adaugă: împărțirea pe platforme, tabelul agregat pe campanie și texte introductive, care azi lipsesc.

### 10.1 Carduri de indicatori

- **Așezare:** un rând, 6 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Cost | Spend | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | SUM(spend) în moneda exportului. | la fiecare import |
| Afișări | Impressions | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | SUM(impressions). | la fiecare import |
| Clickuri | toate clickurile | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | SUM(clicks). | la fiecare import |
| Rata de click | CTR | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | SUM(clicks) / SUM(impressions) × 100. | la fiecare import |
| Cost pe click | CPC | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | SUM(spend) / SUM(clicks). | la fiecare import |
| Conversii | raportate de platformă | Existent | Exporturile platformelor de publicitate (Meta Ads azi), importul existent | Fără calcul. *Starea goală existentă: campaniile din filtre nu raportează conversii. La fel pentru cost pe conversie.* | la fiecare import |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 10.2 Buget și ritm de cheltuire

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Cheltuiala cumulată față de bugetul aprobat. Linia punctată este un reper, nu un verdict.
- **Notă sub conținut:** Buget aprobat pentru perioadă: 3.000 EUR. Cheltuit până la 21 noiembrie: 2.290 EUR, adică 76 %.
- **Serii:** Cheltuit cumulat (EUR); Ritm liniar către buget
- **Sursă:** Exporturile platformelor de publicitate (Meta Ads azi), importul existent + bugetul introdus de agenție în Baza de date Analyzator
- **Calcul:** SUM cumulativ al spend pe zi. Ritmul liniar = buget / zile × ziua curentă.
- **Actualizare:** la fiecare import
- **Notă:** Când nu există buget introdus, se afișează starea goală existentă: Fără buget aprobat. Trebuie un formular simplu de introducere a bugetului pe perioadă și platformă.

### 10.3 Cheltuială pe platformă (nou)

- **Componentă:** Grafic inel
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Cum se împarte bugetul.
- **Elemente:** Meta Ads; Google Ads; TikTok Ads
- **Sursă:** Exporturile platformelor de publicitate (Meta Ads azi), importul existent
- **Calcul:** SUM(spend) pe platformă.
- **Actualizare:** la fiecare import
- **Notă:** Azi se importă doar Meta Ads. Google Ads și TikTok Ads apar după adăugarea importurilor lor; până atunci graficul arată o singură platformă.

### 10.4 Campanii, pe toată perioada (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Câte un rând pe campanie, cu totalurile perioadei.
- **Coloane:** Campanie; Platformă; Obiectiv; Cost (EUR) (numeric, aliniat la dreapta); Afișări (numeric, aliniat la dreapta); Clickuri (numeric, aliniat la dreapta); Rata de click (numeric, aliniat la dreapta); Cost pe click (numeric, aliniat la dreapta); Pondere din buget
- **Exemplu de rând:** Notorietate, video | Meta Ads | Vizionări video | 860,20 | 1.204.300 | 6.120 | 0,5 % | 0,14 | 38 %
- **Sursă:** Exporturile platformelor de publicitate (Meta Ads azi), importul existent
- **Calcul:** Aceleași rânduri zilnice ca în Performanță pe zi, agregate pe campanie: SUM pentru cost, afișări și clickuri; ratele se recalculează din totaluri. Numele afișat este o etichetă scurtă introdusă de agenție; numele tehnic al campaniei rămâne dedesubt.
- **Actualizare:** la fiecare import

### 10.5 Performanță pe zi

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Câte un rând pe zi, platformă, cont și campanie, în moneda și fusul orar ale exportului. N/A înseamnă că metrica nu se aplică campaniei, nu zero.
- **Coloane:** Data; Platformă; Campanie; Cost (EUR) (numeric, aliniat la dreapta); Afișări (numeric, aliniat la dreapta); Clickuri (numeric, aliniat la dreapta); Rata de click (numeric, aliniat la dreapta); Cost pe click (numeric, aliniat la dreapta); Conversii
- **Exemplu de rând:** 18 nov. 2026 | Meta Ads | Interacțiuni cu postările | 26,59 | 2.000 | 56 | 2,8 % | 0,47 | N/A
- **Sursă:** Exporturile platformelor de publicitate (Meta Ads azi), importul existent
- **Calcul:** Tabelul existent, neschimbat. Antetul cu Date până la, Importat la, Monedă și Fus orar al exportului rămâne deasupra cardurilor.
- **Actualizare:** la fiecare import

---

## 11. Competiție

- **Rută:** `/brands/{brandId}/competition`
- **Grup în meniu:** Piață
- **Titlu:** Competiție
- **Text introductiv:** Brandul față de setul de competitori, pe aceleași surse, aceleași definiții și aceeași perioadă.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Exportă CSV
- **Față de aplicația actuală:** Se păstrează: Matricea comparativă, Unde apare competiția și noi lipsim, Reclamele competitorilor. Se adaugă: cota de voce pe canale și evoluția ei.

### 11.1 Carduri de indicatori

- **Așezare:** un rând, 4 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Locul în AI | după cota de voce | Existent | SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) | Rang după ai_sov. | săptămânal |
| Locul în căutări | după cota de căutare | **Nou** | SEOmonitor, rank tracker (importul existent) | Rang după share_of_search. | lunar |
| Locul în conversații | după mențiuni | **Nou** | Planable Listening, importul existent | Rang după numărul de mențiuni eligibile. | zilnic |
| Locul în social media | după interacțiuni pe postare | **Nou** | Planable, importul de analytics existent | Rang după interacțiuni pe postare, doar entitățile cu date. | săptămânal |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 11.2 Cota de voce pe canale (nou)

- **Componentă:** Hartă de intensitate
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Cât din vizibilitatea setului revine fiecărui brand, pe fiecare canal.
- **Notă sub conținut:** Fiecare rând se adună la 100 % doar între entitățile care au date pe acel canal.
- **Rânduri:** Răspunsuri AI; Căutări; Conversații; Social media
- **Coloane:** Brand Demo; Competitor A; Competitor B; Competitor C
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent); SEOmonitor, rank tracker (importul existent); Planable Listening, importul existent; Planable, importul de analytics existent
- **Calcul:** Aceleași formule ca în blocul Cota de voce pe canale din Imagine de ansamblu, afișate pentru toate entitățile.
- **Actualizare:** săptămânal

### 11.3 Evoluția cotei de voce în AI (nou)

- **Componentă:** Grafic de evoluție (linii)
- **Așezare:** 7 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Brandul și competitorii, la fiecare colectare.
- **Serii:** Brand Demo; Competitor A; Competitor B; Competitor C
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)
- **Calcul:** ai_sov pe entitate și pe colectare.
- **Actualizare:** săptămânal

### 11.4 Setul de competitori (nou)

- **Componentă:** Tabel
- **Așezare:** 5 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Cine intră în comparație și de când.
- **Coloane:** Entitate; Rol; În set din
- **Exemplu de rând:** Brand Demo | Brand | 1 sept. 2026
- **Sursă:** Baza de date Analyzator, setul de competitori validat
- **Calcul:** Listă cu data de intrare în vigoare. Schimbarea setului se marchează ca adnotare pe grafice.
- **Actualizare:** la editare

### 11.5 Matricea comparativă

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Brandul și competitorii validați, pe aceleași definiții și perioade. N/A înseamnă că metrica nu este disponibilă pentru acea entitate; nu este zero.
- **Coloane:** Indicator; Canal; Brand Demo (numeric, aliniat la dreapta); Competitor A (numeric, aliniat la dreapta); Competitor B (numeric, aliniat la dreapta); Competitor C (numeric, aliniat la dreapta)
- **Exemplu de rând:** Rata de mențiune în AI | Răspunsuri AI | 18,8 % | 24,1 % | 12,3 % | 6,0 %
- **Sursă:** Toate sursele de mai sus
- **Calcul:** Matricea existentă, care azi nu afișează rânduri. Fiecare rând citește un indicator din registru pentru fiecare entitate din set.
- **Actualizare:** săptămânal
- **Notă:** Celula se colorează discret când brandul este pe primul loc pe rând. N/A rămâne text, nu zero.

### 11.6 Unde apare competiția și noi lipsim

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Căutări și subiecte în care un competitor este prezent, iar brandul lipsește sau este mai slab. Sunt puncte de plecare pentru discuție, nu concluzii.
- **Coloane:** Subiect sau căutare; Canal; Competitor; Unde stă el; Unde stăm noi; Următorul pas
- **Exemplu de rând:** cel mai bun produs din categorie | Răspunsuri AI și căutări | Competitor A | Recomandat, poziția 2 | Nemenționat, fără poziție | Pagină nouă de comparație
- **Sursă:** SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent) + SEOmonitor, rank tracker (importul existent)
- **Calcul:** Reuniunea listelor Întrebări pierdute (Vizibilitate în AI) și Subiecte acoperite de competitori (Căutări și SEO), fără dubluri.
- **Actualizare:** săptămânal
- **Notă:** Secțiunea există și azi afișează Nicio diferență găsită.

### 11.7 Reclamele competitorilor

- **Componentă:** Stare goală
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Reclamele active ale competitorilor, din bibliotecile publice de reclame.
- **Sursă:** Meta Ad Library API (sursă nouă, de confirmat accesul)
- **Calcul:** Număr de reclame active pe competitor, data primei afișări, platforme, textul reclamei.
- **Actualizare:** săptămânal
- **Notă:** Secțiunea există și azi anunță lipsa datelor. Biblioteca Meta oferă date complete doar pentru anumite categorii de reclame; se verifică ce este disponibil pentru România înainte de implementare.

---

## 12. Analize și acțiuni

- **Rută:** `/brands/{brandId}/insights`
- **Grup în meniu:** Decizii
- **Titlu:** Analize și acțiuni
- **Text introductiv:** Interpretările echipei AdSymphony și acțiunile care decurg din ele, fiecare legată de dovada ei.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Exportă raportul
- **Față de aplicația actuală:** Azi ecranul afișează doar starea goală. Se adaugă: lista de analize, tabla de acțiuni cu trei stări și legătura fiecărei acțiuni cu indicatorul care a generat-o.

### 12.1 Carduri de indicatori

- **Așezare:** un rând, 4 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Analize publicate | în ultimele 90 de zile | Existent | Baza de date Analyzator | COUNT analize cu stare Publicat. | la publicare |
| Acțiuni deschise | așteaptă să fie începute | Existent | Baza de date Analyzator | COUNT acțiuni cu stare Deschis. | la editare |
| Acțiuni în lucru | începute, neîncheiate | **Nou** | Baza de date Analyzator | COUNT acțiuni cu stare În lucru. | la editare |
| Acțiuni încheiate | în ultimele 90 de zile | **Nou** | Baza de date Analyzator | COUNT acțiuni cu stare Încheiat și dată de încheiere în ultimele 90 de zile. | la editare |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 12.2 Analize publicate

- **Componentă:** Listă de carduri
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Cea mai recentă este prima. Fiecare analiză are concluzii, dovezi și acțiuni.
- **Sursă:** Baza de date Analyzator, tabela de analize
- **Calcul:** Câmpuri: titlu, tip (inițială, lunară, punctuală), rezumat, corp, autor, dată de publicare, stare (Ciornă, Publicat). Numărul de acțiuni și de dovezi se calculează din legături.
- **Actualizare:** la publicare
- **Notă:** Clientul vede doar analizele publicate. Editorul este disponibil doar rolului de agenție.

### 12.3 Tabla de acțiuni (nou)

- **Componentă:** Tablă de acțiuni
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Ce este de făcut, cine răspunde și până când.
- **Coloane:** Deschise; În lucru; Încheiate
- **Sursă:** Baza de date Analyzator, tabela de acțiuni
- **Calcul:** Câmpuri: titlu, analiză de origine, responsabil (echipă), termen, prioritate (mare, medie, mică), stare (Deschis, În lucru, Încheiat), dovadă (legătură către un indicator sau un rând dintr-un tabel), efect observat (text și indicator, completat la încheiere).
- **Actualizare:** la editare
- **Notă:** Agenția mută cardurile între coloane. Clientul vede tabla, fără drept de editare. Câmpul efect observat este ce face legătura dintre recomandare și rezultat.

### 12.4 Adnotări pe grafice (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Evenimentele notate de echipă, care apar ca linii verticale pe graficele de evoluție.
- **Coloane:** Data; Eveniment; Apare pe; Autor
- **Exemplu de rând:** 2 nov. 2026 | Start campanie | Toate graficele de evoluție | Echipa de cont
- **Sursă:** Baza de date Analyzator, tabelă nouă de adnotări
- **Calcul:** Câmpuri: dată, etichetă scurtă (maximum 30 de caractere), module pe care apare, autor.
- **Actualizare:** la editare

---

## 13. Rapoarte

- **Rută:** `/brands/{brandId}/reports`
- **Grup în meniu:** Decizii
- **Titlu:** Rapoarte
- **Text introductiv:** Raportul perioadei alese: indicatorii și analizele publicate, gata de tipărit, de salvat ca PDF sau de exportat.
- **Filtre:** Perioadă, Comparație
- **Acțiuni în antet:** Tipărește sau salvează ca PDF, Exportă indicatorii (CSV)
- **Față de aplicația actuală:** Se păstrează: antetul raportului, Indicatori, Analize publicate, tipărirea și exportul CSV. Se adaugă: alegerea secțiunilor, trimiterea programată și istoricul rapoartelor.

### 13.1 Raportul curent

- **Componentă:** Antet cheie-valoare
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Sursă:** Filtrele paginii și Baza de date Analyzator
- **Calcul:** Antetul existent.
- **Actualizare:** la generare

### 13.2 Secțiunile raportului (nou)

- **Componentă:** Comutatoare
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Alege ce intră în raport. Ordinea este cea din meniu.
- **Elemente:** Sinteză și ce s-a schimbat; Vizibilitate în AI; Căutări și SEO; Social media și listening; Paid media; Analize și acțiuni
- **Sursă:** Baza de date Analyzator, preferințe de raport pe brand
- **Calcul:** Listă de secțiuni cu stare inclus sau exclus, salvată pe brand și pe utilizator.
- **Actualizare:** la editare
- **Notă:** Vederea de tipărire folosește aceleași componente ca ecranele, cu regulile de tipărire din foaia de stil.

### 13.3 Trimitere programată (nou)

- **Componentă:** Comutatoare
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Raportul poate pleca singur pe e-mail, la începutul fiecărei luni.
- **Notă sub conținut:** Destinatari: 3 persoane de la client, 2 din echipa de cont.
- **Elemente:** Trimite lunar; Include PDF; Include CSV; Trimite doar după publicarea analizei
- **Sursă:** Baza de date Analyzator, tabelă nouă de programări
- **Calcul:** Câmpuri: frecvență (lunar), zi, destinatari, formate, condiție de publicare. Un job programat generează PDF-ul din vederea de tipărire și trimite e-mailul.
- **Actualizare:** lunar
- **Notă:** Condiția Trimite doar după publicarea analizei previne trimiterea unui raport fără interpretare.

### 13.4 Indicatori

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** Existent
- **Text sub titlu:** Aceleași valori ca în modulele aplicației, pentru perioada aleasă. O valoare lipsă este explicată, nu înlocuită cu zero.
- **Coloane:** Modul; Indicator; Valoare (numeric, aliniat la dreapta); Variație (numeric, aliniat la dreapta); Acoperire
- **Exemplu de rând:** Vizibilitate în AI | Rata de mențiune | 18,8 % | +4,4 p.p. | Parțial 99 %
- **Sursă:** Baza de date Analyzator, registrul de metrici
- **Calcul:** Tabelul existent.
- **Actualizare:** la generare

### 13.5 Istoricul rapoartelor (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Rapoartele generate și trimise, ca să poți reveni la orice lună.
- **Coloane:** Perioadă; Generat la; Trimis către; Analiză inclusă; Fișiere
- **Exemplu de rând:** Octombrie 2026 | 2 nov. 2026 | 5 destinatari | Da | PDF, CSV
- **Sursă:** Baza de date Analyzator, tabelă nouă de rapoarte generate
- **Calcul:** La fiecare generare programată sau manuală se salvează: perioada, data, destinatarii, fișierele (stocate) și versiunea analizei incluse.
- **Actualizare:** la generare
- **Notă:** Raportul salvat nu se recalculează: arată datele așa cum erau la momentul generării.

---

## 14. AdSy AI

- **Rută:** `/brands/{brandId}/assistant`
- **Grup în meniu:** Decizii
- **Titlu:** AdSy AI
- **Text introductiv:** Întrebări despre datele brandului, cu răspunsuri verificate față de dovezi. Un răspuns este o ipoteză pentru echipă, nu o analiză validată.
- **Filtre:** Perioadă, Comparație
- **Față de aplicația actuală:** Se păstrează: chatul, Documente aprobate, Controale AdSy AI și politica brandului. Se adaugă: întrebările sugerate și afișarea dovezilor sub fiecare răspuns. Când politica brandului oprește chatul, rămâne mesajul existent.

### 14.1 Întreabă AdSy AI

- **Componentă:** Chat
- **Așezare:** 8 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Întrebări despre Brand Demo, pe perioada aleasă.
- **Sursă:** Motorul AdSy AI existent + registrul de metrici
- **Calcul:** Fiecare răspuns întoarce și lista de dovezi: modul, bloc, perioadă. Sub răspuns, dovezile sunt linkuri către blocurile respective.
- **Actualizare:** la cerere
- **Notă:** Nou: afișarea dovezilor ca linkuri și butonul Trimite echipei spre validare, care creează o ciornă de analiză.

### 14.2 Întrebări sugerate (nou)

- **Componentă:** Listă de carduri
- **Așezare:** 4 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Puncte de pornire, alese după ce s-a schimbat în perioadă.
- **Sursă:** Calcul intern peste indicatorii perioadei
- **Calcul:** Trei întrebări predefinite, alese din 10 șabloane după indicatorii cu cele mai mari variații.
- **Actualizare:** la încărcare

### 14.3 Documente aprobate

- **Componentă:** Tabel
- **Așezare:** 7 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Documentele brandului din care AdSy AI poate cita, aprobate de echipă împreună cu brandul.
- **Coloane:** Document; Tip; Aprobat la; Aprobat de
- **Exemplu de rând:** Ghid de brand 2026 | PDF | 12 sept. 2026 | Client și agenție
- **Sursă:** Baza de date Analyzator, documentele aprobate
- **Calcul:** Secțiunea existentă. Starea goală actuală rămâne când nu există documente.
- **Actualizare:** la editare

### 14.4 Controale AdSy AI

- **Componentă:** Comutatoare
- **Așezare:** 5 din 12 coloane
- **Stare:** Existent
- **Text sub titlu:** Politica brandului hotărăște ce este permis; preferința ta poate doar să restrângă.
- **Notă sub conținut:** Politica o stabilește administratorul agenției.
- **Elemente:** Chat; Afișarea explicațiilor AI în dashboarduri; Generare de ciorne de analiză
- **Sursă:** Baza de date Analyzator, politica brandului și preferințele utilizatorului
- **Calcul:** Secțiunea existentă, neschimbată ca logică.
- **Actualizare:** la editare

---

## 15. Starea datelor (ecran nou)

- **Rută:** `/brands/{brandId}/sources`
- **Grup în meniu:** Administrare
- **Titlu:** Starea datelor
- **Text introductiv:** Cât de proaspete și cât de complete sunt datele, pe fiecare canal. Aici vezi dacă te poți baza pe un indicator.
- **Filtre:** Stare (implicit: Toate canalele)
- **Față de aplicația actuală:** Utilizatorii platformei nu văd numele surselor din care se colectează datele: ecranul vorbește despre canale. Corespondența dintre canal și sursă este în nota tabelului și în spec/02-surse-de-date.md. Adună într-un singur loc informația care azi apare împrăștiată: mesajul din bara de sus, etichetele Complet, Parțial și Indisponibil, Date până la și Importat la. Linkul din bara de sus duce aici.

### 15.1 Carduri de indicatori

- **Așezare:** un rând, 4 carduri

| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |
|---|---|---|---|---|---|
| Canale la zi | din cele urmărite | **Nou** | Baza de date Analyzator, jurnalul de importuri | O sursă este la zi dacă ultimul import reușit este mai recent decât frecvența ei plus o toleranță. | după fiecare import |
| Acoperire medie | pe perioada curentă | **Nou** | Baza de date Analyzator | Media acoperirii pe sursă: zile cu date / zile din interval. | după fiecare import |
| Indicatori cu definiție provizorie | în registrul de metrici | **Nou** | Baza de date Analyzator, registrul de metrici | COUNT indicatori cu stare Provizoriu sau Nedefinit. | la editare |
| Ultima actualizare | pe orice canal | **Nou** | Baza de date Analyzator | MAX(momentul importului) pe toate sursele. | după fiecare import |

Fiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.

### 15.2 Canalele brandului (nou)

- **Componentă:** Tabel
- **Așezare:** toată lățimea (12 din 12 coloane)
- **Stare:** **Nou**
- **Text sub titlu:** Fiecare canal de date, ce ecrane alimentează și în ce stare este.
- **Coloane:** Canal de date; Ce alimentează; Stare; Date până la; Acoperire; Frecvență; Ultima actualizare
- **Exemplu de rând:** Răspunsuri AI | Vizibilitate în AI, Competiție, Imagine de ansamblu | La zi | 23 nov. 2026 | 99 % | Săptămânal | 24 nov. 2026, 06:10
- **Sursă:** Baza de date Analyzator, jurnalul de importuri
- **Calcul:** Corespondența canal și sursă: Răspunsuri AI și Poziții în căutări = SEOmonitor; Căutări Google = Search Console; Trafic pe site = GA4; Comportament pe site = Microsoft Clarity; Social media = Planable; Mențiuni = Planable Listening; Publicitate = exporturile platformelor de ads. Pe fiecare canal: starea ultimului import, ultima zi cu date, acoperirea pe ultimele 28 de zile, frecvența configurată, momentul ultimului import reușit. Stări: La zi, Întârziată (în fereastra de toleranță a sursei), Nu răspunde (două eșecuri la rând), Neconectată.
- **Actualizare:** după fiecare import
- **Notă:** Rolul de client vede doar numele canalului, niciodată numele sursei. Rolul de agenție vede în plus numele sursei, mesajul de eroare și butonul Reîncearcă importul.

### 15.3 Ce lipsește acum (nou)

- **Componentă:** Listă de verificări
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Problemele deschise, în cuvinte simple.
- **Elemente:** Colectarea mențiunilor nu a răspuns; Căutările Google au date până la 21 noiembrie; Patru platforme AI nu sunt colectate; Google Ads și TikTok Ads nu sunt încă adăugate
- **Sursă:** Baza de date Analyzator, jurnalul de importuri și configurarea brandului
- **Calcul:** Listă generată din reguli: sursă cu eșec, sursă întârziată peste toleranță, modul fără sursă conectată.
- **Actualizare:** după fiecare import

### 15.4 Registrul de indicatori (nou)

- **Componentă:** Tabel
- **Așezare:** 6 din 12 coloane
- **Stare:** **Nou**
- **Text sub titlu:** Definiția fiecărui indicator, pe înțelesul tuturor.
- **Coloane:** Indicator; Ce înseamnă; Canal; Starea definiției
- **Exemplu de rând:** Rata de mențiune în AI | Răspunsuri valide în care apare brandul, din toate răspunsurile valide | Răspunsuri AI | Confirmată
- **Sursă:** Baza de date Analyzator, registrul de metrici existent
- **Calcul:** Afișare în citire a registrului: nume, definiție în limbaj simplu, sursă, starea definiției (Confirmată, Provizorie, Nedefinită, Nouă).
- **Actualizare:** la editare
- **Notă:** Textul definiției este același cu cel din butonul cu semnul întrebării de pe fiecare card, ca să existe o singură sursă de adevăr.
