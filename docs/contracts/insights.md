# Contract: analize, recomandări, acțiuni și farmacovigilență

Surse: spec cap. 21 și 28, brief cap. 6. Fără UI în acest task. Tranzițiile se fac prin **tabele de tranziție** (fără funcții RPC noi în
`public`, ca garda A10/A11 să rămână neschimbată): un `INSERT` într-un tabel de tranziție declanșează un trigger `SECURITY DEFINER`
care verifică rolul, legalitatea și aplică efectele. Tabelele de tranziție sunt și jurnalul.

## Analize (`insights`)

| Câmp | Note |
|---|---|
| `title`, `period_start`, `period_end`, `period_kind` | `period_kind`: `custom`, `week`, `month`, `year`, `mtd`, `ytd` (intră în `metrics.compute`) |
| `summary` (constatare), `interpretation`, `limits` | obligatorii la trimiterea la review |
| `status` | `draft`, `in_review`, `published`, `superseded`; **nu se setează direct** |
| `author_id` | = utilizatorul curent la inserare; nu se schimbă |
| `version`, `supersedes_id`, `superseded_by_id` | versiunea nouă se creează cu `INSERT` cu `supersedes_id`; versiunea se calculează |

Dovezi: `evidence_links` (`kind = metric` cu `metric_key` și `options`, sau `kind = record` cu `record_table` + `record_id`). Opțiunea permisă: `device`
(`desktop` / `mobile`), obligatorie pentru metricile de poziții (cheile `seomonitor_*`). Recomandări: `recommendations` (problemă, acțiune, beneficiu, metrică de verificare, prioritate 1–3).
Dovezile și recomandările se modifică doar cât analiza e în `draft`.

### Tranziții (`insight_transitions`: `insight_id`, `to_status`, `reason`)

| De la → la | Cine | Condiții |
|---|---|---|
| `draft → in_review` | `agency_admin`, `strategist`, `account` cu acces la brand | titlu, constatare, interpretare, limite și cel puțin o dovadă |
| `in_review → draft` | `strategist`, `agency_admin` | motiv obligatoriu |
| `in_review → published` | `strategist`, `agency_admin` | calculează și îngheață metricile citate (`insight_snapshots`); dacă înlocuiește o versiune, aceasta devine `superseded` |

Orice altă tranziție e respinsă (`23514`). Fără rol/acces: `42501` cu același mesaj pentru „inexistent” și „fără acces”. Trigger-ul completează `tenant_id`,
`brand_id`, `from_status`, `actor_id`, `occurred_at`; valorile din corpul cererii pentru aceste câmpuri nu se iau în seamă.

### Reguli

- **Clientul citește doar `published`** (analiza, dovezile, snapshoturile, recomandările). Draftul nu se vede nici cu ID-ul direct.
- **O analiză publicată nu se mai editează și nu se șterge** (nici de service role: trigger). Se înlocuiește: `INSERT` cu `supersedes_id` creează un draft versiunea n+1,
  cu dovezile și recomandările copiate; la publicare, versiunea veche devine `superseded` și rămâne în istoric (vizibilă doar agenției).
- **Snapshot la publicare** (`insight_snapshots`): rezultatul `metrics.compute` pentru fiecare metrică citată, cu perioada și comparația implicită (perioada anterioară
  de aceeași lungime), conexiunea sursei și acoperirea. Imutabil. O metrică fără sursă conectată rămâne `not_connected`; una conectată, dar fără observații, `unavailable`;
  nu se inventează valori. Sursele de observații: `web_metric_observations`, `web_active_users_observations`, `search_metric_observations`, `clarity_metric_observations`,
  `seomonitor_metric_observations`, `paid_metric_observations`, `mentions_metric_observations`.
- Publicarea eșuează întreagă (fără snapshoturi parțiale) dacă o metrică e necunoscută, nu are încă sursă de observații sau o metrică de poziții nu are `device`.

## Acțiuni (`actions`) și `action_transitions`

Câmpuri: `insight_id`, `recommendation_id?`, `title`, `description`, `responsible_user_id` (membru activ al agenției), `due_date`, `status`, `status_reason`, `implemented_at`, `result_note`.
`status` nu se setează direct. Tranzițiile (`action_transitions`: `action_id`, `to_status`, `reason`, `result_note`, `implemented_at`), pentru `agency_admin`, `strategist`, `account` cu acces la brand:

