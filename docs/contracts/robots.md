# Contract: accesul roboților AI (robots.txt)

Etapa 6, punctul 1 din planul machetei (decizia BG din `docs/decisions.md`). Conector: `connectors/robots/`; rulare: `.github/workflows/robots-weekly.yml` (marți 05:45 UTC, odată cu inspecția de indexare; activ cu variabila `CONNECTOR_ROBOTS_ENABLED = "true"`) sau `npm run collect:robots [-- --brand <uuid>]`. Migrație: `supabase/migrations/20261205090000_ai_crawler_access.sql`.

Colectorul nu are furnizor, token sau conexiune în `source_connections`. Citește un fișier public de pe site-ul brandului. Are nevoie doar de `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY`.

## Ce se citește

`https://<brands.domain>/robots.txt`, pentru fiecare brand activ cu domeniu. Un brand fără domeniu e sărit, fără rulare.

| Răspuns | Înțeles | Ce se scrie |
|---|---|---|
| 200, text | fișierul site-ului | câte un rând pe robot, cu regulile care i se aplică |
| 404 sau 410 | site-ul nu are robots.txt | câte un rând pe robot, fără reguli (`rule_scope = none`) |
| orice alt răspuns, pagină HTML cu 200, domeniu de neatins, redirecționare care nu poate fi urmată | nu știm ce spune fișierul | **niciun rând**; rularea e `failed`, cu motivul în `sync_runs.errors` |

Un fișier necitit nu devine „Permis” și nici „Blocat” (regula 8). Pagina arată în continuare ultima citire reușită, cu ziua ei.

Protecția cererii (`fetch.ts`): doar `https` pe portul implicit; domeniul trebuie să fie un nume public (fără adrese IP, `localhost`, `.local`, `.internal`); numele se rezolvă înainte de fiecare cerere și o adresă privată oprește citirea; redirecționările se urmează manual, cel mult 5, fiecare verificată la fel; se citesc cel mult 500 KiB (restul se ignoră, ca la crawlere); timp limită 15 secunde. Coduri de eroare: `domain_invalid`, `host_not_public`, `redirect_invalid`, `too_many_redirects`, `http_error` (cu `status`), `not_text`, `unreachable`.

## Lista de roboți

`connectors/robots/crawlers.json`: numele robotului (tokenul din `User-agent`), operatorul și, opțional, la ce folosește. Ordinea din fișier e ordinea de pe pagină. Lista se extinde prin editarea acestui fișier: fără migrație și fără cod în interfață, pentru că numele, operatorul și descrierea se scriu pe fiecare rând. Un robot scos din listă dispare de la următoarea citire; istoricul lui rămâne.

Lista de azi: GPTBot și OAI-SearchBot (OpenAI), Google-Extended (Google), ClaudeBot (Anthropic), PerplexityBot (Perplexity).

## Interpretarea fișierului

`parse.ts`, după RFC 9309:

- un grup începe cu una sau mai multe linii `User-agent` și ține până la următoarea linie `User-agent` venită după o regulă;
- contează doar `User-agent`, `Allow` și `Disallow` (fără majuscule); `Sitemap`, `Crawl-delay`, `Host` și altele se ignoră și nu închid grupul;
- unui robot i se aplică grupurile care îl numesc (potrivire exactă pe token, fără majuscule; mai multe grupuri se adună). Dacă niciunul nu îl numește, i se aplică grupurile `*`. Un nume apropiat nu e același robot: grupul `Google` nu se aplică lui `Google-Extended`.

Colectorul nu hotărăște starea. Scrie doar ce grup se aplică (`rule_scope`: `robot`, `general`, `none`) și regulile lui, cum sunt în fișier.

## Tabelul `ai_crawler_access`

Cheie naturală: `(tenant_id, brand_id, robot, checked_on)`, cu `checked_on` = ziua citirii în Europe/Bucharest. O citire pe zi; a doua rulare din aceeași zi rescrie aceleași rânduri. Zilele mai vechi rămân: acesta e istoricul.

