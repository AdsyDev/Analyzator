# SE Ranking și SE Visible (poziții în Google și răspunsuri AI)

Din 14 dec. 2026 înlocuiesc SEOmonitor (decizia CF). Istoricul adunat din SEOmonitor rămâne în pagini; sursele noi adaugă doar zile de după el.

**Ce aduce, pentru fiecare brand:**
- **SE Ranking:** pozițiile zilnice în Google ale cuvintelor urmărite (desktop și mobil), pagina de destinație, volumul de căutare, vizibilitatea și poziția medie a proiectului.
- **SE Visible:** răspunsurile asistenților AI la întrebările urmărite (ChatGPT, Gemini, Perplexity, Google AI Overview): textul, dacă brandul e menționat, sentimentul, paginile citate și competitorii menționați.

Ultimele 35 de zile de poziții și ultimele 14 zile de răspunsuri AI se recitesc la fiecare rulare.

**Timp:** ~5 minute per client, plus ~2 minute per brand. **Totul din aplicație**, cu buton de test.

**Ai nevoie de:**
- un cont SE Ranking cu acces la API (cheia e în cont, la **API → Dashboard**);
- pentru poziții: un **proiect SE Ranking** pentru site, cu motorul **Google** (România) pe desktop și, dacă vrei, pe mobil, și cu cuvintele urmărite;
- pentru răspunsurile AI: un **proiect SE Visible** pentru brand, cu întrebările urmărite, cu platformele dorite și cu competitorii adăugați ca branduri urmărite;
- rolul `agency_admin` pe client în Analyzator.

> Colectorii au fost scriși din documentația publică SE Ranking, fără o rulare pe un cont real. După prima rulare, verifică listele „De confirmat la prima rulare reală” din `docs/contracts/seranking.md` și `docs/contracts/sevisible.md`.

## 1. Ia cheia API din SE Ranking (o dată per client)

1. Intră în contul SE Ranking → **API → Dashboard**.
2. Copiază cheia din tabelul **API Keys**. Aceeași cheie merge pentru SE Ranking și pentru SE Visible.
3. Cheia e o parolă: nu o trimite pe email sau chat. Se lipește doar în aplicație, la pasul următor.

## 2. Salvează cheia în Analyzator

1. Pagina site-ului (Administrare → Clienți și site-uri → **Editează și surse**) al oricărui site al clientului → cardul **SE Ranking** → **Conectează** → pasul 1, „Cheia API SE Ranking a clientului”.
2. Completează **numele contului** (doar o etichetă) și **cheia**, apoi **Salvează**. Cheia intră în seiful serverului și nu se mai poate citi din aplicație.
3. Apasă **Testează conexiunea**:

| Rezultat | Ce înseamnă | Ce faci |
|---|---|---|
| Verde, „Conexiune funcțională” | SE Ranking a acceptat cheia. | Treci la pasul 3. |
| Roșu, „Token refuzat de furnizor” | Cheie greșită sau ștearsă. | Copiaz-o din nou din API → Dashboard și salveaz-o („Înlocuiește cheia”). |
| Galben | SE Ranking n-a răspuns normal (limită sau eroare). | Încearcă mai târziu. |

Testul e limitat la 20 pe zi pentru fiecare cont. Cheia apare apoi singură și în cardul **SE Visible**: nu o salvezi a doua oară.

## 3. Leagă fiecare brand de proiectele lui

**Poziții (cardul SE Ranking, pasul 2):** alegi proiectul din listă. Aplicația cere lista cu cheia clientului și îl propune pe cel cu domeniul site-ului. Manual, dacă e nevoie: **ID-ul proiectului** (doar cifre; e în adresa proiectului din SE Ranking).

**Răspunsuri AI (cardul SE Visible, pasul 2):** la fel, alegi proiectul SE Visible al brandului. Manual: **ID-ul proiectului** (un UUID, de forma `550e8400-e29b-41d4-a716-446655440000`).

Un brand are un singur proiect de fiecare fel. Cardul conexiunii arată „Neverificat” până la prima colectare, apoi „Acces confirmat”.

Repetă pasul 3 pentru fiecare brand.

**Ca să apară competitorii în paginile AI:** domeniul fiecărui competitor din SE Visible trebuie să fie același cu cel din setul de competitori al brandului (Configurare → Competitori). Un brand urmărit în SE Visible fără domeniu nu poate fi legat și apare ca notă în rulare.

**Ca să apară „de brand” / „generic” la cuvinte:** SE Ranking nu spune ce cuvânt e de brand. Aplicația folosește termenii de brand ai site-ului (Configurare → Termeni de brand).

## 4. Pornește colectarea

- **Manual, ca să vezi date azi:** GitHub → Actions → **seranking-daily**, respectiv **sevisible-daily** → Run workflow. La **sevisible-daily**, opțiunea „include_today” ia și ziua de azi dacă SE Visible încă o procesează: ziua apare parțial și se completează singură la rulările următoare.
- **Automat:** în fiecare zi la 06:30 (poziții) și 07:00 (răspunsuri AI), ora României, după ce variabilele `CONNECTOR_SERANKING_ENABLED` și `CONNECTOR_SEVISIBLE_ENABLED` sunt `true` (vezi [README](README.md), „Înainte de prima sursă”).

Prima rulare aduce până la 90 de zile de poziții și până la 30 de zile de răspunsuri AI, dar niciodată zile pe care istoricul le are deja.

## 5. Verifică

Pagina site-ului → „Istoricul sincronizărilor”: câte o rulare **SE Ranking** și **SE Visible** pe brand. Apoi paginile brandului: „Căutare” (poziții, cuvinte) și „Vizibilitate în AI”.

## Când ceva nu merge

| Ce vezi | Cauza | Ce faci |
|---|---|---|
| „Acces refuzat” pe cardul conexiunii | Cheia a fost refuzată sau contul nu are SE Visible prin API. | Testează cheia la pasul 1; pentru SE Visible, verifică abonamentul contului. |
| Lista de proiecte e goală | Cheia e bună, dar contul nu are proiecte. | Creează proiectul în SE Ranking / SE Visible, apoi „Reîncarcă lista”. |
| „proiectul … nu e în cont” în istoric | ID-ul proiectului e greșit sau proiectul a fost șters. | Șterge conexiunea și alege proiectul din listă. |
| Rulare parțială cu „limita de cereri” | Prea multe răspunsuri AI pentru o rulare. | Nimic: restul vin la rularea următoare. |
| Poziții doar pe desktop | Proiectul nu are un motor Google de mobil. | Adaugă-l în SE Ranking, dacă vrei și mobilul. |
| Lipsește o platformă AI | Proiectul SE Visible nu o urmărește, sau e Google AI Mode / Copilot (necolectate). | Adaug-o în proiect; pentru celelalte două e nevoie de o decizie de produs. |
| Niciun competitor în paginile AI | Domeniile din SE Visible nu coincid cu setul de competitori. | Aliniază domeniile (vezi pasul 3). |

Detalii tehnice: `docs/contracts/seranking.md`, `docs/contracts/sevisible.md`, `docs/runbook.md`.