| De la | Către |
|---|---|
| `proposed` | `agreed`, `cancelled` (motiv obligatoriu) |
| `agreed` | `in_progress`, `cancelled` (motiv) |
| `in_progress` | `done` (completează `implemented_at`, implicit azi în Europe/Bucharest; nu în viitor), `cancelled` (motiv) |
| `done` | `measured` (`result_note` obligatoriu) |
| `measured`, `cancelled` | terminale: acțiunea nu se mai modifică |

Clientul vede acțiunile `agreed`, `in_progress`, `done` și `measured` ale analizelor publicate (nu propunerile interne, nu cele anulate). Editarea rămâne la echipă.

## Farmacovigilență

Analyzator nu stabilește dacă este o reacție adversă, nu răspunde public și nu înlocuiește procedura clientului.

- **Marcare:** `INSERT` în `pv_flags` (`brand_id`, `entity_type` = `mention` | `review` | `ai_answer`, `entity_ref`, `note`). Rolurile `agency_admin`, `strategist`, `account` cu acces la brand.
  Trigger-ul completează `tenant_id`, `flagged_by`, `flagged_at` și **snapshotul textului din entitate**: mențiune (`entity_ref` = `native_id`), răspuns AI (`entity_ref` = UUID-ul din `ai_answers`).
  Textul trimis de utilizator pentru acestea se ignoră. La **review** (încă fără tabel) textul și linkul vin de la utilizator și sunt etichetate `snapshot_source = user_provided`.
- **Marcajul e imutabil** (snapshot, link, autor, dată); nu se șterge. Clientul nu-l vede.
- **Coada:** fiecare marcaj creează un rând în `pv_notifications` cu `status = pending`. Un worker (`npm run send:notifications`, Edge Function `notify`, workflow `notifications-dispatch.yml`)
  trimite **un e-mail către toți contactele active** din `pv_contacts` ale tenantului, prin Resend. Fără `RESEND_API_KEY` / `PV_FROM_EMAIL`, nu se încearcă și nu se modifică nimic.
  Fără contacte active, notificarea rămâne `pending` (`last_error = no_contacts`, un singur eveniment `no_contacts`). Eroare tranzitorie (429, 5xx, rețea): rămâne `pending`; după 5
  încercări sau la o eroare definitivă (4xx): `failed` (vizibil, reluabil manual). Cheia `Idempotency-Key` = `pv-notification-<id>`.
- **Jurnalul:** `pv_flag_events` (append-only): `marked`, `notification_sent`, `notification_failed`, `no_contacts` (sistem), `note`, `transmitted`, `closed` (agency_admin).
  Statusul marcajului: `open → notified` (sistem, după trimitere) · `open | notified → transmitted` · `transmitted → closed`. Vizibil `agency_admin`; autorul își vede marcajul.
- **Contacte:** `pv_contacts` (e-mail, nume, activ), gestionate doar de `agency_admin`; lista e internă.
- E-mailul conține: brand, data (Europe/Bucharest), ID-ul utilizatorului, tipul și referința, linkul, un fragment de maximum 500 de caractere din snapshot și disclaimerul.

## Audit

`audit_events` primește `insights`, `recommendations`, `actions` și `pv_contacts` (actorul din JWT). Marcajele PV **nu** intră în `audit_events` (textul sensibil nu se duplică); jurnalul lor este `pv_flag_events`.

## Planul unei acțiuni și editorul din interfață (Etapa 2, 10 nov. 2026)

Migrația `20261110090000_stage2_evidence_action_plan.sql`, deciziile G-5 și G-6.

| Câmp nou pe `actions` | Note |
|---|---|
| `effort` | text scurt (1–120 de caractere, de ex. „2 zile”); `NULL` când nu e completat. Nu e o metrică și nu se agregă |
| `tracked_metric_key` | indicatorul urmărit după implementare; trebuie să existe în `metric_definitions_current` (altfel `23514`) |

Ambele se scriu la inserare și la actualizare de aceleași roluri ca restul acțiunii (RLS neschimbat).

Din 4 dec. 2026 (decizia BB), `actions` are și `priority` (`null` sau 1–3), iar acțiunile se văd pe „Tabla de acțiuni”, hrănită de `brand_action_board`. Contract: `docs/contracts/action-board-annotations.md`.

`brand_insights` întoarce în plus, fără să schimbe poarta sau rândurile:

- pe analiză: `interpretation`, `version`, `supersedes_id`, `recommendations` (`id`, `problem`, `action`, `expected_benefit`, `priority`);
- pe dovadă: `id`;
- pe acțiune: `stage` (statusul exact din `actions.status`), `effort`, `tracked_metric` (`metric_key` și numele din registru) și `result_note`.

