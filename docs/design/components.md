# Componente

> **Aspectul s-a schimbat în decembrie 2026 (deciziile AJ și AK).** Paleta, fonturile, bara laterală și forma butoanelor sunt cele din `docs/design/reference/pachet-2026-12/dashboard/design/design.md`, cu tokenurile din `docs/design/tokens.css`. Unde textul de mai jos pomenește sticla, Sora sau tema închisă implicită, are întâietate ghidul nou; structura, stările și comportamentul descrise aici rămân valabile.

Referința pentru `apps/web/src/components`. Sursa vizuală: `docs/design/reference/` (formatul `.dc.html` nu se portează; contează aspectul, textele și stările). Tokens: `docs/design/tokens.css`.

## Reguli comune

- **Sticla** (`--glass*`, `backdrop-filter`) doar pe sidebar, topbar, drawere, modale și popovere (inclusiv tooltip și toast). Orice suprafață cu cifre e solidă (`--surface`).
- **Null, zero și eroare** sunt trei stări distincte, vizibil diferite: zero e o cifră; lipsa datelor e un gol marcat (hașură în grafic, „Fără date" în tooltip); sursa neconectată nu se desenează: secțiunea sau cardul dispare, iar pagina spune „Pentru perioada selectată nu avem date pentru …”, cu motivul în tooltip (decizia AG); eroarea are mesaj și „Reîncearcă".
- Sensul nu se comunică doar prin culoare (iconiță și text lângă culoare). Hoverul are echivalent la focus și click. Fiecare grafic are tabel alternativ.
- Componentele primesc `MetricResponse` gata calculat și nu conțin formule. Formatarea (`lib/format.ts`) nu calculează: transformă valori existente în text. Textele sunt în română, sentence case. Numere în `ro-RO`; puncte procentuale (p.p.) distincte de procente.
- Starea fiecărei componente de date: `loading`, `ready`, `partial`, `stale`, `unavailable`, `error` (spec cap. 22), mapată din statusurile `MetricResponse` (tabelul de mai jos).

## Contractul de metrici în UI

Tipurile din `apps/web/src/contracts/metric.ts` oglindesc `public.metric_definitions` și `metrics.compute` / `metrics.build_response` (migrația `20261007140000_metric_registry.sql`). Dacă SQL-ul se schimbă, se schimbă întâi contractul și testele (`data/supabase/mapMetrics.test.ts`), apoi UI-ul. Mapperul aruncă `MetricContractError` la orice abatere (status sau unitate necunoscută, `coverage` în afara 0-1, câmp lipsă).

- `relative_change` e în **procente** (12,7 = +12,7%); `coverage` e **fracție 0-1**; `absolute_change` la `percent` înseamnă puncte procentuale.
- Unități: `count`, `percent`, `seconds`, `position`, `score` (se extind împreună cu registrul).
- Direcție: `higher_is_better`, `lower_is_better`, `neutral` (fără culoare pozitiv/negativ, fără „cea mai bună valoare").
- Serverul nu trimite text. Motivul stării vine din `lib/warnings.ts`, din status, acoperire și codurile din `warnings`; un cod necunoscut nu inventează o cauză.
- `build_response` nu pune `source`, versiunea și `warnings` pe metrică; mapperul le alipește din registru și din `meta`.
- Comparația: `Luna curentă` e MTD (aceeași porțiune din luna anterioară), restul intervalelor compară cu perioada anterioară de aceeași lungime, exact ca `metrics.comparison_period`. „Anul trecut" trimite serverului tipul de perioadă `yoy` (același interval, cu un an înainte; H-1); unde sursa nu are date atât de vechi, comparația lipsește, cu motivul afișat.

## Maparea statusurilor `MetricResponse` → afișare

Absența valorii se decide după `value`, nu după status: `partial` poate avea `value: null` (zero neconfirmat).

| `status` | Valoare | Badge | Notă afișată |
|---|---|---|---|
| `ok` | da | Complet | Sursă și „Date până la" |
| `partial` | da, sau null la `zero_not_confirmed` („Valoare neconfirmată") | Parțial `<coverage>%` | Acoperirea; rândurile excluse, dacă există |
| `stale` | da (ultima cunoscută) | Învechit | „Ultimele date sunt din <data>" |
| `insufficient_sample` | da, marcată | Parțial | Eșantion sub pragul minim din definiție |
| `base_zero` | da, fără variație relativă | Complet | „Variația relativă nu e definită: baza de comparație e 0." |
| `cannot_compute` | nu | Indisponibil | „Numitorul este zero" |
| `unavailable` | nu | Indisponibil | După cod: interogare eșuată, observații duplicate, raport pe interval lipsă, nicio observație, nicio zi confirmată |
| `not_connected` | nu | Indisponibil | „Sursa <nume> nu este conectată..." |
| eroare de încărcare | nu | – | Mesaj + „Reîncearcă" (nu e un status de metrică) |

Note secundare (din `warnings`): „Perioadă incompletă", „Comparația nu e disponibilă pentru perioada de referință", „Perioada de comparație are date parțiale", „Definiție provizorie: <nota>" pentru `lifecycle = draft`.

## Componente

### AppShell
Sidebar colapsabil (extins cu etichete, colapsat doar iconițe cu tooltip), topbar cu selector de brand, FilterBar, comutator de temă, linia „Date până la · Ultimul refresh". Variante: rol client (fără Administrare), rol agenție. Stări: sidebar extins/colapsat; meniuri deschise (brand, utilizator, perioadă) cu popover de sticlă; fără brand accesibil (EmptyState).

Sub 1024 px (telefon, tabletă; verificat la 390 px, E-7): sidebarul devine sertar, deschis din butonul de meniu din topbar și închis la navigare, la Esc sau la click pe fundal; restrângerea se aplică doar pe desktop. Linia „Date până la · Ultimul refresh" coboară pe al doilea rând al topbarului. Popoverele (meniuri, tooltipuri) rămân în ecran, tabelele late se derulează orizontal cu umbră la marginea cu conținut, iar în ComparisonTable prima coloană rămâne pe loc.

Sub 640 px, tabelele devin carduri, câte unul pe rând: titlul e prima coloană (sau cea marcată `cardTitle`), iar celelalte coloane apar ca „etichetă: valoare". În tabelul sortabil, sortarea se alege dintr-o listă (coloană și direcție), iar „Carduri / Tabel" păstrează tabelul pentru comparații. Postările din Social au deja propriile carduri, așa că tabelul lor rămâne tabel. Matricele (ComparisonTable, subiecte × competitori) au un card pe metrică sau pe subiect, cu brandul și competitorii unul sub altul. „Fără date", N/A cu motivul, acoperirea și cea mai bună valoare rămân la fel.

### KpiCard
Eticheta în română cu eticheta tehnică lângă ea („Sesiuni” și „Sessions”, din `metric_definitions_current.tech_label`), `?` cu tooltip (explicația pe scurt din `help_ro`, apoi regula de calcul), valoare mare, variație cu săgeată și culoare după `higherIsBetter`, etichetă de comparație, sparkline cu zilele fără date ca întrerupere, rând de proveniență („Date până la", CoverageBadge). Cardul nu afișează sursa (decizia AL-3). Se deschide EvidenceDrawer la click/Enter. Stări: `ready`, `loading` (schelet), `partial` (notă galbenă), `stale` (notă gri), `unavailable` (fără date în interval), `not_connected` (cardul nu se desenează; pagina îl numește, decizia AG), `error`, plus `base_zero` și `insufficient_sample`.

Sub 640 px (telefon, E-7), cardul e compact, pe două rânduri: eticheta, `?` și CoverageBadge sus; valoarea, variația și un sparkline mic jos. Canalul, „Date până la" și perioada de comparație se văd în EvidenceDrawer, care se deschide la atingere. Notele (`partial`, `stale`) și eroarea rămân în card; fără sursă, cardul nu apare (decizia AG). StatCard (Paid, Social) urmează aceeași așezare.

### ModuleFreshness
Fâșia „Starea datelor" de deasupra fiecărui modul de brand care depinde de surse (Etapa 2, G-7): pe fiecare sursă, „date până la" și starea (La zi, Întârziat, Fără date); „Sincronizat la" doar unde utilizatorul vede rulările (agenția); „Următoarea actualizare estimată" din programul colectării (`lib/schedule.ts`). O sursă absentă din răspuns apare „Fără date", nu dispare. Stări: încărcare (schelet), fără surse (nimic), fără nicio sursă cu date (fără estimare).

În Overview, KpiCard și StatCard primesc `category` (întrebarea la care răspunde cardul), `detail` (link spre modul, cu aceleași filtre) și, la KpiCard, `extra` (un rând deja calculat de server, de ex. ponderea negativă revizuită).

### CoverageBadge
Pilulă de 20 px: Complet (verde), Parțial cu procent în mono (galben), Învechit (gri), Indisponibil (contur). Titlul explică starea.

### TrendChart
Linii pe grilă de 4 niveluri, legendă cu butoane comutabile (`aria-pressed`), prima serie mai groasă, serii dashed pentru bază de comparație, hover cu linie verticală, puncte și tooltip de sticlă cu valorile. Valorile `null` întrerup linia și marchează zona cu hașură („Fără date" în tooltip), nu coboară la zero. Hașura marchează zilele în care nicio serie plină vizibilă nu are date (seria de comparație nu ascunde golul). Seriile colectate periodic (AI, `cadenceDays = 7`) au linia între colectările consecutive și hașură doar când lipsește o colectare; pragul se ia pe fiecare serie, din distanțele dintre propriile valori (plafonat la `cadenceDays`), deci un engine zilnic se rupe la prima zi lipsă, iar unul săptămânal doar la o săptămână lipsă; tooltipul sare din colectare în colectare. O valoare fără vecin în ziua dinainte sau de după are un punct, deci colectările săptămânale și valorile izolate se văd, iar seriile zilnice rămân linii curate. Axa verticală are capete și pași rotunzi (o serie constantă nu mai dă etichete repetate; procentele nu trec de 100%). Formate: `int`, `pct`, `idx`. Tabel alternativ comutabil. Stări: `loading`, `ready`, `partial`, `unavailable`, `error`.

### ComparisonTable
Brand + C1..C3, rânduri pe metrică (opțional grupate pe sursă), cea mai bună valoare pe rând evidențiată (și marcată cu iconiță), celule `N/A` cu motiv („Fără date pentru perioada selectată.”), notă de subsol. Antet cu versiunea setului de competitori și data efectivă. Culorile competitorilor sunt stabile; agenția în teal, clientul în lavandă.

### EvidenceDrawer
Panou lateral: pagină și indicator, definiție, valoare și variație, canal (`channelName`, nu instrumentul de colectare; decizia AL-1), interval, „Date până la", acoperire, „Cum se calculează" (formula din registrul de metrici, citită, nu calculată în UI), „Înregistrări" (ultimele N din total; „Importat la", payload hash cu „Copiază hash"), stare fără înregistrări, stare sursă neconectată cu acțiune. Se închide cu Esc și click pe scrim; focus capturat.

### FilterBar
Perioadă, comparație, filtre de modul, chipuri active cu „x", „Resetează filtrele". Citește și scrie doar în URL (`period`, `compare`, filtre), fără stare proprie. Interval personalizat cu două date în Europe/Bucharest.

Sub 640 px (telefon, E-7): în locul meniurilor, un singur buton cu rezumatul (perioada, intervalul, comparația și numărul filtrelor active, același cu al chipurilor). Butonul deschide un panou de jos cu toate opțiunile. Alegerile din panou sunt o ciornă: „Aplică" scrie în URL o singură dată, închiderea fără „Aplică" nu schimbă nimic, „Resetează" readuce valorile implicite în ciornă. Motivul pentru care „Anul trecut" e indisponibil e scris în panou (pe telefon nu există tooltip). Chipurile rămân sub buton.

### InsightCard
Titlu, autor (avatar și rol), perioadă, rezumat, „Dovezi atașate" (linkuri la EvidenceDrawer), „Limite". Badge de status (Draft, În review, Publicat, Înlocuit) doar pentru agenție; clientul vede doar „Publicat" fără badge.

### SourceStatus
Monogramă, nume, ce aduce, stare (Conectat, Parțial, Învechit, Eroare, Neconectat), „Date până la", „Importat la", acțiuni (Reîncearcă, Reconectează, Conectează) doar pentru agenție, notă de eroare. Starea credențialului pe baza `credential_status` (vezi `screens.md`, „Sursele unui site”).

### EmptyState
Iconiță subțire, titlu, text cu motivul, acțiune opțională. Nu se mai folosește pentru module fără sursă (decizia AG): acestea nu se desenează, iar mesajul paginii le numește. Variantă „fără rezultate pentru filtre" cu „Resetează filtrele".

### PharmacovigilanceButton
Stări: nemarcat („Marchează pentru farmacovigilență", ton `--pv`), marcat („Marcat pentru farmacovigilență <data>", dezactivat, persistent), în curs. Dialogul de confirmare arată exact ce se înregistrează (data și ora, utilizator, link, snapshot text) și ce urmează (notificarea contactelor PV); acțiuni „Anulează" și „Marchează și notifică". Marcajul nu poate fi șters, doar adnotat.

### Primitive
- **Toast**: sticlă, jos-centru, dispare după câteva secunde, `role="status"`.
- **Tooltip**: sticlă, la hover, focus și click; text de definiție; `role="tooltip"`.
- **Dialog**: sticlă, scrim, Esc, focus capturat.
- **Chip**: filtru (activ inversat: fundal `--text`, text `--bg`) și status (Draft, În review, Publicat, Înlocuit).
- **Tabs**: segmentat, activ pe `--surface` cu `--sh-1`.
- **Tabel sortabil cu paginare**: antet lipicios, sortare cu `aria-sort`, „<a>-<b> din <n>", rânduri pe pagină; stare goală.
- **Avatar** cu inițiale (persoane) și monogramă (surse, branduri).
- **Butoane**: primar (`--accent-btn`), secundar (contur), ghost, periculos/PV (`--pv-btn`), cu stare disabled și loading.

## Stări lipsă din design față de contractul de metrici

Design-ul acoperă `normal`, `loading`, `partial`, `stale` și `unavailable` pe KpiCard. Lipsesc și se proiectează în UI-1 pe baza tokens existente:

1. **`error`** pe KpiCard, TrendChart, tabele (mesaj + „Reîncearcă"); designul are doar eroarea de la login.
2. **`insufficient_sample`** (spec cap. 26): marcaj „eșantion mic" și numitorul n.
3. **`base_zero`**: valoare afișată, variație relativă ascunsă cu explicație.
4. **`cannot_compute`**: diferit de `not_connected`; designul le amestecă sub „Sursă neconectată".
5. **`not_connected` vs `unavailable`**: designul folosește un singur text; distingem „Sursă neconectată" de „Fără date pentru interval".
6. **Tabel alternativ pentru grafice** (cap. 22): nu apare în design.
7. **Zero vs lipsă** în tabele și matrice (celula 0 vs celula goală): design-ul nu le diferențiază în matricea topic × competitor.
8. **Pagina de portofoliu** pe 3 branduri (cap. 22): nu e proiectată; rămâne în afara UI-1.
9. **Paid Media, Social, Configurare cu date**: doar EmptyState în design.
10. **„Evoluții prioritare"** (cap. 12, max 3 schimbări semnificative): nu apare în Overview-ul din design; de confirmat cu designul înainte de UI-2.
11. **Evidențiere în dark/light a „celei mai bune valori"** fără culoare: verificat doar pe culoare.
12. **Stări de focus pentru heatmap și rânduri de tabel** interactive: lipsesc.

## Export CSV din tabele (Etapa 3, K-1)

`SortableTable` primește `exportFileName`; când e dat și tabelul are rânduri, sub tabel apare „Exportă CSV”. Fișierul conține toate rândurile (nu doar pagina curentă), în ordinea afișată, cu valorile brute ale coloanelor (`exportValue`, implicit `sortValue`); o coloană fără niciuna nu intră în export. Formatul e în `lib/csv.ts`: separator „;”, zecimale cu virgulă, UTF-8 cu BOM, date ISO; lipsa e celulă goală, nu 0; un text care ar fi citit ca formulă de Excel primește un apostrof. Numele fișierului vine din `useExportName(ce conține)`: conținut, brand, perioadă. Activ pe: Paid Media, Keywords, Landing pages, Canale, AI referrals, Postări, diferențele din Concurență, Acțiuni, Portofoliu.

