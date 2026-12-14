# Răspunsuri SE Visible derivate din documentație

Exemplele de răspuns din documentația publică SE Visible (https://seranking.com/api/se-visible/), copiate la
14 dec. 2026. **Nu sunt date reale** și nu aparțin niciunui client: sunt exemplele furnizorului, cu valorile lui.

Colectorul (`connectors/sevisible`) e scris doar din documentație (decizia CF-15); testele verifică aici că fiecare exemplu
documentat trece prin validare și dă rândurile așteptate. Forma reală a răspunsurilor se confirmă la prima rulare pe un cont
real; diferențele se trec în `docs/contracts/sevisible.md`, „De confirmat la prima rulare reală”.

| Fișier | Ruta |
| --- | --- |
| `projects.json` | `GET /projects` |
| `project-details.json` | `GET /projects/{id}` |
| `brands.json` | `GET /projects/{id}/brands` |
| `engines.json` | `GET /projects/{id}/engines` |
| `locations.json` | `GET /projects/{id}/locations` |
| `prompts.json` | `GET /projects/{id}/prompts?group_mode=prompt` |
| `results.json` | `GET /projects/{id}/prompts/{întrebare}/results` |
| `result-detail.json` | `GET /projects/{id}/prompts/{întrebare}/results/{rezultat}` |

În exemplul documentat, poziția unui răspuns e `1.5`, nu un număr întreg: colectorul nu scrie o poziție în acest caz
(păstrează valoarea primită), iar regula se confirmă pe date reale.