| Coloană | Conținut |
|---|---|
| `robot`, `operator`, `purpose`, `position` | din `crawlers.json` |
| `rule_scope` | `robot`, `general` sau `none` |
| `rules` | `[{"type": "allow" \| "disallow", "path": "…"}]`, cel mult 100, cu calea de cel mult 512 caractere |
| `rules_total` | câte reguli are grupul; peste 100 se păstrează sigur toate `Allow` și interdicțiile pe tot site-ul |
| `robots_url`, `http_status` | adresa citită după redirecționări; 200, 404 sau 410 |
| `sync_run_id`, `collected_at`, `payload_hash`, `schema_version` | proveniența |

Scris doar de worker. RLS: citire pe brandurile la care utilizatorul are acces; inserarea, modificarea și ștergerea din aplicație sunt refuzate.

## Starea (în SQL)

`metrics.robots_rules_effect(rules)` dă efectul unui grup asupra întregului site:

- `allowed`: nicio interdicție. O regulă fără cale nu restrânge nimic; un `Disallow` cu un `Allow` identic nu interzice nimic (la reguli de aceeași lungime câștigă `Allow`);
- `blocked`: există `Disallow: /` (sau `/*`, `*`) și niciun `Allow`;
- `partial`: orice altceva, adică o parte din site e interzisă.

`metrics.ai_crawler_status(rule_scope, rules)`: pentru `rule_scope = robot`, efectul regulilor lui; altfel `unspecified`. Pentru un robot nespecificat, `metrics.ai_crawler_general_effect` spune ce îi permite regula generală (`allowed` când nu există niciun grup sau niciun fișier).

| Stare | Pe pagină | Înțeles |
|---|---|---|
| `allowed` | Permis | fișierul numește robotul și nu îi interzice nimic |
| `partial` | Blocat parțial | fișierul îl numește și îi interzice o parte din site |
| `blocked` | Blocat | fișierul îl numește și îi interzice tot site-ul |
| `unspecified` | Nespecificat | fișierul nu îl numește; pagina spune ce face regula generală |

## `brand_ai_crawler_access(p_brand_id)`

SECURITY INVOKER, cu `has_brand_access` în corp (E8). Nu are perioadă: întoarce ultima citire.

```json
{
  "checked_on": "2026-12-08",
  "domain_set": true,
  "robots_url": "https://exemplu.ro/robots.txt",
  "file_found": true,
  "robots": [
    {
      "robot": "GPTBot", "operator": "OpenAI", "purpose": "pentru antrenare",
      "status": "blocked", "general_effect": null,
      "rules": [{ "type": "disallow", "path": "/" }], "rules_total": 1,
      "previous": { "status": "allowed", "general_effect": null, "changed_on": "2026-12-01" }
    }
  ]
}
```

- fără nicio citire: `{"checked_on": null, "domain_set": true | false}`. Interfața nu desenează blocul și pagina îl numește în mesajul „Pentru perioada selectată nu avem date pentru …”;
- `general_effect` e nenul doar pentru `unspecified`;
- `previous` = starea de dinaintea ultimei schimbări a robotului și ziua citirii în care s-a văzut schimbarea. `null` când starea e aceeași de la prima citire. Se socotește schimbare și trecerea regulii generale de la un efect la altul, pentru un robot nespecificat.

Interfața verifică forma răspunsului și respinge unul incomplet (`apps/web/src/data/supabase/crawlerAccess.ts`); nu calculează nicio stare.

## Limite cunoscute

- Starea descrie ce cere fișierul, nu ce face robotul: un robot poate ignora robots.txt, iar site-ul îl poate bloca și altfel (firewall, reguli de server).
- Fiecare operator își interpretează singur fișierul. Regulile de aici sunt cele din RFC 9309; un fișier scris neobișnuit poate fi citit diferit de un robot anume.
- Citirea se face de pe serverele GitHub. Un site care blochează aceste adrese apare ca fișier necitit (`http_error` sau `unreachable`), nu ca site fără reguli.
- Neconfirmat pe un site real: colectorul e testat cu fișiere scrise pentru teste.
