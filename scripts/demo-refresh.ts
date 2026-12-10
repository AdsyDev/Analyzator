// Contul demonstrativ (decizia CA): pregătește clientul „Demo” (brandul „Cont Demo”) și îi aduce datele fictive la zi.
//   npm run demo:refresh
// Mediu: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Prima rulare scrie tot istoricul (câteva minute); următoarele, zilele noi.
// Nu apelează niciun furnizor și nu scrie în niciun client real.
import { refreshDemo } from '../connectors/demo/refresh.ts'
import { SupabaseRest, supabaseConfigFromEnv } from '../connectors/shared/supabase-rest.ts'

const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
const report = await refreshDemo({ db })
console.log(JSON.stringify({ demo: report }))
if (report.status === 'archived') console.log('Clientul demonstrativ e arhivat: nu s-a scris nimic.')
if (report.status === 'ok' && !report.has_author) {
  console.log('Clientul demonstrativ nu are niciun membru de agenție: analizele, sentimentul verificat și bugetul nu s-au scris.')
}
