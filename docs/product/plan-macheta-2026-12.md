# Plan: macheta nouă pentru site și dashboard (decembrie 2026)

Sursa: pachetul din `docs/design/reference/pachet-2026-12/`. Deciziile de pornire: `docs/decisions.md`, intrarea AJ.

Pachetul a fost scris din interfață, fără acces la cod. Unde pachetul și codul spun lucruri diferite, are întâietate codul, cu reîncadrările din AJ-6, AJ-7 și AJ-8.

## Reguli de lucru

- Fiecare etapă e un task separat, cu criterii de acceptare la început și cu gate-ul complet înainte de commit: `npm run typecheck`, `npm run test`, `npm run test:security`.
- Rutele aplicației nu se schimbă.
- Cifrele din machete sunt ilustrative și nu intră în aplicație, în fixtures sau în seed (regula 1).
- Orice indicator nou are formula în SQL, rând în registrul de metrici și contract cu teste (regula 4).
- Orice tabelă nouă vine cu migrație, `tenant_id`, `brand_id` unde e cazul, RLS și teste (regulile 3 și 5).
- Eticheta „Nou” din machetă nu se implementează.

## Etape

| Etapă | Ce livrează | Stare |
|---|---|---|
| 0 | Deciziile AJ, pachetul ca referință, planul acesta | Făcută, 2 dec. 2026 |
| 1 | Tokenurile și fonturile noi; bara laterală grupată pe șase straturi; bara de sus; grila de 12 coloane; tema deschisă implicită și tema închisă refăcută | Făcută, 3 dec. 2026 (decizia AK) |
| 2 | Textele din `dashboard/spec/03-texte.csv`; termenii din `05-mapare-ecrane.md`; ascunderea numelor de surse pentru client, în interfață, registru, exporturi și API | Făcută, 3 dec. 2026 (decizia AL), mai puțin identificatorii din API (AL-7), care așteaptă decizia proprietarului |
| 3 | Elementele din date deja colectate, pe ecrane | Făcută, 3 dec. 2026 (deciziile AM până la AT, câte una pe felie). Ce nu s-a putut face din datele existente e trecut în etapa 5 sau în „Ce așteaptă un răspuns” |
| 4 | Ecranul Starea datelor (`/brands/{id}/sources`) și definiția ratei de implicare | Făcută, 3 dec. 2026 (decizia AY). Ecranul e doar al echipei agenției (AY-1, de confirmat), iar butonul „Reîncearcă importul” nu s-a construit (AY-4, de hotărât). Definiția ratei de implicare e făcută în etapa 3, felia 2 (decizia AN-1) |
| 5 | Elementele care cer tabele noi sau extinderi de conector | Punctele 1, 2, 3, 6, 7, 9 și 10 făcute, 3 și 4 dec. 2026 (deciziile AZ–BF). Punctele 4, 5 și 8 așteaptă răspunsuri (vezi tabelul de mai jos) |
| 6 | Colectorii și sursele noi | În lucru. Colectorul `robots.txt` făcut, 4 dec. 2026 (decizia BG). Platformele AI: vezi decizia BH. Awario și Meta Ad Library așteaptă accesul prin API |
| S | Site-ul analyzator.ro, în `apps/site`, în paralel cu etapele 1 până la 6 | |

### Etapa 3, pe felii

Câte un PR pe felie, în ordinea aceasta:

