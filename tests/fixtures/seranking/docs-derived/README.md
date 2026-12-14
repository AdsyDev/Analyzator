# Răspunsuri SE Ranking derivate din documentație

Exemplele de răspuns din documentația publică SE Ranking (Project API, https://seranking.com/api/project/), copiate la
14 dec. 2026. **Nu sunt date reale** și nu aparțin niciunui client: sunt exemplele furnizorului, cu valorile lui.

Colectorul (`connectors/seranking`) e scris doar din documentație (decizia CF-15); testele verifică aici că fiecare exemplu
documentat trece prin validare și dă rândurile așteptate. Forma reală a răspunsurilor se confirmă la prima rulare pe un cont
real.

| Fișier | Ruta |
| --- | --- |
| `sites.json` | `GET /sites` |
| `site-search-engines.json` | `GET /sites/search-engines?site_id=` |
| `system-search-engines.json` | `GET /system/search-engines` |
| `keywords.json` | `GET /keywords?site_id=` |
| `positions.json` | `GET /sites/positions?site_id=&site_engine_id=&date_from=&date_to=&with_landing_pages=1` |
| `history-visibility-percent.json` | `GET /sites/positions/history?type=visibility_percent` |
| `check-dates.json` | `GET /sites/check-dates` |

Numele motoarelor din exemplul documentat sunt „Google USA”, „Google Andorra” și „Google United Arab Emirates”. Numele unui
motor de mobil nu apare în documentație: regula „Mobile” în nume e o presupunere de confirmat.
