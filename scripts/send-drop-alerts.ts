// Alerta la scăderi bruște (decizia BZ): caută scăderile ultimei săptămâni încheiate, le pune în coadă și trimite coada.
//   npm run send:drop-alerts
// Mediu: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; opțional RESEND_API_KEY, OPS_FROM_EMAIL (sau PV_FROM_EMAIL), APP_BASE_URL,
// DROP_ALERT_THRESHOLD_PERCENT (pragul; implicit cel al funcției SQL, 30).
// Fără RESEND_API_KEY / expeditor nu se trimite nimic: alertele rămân `pending` în ops_notifications, nu se pierd.
import { SupabaseRest, supabaseConfigFromEnv } from '../connectors/shared/supabase-rest.ts'
import { enqueueDropAlerts } from '../connectors/orchestrator/drop-alerts.ts'
import { dispatchOpsNotifications } from '../connectors/orchestrator/ops-notifications.ts'

const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
const drops = await enqueueDropAlerts({ db, env: { DROP_ALERT_THRESHOLD_PERCENT: process.env.DROP_ALERT_THRESHOLD_PERCENT, APP_BASE_URL: process.env.APP_BASE_URL } })
// Doar numere: fără nume de brand sau valori în log.
console.log(JSON.stringify({ drops }))
const dispatch = await dispatchOpsNotifications({
  db, fetch: (url, init) => fetch(url, init),
  env: { RESEND_API_KEY: process.env.RESEND_API_KEY, OPS_FROM_EMAIL: process.env.OPS_FROM_EMAIL ?? process.env.PV_FROM_EMAIL },
})
console.log(JSON.stringify({ dispatch }))
if (dispatch.state === 'secret_missing') console.log('RESEND_API_KEY lipsește: alertele rămân în coadă (pending).')
if (dispatch.state === 'sender_missing') console.log('OPS_FROM_EMAIL lipsește: alertele rămân în coadă (pending).')
if (dispatch.waiting_for_contacts > 0) console.log('Nu există contacte de alertă active (alert_contacts): alertele rămân în coadă (pending).')
if (dispatch.failed > 0) process.exitCode = 1