1. **Căutări și SEO:** poziția medie ponderată cu afișările, graficul de clickuri cu perioada de comparație, distribuția pozițiilor, interogările de top. Împărțirea brand și generic așteaptă `brand_terms` din etapa 5. **Făcută (decizia AM).**
2. **Trafic și conversii:** sesiuni pe zi, dispozitive, pâlnia de la vizită la acțiune, vizitele din asistenții AI, plus cele două carduri care azi nu afișează valori. **Făcută (decizia AN)**, cu două excepții: „Dispozitive” și „De la vizită la acțiune” cer date pe care conectorul nu le aduce încă și trec în etapa 5, punctul 7. „Utilizatori activi” are valoare doar pe perioadele terminate în ziua dinaintea colectării (AN-2, de hotărât).
3. **Indexare și crawling:** accesate recent și prospețimea accesării, din `lastCrawlTime`. **Făcută (decizia AO)**, împreună cu „Starea indexării” ca grafic. „Accesul roboților AI” rămâne în etapa 6, iar „Sitemap și date structurate” (și coloana „Date structurate” din tabel) în etapa 5, punctul 6.
4. **Experiența pe site:** timpul activ mediu, paginile cu semne de frustrare, evoluția în timp din `clarity_daily`. **Făcută (decizia AP)**, cu o excepție: „Timp activ mediu” nu a fost stocat niciodată (sensul câmpului din sursă nu e confirmat) și trece în etapa 5, punctul 8. Cardurile din capul paginii așteaptă o hotărâre (AP-2), iar coloana „De verificat” vine cu etapa 5, punctul 3.
5. **Social media:** interacțiuni pe postare, evoluția urmăritorilor, harta momentelor de publicare. **Făcută (decizia AQ)**, cu o excepție: „Interacțiuni pe postare, după format” nu se poate face, pentru că formatul postării nu există în datele colectate (AQ-12). Harta se calculează pe ultimele 90 de zile, nu pe perioada aleasă (AQ-8).
6. **Paid media și Competiție:** cheltuiala pe platformă, tabelul pe campanie, locurile pe canale, cota de voce pe canale și evoluția ei, setul de competitori. **Paid media făcută (decizia AR)**, fără coloana „Obiectiv” (nu e în datele colectate) și fără eticheta scurtă a campaniei (nu are unde să fie salvată). **Competiție făcută (decizia AS)**, cu o excepție: „Locul în căutări” și rândul „Căutări” din hartă așteaptă `brand_terms` din etapa 5, punctul 2. Cardurile nu au variație și linie de evoluție (AS-9).
7. **Portofoliu, Social listening, Analize și acțiuni, AdSy AI:** cardurile noi, coada de revizuire, întrebările sugerate. **Făcută (decizia AT)**, cu patru excepții. „Rata medie de mențiune în AI” din Portofoliu cere o funcție care citește mai multe branduri, adică o excepție nouă în inventarul de securitate (AT-2, de hotărât). Coada de revizuire a ajuns doar până la cardul „De revizuit” cu drumul spre mențiunile nerevizuite: etichetarea din aplicație și „Timp până la revizuire” cer un jurnal nou și trec în etapa 5, punctul 9. „De unde vin mențiunile” cere tipul sursei, care nu e în date (etapa 5, punctul 10). Coloana cu linia de evoluție din tabelul Portofoliului nu a intrat (AT-7).

### Etapa 5, în ordine

1. `domain_type` și ecranul de clasificare a domeniilor citate. **Făcut (decizia AZ):** tabela `domain_types`, „Cine este citat în răspunsuri”, „Surse citate” cu tip, pondere și variație, ecranul „Domenii citate”. Clasificarea e a brandului, nu a clientului (AZ-1, de confirmat).
2. `brand_terms`, cota de căutare și împărțirea brand și generic. **Făcut (decizia BA):** tabela `brand_terms`, blocurile „Cota de căutare” și „Căutări de brand și căutări generice” în Căutări și SEO, coloana „Tip” în „Ce caută oamenii”, rândul „Căutări” din Competiție și secțiunea „Termeni de brand” din Administrare → Configurare. Cota de căutare nu are rând în registru (BA-5, de confirmat). Un termen primește volum doar dacă e și cuvânt urmărit (BA-3).
3. Tabla de acțiuni (grupare pe trei coloane peste stările existente) și `annotations`. **Făcut (decizia BB):** „Tabla de acțiuni” în Analize și acțiuni (Deschise, În lucru, Încheiate, cu aceleași numere ca pe carduri; echipa mută un card prin pașii existenți, nu prin tragere), prioritatea opțională a unei acțiuni, tabela `annotations`, secțiunea „Adnotări pe grafice” și liniile evenimentelor pe graficele de evoluție. Schimbările setului de competitori apar automat pe graficele de comparație. De confirmat: BB-2, BB-4, BB-6.
4. `report_schedules` și `generated_reports`.
5. `alert_rules` și trimiterea pe e-mail.
6. Sitemap și date structurate: extinderea conectorului Google. **Făcut (decizia BC)**, cu o excepție: „Pagini din sitemap în afara indexului” nu a intrat, pentru că sursa nu mai raportează numărul și ar cere un colector nou, care descarcă fișierele sitemap (BC-4, de confirmat). Forma răspunsurilor e neconfirmată pe un cont real (BC-9).
7. Trafic pe dispozitive și sesiunile cu eveniment cheie: extinderea conectorului de trafic (sesiuni pe `deviceCategory`; sesiuni cu cel puțin un eveniment cheie), pentru blocurile „Dispozitive” și „De la vizită la acțiune” din Trafic și conversii (mutate aici din etapa 3, decizia AN-9). **Făcut (decizia BD).** Blocurile apar doar pe perioadele acoperite complet de raportul nou: după prima rulare a colectorului, ultimele 35 de zile; istoricul mai vechi cere reimportul traficului pe fiecare brand (BD-3, de confirmat). Forma răspunsului e neconfirmată pe un cont real (BD-11).
8. Timpul activ mediu din Experiența pe site: probă pe date reale pentru câmpurile de timp ale sursei, maparea în conector și definiția în registru (mutat aici din etapa 3, decizia AP-1).
9. Revizuirea sentimentului din aplicație: jurnalul `mention_reviews` (inserare prin RLS, trigger care pune eticheta pe mențiune, ca la tranzițiile analizelor), coada de revizuire din Social listening și „Timp până la revizuire” (mutate aici din etapa 3, deciziile AT-11 și AT-12). Revizuiesc strategistul și administratorul agenției (AU-1). **Făcut (decizia BE).** „Timp până la revizuire” se măsoară doar pe mențiunile intrate după publicarea migrației; pentru cele mai vechi momentul intrării nu există și nu se deduce (BE-5).
10. Tipul sursei unei mențiuni (presă, forum, rețea socială), pentru blocul „De unde vin mențiunile” (decizia AT-13). **Făcut (decizia BF)**, cu o limită a sursei: mențiunile de pe web vin fără un tip mai precis, deci apar ca „Web, tip neprecizat”, nu împărțite pe presă, bloguri și forumuri (BF-2, de confirmat).

