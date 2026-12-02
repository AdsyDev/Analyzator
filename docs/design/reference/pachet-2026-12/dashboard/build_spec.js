// Generates the developer specification from prototype/screens.js
const fs = require('fs'), path = require('path');
require(path.join(__dirname, 'prototype', 'screens.js'));
const S = globalThis.SCREENS;
const ROUTE = id => id === 'portfolio' ? '/portfolio' : '/brands/{brandId}/' + id;
const TYPE = { kpis: 'Carduri de indicatori', line: 'Grafic de evoluție (linii)', stack: 'Grafic cu bare stivuite', hbars: 'Grafic cu bare orizontale', donut: 'Grafic inel', funnel: 'Pâlnie', heat: 'Hartă de intensitate', table: 'Tabel', cards: 'Listă de carduri', signal: 'Carduri de semnal', layers: 'Harta straturilor', checks: 'Listă de verificări', kv: 'Antet cheie-valoare', empty: 'Stare goală', text: 'Text', board: 'Tablă de acțiuni', chat: 'Chat', switches: 'Comutatoare' };
const SPAN = s => !s || s === 12 ? 'toată lățimea (12 din 12 coloane)' : s + ' din 12 coloane';
const cellTxt = c => c == null ? 'Fără date' : typeof c === 'object' ? (c.v != null ? c.v : '[grafic]') : String(c);
let spec = '# Specificație pe ecrane\n\nGenerată din `prototype/screens.js`. Fiecare bloc are aceeași notă pe care o vedeți în machetă cu butonul „Note pentru dezvoltator”.\n\nConvenții:\n- **Existent** înseamnă că blocul există în aplicația actuală și se păstrează, cu textele și aspectul noi.\n- **Nou** înseamnă funcționalitate care nu există azi.\n- Toate cifrele din machetă sunt ilustrative.\n\n';
const texts = [['ecran', 'element', 'cheie', 'text']];
const news = [], bySrc = {};
const q = t => '"' + String(t == null ? '' : t).replace(/"/g, '""') + '"';
function addSrc(src, where) { if (!src) return; src.split(/;| \+ /).map(x => x.trim()).filter(Boolean).forEach(x => { (bySrc[x] = bySrc[x] || []).push(where); }); }
function devLines(d) {
  if (!d) return '';
  let o = '';
  if (d.src) o += '- **Sursă:** ' + d.src + '\n';
  if (d.calc) o += '- **Calcul:** ' + d.calc + '\n';
  if (d.ref) o += '- **Actualizare:** ' + d.ref + '\n';
  if (d.note) o += '- **Notă:** ' + d.note + '\n';
  return o;
}
S.forEach((s, si) => {
  spec += '\n---\n\n## ' + (si + 1) + '. ' + s.nav + (s.isNew ? ' (ecran nou)' : '') + '\n\n';
  spec += '- **Rută:** `' + ROUTE(s.id) + '`\n- **Grup în meniu:** ' + s.group + '\n- **Titlu:** ' + s.title + '\n- **Text introductiv:** ' + s.lead + '\n';
  spec += '- **Filtre:** ' + (s.noPeriod ? '' : 'Perioadă, Comparație') + ((s.filters || []).length ? (s.noPeriod ? '' : ', ') + s.filters.map(f => f[0] + ' (implicit: ' + f[1] + ')').join(', ') : '') + '\n';
  if (s.actions) spec += '- **Acțiuni în antet:** ' + s.actions.map(a => a[0]).join(', ') + '\n';
  if (s.dev) { spec += '- **Față de aplicația actuală:** ' + (s.dev.note || '') + '\n'; }
  texts.push([s.nav, 'titlu', s.id + '.title', s.title], [s.nav, 'text introductiv', s.id + '.lead', s.lead], [s.nav, 'meniu', s.id + '.nav', s.nav]);
  s.blocks.forEach((b, bi) => {
    const n = (si + 1) + '.' + (bi + 1), isNew = b.dev && b.dev.nou;
    if (b.type === 'kpis') {
      spec += '\n### ' + n + ' Carduri de indicatori\n\n- **Așezare:** un rând, ' + b.items.length + ' carduri' + (b.items.length > 6 ? ' pe două rânduri' : '') + '\n\n| Indicator | Etichetă tehnică | Stare | Sursă | Calcul | Actualizare |\n|---|---|---|---|---|---|\n';
      b.items.forEach((k, ki) => {
        const d = k.dev || {};
        spec += '| ' + k.label + ' | ' + (k.tech || '') + ' | ' + (d.nou ? '**Nou**' : 'Existent') + ' | ' + (d.src || '') + ' | ' + (d.calc || '') + (d.note ? ' *' + d.note + '*' : '') + ' | ' + (d.ref || '') + ' |\n';
        texts.push([s.nav, 'card: etichetă', s.id + '.kpi' + (ki + 1) + '.label', k.label], [s.nav, 'card: etichetă tehnică', s.id + '.kpi' + (ki + 1) + '.tech', k.tech || ''], [s.nav, 'card: explicație (?)', s.id + '.kpi' + (ki + 1) + '.help', k.help || '']);
        if (k.empty) texts.push([s.nav, 'card: stare goală', s.id + '.kpi' + (ki + 1) + '.empty', k.empty + ' ' + (k.why || '')]);
        if (d.nou) news.push({ screen: s.nav, what: 'Card: ' + k.label, d });
        addSrc(d.src, s.nav + ' / card ' + k.label);
      });
      spec += '\nFiecare card afișează: eticheta, eticheta tehnică, valoarea, variația față de perioada de comparație, linia de evoluție (unde există istoric), eticheta de acoperire (Complet, Parțial cu procent, Indisponibil), data până la care există date, linkul către detaliu. Numele sursei nu se afișează utilizatorului.\n';
      return;
    }
    spec += '\n### ' + n + ' ' + (b.title || TYPE[b.type]) + (isNew ? ' (nou)' : '') + '\n\n';
    spec += '- **Componentă:** ' + TYPE[b.type] + '\n- **Așezare:** ' + SPAN(b.span) + '\n- **Stare:** ' + (isNew ? '**Nou**' : 'Existent') + '\n';
    if (b.desc) spec += '- **Text sub titlu:** ' + b.desc + '\n';
    if (b.foot2) spec += '- **Notă sub conținut:** ' + b.foot2 + '\n';
    if (b.link) spec += '- **Link în antet:** ' + b.link[1] + ' → `' + ROUTE(b.link[0]) + '`\n';
    if (b.cols && b.type === 'table') spec += '- **Coloane:** ' + b.cols.map(c => c.replace(/^#/, '') + (c[0] === '#' ? ' (numeric, aliniat la dreapta)' : '')).join('; ') + '\n';
    if (b.type === 'table' && b.rows && b.rows[0]) spec += '- **Exemplu de rând:** ' + b.rows[0].map(cellTxt).join(' | ') + '\n';
    if (b.cfg && b.cfg.series) spec += '- **Serii:** ' + b.cfg.series.map(x => x.name).join('; ') + '\n';
    if (b.cfg && b.cfg.items) spec += '- **Elemente:** ' + b.cfg.items.map(x => x.label).join('; ') + '\n';
    if (b.cfg && b.cfg.steps) spec += '- **Pași:** ' + b.cfg.steps.map(x => x.label).join(' → ') + '\n';
    if (b.cfg && b.cfg.rows && b.cfg.cols) spec += '- **Rânduri:** ' + b.cfg.rows.map(x => x.label).join('; ') + '\n- **Coloane:** ' + b.cfg.cols.join('; ') + '\n';
    if (b.type === 'checks' || b.type === 'switches') spec += '- **Elemente:** ' + b.items.map(x => Array.isArray(x) ? x[0] : x.title).join('; ') + '\n';
    if (b.type === 'board') spec += '- **Coloane:** ' + b.cols.map(c => c.title).join('; ') + '\n';
    spec += devLines(b.dev);
    if (b.title) texts.push([s.nav, 'bloc: titlu', s.id + '.b' + (bi + 1) + '.title', b.title]);
    if (b.desc) texts.push([s.nav, 'bloc: text sub titlu', s.id + '.b' + (bi + 1) + '.desc', b.desc]);
    if (b.foot2) texts.push([s.nav, 'bloc: notă', s.id + '.b' + (bi + 1) + '.foot', b.foot2]);
    if (b.type === 'empty') texts.push([s.nav, 'bloc: stare goală', s.id + '.b' + (bi + 1) + '.empty', b.head + ' ' + b.text]);
    if (b.type === 'checks') b.items.forEach((c, ci) => texts.push([s.nav, 'verificare', s.id + '.b' + (bi + 1) + '.item' + (ci + 1), c.title + ': ' + c.text]));
    if (b.type === 'signal') b.items.forEach((c, ci) => texts.push([s.nav, 'semnal (exemplu)', s.id + '.b' + (bi + 1) + '.item' + (ci + 1), c.kicker + ': ' + c.title + '. ' + c.text]));
    if (isNew) news.push({ screen: s.nav, what: b.title || TYPE[b.type], d: b.dev });
    if (b.dev) addSrc(b.dev.src, s.nav + ' / ' + (b.title || TYPE[b.type]));
  });
});
fs.writeFileSync(path.join(__dirname, 'spec', '01-specificatie-ecrane.md'), spec);
fs.writeFileSync(path.join(__dirname, 'spec', '03-texte.csv'), '﻿' + texts.map(r => r.map(q).join(',')).join('\n') + '\n');

// new features
function effort(d) {
  const t = ((d.src || '') + ' ' + (d.note || '')).toLowerCase();
  if (/colector nou|sursă nouă|ad library|awario/.test(t)) return ['C', 'Sursă sau colector nou'];
  if (/tabelă nouă|tabela|trebuie|cere |formular|configurarea brandului|istoricul păstrat|etichet/.test(t)) return ['B', 'Date existente, plus configurare sau tabelă nouă'];
  return ['A', 'Doar date deja colectate'];
}
let nf = '# Funcționalități noi\n\nToate elementele marcate „Nou” în machetă, grupate după efort. Încadrarea este o estimare făcută din afara codului și trebuie confirmată de dezvoltator.\n\n- **A:** se construiește doar din date deja colectate.\n- **B:** datele există, dar este nevoie de o configurare nouă, de o tabelă nouă sau de păstrarea istoricului.\n- **C:** cere o sursă sau un colector nou.\n';
['A', 'B', 'C'].forEach(g => {
  const items = news.filter(x => effort(x.d)[0] === g);
  nf += '\n## Grupa ' + g + ': ' + (items[0] ? effort(items[0].d)[1] : '') + ' (' + items.length + ')\n\n| Ecran | Element | Sursă | De ce contează sau ce trebuie |\n|---|---|---|---|\n';
  items.forEach(x => { nf += '| ' + x.screen + ' | ' + x.what + ' | ' + (x.d.src || '') + ' | ' + (x.d.note || x.d.calc || '') + ' |\n'; });
});
nf += '\n## Ordinea recomandată\n\n1. Grupa A, împreună cu noul aspect și noile texte: se livrează valoare vizibilă fără dependențe.\n2. Ecranul Starea datelor și definițiile lipsă din registrul de metrici (rata de implicare, utilizatori activi pe interval).\n3. Grupa B, în ordinea: clasificarea domeniilor citate, cuvintele de brand pentru cota de căutare, tabla de acțiuni și adnotările, rapoartele programate, alertele.\n4. Grupa C, după confirmarea accesului la fiecare sursă.\n';
fs.writeFileSync(path.join(__dirname, 'spec', '04-functionalitati-noi.md'), nf);

// sources
let src = fs.readFileSync(path.join(__dirname, 'spec', '_surse-intro.md'), 'utf8') + '\n## Unde este folosită fiecare sursă\n\nGenerat din machetă. O sursă apare cu formularea exactă din nota blocului.\n';
Object.keys(bySrc).sort().forEach(k => { src += '\n### ' + k + '\n\n' + Array.from(new Set(bySrc[k])).map(x => '- ' + x).join('\n') + '\n'; });
fs.writeFileSync(path.join(__dirname, 'spec', '02-surse-de-date.md'), src);
console.log('screens', S.length, 'blocks', S.reduce((a, s) => a + s.blocks.length, 0), 'new', news.length, 'texts', texts.length - 1, 'sources', Object.keys(bySrc).length);