Clientul primește în continuare doar ce permite RLS: analize publicate și acțiuni agreate sau mai departe.

**Editorul** (`apps/web/src/screens/insights`) scrie prin sesiunea utilizatorului, direct în tabele: `insights` (ciornă), `evidence_links`
(metricile citate; metricile de poziții (cheile `seomonitor_*`) primesc `options.device = desktop`), `insight_transitions`, `actions` (responsabilul e utilizatorul
curent) și `action_transitions`. Nu apare nicio funcție nouă în `public`. Mesajele triggerelor (de ex. ce lipsește la trimiterea în
review) ajung la utilizator; erorile de schemă rămân generice. Recomandările și înlocuirea unei analize publicate nu au încă formular.

### Completări la editor (10 nov. 2026, H-4)

- **Recomandări:** `InsightsProvider.addRecommendation` și `deleteRecommendation` scriu în `recommendations` (problemă, recomandare, beneficiu așteptat, prioritate 1–3). Triggerul existent le permite doar cât analiza e ciornă. `brand_insights` le întoarce în ordinea priorității, iar analiza publicată le arată și clientului.
- **Versiune nouă:** `supersede` inserează o analiză cu `supersedes_id`; versiunea, dovezile și recomandările le copiază serverul. O analiză publicată are cel mult o versiune de înlocuire în lucru; la publicarea ei, cea veche devine `superseded`.
- **Responsabil:** `NewAction.owner_id` e opțional. Selectorul apare doar pentru `agency_admin` (numele membrilor vin prin funcția `users`, E10) și listează membrii activi cu rol de agenție din clientul brandului. Serverul verifică oricum (`actions_before_write`).

## Proveniența: analize generate de AdSy AI (Etapa 4, 11 nov. 2026, deciziile O)

`insights.origin` (`human` implicit, `adsy_ai`) și `insights.ai_request_id`. O ciornă `adsy_ai` o scrie funcția `adsy-ai` cu sesiunea utilizatorului, după verificarea cifrelor; regulile sunt în `docs/contracts/adsy-ai.md`. Tranzițiile, snapshotul la publicare și vizibilitatea pentru client sunt cele de mai sus, neschimbate: o ciornă generată nu se publică fără review.

`brand_insights` întoarce `origin` și omite analizele `adsy_ai` când controlul „afișare” e oprit pentru brand sau pentru utilizator.

## Răspunsul clientului și comentariile (11 nov. 2026, deciziile S)

Migrația `20261113120000_client_feedback.sql`. Ambele tabele sunt doar de adăugare (`UPDATE` și `DELETE` refuzate și pentru service role) și acceptă scrieri doar pe analize `published`.

| Tabel | Se trimite | Completează serverul | Cine scrie |
|---|---|---|---|
| `recommendation_responses` | `recommendation_id`, `response` (`accepted` sau `adjustment_requested`), `comment` (obligatoriu la ajustare, cel mult 2.000 de caractere) | `tenant_id`, `brand_id`, `insight_id`, `user_id`, `created_at` | Doar `client_viewer` cu acces la brand |
| `insight_comments` | `insight_id`, `body` (1–2.000 de caractere) | `tenant_id`, `brand_id`, `author_id`, `author_role` (`client` sau `agency`), `created_at` | Oricine are acces la brand |

Erori: `42501` „Recomandare inexistentă sau fără acces” ori „Analiză inexistentă sau fără acces” (același mesaj pentru inexistent, nepublicat și fără acces), `42501` „Doar clientul răspunde la o recomandare”, `23514` „Scrie ce ajustare ceri”. Câmpurile completate de server nu pot fi trimise (fără drept de inserare pe coloană).

Citire: echipa agenției, mereu; clientul, cât analiza e `published`.

`brand_insights` întoarce în plus:

- pe recomandare: `client_response` = ultimul răspuns `{ response, comment, at, by, own }` sau `null` când clientul nu a răspuns (lipsa nu e acceptare);
- pe analiză: `comments` = `[{ id, body, created_at, author_role, author, own }]`, în ordinea scrierii.

`by` și `author` sunt „Utilizator” plus primele opt caractere din ID, nu nume (E10); `own` spune dacă rândul e al utilizatorului curent. Acceptarea nu schimbă statusul analizei și nu creează sau mută acțiuni.

