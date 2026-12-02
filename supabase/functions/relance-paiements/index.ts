// =====================================================================
// Fonction Edge « relance-paiements »
// Envoie à chaque adhérent demandé UN e-mail récapitulant tous ses impayés
// (ventes + cordages), via le serveur SMTP de Gmail, puis note la date de relance.
//
// Secrets (Supabase → Edge Functions → Secrets) :
//   GMAIL_USER           adresse Gmail expéditrice, ex. aasc.badminton@gmail.com
//   GMAIL_APP_PASSWORD   mot de passe d'application Google (16 lettres)
//   RELANCE_FROM_NAME    (optionnel) nom affiché, par défaut « AASC Badminton »
//   RELANCE_REPLY_TO     (optionnel) adresse de réponse, ex. trésorier
// SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
// Port 465 (SSL) : Supabase bloque les ports SMTP 25 et 587.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import nodemailer from 'npm:nodemailer@6.9.16'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const euro = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 ? 2 : 0 })
const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Paris' })
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

type Ligne = { date: string; libelle: string; note: string; montant: number }

function composer(prenom: string, nom: string, lignes: Ligne[], total: number, message: string) {
  const bonjour = `Bonjour ${prenom || nom},`
  const intro = `Sauf erreur de notre part, il reste ${euro(total)} à régler au club AASC Badminton :`
  const fin = 'Vous pouvez régler en espèces, par chèque ou par virement auprès d\'un membre du bureau lors d\'un créneau.\n' +
    'Si vous avez déjà réglé, merci de ne pas tenir compte de ce message.'
  const text = [bonjour, '', intro, ...lignes.map(l => `  • ${date(l.date)} — ${l.libelle}${l.note ? ` (${l.note})` : ''} : ${euro(l.montant)}`), '',
    message ? message + '\n' : '', fin, '', 'Sportivement,', 'AASC Cléry St-André Badminton'].join('\n')
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1e293b;line-height:1.5">
<p>${esc(bonjour)}</p><p>${esc(intro)}</p>
<table style="border-collapse:collapse;margin:8px 0">${lignes.map(l =>
    `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${date(l.date)}</td><td style="padding:4px 12px 4px 0">${esc(l.libelle)}${l.note ? `<br><span style="font-size:12px;color:#64748b">${esc(l.note)}</span>` : ''}</td><td style="padding:4px 0;text-align:right;white-space:nowrap">${euro(l.montant)}</td></tr>`).join('')}
<tr><td></td><td style="padding:6px 12px 0 0;font-weight:bold;border-top:1px solid #cbd5e1">Total</td><td style="padding:6px 0 0;font-weight:bold;text-align:right;border-top:1px solid #cbd5e1">${euro(total)}</td></tr></table>
${message ? `<p>${esc(message).replace(/\n/g, '<br>')}</p>` : ''}
<p>${esc(fin).replace(/\n/g, '<br>')}</p><p>Sportivement,<br>AASC Cléry St-André Badminton</p></div>`
  return { subject: `Rappel : ${euro(total)} restant à régler au club`, text, html }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  const gmailUser = (Deno.env.get('GMAIL_USER') ?? '').trim()
  const gmailPass = (Deno.env.get('GMAIL_APP_PASSWORD') ?? '').replace(/\s+/g, '')
  const fromName = Deno.env.get('RELANCE_FROM_NAME') || 'AASC Badminton'
  const replyTo = Deno.env.get('RELANCE_REPLY_TO') || undefined
  if (!gmailUser || !gmailPass) return json({ error: 'Envoi d\'e-mails non configuré : secrets GMAIL_USER et GMAIL_APP_PASSWORD manquants.' }, 500)

  // 1. L'appelant doit être un utilisateur actif de l'application
  const url = Deno.env.get('SUPABASE_URL')!
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: actif, error: errActif } = await userClient.rpc('is_actif')
  if (errActif || !actif) return json({ error: 'Accès refusé : compte non actif.' }, 403)

  let body: { adherent_ids?: unknown; message?: unknown }
  try { body = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }
  const ids = Array.isArray(body.adherent_ids) ? [...new Set(body.adherent_ids.filter((x): x is string => typeof x === 'string' && x.length > 0))] : []
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : ''
  if (!ids.length) return json({ error: 'Aucun adhérent à relancer.' }, 400)
  if (ids.length > 500) return json({ error: 'Trop d\'adhérents en une fois (500 max).' }, 400)

  // 2. Lecture des impayés avec la clé service (après le contrôle ci-dessus)
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const [ad, ve, co] = await Promise.all([
    admin.from('adherents').select('id, nom, prenom, email').in('id', ids),
    admin.from('ventes').select('id, adherent_id, libelle, quantite, total, note, created_at').in('adherent_id', ids).eq('paye', false).eq('annulee', false).gt('total', 0),
    admin.from('cordages').select('id, adherent_id, offre_nom, raquette, prix, note, depose_le').in('adherent_id', ids).eq('paye', false).eq('annulee', false).gt('prix', 0),
  ])
  const errLecture = ad.error ?? ve.error ?? co.error
  if (errLecture) return json({ error: errLecture.message }, 500)

  const res = { envoyes: [] as { adherent_id: string; email: string; montant: number }[], sans_email: [] as string[], erreurs: [] as { adherent_id: string; message: string }[] }
  const aEnvoyer: { adherent_id: string; email: string; montant: number; ventes: string[]; cordages: string[]; mail: ReturnType<typeof composer> }[] = []

  for (const a of ad.data ?? []) {
    const ventes = (ve.data ?? []).filter(v => v.adherent_id === a.id)
    const cordages = (co.data ?? []).filter(c => c.adherent_id === a.id)
    if (!ventes.length && !cordages.length) continue
    const email = String(a.email ?? '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { res.sans_email.push(a.id); continue }
    const lignes: Ligne[] = [
      ...ventes.map(v => ({ date: v.created_at, libelle: (v.quantite > 1 ? `${v.quantite} × ` : '') + v.libelle, note: String(v.note ?? '').trim(), montant: Number(v.total) })),
      ...cordages.map(c => ({ date: c.depose_le, libelle: `${/cordage/i.test(c.offre_nom) ? "" : "Cordage "}${c.offre_nom}${c.raquette ? ` (${c.raquette})` : ''}`, note: String(c.note ?? '').trim(), montant: Number(c.prix) })),
    ].sort((x, y) => x.date.localeCompare(y.date))
    const total = Math.round(lignes.reduce((s, l) => s + l.montant, 0) * 100) / 100
    aEnvoyer.push({ adherent_id: a.id, email, montant: total, ventes: ventes.map(v => v.id), cordages: cordages.map(c => c.id), mail: composer(a.prenom, a.nom, lignes, total, message) })
  }

  if (!aEnvoyer.length) return json(res)

  // 3. Envoi un par un via Gmail (connexion SMTP réutilisée)
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, pool: true, maxConnections: 1,
    auth: { user: gmailUser, pass: gmailPass },
  })
  const maintenant = new Date().toISOString()
  const vIds: string[] = [], cIds: string[] = []
  let erreurConnexion = ''
  try {
    for (const x of aEnvoyer) {
      if (erreurConnexion) { res.erreurs.push({ adherent_id: x.adherent_id, message: erreurConnexion }); continue }
      try {
        await transport.sendMail({ from: { name: fromName, address: gmailUser }, to: x.email, replyTo, ...x.mail })
        vIds.push(...x.ventes); cIds.push(...x.cordages)
        res.envoyes.push({ adherent_id: x.adherent_id, email: x.email, montant: x.montant })
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 250)
        if (/535|Invalid login|Username and Password|EAUTH/i.test(msg)) {
          // Identifiants refusés : inutile d'essayer les suivants
          erreurConnexion = 'Gmail refuse la connexion : vérifiez GMAIL_USER et le mot de passe d\'application. ' + msg
          res.erreurs.push({ adherent_id: x.adherent_id, message: erreurConnexion })
        } else {
          res.erreurs.push({ adherent_id: x.adherent_id, message: 'Gmail : ' + msg })
        }
      }
    }
  } finally {
    transport.close()
  }

  await Promise.all([
    vIds.length ? admin.from('ventes').update({ relance_le: maintenant }).in('id', vIds) : null,
    cIds.length ? admin.from('cordages').update({ relance_le: maintenant }).in('id', cIds) : null,
  ])

  return json(res)
})
