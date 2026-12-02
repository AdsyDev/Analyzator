/* Analyzator dashboard prototype: screen definitions.
   All numbers are illustrative. Each block can carry dev: { src, calc, ref, note, nou }.
   The developer specification in /spec is generated from this file. */
(function (root) {
  'use strict';
  // deterministic illustrative series
  function ser(seed, n, base, amp, trend, gaps) {
    var out = [], x = seed;
    for (var i = 0; i < n; i++) {
      x = (x * 9301 + 49297) % 233280;
      var v = base + trend * i + (x / 233280 - 0.5) * 2 * amp;
      out.push(gaps && gaps.indexOf(i) >= 0 ? null : Math.max(0, Math.round(v * 10) / 10));
    }
    return out;
  }
  var D28 = []; (function () { for (var d = 2; d <= 29; d++) D28.push(d + ' nov.'); })();
  var W12 = ['7 sept.', '14 sept.', '21 sept.', '28 sept.', '5 oct.', '12 oct.', '19 oct.', '26 oct.', '2 nov.', '9 nov.', '16 nov.', '23 nov.'];

  var SRC = {
    seomAI: 'SEOmonitor, modulul de urmărire a răspunsurilor AI (importul existent)',
    seomRank: 'SEOmonitor, rank tracker (importul existent)',
    gsc: 'Google Search Console API, searchanalytics.query',
    gscInsp: 'Google Search Console API, urlInspection.index.inspect',
    ga4: 'GA4 Data API, runReport',
    clarity: 'Microsoft Clarity, Data Export API',
    plan: 'Planable, importul de analytics existent',
    planL: 'Planable Listening, importul existent',
    ads: 'Exporturile platformelor de publicitate (Meta Ads azi), importul existent',
    db: 'Baza de date Analyzator'
  };
  function K(label, tech, value, delta, dir, cov, src, help, dev, more) {
    var o = { label: label, tech: tech, value: value, delta: delta, dir: dir, cov: cov, src: src, help: help, dev: dev };
    if (more) for (var p in more) o[p] = more[p];
    return o;
  }
  var YOU = 'Brand Demo', CA = 'Competitor A', CB = 'Competitor B', CC = 'Competitor C';

  var SCREENS = [];

  /* ================= PORTOFOLIU ================= */
  SCREENS.push({
    id: 'portfolio', group: 'Portofoliu', nav: 'Portofoliu', title: 'Toate brandurile, pe aceeași perioadă',
    lead: 'Indicatorii principali ai fiecărui brand la care ai acces. Deschide un brand ca să vezi detaliile și dovezile din spatele fiecărei cifre.',
    actions: [['Exportă CSV']],
    blocks: [
      { type: 'kpis', items: [
        K('Branduri urmărite', 'în portofoliul tău', '5', null, null, 'Complet', 'Analyzator', 'Numărul de branduri la care contul are acces.', { src: SRC.db, calc: 'COUNT pe brandurile la care utilizatorul are drept de citire.', ref: 'la încărcare' }),
        K('Rata medie de mențiune în AI', 'media brandurilor', '38,6 %', '+0,5 p.p.', 'good', 'Parțial', 'SEOmonitor', 'Media ratelor de mențiune ale brandurilor din portofoliu.', { src: SRC.seomAI, calc: 'Media aritmetică a indicatorului ai_mention_rate pe brandurile vizibile. Nu se ponderează cu numărul de răspunsuri.', ref: 'săptămânal', nou: true }, { covPct: 92, spark: ser(3, 12, 36, 2, 0.2) }),
        K('Branduri cu scădere', 'pe cel puțin doi indicatori', '2', null, null, 'Complet', 'Analyzator', 'Branduri la care cel puțin doi indicatori principali au scăzut față de perioada de comparație.', { src: SRC.db, calc: 'Număr de branduri cu minimum 2 din cei 4 indicatori de portofoliu în scădere.', ref: 'la încărcare', nou: true }),
        K('Acțiuni deschise', 'din analizele publicate', '7', null, null, 'Complet', 'Analyzator', 'Acțiunile încă deschise, adunate din toate brandurile.', { src: SRC.db, calc: 'COUNT acțiuni cu stare Deschis sau În lucru, pe toate brandurile vizibile.', ref: 'la încărcare', nou: true }, { link: ['insights', 'Vezi acțiunile'] })
      ] },
      { type: 'table', title: 'Indicatorii brandurilor', desc: 'Aceiași indicatori ca pe cardurile din Imagine de ansamblu, pe perioada aleasă. Linia arată evoluția din ultimele 12 săptămâni.',
        cols: ['Brand', 'Client', '#Cota de voce în AI', '#Rata de mențiune în AI', '#Vizibilitate SEO', '#Clickuri organice', 'Evoluție mențiuni AI', 'Stare'],
        rows: [
          [{ t: 'main', v: 'Brand Demo' }, 'Client Demo', '45,7 %', { t: 'delta', v: '+4,4 p.p.', d: 'good' }, '34,5', { t: 'delta', v: '+24,3 %', d: 'good' }, { t: 'spark', d: ser(5, 12, 15, 2, 0.4) }, { t: 'pill', v: 'În creștere', k: 'ok' }],
          [{ t: 'main', v: 'Brand Alfa' }, 'Client Demo', '100 %', { t: 'delta', v: '−0,8 p.p.', d: 'bad' }, '0,4', { t: 'delta', v: '+80 %', d: 'good' }, { t: 'spark', d: ser(8, 12, 17, 1.5, -0.1), c: '#A63F18' }, { t: 'pill', v: 'Stabil', k: 'off' }],
          [{ t: 'main', v: 'Brand Beta' }, 'Client Demo', '100 %', { t: 'delta', v: '−1,6 p.p.', d: 'bad' }, '3,2', { t: 'delta', v: '−23,5 %', d: 'bad' }, { t: 'spark', d: ser(11, 12, 16, 1.5, -0.2), c: '#A63F18' }, { t: 'pill', v: 'De urmărit', k: 'warn' }],
          [{ t: 'main', v: 'Brand Gama' }, 'Client Demo', '75,3 %', { t: 'delta', v: '+0,4 p.p.', d: 'good' }, '70', { t: 'delta', v: '+24,3 %', d: 'good' }, { t: 'spark', d: ser(14, 12, 48, 2, 0.2) }, { t: 'pill', v: 'În creștere', k: 'ok' }],
          [{ t: 'main', v: 'Brand Delta' }, 'Client Demo', '100 %', { t: 'delta', v: '0 p.p.', d: 'flat' }, '0', { t: 'delta', v: '+100 %', d: 'good' }, { t: 'spark', d: ser(17, 12, 94, 0.5, 0) }, { t: 'pill', v: 'Stabil', k: 'off' }]
        ], count: '5 branduri',
        dev: { src: SRC.db + ' (aceleași valori ca în Imagine de ansamblu)', calc: 'Coloanele existente rămân. Coloane noi: sparkline pe 12 colectări săptămânale și eticheta de stare (În creștere: minimum 3 din 4 indicatori în creștere; De urmărit: minimum 2 în scădere; altfel Stabil).', ref: 'la încărcare', note: 'Rândul întreg este link către /brands/{id}/overview.' } },
      { type: 'hbars', span: 6, title: 'Rata de mențiune în AI, pe branduri', desc: 'Comparație rapidă între brandurile din portofoliu.',
        cfg: { unit: '%', items: [{ label: 'Brand Delta', value: 94.1 }, { label: 'Brand Gama', value: 49.6 }, { label: 'Brand Demo', value: 18.8, you: true }, { label: 'Brand Alfa', value: 16.2 }, { label: 'Brand Beta', value: 14.4 }] },
        dev: { src: SRC.seomAI, calc: 'ai_mention_rate pe brand, perioada aleasă, sortat descrescător.', ref: 'săptămânal', nou: true } },
      { type: 'table', span: 6, title: 'Acțiuni deschise pe branduri', desc: 'Ce așteaptă o decizie sau un răspuns, în tot portofoliul.',
        cols: ['Brand', 'Acțiune', 'Termen', 'Stare'], csv: false,
        rows: [
          ['Brand Demo', 'Pagină nouă despre întrebările frecvente din categorie', '12 dec. 2026', { t: 'pill', v: 'Deschis', k: 'warn' }],
          ['Brand Demo', 'Corectarea informațiilor de produs pe trei site-uri citate de AI', '19 dec. 2026', { t: 'pill', v: 'În lucru', k: 'ok' }],
          ['Brand Beta', 'Verificarea scăderii de clickuri pe paginile de produs', '5 dec. 2026', { t: 'pill', v: 'Deschis', k: 'warn' }],
          ['Brand Gama', 'Răspuns la tema negativă apărută în comentarii', '3 dec. 2026', { t: 'pill', v: 'Întârziat', k: 'bad' }]
        ], count: '4 din 7',
        dev: { src: SRC.db + ', tabela de acțiuni din Analize și acțiuni', calc: 'Acțiuni cu stare diferită de Încheiat, ordonate după termen. Întârziat = termen depășit.', ref: 'la încărcare', nou: true } }
    ]
  });

  /* ================= OVERVIEW ================= */
  SCREENS.push({
    id: 'overview', group: 'Sinteză', nav: 'Imagine de ansamblu', title: 'Imaginea completă a brandului',
    lead: 'Vizibilitate, reputație și oportunități într-un singur loc. Apasă pe orice indicator ca să vezi înregistrările din spatele lui.',
    actions: [['Exportă raportul', 'reports'], ['Vezi analizele', 'insights']],
    dev: { src: 'Ecran existent, /brands/{id}/overview', note: 'Structura actuală rămâne. Se adaugă: harta brandului pe canale, cota de voce pe canale, adnotări pe grafic și sparkline pe carduri.' },
    blocks: [
      { type: 'kpis', items: [
        K('Cota de voce în AI', 'AI SoV în setul urmărit', '45,7 %', '−0,5 p.p.', 'bad', 'Complet', 'SEOmonitor', 'Din toate mențiunile de brand din răspunsurile AI ale setului urmărit, cât revine brandului tău.', { src: SRC.seomAI, calc: 'mențiuni brand / (mențiuni brand + mențiuni competitori validați) × 100, pe răspunsurile valide ale perioadei.', ref: 'săptămânal' }, { spark: ser(21, 12, 46, 1.5, 0), link: ['ai', 'Platforme și subiecte'] }),
        K('Rata de mențiune în AI', 'AI Mention Rate', '18,8 %', '+4,4 p.p.', 'good', 'Parțial', 'SEOmonitor', 'În câte răspunsuri valide, din setul de întrebări urmărit, apare brandul.', { src: SRC.seomAI, calc: 'răspunsuri valide care menționează brandul / răspunsuri valide × 100.', ref: 'săptămânal' }, { covPct: 99, spark: ser(5, 12, 14, 1.5, 0.4), link: ['ai', 'Răspunsuri AI'] }),
        K('Vizibilitate în căutări', 'scor de vizibilitate, ultima observație', '34,5', '+2,1', 'good', 'Complet', 'SEOmonitor', 'Scorul de vizibilitate pe cuvintele urmărite, la ultima observație din perioadă.', { src: SRC.seomRank, calc: 'Valoarea de la ultima observație din perioadă. Variația compară cu ultima observație din perioada de comparație.', ref: 'zilnic', note: 'Unitatea (procent sau scor) se confirmă pe payloadul SEOmonitor, ca în aplicația actuală.' }, { spark: ser(31, 12, 31, 1, 0.3), link: ['seo', 'Cuvinte și pagini'] }),
        K('Sentiment pozitiv', 'din mențiunile revizuite de echipă', '62 %', '+5 p.p.', 'good', 'Parțial', 'Planable Listening', 'Ponderea mențiunilor pozitive, calculată doar din mențiunile verificate de un om.', { src: SRC.planL + ' + ' + SRC.db + ' (revizuirile)', calc: 'mențiuni revizuite pozitive / mențiuni revizuite × 100. Mențiunile nerevizuite, cele din conturile proprii și cele în altă limbă nu intră.', ref: 'la fiecare revizuire' }, { covPct: 71, spark: ser(41, 12, 57, 3, 0.4), link: ['listening', 'Fluxul de mențiuni'] }),
        K('Clickuri organice', 'Clicks', '1.647', '+24,3 %', 'good', 'Parțial', 'Search Console', 'Clickurile din rezultatele Google către site, în perioada aleasă.', { src: SRC.gsc, calc: 'SUM(clicks) pe dimensiunea date. Dacă lipsesc zile, variația compară aceleași prime N zile din fiecare perioadă.', ref: 'zilnic, cu întârzierea de 2 până la 3 zile a sursei' }, { covPct: 71, spark: ser(51, 12, 48, 6, 1.2), link: ['seo', 'Pagini de destinație'] }),
        K('Poziție competitivă', 'locul în setul de competitori, AI', '2 din 4', null, null, 'Complet', 'SEOmonitor', 'Locul brandului între competitorii validați, după cota de voce în AI.', { src: SRC.seomAI, calc: 'Rang după ai_sov în setul de competitori în vigoare.', ref: 'săptămânal' }, { link: ['competition', 'Toată comparația'] })
      ] },
      { type: 'layers', title: 'Harta brandului pe canale', desc: 'Cele șase straturi ale cartografierii, fiecare cu indicatorul lui principal. Apasă pe un strat ca să îl deschizi.',
        items: [
          { kicker: 'Stratul 1', title: 'Site și web', value: '26 / 29', label: 'pagini inspectate aflate în index', delta: '1 pagină în plus', dir: 'good', to: 'indexing' },
          { kicker: 'Stratul 2', title: 'Căutări', value: '22 %', label: 'cota de căutare în categorie', delta: '+1,8 p.p.', dir: 'good', to: 'seo' },
          { kicker: 'Stratul 3', title: 'Răspunsuri AI', value: '18,8 %', label: 'rata de mențiune', delta: '+4,4 p.p.', dir: 'good', to: 'ai' },
          { kicker: 'Stratul 4', title: 'Conversații', value: '124', label: 'mențiuni externe în perioadă', delta: '−9 %', dir: 'bad', to: 'listening' },
          { kicker: 'Stratul 5', title: 'Social media', value: '42.541', label: 'interacțiuni pe conturile proprii', delta: '−35,1 %', dir: 'bad', to: 'social' },
          { kicker: 'Stratul 6', title: 'Competitori', value: 'Locul 2', label: 'din 4, după cota de voce în AI', delta: 'neschimbat', dir: 'flat', to: 'competition' }
        ],
        dev: { src: 'Indicatori existenți, câte unul pe modul', calc: 'Fiecare card citește un indicator deja calculat: indexing.in_index / indexing.inspected, seo.share_of_search (nou), ai.mention_rate, listening.mentions, social.interactions, competition.rank.', ref: 'la încărcare', note: 'Singurul indicator care nu există azi este cota de căutare; vezi ecranul Căutări și SEO.', nou: true } },
      { type: 'hbars', span: 6, title: 'Cota de voce pe canale', desc: 'Cât din vizibilitatea categoriei revine brandului, pe fiecare canal, față de competitorii validați.',
        cfg: { unit: '%', max: 100, items: [{ label: 'Răspunsuri AI', value: 45.7, you: true }, { label: 'Social media', value: 31, you: true }, { label: 'Conversații', value: 26, you: true }, { label: 'Căutări', value: 22, you: true }] },
        foot2: 'Fiecare canal are numitorul lui: mențiuni în răspunsuri AI, interacțiuni publice, mențiuni externe, căutări după brand. Cifrele nu se adună între ele.',
        dev: { src: SRC.seomAI + '; ' + SRC.plan + ' (competiție publică); ' + SRC.planL + '; ' + SRC.seomRank + ' (volume de căutare)', calc: 'Pe fiecare canal: valoare brand / (valoare brand + valori competitori validați) × 100. AI: mențiuni. Social: interacțiuni pe postare × postări, din datele publice. Conversații: mențiuni în Listening. Căutări: volum lunar pe cuvintele de brand.', ref: 'săptămânal', note: 'Dacă un competitor nu are date pe un canal, canalul apare cu eticheta Parțial și cu lista competitorilor incluși.', nou: true } },
      { type: 'line', span: 6, title: 'Evoluția vizibilității în AI', desc: 'Cota de voce în AI, la fiecare colectare săptămânală. Liniile verticale marchează evenimente notate de echipă.', link: ['ai', 'Vizibilitate în AI'],
        cfg: { unit: '%', max: 60, labels: W12, gaps: [6], area: true, notes: [{ i: 8, label: 'Start campanie' }], series: [{ name: YOU, data: ser(21, 12, 44, 2, 0.2, [6]) }, { name: 'Media competitorilor', data: ser(22, 12, 20, 1.5, -0.1, [6]), color: '#5B8278', dash: true }] },
        foot2: 'O săptămână fără colectare apare hașurată, nu ca zero.',
        dev: { src: SRC.seomAI + '; adnotările din ' + SRC.db, calc: 'ai_sov pe fiecare colectare. Media competitorilor = media ai_sov a competitorilor validați.', ref: 'săptămânal', note: 'Nou: adnotări pe grafic (dată, etichetă, autor), introduse de echipa agenției din ecranul Analize și acțiuni. Butoanele 28 de zile și 90 de zile și tabelul alternativ rămân.' } },
      { type: 'signal', dark: true, title: 'Ce s-a schimbat', desc: 'Trei semnale: cea mai mare variație favorabilă, cea mai mare variație nefavorabilă și următoarea decizie.',
        items: [
          { kicker: 'Oportunitate', title: 'Rata de mențiune în AI a crescut cu 4,4 puncte', text: 'Creșterea vine din Gemini, pe subiectele despre ingrediente. Merită extinsă cu pagini care răspund la aceleași întrebări.' },
          { kicker: 'Risc', title: 'Interacțiunile din social media au scăzut cu 35 %', text: 'Sunt mai multe postări, dar mai puține reacții pe postare. Formatul video a fost folosit de două ori mai rar decât luna trecută.' },
          { kicker: 'Decizie', title: 'Pagină nouă pentru întrebările frecvente', text: 'Acțiune deschisă din ultima analiză. Termen: 12 decembrie. Responsabil: echipa de conținut.' }
        ],
        dev: { src: 'Calcul intern peste indicatorii perioadei; ' + SRC.db + ' pentru decizie', calc: 'Oportunitate = indicatorul cu cea mai mare variație favorabilă. Risc = cea mai mare variație nefavorabilă. Decizie = prima acțiune deschisă din ultima analiză publicată.', ref: 'la încărcare', note: 'Logica există. Nou: fiecare card are un titlu scurt și o propoziție explicativă scrisă de echipă sau generată și apoi aprobată.' } },
      { type: 'hbars', span: 6, title: 'Vizibilitate pe platforme AI', desc: 'Rata de mențiune pe fiecare platformă, din răspunsurile valide ale perioadei.', link: ['ai', 'Toate platformele'],
        cfg: { unit: '%', items: [{ label: 'Gemini', value: 18.8, you: true }, { label: 'ChatGPT', value: 14.2, you: true }, { label: 'Perplexity', value: 11.6, you: true }, { label: 'Copilot', value: 8.3, you: true }, { label: 'AI Mode', value: 6.9, you: true }, { label: 'AI Overviews', value: 5.1, you: true }] },
        dev: { src: SRC.seomAI, calc: 'ai_mention_rate grupat pe engine.', ref: 'săptămânal', note: 'Azi sunt colectate Gemini și AI Overviews. Celelalte patru platforme apar după activarea lor în SEOmonitor; până atunci rândul afișează Fără date, nu zero.' } },
      { type: 'line', span: 6, title: 'Căutări și trafic', desc: 'Clickuri din rezultatele Google, pe zi, față de perioada anterioară.', link: ['seo', 'Căutări și SEO'],
        cfg: { labels: D28, area: true, series: [{ name: 'Perioada aleasă', data: ser(51, 28, 48, 9, 0.9, [22, 23, 24, 25, 26, 27]) }, { name: 'Perioada anterioară', data: ser(52, 28, 42, 8, 0.3), color: '#8A938F', dash: true }] },
        foot2: 'Datele despre căutări sosesc cu o întârziere de două până la trei zile. Zilele lipsă apar ca gol.',
        dev: { src: SRC.gsc, calc: 'clicks pe dimensiunea date, două serii: perioada aleasă și perioada de comparație aliniată pe ziua din interval.', ref: 'zilnic', note: 'Nou: suprapunerea perioadei de comparație ca linie punctată.' } },
      { type: 'donut', span: 4, title: 'Social listening', desc: 'Sentimentul mențiunilor, după revizuirea umană.', link: ['listening', 'Mențiuni'],
        cfg: { center: '88', centerLabel: 'revizuite', items: [{ label: 'Pozitiv', value: 55, color: '#2F6B4F' }, { label: 'Neutru', value: 24, color: '#C9B08A' }, { label: 'Negativ', value: 9, color: '#A63F18' }] },
        foot2: '36 de mențiuni așteaptă încă revizuirea și nu intră în procente.',
        dev: { src: SRC.planL + ' + revizuirile din ' + SRC.db, calc: 'Distribuție pe mențiunile cu review_state = revizuit.', ref: 'la fiecare revizuire' } },
      { type: 'hbars', span: 4, title: 'Competitori', desc: 'Cota de voce în AI, în setul în vigoare.', link: ['competition', 'Toată comparația'],
        cfg: { unit: '%', max: 60, labelW: 130, items: [{ label: YOU, value: 45.7, you: true }, { label: CA, value: 28.4 }, { label: CB, value: 17.2 }, { label: CC, value: 8.7 }] },
        dev: { src: SRC.seomAI, calc: 'ai_sov pe fiecare entitate din setul de competitori validat.', ref: 'săptămânal' } },
      { type: 'checks', span: 4, title: 'Acoperirea datelor', desc: 'Cât din perioadă este acoperit de fiecare sursă.', link: ['sources', 'Starea datelor'],
        items: [
          { title: 'Răspunsuri AI', text: '4 din 4 colectări săptămânale.', state: 'Complet', k: 'ok' },
          { title: 'Căutări Google', text: 'Date până la 21 noiembrie, 71 % din zile.', state: 'Parțial', k: 'warn' },
          { title: 'Trafic pe site', text: 'Date până la 23 noiembrie, 79 % din zile.', state: 'Parțial', k: 'warn' },
          { title: 'Mențiuni', text: 'Colectarea nu a răspuns la ultima interogare.', state: 'Indisponibil', k: 'off' }
        ],
        dev: { src: SRC.db + ', jurnalul de importuri', calc: 'Pe sursă: zile cu date / zile din interval. Stare: Complet la 100 %, Parțial sub 100 %, Indisponibil fără date.', ref: 'după fiecare import', note: 'Înlocuiește mesajul din bara de sus, Nicio sursă nu a importat date încă, cu o stare pe fiecare sursă.' } },
      { type: 'cards', span: 6, title: 'Prioritățile următoare', desc: 'Cel mult trei acțiuni deschise din ultima analiză publicată.', link: ['insights', 'Toate acțiunile'],
        items: [
          { kicker: 'Termen 12 dec.', title: 'Pagină pentru întrebările frecvente din categorie', text: 'Responsabil: echipa de conținut. Dovada: 14 întrebări la care brandul nu apare în niciun răspuns.', pills: [['Prioritate mare', 'bad']] },
          { kicker: 'Termen 19 dec.', title: 'Corectarea informațiilor pe site-urile citate', text: 'Responsabil: PR. Dovada: trei surse citate des conțin descrieri vechi ale produsului.', pills: [['Prioritate medie', 'warn']] },
          { kicker: 'Termen 9 ian.', title: 'Mai mult video în calendarul de social media', text: 'Responsabil: social media. Dovada: interacțiunile pe postare la video sunt de trei ori mai mari.', pills: [['Prioritate medie', 'warn']] }
        ],
        dev: { src: SRC.db + ', acțiunile ultimei analize publicate', calc: 'Primele 3 acțiuni cu stare Deschis, ordonate după prioritate, apoi termen.', ref: 'la încărcare' } },
      { type: 'text', span: 6, title: 'Interpretarea AdSymphony', desc: 'Cea mai recentă analiză publicată de echipă.', link: ['insights', 'Vezi toate analizele'],
        paras: ['Luna aceasta brandul a câștigat teren în răspunsurile AI, mai ales pe întrebările despre ingrediente, unde paginile noi de pe site au început să fie citate.', 'În același timp, conversația din social media a slăbit. Recomandăm să mutăm o parte din efort spre formatele care au funcționat și să răspundem la cele trei teme negative apărute în comentarii.', 'Publicat la 27 noiembrie 2026 de echipa AdSymphony.'],
        dev: { src: SRC.db + ', analiza publicată cea mai recentă', calc: 'Primele paragrafe ale analizei, cu autor și dată.', ref: 'la publicare' } }
    ]
  });

  /* ================= AI ================= */
  SCREENS.push({
    id: 'ai', group: 'Vizibilitate', nav: 'Vizibilitate în AI', title: 'Vizibilitate în AI',
    lead: 'Cum apare brandul în răspunsurile asistenților AI, pe aceleași întrebări rulate repetat.',
    filters: [['Platformă', 'Toate platformele'], ['Grup de întrebări', 'Toate grupurile']],
    actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/ai', note: 'Se păstrează: cardurile, rata pe platformă, tendințele, subiecte și competitori, surse citate, Answer Explorer. Se adaugă: pâlnia de la răspuns la recomandare, tipurile de surse citate și lista întrebărilor pierdute.' },
    blocks: [
      { type: 'kpis', items: [
        K('Rata de mențiune', 'AI Mention Rate', '18,8 %', '+4,4 p.p.', 'good', 'Parțial', 'SEOmonitor', 'În câte răspunsuri valide apare brandul.', { src: SRC.seomAI, calc: 'răspunsuri valide cu brandul menționat / răspunsuri valide × 100.', ref: 'săptămânal' }, { covPct: 99, spark: ser(5, 12, 14, 1.5, 0.4) }),
        K('Rata de recomandare', 'AI Recommendation Rate', '7,2 %', '+1,1 p.p.', 'good', 'Parțial', 'SEOmonitor', 'În câte răspunsuri valide brandul este recomandat, nu doar pomenit.', { src: SRC.seomAI, calc: 'răspunsuri valide în care brandul este marcat ca recomandat / răspunsuri valide × 100.', ref: 'săptămânal' }, { covPct: 99, spark: ser(6, 12, 6, 0.8, 0.1) }),
        K('Citarea site-ului propriu', 'Owned Citation Rate', '3,1 %', '+0,6 p.p.', 'good', 'Parțial', 'SEOmonitor', 'În câte răspunsuri valide este citată ca sursă o pagină a brandului.', { src: SRC.seomAI, calc: 'răspunsuri valide care citează un domeniu propriu / răspunsuri valide × 100. Lista domeniilor proprii vine din configurarea brandului.', ref: 'săptămânal' }, { covPct: 99, spark: ser(7, 12, 2.4, 0.4, 0.06) }),
        K('Cota de voce în AI', 'AI SoV în setul urmărit', '45,7 %', '−0,5 p.p.', 'bad', 'Complet', 'SEOmonitor', 'Partea brandului din toate mențiunile de brand ale setului urmărit.', { src: SRC.seomAI, calc: 'mențiuni brand / (mențiuni brand + mențiuni competitori validați) × 100.', ref: 'săptămânal' }, { spark: ser(21, 12, 46, 1.5, 0) }),
        K('Răspunsuri valide', 'baza de calcul', '2.820', '+3 %', 'flat', 'Parțial', 'SEOmonitor', 'Răspunsurile colectate și validate în perioadă. Toate ratele se calculează din acest număr.', { src: SRC.seomAI, calc: 'COUNT răspunsuri cu status valid. Acoperire = valide / așteptate.', ref: 'săptămânal' }, { covPct: 99 }),
        K('AI Overviews', 'rata de mențiune', '5,1 %', '+2,4 p.p.', 'good', 'Parțial', 'SEOmonitor', 'Rata de mențiune doar în rezumatele AI din Google.', { src: SRC.seomAI, calc: 'ai_mention_rate filtrat pe engine = AI Overviews.', ref: 'săptămânal' }, { covPct: 99, spark: ser(9, 12, 3, 0.6, 0.18) })
      ] },
      { type: 'funnel', span: 5, title: 'De la răspuns la recomandare', desc: 'Câte dintre răspunsurile valide ajung să pomenească, să recomande și să citeze brandul.',
        cfg: { steps: [{ label: 'Răspunsuri valide', value: 2820 }, { label: 'Menționează brandul', value: 530 }, { label: 'Îl recomandă', value: 203 }, { label: 'Citează site-ul propriu', value: 87 }] },
        dev: { src: SRC.seomAI, calc: 'Patru numărători pe aceleași răspunsuri valide: total, mentioned = true, recommended = true, owned_citation = true. Procentul afișat este față de pasul anterior.', ref: 'săptămânal', note: 'Folosește câmpurile care alimentează deja cele trei rate. Nu cere date noi.', nou: true } },
      { type: 'line', span: 7, title: 'Tendințe pe platformă', desc: 'Rata de mențiune pe fiecare platformă, la fiecare colectare săptămânală.',
        cfg: { unit: '%', max: 30, labels: W12, gaps: [6], series: [{ name: 'Gemini', data: ser(5, 12, 14, 1.5, 0.4, [6]) }, { name: 'ChatGPT', data: ser(61, 12, 12, 1.2, 0.2, [6]), color: '#1F3A36' }, { name: 'Perplexity', data: ser(62, 12, 10, 1.2, 0.15, [6]), color: '#5B8278' }, { name: 'AI Overviews', data: ser(9, 12, 3, 0.6, 0.18, [6]), color: '#C58B2A' }] },
        foot2: 'O săptămână fără răspunsuri colectate apare ca gol în linie.',
        dev: { src: SRC.seomAI, calc: 'ai_mention_rate pe engine și pe colectare.', ref: 'săptămânal', note: 'Butonul Vezi ca tabel și selecția de serii rămân.' } },
      { type: 'table', span: 7, title: 'Rata de mențiune pe platformă', desc: 'Apasă pe o platformă ca să filtrezi restul paginii.', csv: false, foot: false,
        cols: ['Platformă', '#Rată', '#Variație', '#Răspunsuri valide', 'Acoperire'],
        rows: [
          ['Gemini', { t: 'bar', v: '18,8 %', w: 100, you: true }, { t: 'delta', v: '+2,1 p.p.', d: 'good' }, '261 / 261', { t: 'pill', v: 'Complet', k: 'ok' }],
          ['ChatGPT', { t: 'bar', v: '14,2 %', w: 76, you: true }, { t: 'delta', v: '+0,8 p.p.', d: 'good' }, '0 / 0', { t: 'pill', v: 'De activat', k: 'off' }],
          ['Perplexity', { t: 'bar', v: '11,6 %', w: 62, you: true }, { t: 'delta', v: '−0,3 p.p.', d: 'bad' }, '0 / 0', { t: 'pill', v: 'De activat', k: 'off' }],
          ['Copilot', { t: 'bar', v: '8,3 %', w: 44, you: true }, { t: 'delta', v: '+0,2 p.p.', d: 'good' }, '0 / 0', { t: 'pill', v: 'De activat', k: 'off' }],
          ['AI Mode', { t: 'bar', v: '6,9 %', w: 37, you: true }, { t: 'delta', v: '+1,0 p.p.', d: 'good' }, '0 / 0', { t: 'pill', v: 'De activat', k: 'off' }],
          ['AI Overviews', { t: 'bar', v: '5,1 %', w: 27, you: true }, { t: 'delta', v: '+2,4 p.p.', d: 'good' }, '2.559 / 2.566', { t: 'pill', v: 'Parțial', k: 'warn' }]
        ],
        dev: { src: SRC.seomAI, calc: 'ai_mention_rate, variația în puncte procentuale și valide / așteptate, pe engine.', ref: 'săptămânal', note: 'Platformele fără colectare afișează starea De activat și Fără date în loc de valori. Cifrele din machetă pentru ele sunt doar de exemplu.' } },
      { type: 'donut', span: 5, title: 'Cine este citat în răspunsuri', desc: 'Tipurile de surse pe care se sprijină răspunsurile AI din categorie.',
        cfg: { center: '143', centerLabel: 'domenii citate', items: [{ label: 'Retaileri', value: 41, color: '#1F3A36' }, { label: 'Publicații și presă', value: 22, color: '#5B8278' }, { label: 'Forumuri și comunități', value: 14, color: '#C9B08A' }, { label: 'Site-uri ale competitorilor', value: 12, color: '#8A938F' }, { label: 'Site-ul propriu', value: 3, color: '#A63F18' }, { label: 'Altele', value: 8, color: '#C58B2A' }] },
        dev: { src: SRC.seomAI + ' (domeniile citate) + ' + SRC.db + ' (clasificarea domeniilor)', calc: 'Fiecare domeniu citat primește un tip dintr-o tabelă de clasificare întreținută de agenție: propriu, competitor, retailer, publicație, forum, altele. Ponderea = citări ale tipului / total citări.', ref: 'săptămânal', note: 'Azi există doar eticheta Terță parte. Trebuie adăugată tabela domain_type (domeniu, tip, brand_id opțional) și un ecran simplu de administrare pentru domeniile neclasificate.', nou: true } },
      { type: 'heat', title: 'Subiecte și competitori', desc: 'Rata de mențiune pe fiecare subiect din panel, pentru brand și competitori. Culoarea mai intensă înseamnă o rată mai mare.',
        cfg: { unit: '%', corner: 'Subiect', cols: [YOU, CA, CB, CC],
          rows: [{ label: 'Ingrediente', sub: 'n = 640, complet' }, { label: 'Beneficii și efecte', sub: 'n = 720, complet' }, { label: 'Comparații între produse', sub: 'n = 410, parțial 96 %' }, { label: 'Unde se cumpără', sub: 'n = 380, complet' }, { label: 'Preț și oferte', sub: 'n = 350, complet' }, { label: 'Probleme și reclamații', sub: 'n = 320, complet' }],
          values: [[31.2, 18.4, 9.1, 4.2], [22.5, 24.1, 12.3, 6.0], [14.8, 27.9, 19.5, 7.7], [9.6, 12.2, 21.0, 3.1], [6.3, 15.7, 8.8, 11.4], [4.1, 7.2, null, 2.6]] },
        foot2: 'Fără date înseamnă că subiectul nu are răspunsuri valide pentru acea entitate. Nu înseamnă zero.',
        dev: { src: SRC.seomAI, calc: 'ai_mention_rate pe grup de întrebări și pe entitate. Sub fiecare subiect: n = răspunsuri valide și acoperirea.', ref: 'săptămânal', note: 'Componenta există. Se păstrează coloana brandului în culoarea de accent și competitorii în verde.' } },
      { type: 'table', title: 'Întrebări pierdute', desc: 'Întrebări la care apare cel puțin un competitor, iar brandul nu. Sunt punctul de plecare pentru conținut nou.',
        cols: ['Întrebare', 'Platformă', 'Competitori prezenți', '#Căutări lunare', 'Pagină proprie potrivită', 'Stare'],
        rows: [
          [{ t: 'main', v: 'care este cel mai bun produs din categorie', s: 'Comparații între produse' }, 'Gemini, AI Overviews', CA + ', ' + CB, '9.900', 'Nu există', { t: 'pill', v: 'De acoperit', k: 'bad' }],
          [{ t: 'main', v: 'produs recomandat pentru utilizare zilnică', s: 'Beneficii și efecte' }, 'Gemini', CA, '3.600', '/articol/utilizare-zilnica', { t: 'pill', v: 'De îmbunătățit', k: 'warn' }],
          [{ t: 'main', v: 'diferența dintre produsul A și produsul B', s: 'Comparații între produse' }, 'AI Overviews', CA + ', ' + CC, '2.900', 'Nu există', { t: 'pill', v: 'De acoperit', k: 'bad' }],
          [{ t: 'main', v: 'unde găsesc produsul la preț bun', s: 'Preț și oferte' }, 'Gemini', CB, '1.900', '/de-unde-cumpar', { t: 'pill', v: 'De îmbunătățit', k: 'warn' }],
          [{ t: 'main', v: 'efecte adverse și contraindicații', s: 'Probleme și reclamații' }, 'AI Overviews', CA, '1.300', '/articol/contraindicatii', { t: 'pill', v: 'În lucru', k: 'ok' }]
        ], count: '1-5 din 38',
        dev: { src: SRC.seomAI + ' (răspunsuri) + ' + SRC.seomRank + ' (volume) + ' + SRC.gsc + ' (pagini)', calc: 'Întrebări cu mentioned(brand) = false și mentioned(oricare competitor) = true în ultima colectare. Volumul vine din cuvântul-cheie asociat. Pagina potrivită = pagina proprie cu cele mai multe afișări pe interogarea respectivă în Search Console; lipsa ei dă Nu există.', ref: 'săptămânal', note: 'Starea este editabilă de agenție și se leagă de o acțiune din Analize și acțiuni. Aceeași logică alimentează secțiunea Unde apare competiția și noi lipsim din ecranul Competiție.', nou: true } },
      { type: 'table', title: 'Surse citate', desc: 'Domeniile pe care se sprijină răspunsurile AI, cu numărul de răspunsuri valide în care apar.',
        cols: ['Domeniu', 'Tip', '#Răspunsuri', 'Pondere', '#Variație'],
        rows: [
          ['retailer-unu.ro', { t: 'pill', v: 'Retailer', k: 'off' }, '2.542', { t: 'bar', v: '90 %', w: 90 }, { t: 'delta', v: '+2 %', d: 'flat' }],
          ['retailer-doi.ro', { t: 'pill', v: 'Retailer', k: 'off' }, '1.520', { t: 'bar', v: '54 %', w: 54 }, { t: 'delta', v: '−4 %', d: 'flat' }],
          ['competitor-a.ro', { t: 'pill', v: 'Competitor', k: 'bad' }, '1.427', { t: 'bar', v: '51 %', w: 51 }, { t: 'delta', v: '+11 %', d: 'bad' }],
          ['publicatie-sanatate.ro', { t: 'pill', v: 'Publicație', k: 'off' }, '729', { t: 'bar', v: '26 %', w: 26 }, { t: 'delta', v: '+6 %', d: 'flat' }],
          ['forum-comunitate.ro', { t: 'pill', v: 'Forum', k: 'off' }, '446', { t: 'bar', v: '16 %', w: 16 }, { t: 'delta', v: '−18 %', d: 'flat' }],
          ['brand-demo.ro', { t: 'pill', v: 'Propriu', k: 'ok' }, '87', { t: 'bar', v: '3 %', w: 3, you: true }, { t: 'delta', v: '+24 %', d: 'good' }]
        ], count: '1-6 din 143',
        dev: { src: SRC.seomAI, calc: 'COUNT răspunsuri valide în care apare domeniul, pondere din totalul răspunsurilor valide, variație față de perioada de comparație.', ref: 'săptămânal', note: 'Coloanele noi sunt Tip (vezi clasificarea domeniilor) și Variație.' } },
      { type: 'table', title: 'Answer Explorer', desc: 'Întrebările din panel și răspunsurile primite. Deschide un răspuns ca să vezi textul, brandurile și citările.',
        cols: ['Întrebare', 'Platformă', 'Colectat la', 'Grup', 'Brandul', 'Competitori'], csv: false,
        rows: [
          ['ce ingrediente contează la un astfel de produs', 'Gemini', '23 nov. 2026', 'Ingrediente', { t: 'pill', v: 'Recomandat', k: 'ok' }, CA],
          ['beneficii dovedite ale ingredientului principal', 'AI Overviews', '23 nov. 2026', 'Beneficii și efecte', { t: 'pill', v: 'Menționat', k: 'ok' }, 'Niciunul'],
          ['cel mai bun produs din categorie', 'Gemini', '23 nov. 2026', 'Comparații între produse', { t: 'pill', v: 'Nemenționat', k: 'off' }, CA + ', ' + CB],
          ['remedii pentru problema de bază', 'AI Overviews', '23 nov. 2026', 'Beneficii și efecte', { t: 'pill', v: 'Nemenționat', k: 'off' }, 'Niciunul'],
          ['contraindicații și precauții', 'AI Overviews', '23 nov. 2026', 'Probleme și reclamații', { t: 'pill', v: 'Nemenționat', k: 'off' }, CA]
        ], count: '1-5 din 2.827',
        dev: { src: SRC.seomAI, calc: 'Lista răspunsurilor, cu starea brandului: Recomandat, Menționat sau Nemenționat.', ref: 'săptămânal', note: 'Componenta există. Nou: coloana Competitori și filtrul rapid Doar întrebările pierdute. Panoul de detaliu (text sanitizat, branduri, citări) rămâne neschimbat.' } }
    ]
  });

  /* ================= SEO ================= */
  SCREENS.push({
    id: 'seo', group: 'Vizibilitate', nav: 'Căutări și SEO', title: 'Căutări și SEO',
    lead: 'Prezența în Google: cât de căutat este brandul, pe ce poziții apare și ce subiecte acoperă competitorii înaintea lui.',
    filters: [['Cuvinte-cheie', 'Toate'], ['Dispozitiv', 'Mobil și desktop']],
    actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/seo', note: 'Se păstrează: cardurile, Keywords urmărite, Landing pages din search, Content gaps. Se adaugă: poziția medie, cota de căutare, brand față de non-brand, distribuția pozițiilor, interogările de top.' },
    blocks: [
      { type: 'kpis', items: [
        K('Clickuri', 'Clicks', '1.647', '+24,3 %', 'good', 'Parțial', 'Search Console', 'Clickurile din rezultatele Google către site.', { src: SRC.gsc, calc: 'SUM(clicks) pe perioadă.', ref: 'zilnic' }, { covPct: 71, spark: ser(51, 12, 48, 6, 1.2) }),
        K('Afișări', 'Impressions', '85.035', '+10,9 %', 'good', 'Parțial', 'Search Console', 'De câte ori a apărut site-ul în rezultatele Google.', { src: SRC.gsc, calc: 'SUM(impressions) pe perioadă.', ref: 'zilnic' }, { covPct: 71, spark: ser(53, 12, 2900, 200, 30) }),
        K('Rata de click', 'CTR', '1,9 %', '+0,2 p.p.', 'good', 'Parțial', 'Search Console', 'Clickuri împărțite la afișări.', { src: SRC.gsc, calc: 'SUM(clicks) / SUM(impressions) × 100. Nu se face media valorilor zilnice.', ref: 'zilnic' }, { covPct: 71 }),
        K('Poziția medie', 'Average position', '14,2', '−1,3', 'good', 'Parțial', 'Search Console', 'Poziția medie a site-ului în rezultate. O valoare mai mică este mai bună.', { src: SRC.gsc, calc: 'Poziția medie ponderată cu afișările: SUM(position × impressions) / SUM(impressions).', ref: 'zilnic', note: 'Scăderea este favorabilă: culoarea verde se aplică la variație negativă.', nou: true }, { covPct: 71 }),
        K('Vizibilitate', 'scor de vizibilitate, ultima observație', '34,5', '+2,1', 'good', 'Complet', 'SEOmonitor', 'Scorul de vizibilitate pe cuvintele urmărite.', { src: SRC.seomRank, calc: 'Ultima observație din perioadă.', ref: 'zilnic', note: 'Definiție provizorie, ca în aplicația actuală: unitatea se confirmă pe payloadul SEOmonitor.' }, { spark: ser(31, 12, 31, 1, 0.3) }),
        K('Cuvinte în Top 3', 'ultima observație', '12', '+3', 'good', 'Complet', 'SEOmonitor', 'Cuvinte urmărite pe care site-ul este în primele trei rezultate.', { src: SRC.seomRank, calc: 'COUNT cuvinte cu rank mobil între 1 și 3 la ultima observație.', ref: 'zilnic' }),
        K('Cuvinte în Top 10', 'ultima observație', '31', '+5', 'good', 'Complet', 'SEOmonitor', 'Cuvinte urmărite pe care site-ul este pe prima pagină.', { src: SRC.seomRank, calc: 'COUNT cuvinte cu rank mobil între 1 și 10 la ultima observație.', ref: 'zilnic' })
      ] },
      { type: 'line', span: 7, title: 'Clickuri din căutări', desc: 'Pe zi, față de perioada anterioară.',
        cfg: { labels: D28, area: true, series: [{ name: 'Perioada aleasă', data: ser(51, 28, 48, 9, 0.9, [22, 23, 24, 25, 26, 27]) }, { name: 'Perioada anterioară', data: ser(52, 28, 42, 8, 0.3), color: '#8A938F', dash: true }] },
        dev: { src: SRC.gsc, calc: 'clicks pe date. Comutator între Clickuri, Afișări și Rata de click pe același grafic.', ref: 'zilnic', note: 'Nou: graficul cu comutator de indicator și suprapunerea perioadei de comparație.', nou: true } },
      { type: 'stack', span: 5, title: 'Distribuția pozițiilor', desc: 'Câte cuvinte urmărite sunt în fiecare interval de poziții, săptămână de săptămână.',
        cfg: { labels: W12, series: [{ name: 'Top 3', color: '#A63F18', data: [7, 7, 8, 8, 9, 9, 9, 10, 10, 11, 12, 12] }, { name: 'Pozițiile 4-10', color: '#1F3A36', data: [14, 15, 15, 16, 16, 17, 17, 18, 18, 19, 19, 19] }, { name: 'Pozițiile 11-20', color: '#5B8278', data: [18, 18, 17, 18, 17, 17, 18, 17, 17, 16, 16, 17] }, { name: 'Peste 20', color: '#C9B08A', data: [30, 29, 29, 27, 27, 26, 25, 24, 24, 23, 22, 21] }, { name: 'Fără poziție', color: '#CFC7B8', data: [18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18] }] },
        dev: { src: SRC.seomRank, calc: 'La ultima observație a fiecărei săptămâni, COUNT cuvinte pe intervalele de rank mobil: 1-3, 4-10, 11-20, peste 20, fără rank.', ref: 'săptămânal', nou: true } },
      { type: 'hbars', span: 6, title: 'Cota de căutare', desc: 'Căutările după brand, raportate la căutările după toate brandurile din set.',
        cfg: { unit: '%', max: 50, labelW: 130, items: [{ label: CA, value: 38 }, { label: YOU, value: 22, you: true }, { label: CB, value: 24 }, { label: CC, value: 16 }] },
        foot2: 'Indicator de direcție: arată interesul pentru brand, nu vânzările.',
        dev: { src: SRC.seomRank + ' (volumele de căutare lunare)', calc: 'Volum lunar pe cuvintele de brand ale entității / suma volumelor de brand ale tuturor entităților din set × 100.', ref: 'lunar, la actualizarea volumelor', note: 'Cere o listă de cuvinte de brand pentru brand și pentru fiecare competitor, adăugată în configurarea brandului și urmărită în SEOmonitor. Fără ea, blocul afișează starea goală cu explicație.', nou: true } },
      { type: 'donut', span: 6, title: 'Căutări de brand și căutări generice', desc: 'De unde vin clickurile: de la oameni care caută brandul sau de la oameni care caută un subiect.',
        cfg: { center: '1.647', centerLabel: 'clickuri', items: [{ label: 'Căutări de brand', value: 58, color: '#A63F18' }, { label: 'Căutări generice', value: 42, color: '#1F3A36' }] },
        dev: { src: SRC.gsc + ', dimensiunea query', calc: 'Interogările care conțin unul dintre termenii de brand (expresie regulată din configurarea brandului) sunt de brand; restul sunt generice. Se adună clickurile pe fiecare grup.', ref: 'zilnic', note: 'Search Console ascunde o parte din interogări. Diferența față de totalul de clickuri se afișează ca Nespecificat, nu se redistribuie.', nou: true } },
      { type: 'table', title: 'Cuvinte-cheie urmărite', desc: 'Poziția în Google, la ultima observație din perioadă. Cuvintele fără poziție apar ultimele la sortare.',
        cols: ['Cuvânt-cheie', '#Volum', '#Poziție mobil', '#Poziție desktop', '#Tendință mobil', 'Competitor prezent'],
        rows: [
          [{ t: 'main', v: 'ingredient principal', s: '/articol/ingredient-principal' }, '9.900', '4', '6', { t: 'delta', v: '+3 poziții', d: 'good' }, CA + ' (2)'],
          [{ t: 'main', v: 'problema de bază', s: '/articol/problema-de-baza' }, '3.600', '12', '9', { t: 'delta', v: '+9 poziții', d: 'good' }, CB + ' (5)'],
          [{ t: 'main', v: 'brand demo intensiv', s: '/' }, '3.600', '1', '1', { t: 'delta', v: 'neschimbat', d: 'flat' }, 'Niciunul'],
          [{ t: 'main', v: 'ingredient secundar', s: '/articol/ingredient-secundar' }, '2.900', '21', '18', { t: 'delta', v: '−7 poziții', d: 'bad' }, CA + ' (3)'],
          [{ t: 'main', v: 'produs pentru utilizare zilnică', s: '/produs/demo' }, '1.900', null, null, { t: 'delta', v: 'fără poziție', d: 'flat' }, CA + ' (1), ' + CC + ' (8)']
        ], count: '1-5 din 87',
        dev: { src: SRC.seomRank, calc: 'Tabelul existent. Coloana Competitor prezent arată acum și poziția competitorului, în paranteză.', ref: 'zilnic' } },
      { type: 'table', title: 'Ce caută oamenii', desc: 'Interogările reale care au adus afișări și clickuri din Google.',
        cols: ['Interogare', 'Tip', '#Clickuri', '#Afișări', '#Rata de click', '#Poziție'],
        rows: [
          ['brand demo', { t: 'pill', v: 'Brand', k: 'ok' }, '512', '4.210', '12,2 %', '1,1'],
          ['brand demo pareri', { t: 'pill', v: 'Brand', k: 'ok' }, '143', '1.880', '7,6 %', '1,8'],
          ['ingredient principal beneficii', { t: 'pill', v: 'Generic', k: 'off' }, '96', '9.400', '1,0 %', '6,3'],
          ['cum se folosește produsul', { t: 'pill', v: 'Generic', k: 'off' }, '71', '3.150', '2,3 %', '4,9'],
          ['brand demo pret', { t: 'pill', v: 'Brand', k: 'ok' }, '64', '920', '7,0 %', '2,4']
        ], count: '1-5 din 412',
        dev: { src: SRC.gsc + ', dimensiunea query', calc: 'Primele interogări după clickuri, cu tipul calculat prin aceeași expresie regulată de brand.', ref: 'zilnic', nou: true } },
      { type: 'table', title: 'Pagini de destinație din căutări', desc: 'Rezultatele din căutări, pe pagină. Evenimentele cheie apar doar când maparea paginii este validată; altfel Nemapat, nu zero.',
        cols: ['Pagină', '#Clickuri', '#Afișări', '#Rata de click', '#Poziție', 'Evenimente cheie'],
        rows: [
          ['/', '612', '22.029', '2,8 %', '3,4', '41'],
          ['/produs/demo-intensiv', '288', '8.279', '3,5 %', '5,2', '37'],
          ['/de-unde-cumpar', '171', '2.077', '8,2 %', '2,4', { t: 'pill', v: 'Nemapat', k: 'off' }],
          ['/articol/ingredient-principal', '96', '9.400', '1,0 %', '6,3', '4'],
          ['/articol/problema-de-baza', '74', '6.175', '1,2 %', '12,7', { t: 'pill', v: 'Nemapat', k: 'off' }]
        ], count: '1-5 din 28',
        dev: { src: SRC.gsc + ', dimensiunea page; ' + SRC.ga4 + ' pentru evenimentele cheie', calc: 'Tabelul existent, neschimbat.', ref: 'zilnic' } },
      { type: 'table', title: 'Subiecte acoperite de competitori', desc: 'Cuvinte urmărite pe care un competitor este pe prima pagină, iar brandul nu.',
        cols: ['Cuvânt-cheie', '#Volum', 'Competitor', '#Poziția lui', '#Poziția noastră', 'Recomandare'],
        rows: [
          ['cel mai bun produs din categorie', '9.900', CA, '2', 'Fără poziție', 'Pagină nouă de comparație'],
          ['ingredient secundar beneficii', '2.900', CA, '3', '21', 'Extinderea articolului existent'],
          ['produs pentru utilizare zilnică', '1.900', CA, '1', 'Fără poziție', 'Pagină nouă de produs'],
          ['alternative la produsul clasic', '1.300', CC, '8', '34', 'Articol nou']
        ], count: '1-4 din 19',
        dev: { src: SRC.seomRank, calc: 'Cuvinte cu rank competitor între 1 și 10 și rank brand peste 10 sau lipsă. Recomandarea este un câmp text completat de agenție.', ref: 'zilnic', note: 'Este secțiunea Content gaps, care azi nu are date. Se alimentează după ce competitorii sunt urmăriți pe aceleași cuvinte în SEOmonitor.' } }
    ]
  });

  /* ================= INDEXING ================= */
  SCREENS.push({
    id: 'indexing', group: 'Vizibilitate', nav: 'Indexare și crawling', title: 'Indexare și crawling',
    lead: 'Ce pagini pot citi și arăta Google și asistenții AI, după ultima inspecție.',
    noPeriod: true, filters: [['Inspecție', '24 nov. 2026'], ['Listă', 'Toate URL-urile']],
    actions: [['Exportă CSV'], ['Adaugă URL prioritar']],
    dev: { src: 'Ecran existent, /brands/{id}/indexing', note: 'Se păstrează: starea indexării, tabelul de URL-uri inspectate, URL-uri prioritare. Se adaugă: prospețimea accesării, accesul roboților AI, sitemap și date structurate.' },
    blocks: [
      { type: 'kpis', items: [
        K('URL-uri inspectate', 'lista agenției și paginile cu cele mai multe clickuri', '29', null, null, 'Complet', 'Search Console', 'Câte pagini au fost verificate la ultima inspecție. Nu este tot site-ul.', { src: SRC.gscInsp, calc: 'COUNT URL-uri din lista de inspecție.', ref: 'săptămânal' }),
        K('În index', 'Google le poate arăta', '26', '+1', 'good', 'Complet', 'Search Console', 'Pagini pe care Google le poate afișa în rezultate.', { src: SRC.gscInsp, calc: 'COUNT cu verdict PASS.', ref: 'săptămânal' }),
        K('În afara indexului', 'excluse sau cu erori', '3', '−1', 'good', 'Complet', 'Search Console', 'Pagini excluse sau cu erori de indexare.', { src: SRC.gscInsp, calc: 'COUNT cu verdict FAIL sau NEUTRAL și coverageState de excludere.', ref: 'săptămânal' }),
        K('Canonical diferit', 'Google a ales altă adresă', '1', null, null, 'Complet', 'Search Console', 'Pagini la care Google a ales alt canonical decât cel declarat.', { src: SRC.gscInsp, calc: 'COUNT unde googleCanonical diferă de userCanonical.', ref: 'săptămânal' }),
        K('Accesate recent', 'în ultimele 14 zile', '21', null, null, 'Complet', 'Search Console', 'Pagini pe care Googlebot le-a accesat în ultimele 14 zile.', { src: SRC.gscInsp, calc: 'COUNT unde lastCrawlTime este mai recent de 14 zile față de data inspecției.', ref: 'săptămânal', nou: true })
      ] },
      { type: 'donut', span: 4, title: 'Starea indexării', desc: 'După inspecția din 24 noiembrie 2026.',
        cfg: { center: '29', centerLabel: 'URL-uri', items: [{ label: 'În index', value: 26, color: '#2F6B4F' }, { label: 'În afara indexului', value: 3, color: '#A63F18' }, { label: 'Stare necunoscută', value: 0, color: '#8A938F' }] },
        dev: { src: SRC.gscInsp, calc: 'Aceleași trei numărători ca pe carduri.', ref: 'săptămânal', note: 'Nou ca grafic; datele există.' } },
      { type: 'hbars', span: 4, title: 'Prospețimea accesării', desc: 'De când nu a mai trecut Googlebot pe fiecare pagină.',
        cfg: { labelW: 150, items: [{ label: 'În ultimele 7 zile', value: 14, color: '#2F6B4F' }, { label: 'Între 8 și 14 zile', value: 7, color: '#5B8278' }, { label: 'Între 15 și 30 de zile', value: 6, color: '#C58B2A' }, { label: 'Peste 30 de zile', value: 2, color: '#A63F18' }] },
        foot2: 'Paginile neaccesate de peste 30 de zile merită verificate: linkuri interne, sitemap, viteză.',
        dev: { src: SRC.gscInsp + ', câmpul lastCrawlTime', calc: 'Diferența în zile între data inspecției și lastCrawlTime, grupată pe patru intervale.', ref: 'săptămânal', nou: true } },
      { type: 'checks', span: 4, title: 'Accesul roboților AI', desc: 'Ce spune fișierul robots.txt al site-ului despre roboții asistenților AI.',
        items: [
          { title: 'GPTBot și OAI-SearchBot', text: 'OpenAI, pentru antrenare și pentru căutare.', state: 'Permis', k: 'ok' },
          { title: 'Google-Extended', text: 'Google, pentru modelele Gemini.', state: 'Permis', k: 'ok' },
          { title: 'ClaudeBot', text: 'Anthropic.', state: 'Permis', k: 'ok' },
          { title: 'PerplexityBot', text: 'Perplexity. O regulă Disallow blochează tot site-ul.', state: 'Blocat', k: 'bad' }
        ],
        dev: { src: 'Colector nou: citirea fișierului /robots.txt al domeniului brandului', calc: 'Se descarcă robots.txt, se interpretează grupurile User-agent și regulile Allow și Disallow pentru o listă de roboți AI ținută în configurare. Stare: Permis, Blocat parțial, Blocat, Nespecificat (se aplică regula generală).', ref: 'săptămânal, odată cu inspecția', note: 'Nu depinde de nicio sursă plătită. Lista de roboți trebuie să poată fi extinsă fără cod. Se păstrează istoricul, ca o schimbare să apară în Ce s-a schimbat.', nou: true } },
      { type: 'checks', title: 'Sitemap și date structurate', desc: 'Dacă Google primește lista de pagini și dacă înțelege tipul de conținut.',
        items: [
          { title: 'Sitemap trimis și citit', text: 'sitemap.xml, citit ultima dată la 22 noiembrie 2026, 31 de adrese descoperite, fără erori.', state: 'În regulă', k: 'ok' },
          { title: 'Pagini din sitemap în afara indexului', text: '2 adrese din sitemap nu sunt în index. Vezi tabelul de mai jos.', state: 'De verificat', k: 'warn' },
          { title: 'Date structurate detectate', text: 'Rezultate îmbogățite valide pe 9 din 29 de pagini inspectate: Articol, Produs, Întrebări frecvente.', state: 'Parțial', k: 'warn' }
        ],
        dev: { src: 'Google Search Console API: sitemaps.list și sitemaps.get; urlInspection (richResultsResult)', calc: 'Sitemap: lastDownloaded, errors, warnings și numărul de adrese. Date structurate: COUNT URL-uri cu richResultsResult.verdict = PASS și lista tipurilor detectate.', ref: 'săptămânal', nou: true } },
      { type: 'table', title: 'URL-uri inspectate', desc: 'Ultima inspecție a fiecărei adrese. Motivul este cel raportat de Google, neschimbat.',
        cols: ['URL', 'Prioritar', 'Stare', 'Motiv (Google)', 'Ultima accesare', 'Canonical', 'Date structurate', 'Inspectat la'],
        rows: [
          ['/', { t: 'pill', v: 'Da', k: 'solid' }, { t: 'pill', v: 'În index', k: 'ok' }, 'Trimisă și indexată', '21 nov. 2026', 'Același', 'Organizație', '24 nov. 2026'],
          ['/produs/demo-intensiv', { t: 'pill', v: 'Da', k: 'solid' }, { t: 'pill', v: 'În index', k: 'ok' }, 'Trimisă și indexată', '20 nov. 2026', 'Același', 'Produs', '24 nov. 2026'],
          ['/articol/ingredient-principal', 'Nu', { t: 'pill', v: 'În index', k: 'ok' }, 'Trimisă și indexată', '3 nov. 2026', 'Același', 'Articol', '24 nov. 2026'],
          ['/articole?category=noutati', 'Nu', { t: 'pill', v: 'În afara indexului', k: 'bad' }, 'Pagină alternativă cu etichetă canonical corectă', '8 oct. 2026', 'Diferit', 'Niciunul', '24 nov. 2026'],
          ['/articol/ghid-vechi', 'Nu', { t: 'pill', v: 'În afara indexului', k: 'bad' }, 'Accesată, momentan neindexată', '12 oct. 2026', 'Același', 'Niciunul', '17 nov. 2026']
        ], count: '1-5 din 29',
        dev: { src: SRC.gscInsp, calc: 'Tabelul existent. Coloană nouă: Date structurate, din richResultsResult.', ref: 'săptămânal' } },
      { type: 'empty', title: 'URL-uri prioritare', desc: 'Paginile pe care agenția le urmărește mereu, pe lângă cele cu cele mai multe clickuri. O adresă adăugată intră la următoarea inspecție.',
        head: '2 URL-uri prioritare', text: 'Pagina principală și pagina de produs. Folosește butonul Adaugă URL prioritar ca să urmărești și alte pagini.',
        dev: { src: SRC.db + ', lista de URL-uri prioritare', calc: 'Listă editabilă de agenție. Textul stării goale existente rămâne când lista este goală.', ref: 'la editare' } }
    ]
  });

  /* ================= TRAFFIC ================= */
  SCREENS.push({
    id: 'traffic', group: 'Site', nav: 'Trafic și conversii', title: 'Trafic și conversii',
    lead: 'Ce se întâmplă după click: vizite, acțiuni importante și calitatea măsurării.',
    filters: [['Dispozitiv', 'Toate']], actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/traffic', note: 'Se păstrează: cardurile, Canale, AI referrals, Tracking quality. Se adaugă: graficul de sesiuni, împărțirea pe dispozitive, pâlnia de implicare și evoluția vizitelor din AI.' },
    blocks: [
      { type: 'kpis', items: [
        K('Sesiuni', 'Sessions', '3.312', '−35,5 %', 'bad', 'Parțial', 'Google Analytics 4', 'Vizitele pe site în perioada aleasă.', { src: SRC.ga4, calc: 'metrica sessions pe interval.', ref: 'zilnic' }, { covPct: 79, spark: ser(71, 12, 170, 20, -5) }),
        K('Utilizatori activi', 'Active users', '2.704', '−31,0 %', 'bad', 'Parțial', 'Google Analytics 4', 'Persoane distincte care au vizitat site-ul.', { src: SRC.ga4, calc: 'metrica activeUsers cerută pe intervalul întreg, într-un singur raport. Zilele nu se adună.', ref: 'zilnic', note: 'Azi lipsește raportul pe intervalul întreg. Trebuie adăugat un apel runReport fără dimensiunea date pentru perioada aleasă și pentru cea de comparație.' }, { covPct: 79 }),
        K('Sesiuni cu implicare', 'Engaged sessions', '2.376', '−33,2 %', 'bad', 'Parțial', 'Google Analytics 4', 'Vizite de peste 10 secunde, cu un eveniment cheie sau cu cel puțin două pagini văzute.', { src: SRC.ga4, calc: 'metrica engagedSessions.', ref: 'zilnic' }, { covPct: 79 }),
        K('Rata de implicare', 'Engagement rate', '71,7 %', '+2,5 p.p.', 'good', 'Parțial', 'Google Analytics 4', 'Sesiuni cu implicare împărțite la sesiuni.', { src: SRC.ga4, calc: 'SUM(engagedSessions) / SUM(sessions) × 100, calculat din totaluri.', ref: 'zilnic', note: 'Azi apare ca Indicator nedefinit. Trebuie adăugată definiția în registrul de metrici.' }, { covPct: 79 }),
        K('Evenimente cheie', 'Key events', '257', '−43,4 %', 'bad', 'Parțial', 'Google Analytics 4', 'Acțiunile importante făcute de vizitatori, așa cum au fost stabilite împreună la configurare.', { src: SRC.ga4, calc: 'metrica keyEvents.', ref: 'zilnic' }, { covPct: 54, spark: ser(75, 12, 14, 3, -0.5) })
      ] },
      { type: 'line', span: 8, title: 'Sesiuni pe zi', desc: 'Față de perioada anterioară.',
        cfg: { labels: D28, area: true, series: [{ name: 'Perioada aleasă', data: ser(71, 28, 170, 30, -3, [22, 23, 24, 25, 26, 27]) }, { name: 'Perioada anterioară', data: ser(72, 28, 215, 30, -1), color: '#8A938F', dash: true }] },
        dev: { src: SRC.ga4, calc: 'sessions pe dimensiunea date, două serii aliniate pe ziua din interval.', ref: 'zilnic', nou: true } },
      { type: 'donut', span: 4, title: 'Dispozitive', desc: 'De pe ce vin vizitele.',
        cfg: { center: '3.312', centerLabel: 'sesiuni', items: [{ label: 'Mobil', value: 78, color: '#1F3A36' }, { label: 'Desktop', value: 19, color: '#A63F18' }, { label: 'Tabletă', value: 3, color: '#C9B08A' }] },
        dev: { src: SRC.ga4, calc: 'sessions pe dimensiunea deviceCategory.', ref: 'zilnic', nou: true } },
      { type: 'hbars', span: 6, title: 'Canale', desc: 'Sesiunile, pe grupuri de canale.',
        cfg: { labelW: 150, items: [{ label: 'Paid Search', value: 2002 }, { label: 'Paid Social', value: 945 }, { label: 'Organic Social', value: 132 }, { label: 'Referral', value: 62 }, { label: 'Organic Search', value: 58 }, { label: 'Direct', value: 54 }, { label: 'AI Assistant', value: 3, you: true }] },
        dev: { src: SRC.ga4, calc: 'sessions pe sessionDefaultChannelGroup, plus canalul AI Assistant calculat după regulile de clasificare existente.', ref: 'zilnic', note: 'Nou ca grafic; tabelul Canale de mai jos rămâne.' } },
      { type: 'funnel', span: 6, title: 'De la vizită la acțiune', desc: 'Câte vizite ajung să fie cu implicare și câte se încheie cu un eveniment cheie.',
        cfg: { steps: [{ label: 'Sesiuni', value: 3312 }, { label: 'Sesiuni cu implicare', value: 2376 }, { label: 'Sesiuni cu eveniment cheie', value: 241 }] },
        dev: { src: SRC.ga4, calc: 'sessions, engagedSessions și sesiuni cu cel puțin un eveniment cheie (metrica sessionKeyEventRate × sessions, sau COUNT sesiuni cu keyEvents peste 0).', ref: 'zilnic', nou: true } },
      { type: 'table', title: 'Canale', desc: 'Sesiuni, pondere și variație față de perioada de comparație.',
        cols: ['Canal', '#Sesiuni', 'Pondere', '#Variație', '#Implicare', '#Evenimente cheie'],
        rows: [
          ['Paid Search', '2.002', { t: 'bar', v: '60,4 %', w: 60 }, { t: 'delta', v: '−54,8 %', d: 'bad' }, '70,7 %', '135'],
          ['Paid Social', '945', { t: 'bar', v: '28,5 %', w: 28 }, { t: 'delta', v: '−41,4 %', d: 'bad' }, '74,8 %', '81'],
          ['Organic Social', '132', { t: 'bar', v: '4,0 %', w: 4 }, { t: 'delta', v: '−5,0 %', d: 'bad' }, '82,6 %', '10'],
          ['Organic Search', '58', { t: 'bar', v: '1,8 %', w: 2 }, { t: 'delta', v: '−37,6 %', d: 'bad' }, '65,5 %', '5'],
          ['AI Assistant', '3', { t: 'bar', v: '0,1 %', w: 1, you: true }, { t: 'delta', v: '+50 %', d: 'good' }, '66,7 %', '1']
        ], count: '1-5 din 11',
        dev: { src: SRC.ga4, calc: 'Tabelul existent, neschimbat. Nou: bara de pondere în celulă.', ref: 'zilnic' } },
      { type: 'line', span: 7, title: 'Vizite din asistenții AI', desc: 'Sesiunile venite din linkurile asistenților AI, pe săptămâni.',
        cfg: { labels: W12, series: [{ name: 'chatgpt.com', data: [0, 1, 0, 1, 1, 2, 1, 2, 2, 3, 2, 3] }, { name: 'perplexity.ai', data: [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1], color: '#1F3A36' }, { name: 'gemini.google.com', data: [0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1], color: '#5B8278' }] },
        foot2: 'Arătăm doar partea identificabilă. Traficul fără referrer ajunge în Direct, iar cel din AI Overviews vine ca Google organic.',
        dev: { src: SRC.ga4 + ', dimensiunea sessionSource, filtrată cu regulile de clasificare v1', calc: 'sessions pe săptămână și pe sursă, pentru sursele din lista de domenii AI.', ref: 'zilnic', nou: true } },
      { type: 'table', span: 5, title: 'Surse AI', desc: 'Pe perioada aleasă.',
        cols: ['Sursă', '#Sesiuni', '#Evenimente cheie'],
        rows: [['chatgpt.com', '8', '1'], ['perplexity.ai', '3', '0'], ['gemini.google.com', '2', '0']], count: '3 surse',
        dev: { src: SRC.ga4, calc: 'Tabelul AI referrals existent.', ref: 'zilnic' } },
      { type: 'checks', title: 'Calitatea măsurării', desc: 'Verificări calculate din datele de trafic colectate. Cifrele de mai sus sunt la fel de bune ca măsurarea din spatele lor.',
        items: [
          { title: 'Evenimente cheie', text: 'Un eveniment cheie a înregistrat date în perioadă.', state: 'În regulă', k: 'ok' },
          { title: 'Zile cu sesiuni înregistrate', text: 'Toate cele 22 de zile colectate au sesiuni.', state: 'În regulă', k: 'ok' },
          { title: 'Reconciliere cu totalul sursei', text: 'Nu există o reconciliere a sesiunilor pentru perioada aleasă.', state: 'Necunoscut', k: 'off' },
          { title: 'Trafic fără canal', text: '0,9 % din sesiuni nu au canal atribuit. Prag de avertizare: 10 %.', state: 'În regulă', k: 'ok' },
          { title: 'Sesiuni fără pagină de destinație', text: '1,4 % din sesiuni nu au pagină de destinație. Prag de avertizare: 10 %.', state: 'În regulă', k: 'ok' }
        ],
        dev: { src: SRC.ga4, calc: 'Secțiunea Tracking quality existentă, cu aceleași verificări și praguri.', ref: 'la fiecare import' } }
    ]
  });

  /* ================= UX ================= */
  SCREENS.push({
    id: 'ux', group: 'Site', nav: 'Experiența pe site', title: 'Experiența pe site',
    lead: 'Cum folosesc vizitatorii site-ul: unde se blochează, unde renunță și cât citesc.',
    actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/ux', note: 'Se păstrează tabelul de comportament pe dispozitiv. Se adaugă: carduri, evoluția în timp și paginile cu cele mai multe semne de frustrare.' },
    blocks: [
      { type: 'kpis', items: [
        K('Sesiuni cu clickuri repetate', 'Rage clicks', '4,8 %', '−0,6 p.p.', 'good', 'Parțial', 'Microsoft Clarity', 'Vizite în care cineva a apăsat de mai multe ori, nervos, în același loc.', { src: SRC.clarity, calc: 'sesiuni cu RageClickCount peste 0 / sesiuni × 100.', ref: 'zilnic', note: 'Definiție provizorie, ca în aplicația actuală. API-ul Clarity întoarce doar ultimele 1 până la 3 zile și are o limită zilnică de cereri, deci colectarea trebuie să ruleze în fiecare zi și să păstreze istoricul în baza de date.' }, { covPct: 86 }),
        K('Sesiuni cu clickuri fără efect', 'Dead clicks', '11,2 %', '+1,4 p.p.', 'bad', 'Parțial', 'Microsoft Clarity', 'Vizite în care cineva a apăsat pe ceva care nu a reacționat.', { src: SRC.clarity, calc: 'sesiuni cu DeadClickCount peste 0 / sesiuni × 100.', ref: 'zilnic' }, { covPct: 86 }),
        K('Sesiuni cu întoarcere rapidă', 'Quick backs', '6,3 %', '−0,2 p.p.', 'good', 'Parțial', 'Microsoft Clarity', 'Vizite în care cineva a deschis o pagină și s-a întors imediat.', { src: SRC.clarity, calc: 'sesiuni cu QuickbackClick peste 0 / sesiuni × 100.', ref: 'zilnic' }, { covPct: 86 }),
        K('Adâncimea medie de derulare', 'Scroll depth', '43,4 %', '+2,0 p.p.', 'good', 'Complet', 'Microsoft Clarity', 'Cât din pagină parcurg vizitatorii, în medie.', { src: SRC.clarity, calc: 'media ScrollDepth, ponderată cu numărul de sesiuni.', ref: 'zilnic' }, { spark: ser(81, 12, 41, 1.5, 0.2) }),
        K('Timp activ mediu', 'Engagement time', '48 sec.', '+3 sec.', 'good', 'Parțial', 'Microsoft Clarity', 'Cât timp petrec vizitatorii activ pe site într-o vizită.', { src: SRC.clarity, calc: 'media EngagementTime (timp activ), ponderată cu sesiunile.', ref: 'zilnic', note: 'Se confirmă pe payload că metrica este disponibilă pentru proiect.', nou: true }, { covPct: 86 })
      ] },
      { type: 'heat', span: 7, title: 'Comportament pe dispozitiv', desc: 'Aceiași indicatori, pe tipul de dispozitiv.',
        cfg: { unit: '%', corner: 'Indicator', cols: ['Toate', 'Desktop', 'Mobil', 'Tabletă'], rows: [{ label: 'Sesiuni cu clickuri repetate' }, { label: 'Sesiuni cu clickuri fără efect' }, { label: 'Sesiuni cu întoarcere rapidă' }, { label: 'Adâncimea medie de derulare' }], values: [[4.8, 2.1, 5.6, 3.0], [11.2, 6.4, 12.8, 7.1], [6.3, 4.0, 6.9, 5.2], [43.4, 39.0, 48.2, 69.3]] },
        dev: { src: SRC.clarity + ', dimensiunea Device', calc: 'Tabelul existent, afișat ca hartă de intensitate.', ref: 'zilnic' } },
      { type: 'line', span: 5, title: 'Evoluția semnelor de frustrare', desc: 'Ponderea sesiunilor cu clickuri repetate și cu clickuri fără efect, pe săptămâni.',
        cfg: { unit: '%', max: 16, labels: W12, series: [{ name: 'Clickuri fără efect', data: ser(82, 12, 9.5, 0.8, 0.15) }, { name: 'Clickuri repetate', data: ser(83, 12, 5.6, 0.5, -0.07), color: '#1F3A36' }] },
        dev: { src: SRC.clarity + ' + istoricul păstrat în ' + SRC.db, calc: 'Media săptămânală a valorilor zilnice colectate.', ref: 'zilnic', note: 'Posibil doar dacă valorile zilnice sunt salvate, pentru că API-ul nu dă istoric.', nou: true } },
      { type: 'table', title: 'Pagini cu cele mai multe semne de frustrare', desc: 'Unde merită să se uite echipa de site prima dată.',
        cols: ['Pagină', '#Sesiuni', 'Clickuri fără efect', 'Clickuri repetate', '#Derulare medie', 'De verificat'],
        rows: [
          ['/de-unde-cumpar', '412', { t: 'bar', v: '21,4 %', w: 86, you: true }, { t: 'bar', v: '9,1 %', w: 60, you: true }, '38 %', 'Lista de magazine pare un buton, dar nu se poate apăsa'],
          ['/produs/demo-intensiv', '655', { t: 'bar', v: '14,0 %', w: 56 }, { t: 'bar', v: '6,2 %', w: 41 }, '52 %', 'Imaginea produsului nu se mărește'],
          ['/', '1.204', { t: 'bar', v: '9,8 %', w: 39 }, { t: 'bar', v: '3,9 %', w: 26 }, '41 %', 'Fără observații'],
          ['/articol/ingredient-principal', '286', { t: 'bar', v: '5,1 %', w: 20 }, { t: 'bar', v: '1,4 %', w: 9 }, '63 %', 'Fără observații']
        ], count: '1-4 din 28',
        dev: { src: SRC.clarity + ', dimensiunea URL', calc: 'Pe pagină: sesiuni, pondere cu DeadClickCount peste 0, pondere cu RageClickCount peste 0, ScrollDepth mediu. Coloana De verificat este text scris de agenție.', ref: 'zilnic', note: 'Se sortează implicit după clickuri fără efect și se afișează doar paginile cu peste 50 de sesiuni.', nou: true } }
    ]
  });

  /* ================= SOCIAL ================= */
  SCREENS.push({
    id: 'social', group: 'Comunicare', nav: 'Social media', title: 'Social media',
    lead: 'Ce publică brandul pe conturile proprii, cum reacționează publicul și cum arată față de competitori.',
    filters: [['Platformă', 'Toate platformele']], actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/social', note: 'Se păstrează: cardurile, Performanța conținutului, Calendar, Competiție publică. Se adaugă: evoluția urmăritorilor, interacțiunile pe format, cele mai bune momente de publicare și rata de interacțiune pe postare.' },
    blocks: [
      { type: 'kpis', items: [
        K('Postări', 'publicate în perioadă', '15', '+200 %', 'flat', 'Complet', 'Planable', 'Câte postări au fost publicate.', { src: SRC.plan, calc: 'COUNT postări cu data publicării în interval.', ref: 'zilnic' }),
        K('Urmăritori', 'toate conturile', '10.012', '+24 %', 'good', 'Complet', 'Planable', 'Urmăritorii adunați de pe toate conturile brandului.', { src: SRC.plan, calc: 'Valoarea de la ultima zi din interval, însumată pe conturi.', ref: 'zilnic' }, { spark: ser(91, 12, 8100, 60, 170) }),
        K('Creștere netă', 'urmăritori câștigați minus pierduți', '+1.826', '−14,8 %', 'bad', 'Complet', 'Planable', 'Cu câți urmăritori a crescut brandul în perioadă.', { src: SRC.plan, calc: 'urmăritori la sfârșitul intervalului minus urmăritori la început.', ref: 'zilnic' }),
        K('Interacțiuni', 'reacții, comentarii, distribuiri, salvări', '42.541', '−35,1 %', 'bad', 'Complet', 'Planable', 'Toate reacțiile la postările din perioadă.', { src: SRC.plan, calc: 'SUM(interacțiuni) pe postările publicate în interval.', ref: 'zilnic' }, { spark: ser(92, 12, 5200, 500, -160) }),
        K('Interacțiuni pe postare', 'media perioadei', '2.836', '−78 %', 'bad', 'Complet', 'Planable', 'Câte reacții strânge, în medie, o postare.', { src: SRC.plan, calc: 'SUM(interacțiuni) / COUNT(postări). Postările mai noi de 7 zile sunt excluse din medie.', ref: 'zilnic', nou: true }),
        K('Reach', 'persoane atinse', null, null, null, 'Indisponibil', 'Planable', 'Câte persoane au văzut conținutul.', { src: SRC.plan, calc: 'Fără calcul.', ref: 'zilnic', note: 'Starea goală existentă rămâne: reach-ul zilnic nu se poate aduna între zile, iar sursa nu dă un total pe perioadă.' }, { empty: 'Fără date pentru interval', why: 'Reach-ul zilnic nu se poate aduna între zile, iar sursa nu dă un total pe perioadă.' })
      ] },
      { type: 'line', span: 7, title: 'Evoluția urmăritorilor', desc: 'Pe fiecare platformă, pe săptămâni.',
        cfg: { labels: W12, series: [{ name: 'Instagram', data: ser(93, 12, 4300, 40, 120) }, { name: 'Facebook', data: ser(94, 12, 3800, 30, 50), color: '#1F3A36' }] },
        dev: { src: SRC.plan, calc: 'Urmăritori la sfârșitul fiecărei săptămâni, pe platformă.', ref: 'zilnic', nou: true } },
      { type: 'hbars', span: 5, title: 'Interacțiuni pe postare, după format', desc: 'Ce tip de conținut strânge cele mai multe reacții.',
        cfg: { labelW: 150, items: [{ label: 'Video scurt', value: 6120, you: true }, { label: 'Carusel', value: 3340 }, { label: 'Imagine', value: 1480 }, { label: 'Text și link', value: 410 }] },
        dev: { src: SRC.plan + ', etichetele de format din Planable', calc: 'Media interacțiunilor pe postare, grupată după formatul postării.', ref: 'zilnic', note: 'Azi apare mesajul că nu există date pentru Topic și format. Cere ca postările să aibă etichetă de format în Planable sau ca formatul să fie dedus din tipul de media.', nou: true } },
      { type: 'heat', title: 'Când reacționează publicul', desc: 'Interacțiunile medii pe postare, după ziua și intervalul orar al publicării.',
        cfg: { corner: 'Ziua', cols: ['08-11', '11-14', '14-17', '17-20', '20-23'], rows: [{ label: 'Luni' }, { label: 'Marți' }, { label: 'Miercuri' }, { label: 'Joi' }, { label: 'Vineri' }, { label: 'Sâmbătă' }, { label: 'Duminică' }], values: [[420, 610, 980, 1450, 1210], [380, 720, 1010, 1820, 1300], [null, 690, 1240, 2110, 1480], [410, 800, 1190, 2640, 1720], [350, 560, 870, 1390, 990], [null, 480, 760, 1100, 1340], [null, null, 690, 1520, 1810]] },
        foot2: 'Calculat pe ultimele 90 de zile, ca fiecare interval să aibă destule postări. Fără date înseamnă că nu s-a publicat în acel interval.',
        dev: { src: SRC.plan, calc: 'Media interacțiunilor pe postare, grupată pe ziua săptămânii și pe interval de 3 ore al datei de publicare, fus orar Europe/Bucharest. Fereastră fixă de 90 de zile, indiferent de perioada aleasă.', ref: 'zilnic', note: 'Celulele cu mai puțin de 2 postări afișează Fără date.', nou: true } },
      { type: 'cards', title: 'Performanța conținutului', desc: 'Postările publicate în perioadă. Postările mai noi de 7 zile sunt marcate: nu au avut încă timp să acumuleze reacții.',
        items: [
          { kicker: 'Instagram · video scurt', meta: '19 nov. 2026, 16:00', text: 'Un stil de viață activ se construiește și prin obiceiurile din jurul antrenamentului.', stats: [['Afișări', '8.184'], ['Interacțiuni', '612']], pills: [['4 zile, date incomplete', 'warn']], action: 'Vezi pe Instagram' },
          { kicker: 'Facebook · imagine', meta: '16 nov. 2026, 15:00', text: 'Păstrarea mobilității îți oferă libertatea de a-ți urma planurile.', stats: [['Afișări', '3.205'], ['Interacțiuni', '137']], action: 'Vezi pe Facebook' },
          { kicker: 'Instagram · carusel', meta: '14 nov. 2026, 12:00', text: 'Înainte de antrenament sau după ultimul punct? Tu alegi momentul.', stats: [['Afișări', '5.470'], ['Interacțiuni', '330']], action: 'Vezi pe Instagram' },
          { kicker: 'Facebook · text și link', meta: '11 nov. 2026, 12:21', text: 'Articol nou pe site despre ingredientul principal.', stats: [['Afișări', '966'], ['Interacțiuni', '25']], action: 'Vezi pe Facebook' }
        ],
        dev: { src: SRC.plan, calc: 'Componenta existentă, cu vederile Carduri și Tabel. Nou pe card: formatul postării lângă platformă.', ref: 'zilnic' } },
      { type: 'table', span: 8, title: 'Competiție publică', desc: 'Date publice ale competitorilor. Reach-ul competitorilor nu este public și nu se estimează.',
        cols: ['Brand', '#Postări pe săptămână', '#Urmăritori', '#Interacțiuni pe postare', 'La data'],
        rows: [
          [{ t: 'main', v: YOU }, '3,8', '10.012', '2.836', '23 nov. 2026'],
          [CA, '23,5', '116.449', '99', '23 nov. 2026'],
          [CB, '0', '2.165', null, '23 nov. 2026'],
          [CC, null, null, null, 'Fără date']
        ], count: 'Brandul și 3 competitori',
        dev: { src: SRC.plan + ', datele publice ale competitorilor', calc: 'Tabelul existent. Nou: primul rând este brandul, pentru comparație directă.', ref: 'săptămânal' } },
      { type: 'table', span: 4, title: 'Calendar', desc: 'Publicările observate, cu data efectivă.', csv: false,
        cols: ['Data', 'Platforme', 'Postări'],
        rows: [['19 nov.', 'Instagram, Facebook', '3'], ['16 nov.', 'Instagram, Facebook', '2'], ['14 nov.', 'Instagram, Facebook', '2'], ['11 nov.', 'Instagram', '2'], ['8 nov.', 'Facebook, Instagram', '2']], count: '5 din 7 zile cu publicări',
        dev: { src: SRC.plan, calc: 'Secțiunea Calendar existentă.', ref: 'zilnic' } }
    ]
  });

  /* ================= LISTENING ================= */
  SCREENS.push({
    id: 'listening', group: 'Comunicare', nav: 'Social listening', title: 'Social listening',
    lead: 'Mențiunile publice despre brand, cu sentimentul verificat de echipa AdSymphony.',
    filters: [['Sentiment', 'Toate'], ['Autor', 'Toți'], ['Sursă', 'Toate sursele']], actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/listening', note: 'Se păstrează: cardurile, Mențiuni pe zi, Voci principale, Distribuția sentimentului, Competiție în Listening, Topicuri, lista de mențiuni cu marcarea pentru farmacovigilență. Se adaugă: coada de revizuire, sursele pe tip și alertele.' },
    blocks: [
      { type: 'kpis', items: [
        K('Mențiuni', 'externe, în perioadă', '124', '−9 %', 'bad', 'Parțial', 'Planable Listening', 'Mențiunile publice ale brandului, fără postările din conturile proprii.', { src: SRC.planL, calc: 'COUNT mențiuni eligibile: externe, în limba română, cu data în interval.', ref: 'zilnic', note: 'Când sursa nu răspunde, cardul afișează starea existentă: Sursa nu a răspuns la interogare, fără zero.' }, { covPct: 82, spark: ser(101, 12, 34, 6, -0.4) }),
        K('Interacțiuni', 'la mențiunile externe', '3.918', '+12 %', 'good', 'Parțial', 'Planable Listening', 'Reacțiile strânse de mențiunile externe.', { src: SRC.planL, calc: 'SUM(interacțiuni) pe mențiunile eligibile.', ref: 'zilnic' }, { covPct: 82 }),
        K('Sentiment pozitiv', 'din mențiunile revizuite', '62 %', '+5 p.p.', 'good', 'Parțial', 'Revizuire umană', 'Ponderea mențiunilor pozitive, din cele verificate de un om.', { src: SRC.planL + ' + ' + SRC.db, calc: 'revizuite pozitive / revizuite × 100.', ref: 'la fiecare revizuire' }, { covPct: 71 }),
        K('De revizuit', 'mențiuni în așteptare', '36', null, null, 'Complet', 'Analyzator', 'Mențiuni care nu au fost încă verificate de echipă.', { src: SRC.db, calc: 'COUNT mențiuni eligibile cu review_state = nerevizuit.', ref: 'la fiecare revizuire', note: 'Pentru rolul de client cardul este doar informativ. Pentru rolul de agenție, cardul duce la coada de revizuire.', nou: true }),
        K('Timp până la revizuire', 'mediana perioadei', '1,6 zile', '−0,4 zile', 'good', 'Complet', 'Analyzator', 'În cât timp ajunge o mențiune să fie verificată.', { src: SRC.db, calc: 'Mediana diferenței dintre momentul revizuirii și momentul importului, pe mențiunile revizuite în interval.', ref: 'la fiecare revizuire', nou: true })
      ] },
      { type: 'stack', span: 8, title: 'Mențiuni pe zi', desc: 'Pe rețea. Golurile sunt zile pe care colectarea nu le-a citit complet; nu înseamnă zero.',
        cfg: { labels: D28, series: [{ name: 'Instagram', color: '#A63F18', data: ser(102, 28, 2, 1.5, 0) }, { name: 'Facebook', color: '#1F3A36', data: ser(103, 28, 1.5, 1.2, 0) }, { name: 'Web și presă', color: '#5B8278', data: ser(104, 28, 1, 1, 0) }, { name: 'Forumuri', color: '#C9B08A', data: ser(105, 28, 0.5, 0.6, 0) }] },
        dev: { src: SRC.planL, calc: 'COUNT mențiuni eligibile pe zi și pe rețea. Comutatorul Total și Pe rețea rămâne.', ref: 'zilnic' } },
      { type: 'donut', span: 4, title: 'Distribuția sentimentului', desc: 'Doar mențiunile verificate de un om.',
        cfg: { center: '88', centerLabel: 'revizuite', items: [{ label: 'Pozitiv', value: 55, color: '#2F6B4F' }, { label: 'Neutru', value: 24, color: '#C9B08A' }, { label: 'Negativ', value: 9, color: '#A63F18' }] },
        foot2: 'Sentimentul automat al sursei, neverificat: 71 % pozitiv, 22 % neutru, 7 % negativ.',
        dev: { src: SRC.planL + ' + revizuirile din ' + SRC.db, calc: 'Stânga: distribuția revizuită. Sub grafic: distribuția automată a sursei, pentru comparație, marcată Neverificat.', ref: 'la fiecare revizuire' } },
      { type: 'hbars', span: 6, title: 'De unde vin mențiunile', desc: 'Tipul de sursă, în perioada aleasă.',
        cfg: { labelW: 150, items: [{ label: 'Rețele sociale', value: 71 }, { label: 'Presă online', value: 22 }, { label: 'Forumuri', value: 14 }, { label: 'Bloguri', value: 9 }, { label: 'Recenzii', value: 8 }] },
        foot2: 'Mențiunile venite de la sursă fără text și fără link sunt numărate, dar nu pot fi afișate sau revizuite.',
        dev: { src: SRC.planL, calc: 'COUNT mențiuni eligibile pe tipul de sursă raportat de Planable.', ref: 'zilnic', note: 'Multe mențiuni de pe web vin azi fără text și fără link. De evaluat Awario ca a doua sursă pentru web și presă, cu text complet, dacă abonamentul permite accesul prin API.', nou: true } },
      { type: 'hbars', span: 6, title: 'Teme urmărite', desc: 'Conversațiile despre temele categoriei, fără să fie despre brand.',
        cfg: { labelW: 190, items: [{ label: 'Problema de bază', value: 842 }, { label: 'Ingredientul principal', value: 510 }, { label: 'Prevenție și stil de viață', value: 377 }, { label: 'Alternative naturale', value: 164 }] },
        foot2: 'Sentimentul temelor este cel automat și este despre temă, nu despre brand.',
        dev: { src: SRC.planL + ', topicurile urmărite', calc: 'COUNT mențiuni pe topic. Secțiunea Topicuri existentă, afișată ca grafic.', ref: 'zilnic' } },
      { type: 'table', span: 6, title: 'Voci principale', desc: 'Autorii externi cu cele mai multe mențiuni, apoi cu cele mai multe interacțiuni.', csv: false,
        cols: ['Autor', 'Rețea', '#Mențiuni', '#Interacțiuni'],
        rows: [['Cont de sănătate și sport', 'Instagram', '9', '1.204'], ['Publicație de lifestyle', 'Web', '4', '311'], ['Grup public de comunitate', 'Facebook', '4', '268'], ['Creator de conținut', 'Instagram', '3', '940']], count: '1-4 din 37',
        dev: { src: SRC.planL, calc: 'Secțiunea existentă. Conturile proprii ale brandului nu apar.', ref: 'zilnic' } },
      { type: 'table', span: 6, title: 'Competiție în listening', desc: 'Brandul și competitorii, pe aceleași cuvinte urmărite și aceeași perioadă.', csv: false,
        cols: ['Brand', '#Mențiuni', 'Cota de voce', '#Variație'],
        rows: [[{ t: 'main', v: YOU }, '124', { t: 'bar', v: '26 %', w: 26, you: true }, { t: 'delta', v: '−9 %', d: 'bad' }], [CA, '211', { t: 'bar', v: '44 %', w: 44 }, { t: 'delta', v: '+6 %', d: 'flat' }], [CB, '98', { t: 'bar', v: '20 %', w: 20 }, { t: 'delta', v: '+2 %', d: 'flat' }], [CC, '47', { t: 'bar', v: '10 %', w: 10 }, { t: 'delta', v: '−14 %', d: 'flat' }]], count: 'Brandul și 3 competitori',
        dev: { src: SRC.planL, calc: 'Secțiunea existentă. Nou: coloana Cota de voce = mențiuni entitate / mențiuni totale ale setului.', ref: 'zilnic' } },
      { type: 'cards', title: 'Mențiuni', desc: 'Cele mai recente mențiuni eligibile. Sentimentul este etichetat de un om; Nerevizuit înseamnă că încă nu a fost verificat.',
        items: [
          { kicker: 'Instagram · autor extern', meta: '21 nov. 2026, 18:12', text: 'Folosesc produsul de două luni și chiar simt diferența la antrenamente.', pills: [['Pozitiv, revizuit', 'ok']], action: 'Vezi pe Instagram' },
          { kicker: 'Forum · autor extern', meta: '19 nov. 2026, 09:40', text: 'A încercat cineva? Am citit păreri împărțite și nu știu ce să aleg.', pills: [['Neutru, revizuit', 'off']], action: 'Vezi sursa' },
          { kicker: 'Facebook · autor extern', meta: '17 nov. 2026, 20:05', text: 'După o săptămână am avut o reacție neplăcută și am renunțat.', pills: [['Negativ, revizuit', 'bad'], ['Marcat pentru farmacovigilență', 'warn']], action: 'Vezi pe Facebook' },
          { kicker: 'Web · autor extern', meta: '14 nov. 2026, 11:30', text: 'Articol de comparație între cele mai cunoscute produse din categorie.', pills: [['Nerevizuit', 'warn']], action: 'Vezi sursa' }
        ],
        dev: { src: SRC.planL + ' + ' + SRC.db, calc: 'Lista existentă, cu butonul Marchează pentru farmacovigilență păstrat. Nou: sentimentul și starea revizuirii într-o singură etichetă.', ref: 'zilnic', note: 'Fluxul de farmacovigilență rămâne neschimbat și se aliniază cu procedura clientului.' } },
      { type: 'checks', title: 'Alerte', desc: 'Reguli care anunță echipa când se întâmplă ceva neobișnuit.',
        items: [
          { title: 'Creștere bruscă a mențiunilor', text: 'Anunță când mențiunile dintr-o zi depășesc de trei ori media ultimelor 14 zile. Destinatari: echipa de cont.', state: 'Activă', k: 'ok' },
          { title: 'Mențiune negativă cu ecou mare', text: 'Anunță când o mențiune revizuită ca negativă trece de 200 de interacțiuni. Destinatari: echipa de cont, clientul.', state: 'Activă', k: 'ok' },
          { title: 'Mențiune marcată pentru farmacovigilență', text: 'Anunță imediat persoana desemnată de client.', state: 'Activă', k: 'ok' },
          { title: 'Sursa nu a răspuns', text: 'Anunță administratorul când importul eșuează de două ori la rând.', state: 'Oprită', k: 'off' }
        ],
        dev: { src: SRC.db + ', tabelă nouă de reguli de alertă', calc: 'Fiecare regulă are: tip, prag, fereastră, destinatari, canal (e-mail), stare. Evaluarea rulează după fiecare import și după fiecare revizuire.', ref: 'după fiecare import', note: 'Prima versiune: patru tipuri fixe de reguli, cu prag și destinatari editabili de agenție. Trimiterea prin e-mail, cu link către mențiune.', nou: true } }
    ]
  });

  /* ================= PAID ================= */
  SCREENS.push({
    id: 'paid', group: 'Comunicare', nav: 'Paid media', title: 'Paid media',
    lead: 'Cât s-a cheltuit, ce a adus și cum stă bugetul față de plan.',
    filters: [['Platformă', 'Toate platformele'], ['Monedă', 'EUR']], actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/paid', note: 'Se păstrează: cardurile, Buget și pacing, Evoluție, Performanță pe zi. Se adaugă: împărțirea pe platforme, tabelul agregat pe campanie și texte introductive, care azi lipsesc.' },
    blocks: [
      { type: 'kpis', items: [
        K('Cost', 'Spend', '2.290 EUR', '+40,1 %', 'flat', 'Complet', 'Meta Ads', 'Suma cheltuită în perioadă.', { src: SRC.ads, calc: 'SUM(spend) în moneda exportului.', ref: 'la fiecare import' }, { spark: ser(111, 12, 70, 14, 2) }),
        K('Afișări', 'Impressions', '2.288.065', '+13,8 %', 'good', 'Complet', 'Meta Ads', 'De câte ori au fost afișate reclamele.', { src: SRC.ads, calc: 'SUM(impressions).', ref: 'la fiecare import' }),
        K('Clickuri', 'toate clickurile', '23.968', '+17,7 %', 'good', 'Complet', 'Meta Ads', 'Toate clickurile pe reclame.', { src: SRC.ads, calc: 'SUM(clicks).', ref: 'la fiecare import' }),
        K('Rata de click', 'CTR', '1,0 %', '0 p.p.', 'flat', 'Complet', 'Meta Ads', 'Clickuri împărțite la afișări.', { src: SRC.ads, calc: 'SUM(clicks) / SUM(impressions) × 100.', ref: 'la fiecare import' }),
        K('Cost pe click', 'CPC', '0,10 EUR', '+19 %', 'bad', 'Complet', 'Meta Ads', 'Cât costă, în medie, un click.', { src: SRC.ads, calc: 'SUM(spend) / SUM(clicks).', ref: 'la fiecare import' }),
        K('Conversii', 'raportate de platformă', null, null, null, 'Indisponibil', 'Meta Ads', 'Acțiunile raportate de platforma de publicitate.', { src: SRC.ads, calc: 'Fără calcul.', ref: 'la fiecare import', note: 'Starea goală existentă: campaniile din filtre nu raportează conversii. La fel pentru cost pe conversie.' }, { empty: 'Fără date pentru interval', why: 'Campaniile din filtre nu raportează conversii.' })
      ] },
      { type: 'line', span: 7, title: 'Buget și ritm de cheltuire', desc: 'Cheltuiala cumulată față de bugetul aprobat. Linia punctată este un reper, nu un verdict.',
        cfg: { max: 3200, labels: D28, series: [{ name: 'Cheltuit cumulat (EUR)', data: (function () { var a = [], s = 0, d = ser(111, 28, 104, 30, 0, [20, 21, 22, 23, 24, 25, 26, 27]); d.forEach(function (v) { if (v == null) { a.push(null); } else { s += v; a.push(Math.round(s)); } }); return a; })() }, { name: 'Ritm liniar către buget', data: (function () { var a = []; for (var i = 0; i < 28; i++) a.push(Math.round(3000 / 28 * (i + 1))); return a; })(), color: '#8A938F', dash: true }] },
        foot2: 'Buget aprobat pentru perioadă: 3.000 EUR. Cheltuit până la 21 noiembrie: 2.290 EUR, adică 76 %.',
        dev: { src: SRC.ads + ' + bugetul introdus de agenție în ' + SRC.db, calc: 'SUM cumulativ al spend pe zi. Ritmul liniar = buget / zile × ziua curentă.', ref: 'la fiecare import', note: 'Când nu există buget introdus, se afișează starea goală existentă: Fără buget aprobat. Trebuie un formular simplu de introducere a bugetului pe perioadă și platformă.' } },
      { type: 'donut', span: 5, title: 'Cheltuială pe platformă', desc: 'Cum se împarte bugetul.',
        cfg: { center: '2.290', centerLabel: 'EUR', items: [{ label: 'Meta Ads', value: 62, color: '#1F3A36' }, { label: 'Google Ads', value: 27, color: '#A63F18' }, { label: 'TikTok Ads', value: 11, color: '#C9B08A' }] },
        dev: { src: SRC.ads, calc: 'SUM(spend) pe platformă.', ref: 'la fiecare import', note: 'Azi se importă doar Meta Ads. Google Ads și TikTok Ads apar după adăugarea importurilor lor; până atunci graficul arată o singură platformă.', nou: true } },
      { type: 'table', title: 'Campanii, pe toată perioada', desc: 'Câte un rând pe campanie, cu totalurile perioadei.',
        cols: ['Campanie', 'Platformă', 'Obiectiv', '#Cost (EUR)', '#Afișări', '#Clickuri', '#Rata de click', '#Cost pe click', 'Pondere din buget'],
        rows: [
          [{ t: 'main', v: 'Notorietate, video', s: '2026~09-08~11-15~meta~thruplay' }, 'Meta Ads', 'Vizionări video', '860,20', '1.204.300', '6.120', '0,5 %', '0,14', { t: 'bar', v: '38 %', w: 38 }],
          [{ t: 'main', v: 'Trafic către site', s: '2026~09-08~11-15~meta~traffic' }, 'Meta Ads', 'Vizite pe pagină', '702,45', '512.880', '11.940', '2,3 %', '0,06', { t: 'bar', v: '31 %', w: 31 }],
          [{ t: 'main', v: 'Interacțiuni cu postările', s: '2026~09-08~11-15~meta~post-engagement' }, 'Meta Ads', 'Interacțiuni', '455,10', '402.765', '4.708', '1,2 %', '0,10', { t: 'bar', v: '20 %', w: 20 }],
          [{ t: 'main', v: 'Remarketing', s: '2026~09-08~11-15~meta~traffic~rmk' }, 'Meta Ads', 'Vizite pe pagină', '272,25', '168.120', '1.200', '0,7 %', '0,23', { t: 'bar', v: '12 %', w: 12 }]
        ], count: '4 campanii',
        dev: { src: SRC.ads, calc: 'Aceleași rânduri zilnice ca în Performanță pe zi, agregate pe campanie: SUM pentru cost, afișări și clickuri; ratele se recalculează din totaluri. Numele afișat este o etichetă scurtă introdusă de agenție; numele tehnic al campaniei rămâne dedesubt.', ref: 'la fiecare import', nou: true } },
      { type: 'table', title: 'Performanță pe zi', desc: 'Câte un rând pe zi, platformă, cont și campanie, în moneda și fusul orar ale exportului. N/A înseamnă că metrica nu se aplică campaniei, nu zero.',
        cols: ['Data', 'Platformă', 'Campanie', '#Cost (EUR)', '#Afișări', '#Clickuri', '#Rata de click', '#Cost pe click', 'Conversii'],
        rows: [
          ['18 nov. 2026', 'Meta Ads', 'Interacțiuni cu postările', '26,59', '2.000', '56', '2,8 %', '0,47', 'N/A'],
          ['17 nov. 2026', 'Meta Ads', 'Interacțiuni cu postările', '41,79', '2.768', '59', '2,1 %', '0,71', 'N/A'],
          ['17 nov. 2026', 'Meta Ads', 'Trafic către site', '38,10', '21.400', '512', '2,4 %', '0,07', 'N/A']
        ], count: '1-3 din 105',
        dev: { src: SRC.ads, calc: 'Tabelul existent, neschimbat. Antetul cu Date până la, Importat la, Monedă și Fus orar al exportului rămâne deasupra cardurilor.', ref: 'la fiecare import' } }
    ]
  });

  /* ================= COMPETITION ================= */
  SCREENS.push({
    id: 'competition', group: 'Piață', nav: 'Competiție', title: 'Competiție',
    lead: 'Brandul față de setul de competitori, pe aceleași surse, aceleași definiții și aceeași perioadă.',
    actions: [['Exportă CSV']],
    dev: { src: 'Ecran existent, /brands/{id}/competition', note: 'Se păstrează: Matricea comparativă, Unde apare competiția și noi lipsim, Reclamele competitorilor. Se adaugă: cota de voce pe canale și evoluția ei.' },
    blocks: [
      { type: 'kpis', items: [
        K('Locul în AI', 'după cota de voce', '2 din 4', null, null, 'Complet', 'SEOmonitor', 'Poziția brandului în set, în răspunsurile AI.', { src: SRC.seomAI, calc: 'Rang după ai_sov.', ref: 'săptămânal' }),
        K('Locul în căutări', 'după cota de căutare', '3 din 4', null, null, 'Parțial', 'SEOmonitor', 'Poziția brandului în set, după căutările de brand.', { src: SRC.seomRank, calc: 'Rang după share_of_search.', ref: 'lunar', nou: true }, { covPct: 75 }),
        K('Locul în conversații', 'după mențiuni', '2 din 4', null, null, 'Parțial', 'Planable Listening', 'Poziția brandului în set, după mențiunile externe.', { src: SRC.planL, calc: 'Rang după numărul de mențiuni eligibile.', ref: 'zilnic', nou: true }, { covPct: 82 }),
        K('Locul în social media', 'după interacțiuni pe postare', '1 din 3', null, null, 'Parțial', 'Planable', 'Poziția brandului în set, după reacțiile publice pe postare.', { src: SRC.plan, calc: 'Rang după interacțiuni pe postare, doar entitățile cu date.', ref: 'săptămânal', nou: true }, { covPct: 75 })
      ] },
      { type: 'heat', title: 'Cota de voce pe canale', desc: 'Cât din vizibilitatea setului revine fiecărui brand, pe fiecare canal.',
        cfg: { unit: '%', corner: 'Canal', cols: [YOU, CA, CB, CC], rows: [{ label: 'Răspunsuri AI', sub: 'mențiuni în răspunsuri valide' }, { label: 'Căutări', sub: 'căutări după brand' }, { label: 'Conversații', sub: 'mențiuni externe' }, { label: 'Social media', sub: 'interacțiuni publice' }], values: [[45.7, 28.4, 17.2, 8.7], [22, 38, 24, 16], [26, 44, 20, 10], [31, 62, 7, null]] },
        foot2: 'Fiecare rând se adună la 100 % doar între entitățile care au date pe acel canal.',
        dev: { src: SRC.seomAI + '; ' + SRC.seomRank + '; ' + SRC.planL + '; ' + SRC.plan, calc: 'Aceleași formule ca în blocul Cota de voce pe canale din Imagine de ansamblu, afișate pentru toate entitățile.', ref: 'săptămânal', nou: true } },
      { type: 'line', span: 7, title: 'Evoluția cotei de voce în AI', desc: 'Brandul și competitorii, la fiecare colectare.',
        cfg: { unit: '%', max: 60, labels: W12, gaps: [6], series: [{ name: YOU, data: ser(21, 12, 44, 2, 0.2, [6]) }, { name: CA, data: ser(121, 12, 30, 1.5, -0.15, [6]), color: '#1F3A36' }, { name: CB, data: ser(122, 12, 17, 1.2, 0, [6]), color: '#5B8278' }, { name: CC, data: ser(123, 12, 9, 1, -0.05, [6]), color: '#C9B08A' }] },
        dev: { src: SRC.seomAI, calc: 'ai_sov pe entitate și pe colectare.', ref: 'săptămânal', nou: true } },
      { type: 'table', span: 5, title: 'Setul de competitori', desc: 'Cine intră în comparație și de când.', csv: false,
        cols: ['Entitate', 'Rol', 'În set din'],
        rows: [[{ t: 'main', v: YOU }, 'Brand', '1 sept. 2026'], [CA, 'Competitor C1', '1 sept. 2026'], [CB, 'Competitor C2', '1 sept. 2026'], [CC, 'Competitor C3', '15 oct. 2026']], count: 'Set în vigoare',
        dev: { src: SRC.db + ', setul de competitori validat', calc: 'Listă cu data de intrare în vigoare. Schimbarea setului se marchează ca adnotare pe grafice.', ref: 'la editare', nou: true } },
      { type: 'table', title: 'Matricea comparativă', desc: 'Brandul și competitorii validați, pe aceleași definiții și perioade. N/A înseamnă că metrica nu este disponibilă pentru acea entitate; nu este zero.',
        cols: ['Indicator', 'Canal', '#' + YOU, '#' + CA, '#' + CB, '#' + CC],
        rows: [
          ['Rata de mențiune în AI', 'Răspunsuri AI', '18,8 %', '24,1 %', '12,3 %', '6,0 %'],
          ['Cota de voce în AI', 'Răspunsuri AI', '45,7 %', '28,4 %', '17,2 %', '8,7 %'],
          ['Cuvinte în Top 10', 'Căutări', '31', '44', '19', '8'],
          ['Cota de căutare', 'Căutări', '22 %', '38 %', '24 %', '16 %'],
          ['Mențiuni externe', 'Conversații', '124', '211', '98', '47'],
          ['Urmăritori', 'Social media', '10.012', '116.449', '2.165', 'N/A'],
          ['Postări pe săptămână', 'Social media', '3,8', '23,5', '0', 'N/A'],
          ['Interacțiuni pe postare', 'Social media', '2.836', '99', 'N/A', 'N/A']
        ], count: '8 indicatori',
        dev: { src: 'Toate sursele de mai sus', calc: 'Matricea existentă, care azi nu afișează rânduri. Fiecare rând citește un indicator din registru pentru fiecare entitate din set.', ref: 'săptămânal', note: 'Celula se colorează discret când brandul este pe primul loc pe rând. N/A rămâne text, nu zero.' } },
      { type: 'table', title: 'Unde apare competiția și noi lipsim', desc: 'Căutări și subiecte în care un competitor este prezent, iar brandul lipsește sau este mai slab. Sunt puncte de plecare pentru discuție, nu concluzii.',
        cols: ['Subiect sau căutare', 'Canal', 'Competitor', 'Unde stă el', 'Unde stăm noi', 'Următorul pas'],
        rows: [
          ['cel mai bun produs din categorie', 'Răspunsuri AI și căutări', CA, 'Recomandat, poziția 2', 'Nemenționat, fără poziție', 'Pagină nouă de comparație'],
          ['produs pentru utilizare zilnică', 'Căutări', CA, 'Poziția 1', 'Fără poziție', 'Pagină nouă de produs'],
          ['unde găsesc produsul la preț bun', 'Răspunsuri AI', CB, 'Menționat', 'Nemenționat', 'Actualizarea paginii De unde cumpăr'],
          ['alternative la produsul clasic', 'Căutări', CC, 'Poziția 8', 'Poziția 34', 'Articol nou']
        ], count: '1-4 din 23',
        dev: { src: SRC.seomAI + ' + ' + SRC.seomRank, calc: 'Reuniunea listelor Întrebări pierdute (Vizibilitate în AI) și Subiecte acoperite de competitori (Căutări și SEO), fără dubluri.', ref: 'săptămânal', note: 'Secțiunea există și azi afișează Nicio diferență găsită.' } },
      { type: 'empty', title: 'Reclamele competitorilor', desc: 'Reclamele active ale competitorilor, din bibliotecile publice de reclame.',
        head: 'Fără date pentru perioada aleasă', text: 'Secțiunea se completează când este conectată biblioteca publică de reclame Meta. Până atunci nu afișăm estimări.',
        dev: { src: 'Meta Ad Library API (sursă nouă, de confirmat accesul)', calc: 'Număr de reclame active pe competitor, data primei afișări, platforme, textul reclamei.', ref: 'săptămânal', note: 'Secțiunea există și azi anunță lipsa datelor. Biblioteca Meta oferă date complete doar pentru anumite categorii de reclame; se verifică ce este disponibil pentru România înainte de implementare.' } }
    ]
  });

  /* ================= INSIGHTS ================= */
  SCREENS.push({
    id: 'insights', group: 'Decizii', nav: 'Analize și acțiuni', title: 'Analize și acțiuni',
    lead: 'Interpretările echipei AdSymphony și acțiunile care decurg din ele, fiecare legată de dovada ei.',
    actions: [['Exportă raportul', 'reports']],
    dev: { src: 'Ecran existent, /brands/{id}/insights', note: 'Azi ecranul afișează doar starea goală. Se adaugă: lista de analize, tabla de acțiuni cu trei stări și legătura fiecărei acțiuni cu indicatorul care a generat-o.' },
    blocks: [
      { type: 'kpis', items: [
        K('Analize publicate', 'în ultimele 90 de zile', '3', null, null, 'Complet', 'Analyzator', 'Câte analize a publicat echipa.', { src: SRC.db, calc: 'COUNT analize cu stare Publicat.', ref: 'la publicare' }),
        K('Acțiuni deschise', 'așteaptă să fie începute', '3', null, null, 'Complet', 'Analyzator', 'Acțiuni care nu au fost încă începute.', { src: SRC.db, calc: 'COUNT acțiuni cu stare Deschis.', ref: 'la editare' }),
        K('Acțiuni în lucru', 'începute, neîncheiate', '2', null, null, 'Complet', 'Analyzator', 'Acțiuni la care se lucrează.', { src: SRC.db, calc: 'COUNT acțiuni cu stare În lucru.', ref: 'la editare', nou: true }),
        K('Acțiuni încheiate', 'în ultimele 90 de zile', '6', null, null, 'Complet', 'Analyzator', 'Acțiuni duse la capăt.', { src: SRC.db, calc: 'COUNT acțiuni cu stare Încheiat și dată de încheiere în ultimele 90 de zile.', ref: 'la editare', nou: true })
      ] },
      { type: 'cards', title: 'Analize publicate', desc: 'Cea mai recentă este prima. Fiecare analiză are concluzii, dovezi și acțiuni.',
        items: [
          { kicker: '27 nov. 2026 · analiză lunară', title: 'Brandul câștigă în AI și pierde în social media', text: 'Rata de mențiune în AI a crescut pe întrebările despre ingrediente. Interacțiunile din social media au scăzut odată cu renunțarea la video.', stats: [['Acțiuni', '3'], ['Dovezi', '7']], action: 'Citește analiza' },
          { kicker: '29 oct. 2026 · analiză lunară', title: 'Sursele citate de AI conțin informații vechi', text: 'Trei site-uri citate des descriu o variantă veche a produsului. Corectarea lor este mai rapidă decât crearea de conținut nou.', stats: [['Acțiuni', '2'], ['Dovezi', '5']], action: 'Citește analiza' },
          { kicker: '30 sept. 2026 · analiză inițială', title: 'Harta de pornire a brandului', text: 'Nivelul de referință pe toate cele șase straturi și primele priorități.', stats: [['Acțiuni', '6'], ['Dovezi', '14']], action: 'Citește analiza' }
        ],
        dev: { src: SRC.db + ', tabela de analize', calc: 'Câmpuri: titlu, tip (inițială, lunară, punctuală), rezumat, corp, autor, dată de publicare, stare (Ciornă, Publicat). Numărul de acțiuni și de dovezi se calculează din legături.', ref: 'la publicare', note: 'Clientul vede doar analizele publicate. Editorul este disponibil doar rolului de agenție.' } },
      { type: 'board', title: 'Tabla de acțiuni', desc: 'Ce este de făcut, cine răspunde și până când.',
        cols: [
          { title: 'Deschise', items: [
            { kicker: 'Termen 12 dec.', title: 'Pagină pentru întrebările frecvente din categorie', meta: 'Conținut · dovada: 14 întrebări pierdute', prio: 'Prioritate mare', pk: 'bad' },
            { kicker: 'Termen 9 ian.', title: 'Mai mult video în calendarul de social media', meta: 'Social media · dovada: interacțiuni pe format', prio: 'Prioritate medie', pk: 'warn' },
            { kicker: 'Termen 16 ian.', title: 'Deblocarea PerplexityBot în robots.txt', meta: 'Web · dovada: accesul roboților AI', prio: 'Prioritate mică', pk: 'off' }
          ] },
          { title: 'În lucru', items: [
            { kicker: 'Termen 19 dec.', title: 'Corectarea informațiilor pe site-urile citate', meta: 'PR · dovada: surse citate', prio: 'Prioritate medie', pk: 'warn' },
            { kicker: 'Termen 5 dec.', title: 'Butoane reale în pagina De unde cumpăr', meta: 'Web · dovada: clickuri fără efect', prio: 'Prioritate mare', pk: 'bad' }
          ] },
          { title: 'Încheiate', items: [
            { kicker: 'Încheiat la 14 nov.', title: 'Articole noi despre ingredientul principal', meta: 'Conținut · efect: +9 poziții pe cuvântul urmărit', prio: 'Efect măsurat', pk: 'ok' },
            { kicker: 'Încheiat la 2 nov.', title: 'Date structurate pe paginile de produs', meta: 'Web · efect: rezultate îmbogățite valide', prio: 'Efect măsurat', pk: 'ok' }
          ] }
        ],
        dev: { src: SRC.db + ', tabela de acțiuni', calc: 'Câmpuri: titlu, analiză de origine, responsabil (echipă), termen, prioritate (mare, medie, mică), stare (Deschis, În lucru, Încheiat), dovadă (legătură către un indicator sau un rând dintr-un tabel), efect observat (text și indicator, completat la încheiere).', ref: 'la editare', note: 'Agenția mută cardurile între coloane. Clientul vede tabla, fără drept de editare. Câmpul efect observat este ce face legătura dintre recomandare și rezultat.', nou: true } },
      { type: 'table', title: 'Adnotări pe grafice', desc: 'Evenimentele notate de echipă, care apar ca linii verticale pe graficele de evoluție.', csv: false,
        cols: ['Data', 'Eveniment', 'Apare pe', 'Autor'],
        rows: [['2 nov. 2026', 'Start campanie', 'Toate graficele de evoluție', 'Echipa de cont'], ['15 oct. 2026', 'Competitor C intră în set', 'Competiție, Vizibilitate în AI', 'Echipa de cont'], ['28 sept. 2026', 'Relansarea site-ului', 'Căutări și SEO, Trafic', 'Echipa de web']], count: '3 adnotări',
        dev: { src: SRC.db + ', tabelă nouă de adnotări', calc: 'Câmpuri: dată, etichetă scurtă (maximum 30 de caractere), module pe care apare, autor.', ref: 'la editare', nou: true } }
    ]
  });

  /* ================= REPORTS ================= */
  SCREENS.push({
    id: 'reports', group: 'Decizii', nav: 'Rapoarte', title: 'Rapoarte',
    lead: 'Raportul perioadei alese: indicatorii și analizele publicate, gata de tipărit, de salvat ca PDF sau de exportat.',
    actions: [['Tipărește sau salvează ca PDF'], ['Exportă indicatorii (CSV)']],
    dev: { src: 'Ecran existent, /brands/{id}/reports', note: 'Se păstrează: antetul raportului, Indicatori, Analize publicate, tipărirea și exportul CSV. Se adaugă: alegerea secțiunilor, trimiterea programată și istoricul rapoartelor.' },
    blocks: [
      { type: 'kv', title: 'Raportul curent', items: [['Brand', 'Brand Demo · Client Demo'], ['Perioadă', '2 nov. - 29 nov. 2026'], ['Comparată cu', '5 oct. - 1 nov. 2026'], ['Generat la', '30 nov. 2026, 16:21']],
        dev: { src: 'Filtrele paginii și ' + SRC.db, calc: 'Antetul existent.', ref: 'la generare' } },
      { type: 'switches', span: 6, title: 'Secțiunile raportului', desc: 'Alege ce intră în raport. Ordinea este cea din meniu.',
        items: [['Sinteză și ce s-a schimbat', 'Indicatorii principali și cele trei semnale', true], ['Vizibilitate în AI', 'Rate, platforme, întrebări pierdute', true], ['Căutări și SEO', 'Clickuri, poziții, cota de căutare', true], ['Social media și listening', 'Conținut, mențiuni, sentiment', true], ['Paid media', 'Cost, rezultate, ritm de cheltuire', false], ['Analize și acțiuni', 'Interpretarea echipei și tabla de acțiuni', true]],
        dev: { src: SRC.db + ', preferințe de raport pe brand', calc: 'Listă de secțiuni cu stare inclus sau exclus, salvată pe brand și pe utilizator.', ref: 'la editare', note: 'Vederea de tipărire folosește aceleași componente ca ecranele, cu regulile de tipărire din foaia de stil.', nou: true } },
      { type: 'switches', span: 6, title: 'Trimitere programată', desc: 'Raportul poate pleca singur pe e-mail, la începutul fiecărei luni.',
        items: [['Trimite lunar', 'În prima zi lucrătoare, pentru luna încheiată', true], ['Include PDF', 'Raportul complet, atașat', true], ['Include CSV', 'Indicatorii, pentru analiză proprie', false], ['Trimite doar după publicarea analizei', 'Așteaptă interpretarea echipei', true]],
        foot2: 'Destinatari: 3 persoane de la client, 2 din echipa de cont.',
        dev: { src: SRC.db + ', tabelă nouă de programări', calc: 'Câmpuri: frecvență (lunar), zi, destinatari, formate, condiție de publicare. Un job programat generează PDF-ul din vederea de tipărire și trimite e-mailul.', ref: 'lunar', note: 'Condiția Trimite doar după publicarea analizei previne trimiterea unui raport fără interpretare.', nou: true } },
      { type: 'table', title: 'Indicatori', desc: 'Aceleași valori ca în modulele aplicației, pentru perioada aleasă. O valoare lipsă este explicată, nu înlocuită cu zero.',
        cols: ['Modul', 'Indicator', '#Valoare', '#Variație', 'Acoperire'],
        rows: [
          ['Vizibilitate în AI', 'Rata de mențiune', '18,8 %', { t: 'delta', v: '+4,4 p.p.', d: 'good' }, { t: 'pill', v: 'Parțial 99 %', k: 'warn' }],
          ['Vizibilitate în AI', 'Cota de voce', '45,7 %', { t: 'delta', v: '−0,5 p.p.', d: 'bad' }, { t: 'pill', v: 'Complet', k: 'ok' }],
          ['Căutări și SEO', 'Clickuri', '1.647', { t: 'delta', v: '+24,3 %', d: 'good' }, { t: 'pill', v: 'Parțial 71 %', k: 'warn' }],
          ['Trafic și conversii', 'Sesiuni', '3.312', { t: 'delta', v: '−35,5 %', d: 'bad' }, { t: 'pill', v: 'Parțial 79 %', k: 'warn' }],
          ['Social media', 'Reach', 'Fără date', { t: 'delta', v: 'n/a', d: 'flat' }, { t: 'pill', v: 'Indisponibil', k: 'off' }]
        ], count: '5 din 42 de indicatori',
        dev: { src: SRC.db + ', registrul de metrici', calc: 'Tabelul existent.', ref: 'la generare' } },
      { type: 'table', title: 'Istoricul rapoartelor', desc: 'Rapoartele generate și trimise, ca să poți reveni la orice lună.',
        cols: ['Perioadă', 'Generat la', 'Trimis către', 'Analiză inclusă', 'Fișiere'], csv: false,
        rows: [['Octombrie 2026', '2 nov. 2026', '5 destinatari', { t: 'pill', v: 'Da', k: 'ok' }, 'PDF, CSV'], ['Septembrie 2026', '1 oct. 2026', '5 destinatari', { t: 'pill', v: 'Da', k: 'ok' }, 'PDF'], ['Raport inițial', '30 sept. 2026', '4 destinatari', { t: 'pill', v: 'Da', k: 'ok' }, 'PDF']], count: '3 rapoarte',
        dev: { src: SRC.db + ', tabelă nouă de rapoarte generate', calc: 'La fiecare generare programată sau manuală se salvează: perioada, data, destinatarii, fișierele (stocate) și versiunea analizei incluse.', ref: 'la generare', note: 'Raportul salvat nu se recalculează: arată datele așa cum erau la momentul generării.', nou: true } }
    ]
  });

  /* ================= ASSISTANT ================= */
  SCREENS.push({
    id: 'assistant', group: 'Decizii', nav: 'AdSy AI', title: 'AdSy AI',
    lead: 'Întrebări despre datele brandului, cu răspunsuri verificate față de dovezi. Un răspuns este o ipoteză pentru echipă, nu o analiză validată.',
    dev: { src: 'Ecran existent, /brands/{id}/assistant', note: 'Se păstrează: chatul, Documente aprobate, Controale AdSy AI și politica brandului. Se adaugă: întrebările sugerate și afișarea dovezilor sub fiecare răspuns. Când politica brandului oprește chatul, rămâne mesajul existent.' },
    blocks: [
      { type: 'chat', span: 8, title: 'Întreabă AdSy AI', desc: 'Întrebări despre Brand Demo, pe perioada aleasă.',
        msgs: [
          { r: 'q', t: 'De ce au scăzut interacțiunile din social media luna aceasta?' },
          { r: 'a', t: 'Numărul de postări a crescut de la 5 la 15, dar interacțiunile pe postare au scăzut. Postările video au fost de două ori mai rare, iar video este formatul cu cele mai multe reacții pe postare. Este o ipoteză: merită verificată de echipă înainte de a schimba calendarul.', ev: 'Social media, Interacțiuni pe postare după format, 2 nov. - 29 nov. 2026; Social media, Postări, aceeași perioadă.' },
          { r: 'q', t: 'La ce întrebări apar competitorii în AI și noi nu?' },
          { r: 'a', t: 'Sunt 38 de întrebări în ultima colectare. Cele mai căutate sunt despre comparații între produse, unde Competitor A este recomandat și brandul nu este menționat.', ev: 'Vizibilitate în AI, Întrebări pierdute, colectarea din 23 nov. 2026.' }
        ],
        dev: { src: 'Motorul AdSy AI existent + registrul de metrici', calc: 'Fiecare răspuns întoarce și lista de dovezi: modul, bloc, perioadă. Sub răspuns, dovezile sunt linkuri către blocurile respective.', ref: 'la cerere', note: 'Nou: afișarea dovezilor ca linkuri și butonul Trimite echipei spre validare, care creează o ciornă de analiză.' } },
      { type: 'cards', span: 4, title: 'Întrebări sugerate', desc: 'Puncte de pornire, alese după ce s-a schimbat în perioadă.',
        items: [
          { title: 'Ce s-a schimbat cel mai mult față de luna trecută?', action: 'Întreabă' },
          { title: 'Care surse citate de AI vorbesc greșit despre brand?', action: 'Întreabă' },
          { title: 'Ce pagini ale site-ului au cele mai multe semne de frustrare?', action: 'Întreabă' }
        ],
        dev: { src: 'Calcul intern peste indicatorii perioadei', calc: 'Trei întrebări predefinite, alese din 10 șabloane după indicatorii cu cele mai mari variații.', ref: 'la încărcare', nou: true } },
      { type: 'table', span: 7, title: 'Documente aprobate', desc: 'Documentele brandului din care AdSy AI poate cita, aprobate de echipă împreună cu brandul.', csv: false,
        cols: ['Document', 'Tip', 'Aprobat la', 'Aprobat de'],
        rows: [['Ghid de brand 2026', 'PDF', '12 sept. 2026', 'Client și agenție'], ['Descrieri oficiale de produs', 'Document', '12 sept. 2026', 'Client și agenție'], ['Întrebări frecvente aprobate', 'Document', '3 oct. 2026', 'Client și agenție']], count: '3 documente',
        dev: { src: SRC.db + ', documentele aprobate', calc: 'Secțiunea existentă. Starea goală actuală rămâne când nu există documente.', ref: 'la editare' } },
      { type: 'switches', span: 5, title: 'Controale AdSy AI', desc: 'Politica brandului hotărăște ce este permis; preferința ta poate doar să restrângă.',
        items: [['Chat', 'Permis de politica brandului', true], ['Afișarea explicațiilor AI în dashboarduri', 'Permisă de politica brandului', true], ['Generare de ciorne de analiză', 'Oprită de politica brandului', false]],
        foot2: 'Politica o stabilește administratorul agenției.',
        dev: { src: SRC.db + ', politica brandului și preferințele utilizatorului', calc: 'Secțiunea existentă, neschimbată ca logică.', ref: 'la editare' } }
    ]
  });

  /* ================= SOURCES ================= */
  SCREENS.push({
    id: 'sources', group: 'Administrare', nav: 'Starea datelor', isNew: true, title: 'Starea datelor',
    lead: 'Cât de proaspete și cât de complete sunt datele, pe fiecare canal. Aici vezi dacă te poți baza pe un indicator.',
    noPeriod: true, filters: [['Stare', 'Toate canalele']],
    dev: { src: 'Ecran nou, propus la /brands/{id}/sources', note: 'Utilizatorii platformei nu văd numele surselor din care se colectează datele: ecranul vorbește despre canale. Corespondența dintre canal și sursă este în nota tabelului și în spec/02-surse-de-date.md. Adună într-un singur loc informația care azi apare împrăștiată: mesajul din bara de sus, etichetele Complet, Parțial și Indisponibil, Date până la și Importat la. Linkul din bara de sus duce aici.', nou: true },
    blocks: [
      { type: 'kpis', items: [
        K('Canale la zi', 'din cele urmărite', '6 din 8', null, null, 'Complet', 'Analyzator', 'Canale pentru care datele au sosit în fereastra lor normală.', { src: SRC.db + ', jurnalul de importuri', calc: 'O sursă este la zi dacă ultimul import reușit este mai recent decât frecvența ei plus o toleranță.', ref: 'după fiecare import', nou: true }),
        K('Acoperire medie', 'pe perioada curentă', '84 %', '+3 p.p.', 'good', 'Complet', 'Analyzator', 'Cât din ultimele 28 de zile este acoperit, în medie, pe canalele urmărite.', { src: SRC.db, calc: 'Media acoperirii pe sursă: zile cu date / zile din interval.', ref: 'după fiecare import', nou: true }),
        K('Indicatori cu definiție provizorie', 'în registrul de metrici', '5', null, null, 'Complet', 'Analyzator', 'Indicatori a căror definiție trebuie confirmată pe date reale.', { src: SRC.db + ', registrul de metrici', calc: 'COUNT indicatori cu stare Provizoriu sau Nedefinit.', ref: 'la editare', nou: true }),
        K('Ultima actualizare', 'pe orice canal', '29 nov. 2026, 16:17', null, null, 'Complet', 'Analyzator', 'Când a intrat ultima dată ceva nou în aplicație.', { src: SRC.db, calc: 'MAX(momentul importului) pe toate sursele.', ref: 'după fiecare import', nou: true })
      ] },
      { type: 'table', title: 'Canalele brandului', desc: 'Fiecare canal de date, ce ecrane alimentează și în ce stare este.',
        cols: ['Canal de date', 'Ce alimentează', 'Stare', 'Date până la', 'Acoperire', 'Frecvență', 'Ultima actualizare'], csv: false,
        rows: [
          [{ t: 'main', v: 'Răspunsuri AI' }, 'Vizibilitate în AI, Competiție, Imagine de ansamblu', { t: 'pill', v: 'La zi', k: 'ok' }, '23 nov. 2026', { t: 'bar', v: '99 %', w: 99 }, 'Săptămânal', '24 nov. 2026, 06:10'],
          [{ t: 'main', v: 'Poziții în căutări' }, 'Căutări și SEO, Competiție', { t: 'pill', v: 'La zi', k: 'ok' }, '23 nov. 2026', { t: 'bar', v: '100 %', w: 100 }, 'Zilnic', '24 nov. 2026, 06:12'],
          [{ t: 'main', v: 'Căutări Google' }, 'Căutări și SEO, Indexare și crawling', { t: 'pill', v: 'Întârziată', k: 'warn' }, '21 nov. 2026', { t: 'bar', v: '71 %', w: 71 }, 'Zilnic', '24 nov. 2026, 16:20'],
          [{ t: 'main', v: 'Trafic pe site' }, 'Trafic și conversii', { t: 'pill', v: 'Întârziată', k: 'warn' }, '23 nov. 2026', { t: 'bar', v: '79 %', w: 79 }, 'Zilnic', '24 nov. 2026, 16:24'],
          [{ t: 'main', v: 'Comportament pe site' }, 'Experiența pe site', { t: 'pill', v: 'La zi', k: 'ok' }, '29 nov. 2026', { t: 'bar', v: '86 %', w: 86 }, 'Zilnic', '29 nov. 2026, 23:50'],
          [{ t: 'main', v: 'Social media' }, 'Social media', { t: 'pill', v: 'La zi', k: 'ok' }, '20 nov. 2026', { t: 'bar', v: '100 %', w: 100 }, 'Zilnic', '24 nov. 2026, 14:39'],
          [{ t: 'main', v: 'Mențiuni' }, 'Social listening, Competiție', { t: 'pill', v: 'Nu răspunde', k: 'bad' }, '23 nov. 2026', { t: 'bar', v: '82 %', w: 82 }, 'Zilnic', '23 nov. 2026, 14:41'],
          [{ t: 'main', v: 'Publicitate' }, 'Paid media', { t: 'pill', v: 'La zi', k: 'ok' }, '21 nov. 2026', { t: 'bar', v: '100 %', w: 100 }, 'La încărcare', '29 nov. 2026, 16:17']
        ], count: '8 canale urmărite',
        dev: { src: SRC.db + ', jurnalul de importuri', calc: 'Corespondența canal și sursă: Răspunsuri AI și Poziții în căutări = SEOmonitor; Căutări Google = Search Console; Trafic pe site = GA4; Comportament pe site = Microsoft Clarity; Social media = Planable; Mențiuni = Planable Listening; Publicitate = exporturile platformelor de ads. Pe fiecare canal: starea ultimului import, ultima zi cu date, acoperirea pe ultimele 28 de zile, frecvența configurată, momentul ultimului import reușit. Stări: La zi, Întârziată (în fereastra de toleranță a sursei), Nu răspunde (două eșecuri la rând), Neconectată.', ref: 'după fiecare import', note: 'Rolul de client vede doar numele canalului, niciodată numele sursei. Rolul de agenție vede în plus numele sursei, mesajul de eroare și butonul Reîncearcă importul.', nou: true } },
      { type: 'checks', span: 6, title: 'Ce lipsește acum', desc: 'Problemele deschise, în cuvinte simple.',
        items: [
          { title: 'Colectarea mențiunilor nu a răspuns', text: 'Mențiunile de după 23 noiembrie nu sunt încă în aplicație. Reîncercăm automat la fiecare oră.', state: 'În curs', k: 'warn' },
          { title: 'Căutările Google au date până la 21 noiembrie', text: 'Este întârzierea obișnuită a acestui canal, de două până la trei zile, plus o actualizare ratată.', state: 'De urmărit', k: 'warn' },
          { title: 'Patru platforme AI nu sunt colectate', text: 'ChatGPT, Perplexity, Copilot și AI Mode nu sunt încă activate pentru acest brand.', state: 'De configurat', k: 'off' },
          { title: 'Google Ads și TikTok Ads nu sunt încă adăugate', text: 'Paid media arată doar Meta Ads.', state: 'De configurat', k: 'off' }
        ],
        dev: { src: SRC.db + ', jurnalul de importuri și configurarea brandului', calc: 'Listă generată din reguli: sursă cu eșec, sursă întârziată peste toleranță, modul fără sursă conectată.', ref: 'după fiecare import', nou: true } },
      { type: 'table', span: 6, title: 'Registrul de indicatori', desc: 'Definiția fiecărui indicator, pe înțelesul tuturor.', csv: false,
        cols: ['Indicator', 'Ce înseamnă', 'Canal', 'Starea definiției'],
        rows: [
          ['Rata de mențiune în AI', 'Răspunsuri valide în care apare brandul, din toate răspunsurile valide', 'Răspunsuri AI', { t: 'pill', v: 'Confirmată', k: 'ok' }],
          ['Cota de căutare', 'Căutări după brand, din căutările după toate brandurile din set', 'Căutări', { t: 'pill', v: 'Nouă', k: 'warn' }],
          ['Vizibilitate în căutări', 'Scorul de vizibilitate pe cuvintele urmărite', 'Căutări', { t: 'pill', v: 'Provizorie', k: 'warn' }],
          ['Rata de implicare', 'Sesiuni cu implicare, din toate sesiunile', 'Trafic pe site', { t: 'pill', v: 'Nedefinită', k: 'bad' }],
          ['Sesiuni cu clickuri repetate', 'Sesiuni cu cel puțin un click repetat, din toate sesiunile', 'Comportament pe site', { t: 'pill', v: 'Provizorie', k: 'warn' }]
        ], count: '5 din 42 de indicatori',
        dev: { src: SRC.db + ', registrul de metrici existent', calc: 'Afișare în citire a registrului: nume, definiție în limbaj simplu, sursă, starea definiției (Confirmată, Provizorie, Nedefinită, Nouă).', ref: 'la editare', note: 'Textul definiției este același cu cel din butonul cu semnul întrebării de pe fiecare card, ca să existe o singură sursă de adevăr.', nou: true } }
    ]
  });

  root.SCREENS = SCREENS;
})(typeof window !== 'undefined' ? window : globalThis);