### Etapa 6

- Colectorul `robots.txt` pentru accesul roboților AI (`ai_crawler_access`). Nu depinde de nicio sursă plătită. **Făcut (decizia BG):** colector săptămânal propriu, blocul „Accesul roboților AI” în Indexare și crawling, cu cele patru stări calculate pe server și cu istoricul schimbărilor. Rularea programată pornește cu `CONNECTOR_ROBOTS_ENABLED = "true"`. De confirmat: lista de roboți ținută într-un fișier de configurare (BG-2), un rând pe robot (BG-3) și aducerea schimbărilor în „Ce s-a schimbat” (BG-9).
- Awario pentru mențiunile din web și presă, după confirmarea accesului prin API.
- Meta Ad Library pentru reclamele competitorilor, după verificarea datelor disponibile pentru România.
- Activarea ChatGPT, Perplexity, Copilot și AI Mode în colectarea răspunsurilor AI. Hotărât de proprietar pe 3 dec. 2026 (AU-2): le activăm pe toate patru. **Stare (decizia BH):** ChatGPT și Perplexity sunt gata în aplicație și se colectează de îndată ce sunt activate în setările campaniei, la furnizor. Copilot și AI Mode așteaptă confirmarea că furnizorul le măsoară și sub ce nume; până atunci nu s-a adăugat nimic în schemă. Colectorul sare acum peste o platformă necunoscută și o numește în rulare, în loc să oprească toată colectarea AI a brandului.

### Etapa S, site-ul

1. Structura și stilurile din `site/prototype/index.html`, cu tokenurile comune.
2. Textele din `site/spec/02-texte-site.csv`.
3. Ce lipsește din machetă: meniul de mobil, trimiterea formularului, datele structurate (`Organization`, `Service`, `FAQPage`), Open Graph, `robots.txt`, `sitemap.xml`, bannerul de cookie-uri, pagina 404.

## Ce așteaptă un răspuns

| Ce | Cine | Ce blochează |
|---|---|---|
| Punctele 1 până la 20 din `site/spec/03-de-confirmat-inainte-de-lansare.md` (declarația de etică AI, NIS2, certificările, datele de contact, destinația formularului) | Conducere, juridic, vânzări | Publicarea site-ului |
| Tehnologia pentru `apps/site` și unde se găzduiește | Dezvoltator, cu proprietarul | Începutul etapei S |
| Furnizorul de e-mail pentru alerte și rapoarte programate | Dezvoltator, cu proprietarul | Etapa 5, punctele 4 și 5 |
| „Utilizatori activi” în restul săptămânii: colectare zilnică doar pentru acest raport, sau cardul arată ultimul raport de aceeași lungime, cu data lui (AN-2) | Produs | Cardul are valoare doar în ziua colectării și pe „ultimele date înregistrate” |
| Indicatorii de comportament: număr de sesiuni (registrul de azi) sau pondere din sesiuni (macheta) (AP-2) | Produs | Cardurile din capul paginii „Experiența pe site” și harta pe dispozitiv |
| „Rata medie de mențiune în AI” din Portofoliu: acceptăm o funcție care citește toate brandurile cititorului, cu o excepție nouă (E11) în inventarul de securitate, sau cardul rămâne afară (AT-2). Proprietarul revine cu răspunsul (3 dec. 2026) | Produs, cu dezvoltatorul | Cardul și coloana cu linia de evoluție din Portofoliu |
| Accesul prin API la Awario și la Meta Ad Library | Produs | Etapa 6 |
| Copilot și AI Mode: le măsoară furnizorul de răspunsuri AI și sub ce nume? (BH-2) | Produs, cu furnizorul | Etapa 6 |
| ChatGPT și Perplexity: activarea în setările campaniilor, la furnizor (BH-1) | Produs | Etapa 6 |
