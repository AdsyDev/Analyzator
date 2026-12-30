# Analyzator: pachet pentru implementare

Stare: 29 decembrie 2026. Pachetul conține site-ul Brand Intelligence, trei ecrane de dashboard în noua identitate și resursele comune. Textele sunt cele aprobate de Alex în tabelul din `texte/`.

## Ce este în pachet

| Folder | Conținut |
| --- | --- |
| `site/index.html` | Site-ul, o singură pagină, cu HTML, CSS și JavaScript în același fișier. Se deschide direct în browser. |
| `dashboard/*.html` | Cele trei ecrane (Imagine de ansamblu, Vizibilitate în AI, Analize și acțiuni) și planșa de componente, ca pagini statice cu stiluri inline. Lângă fiecare este și o imagine PNG. |
| `resurse/analyzator-tokens.css` | Culori (teme Luminos și Noapte), spații, raze și stiluri de text, ca variabile CSS. |
| `resurse/tokens.json` | Aceleași valori, în format de date. |
| `resurse/logo-*.svg` | Logoul în patru culori. Este o redesenare provizorie; se înlocuiește cu fișierul vectorial original. |
| `resurse/sig-a.svg`, `sig-b.svg`, `map-fine.svg` | Curbele topografice folosite ca fundal. |
| `texte/texte-si-decizii.xlsx` | Fiecare text, cu varianta veche, decizia lui Alex și alegerile de vocabular (foaia Termeni). |

## Fonturi

Geologica (100-900) și IBM Plex Mono (400, 500), de la Google Fonts. Rezerve: Arial, apoi Consolas sau Courier New.

## Site

- Harta din antet este desenată pe `<canvas>` de scriptul de la finalul paginii. Sub 980 px lățime stă într-o bandă proprie, sub text. Cu „reduce motion” activ, rămâne statică.
- Cele cinci secțiuni de conținut se numesc „dimensiuni” (Dimensiunea 01 până la 05), nu „arii”.
- Butonul „Cere o prezentare” din final duce deocamdată la `tel:+40725933033`. Trebuie legat de un formular scurt sau de o adresă de e-mail.
- „Termeni și condiții” și linkurile despre NIS2 duc deocamdată la `https://adsymphony.ro`. Trebuie adresele exacte.
- Titlu pentru `<title>`: `Brand Intelligence pentru brandul tău | Analyzator`. Descrierea meta este deja în pagină.
- Fără prețuri, fără Disease Intelligence, fără numele surselor de date.

## Dashboard

- Ecranele sunt machete: arată aspectul și textele, nu au logică. Structura meniului este cea din aplicația actuală.
- Reguli: pagina pe Ceață `#F5F6FB`, carduri albe cu raza 16 și linie de 1 px `#DDE1EE`, fără umbre pe carduri, meniul pe Noapte `#070B3A`, butoane și etichete complet rotunjite, câmpuri cu raza 10.
- Culorile seriilor din grafice au ordine fixă: Azur, Ocru, Violet, Jad, Coral, Magenta. Brandul clientului este mereu Azur. Valorile sunt în tokenuri.
- Culorile de stare apar mereu cu pictogramă și text. Unde nu există date scrie „Fără date”, nu zero.
- Date de exemplu, de înlocuit cu date reale: punctele săptămânale din graficul „Evoluția vizibilității în AI” și ratele din „Pe asistenți AI”. Restul cifrelor vin din Contul Demo.
- Textul analizei și recomandările sunt conținut din Contul Demo, nu fac parte din design.

## Vocabular (foaia Termeni)

- „asistenți AI”, nu „platforme AI”
- „echipa Analyzator” în aplicație
- „Site-ul propriu”, nu „Site-ul brandului”
- „fără date”, nu „N/A”
- „clickuri”, peste tot
- „share of voice” și „mention rate” rămân în engleză

## Ce lipsește

- Fișierul vectorial original al logoului și confirmarea culorilor `#0214C0`, `#9460F5`, `#0358DA`.
- Adresa de e-mail de contact și adresele exacte pentru linkurile legale.
- Celelalte ecrane din meniu nu sunt încă redesenate; se construiesc din planșa de componente.
