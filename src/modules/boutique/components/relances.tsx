import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Mail, Send } from 'lucide-react'
import { errMsg } from '@/core/supabase'
import type { Adherent } from '@/core/types'
import { Badge, Field, Modal, useToast } from '@/core/ui'
import { fmtDate } from '@/modules/stock/components/shared'
import { useAdherentsMap } from '@/modules/adherents/api'
import { nomComplet } from '@/modules/adherents/logic'
import { useCordages, useRelancer, useVentes, type ResultatRelance } from '../api'
import { fmtEuro, impayesParAdherent, relanceRecente, type ImpayesAdherent, type LigneVente, type VentesAdherent } from '../logic'
import { BoutonAnnulerCordage, BoutonAnnulerVente, BoutonModifierCordage, BoutonModifierVente, BoutonEtapeSuivante, PaiementCell, StatutBadge } from './shared'

const emailValide = (a?: Adherent) => Boolean(a && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim()))

function bilan(r: ResultatRelance) {
  const parts = [`${r.envoyes.length} relance${r.envoyes.length > 1 ? 's' : ''} envoyée${r.envoyes.length > 1 ? 's' : ''}`]
  if (r.sans_email.length) parts.push(`${r.sans_email.length} sans e-mail`)
  if (r.erreurs.length) parts.push(`${r.erreurs.length} en erreur`)
  return parts.join(' · ')
}

/** Bouton « Relancer » d'un adhérent : un seul e-mail pour tous ses impayés */
function BoutonRelance({ groupe, adherent, compact }: { groupe: ImpayesAdherent; adherent?: Adherent; compact?: boolean }) {
  const relancer = useRelancer()
  const toast = useToast()
  const ok = emailValide(adherent)

  async function envoyer() {
    if (!adherent) return
    const deja = relanceRecente(groupe.derniereRelance) ? `\n\n⚠ Déjà relancé le ${fmtDate(groupe.derniereRelance!, 'dd/MM à HH:mm')}.` : ''
    if (!confirm(`Envoyer un e-mail de relance à ${nomComplet(adherent)} (${adherent.email}) pour ${fmtEuro(groupe.montant)} ?${deja}`)) return
    try {
      const r = await relancer.mutateAsync({ adherentIds: [groupe.adherent_id] })
      if (r.erreurs.length) toast(r.erreurs[0].message, 'err')
      else if (r.envoyes.length) toast(`Relance envoyée à ${adherent.email}`)
      else toast('Rien à relancer', 'err')
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <button className={compact ? 'chip border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-40' : 'btn-ghost gap-1.5 px-2.5 py-1.5 text-sm'}
      disabled={!ok || relancer.isPending} onClick={e => { e.stopPropagation(); envoyer() }}
      title={ok ? `Relancer par e-mail (${fmtEuro(groupe.montant)} au total)` : 'Pas d\'adresse e-mail valide sur la fiche adhérent'}>
      <Mail size={compact ? 13 : 15} />{compact ? <span>Relancer</span> : <span className="hidden sm:inline">Relancer</span>}
    </button>
  )
}

/** Bouton « Relancer » sur une ligne « À payer » : relance l'adhérent pour l'ensemble de ses impayés */
export function BoutonRelanceLigne({ adherentId }: { adherentId: string | null }) {
  const ventes = useVentes().data
  const cordages = useCordages().data
  const adherent = useAdherentsMap().get(adherentId ?? '')
  const groupe = useMemo(() => adherentId
    ? impayesParAdherent((ventes ?? []).filter(v => v.adherent_id === adherentId), (cordages ?? []).filter(c => c.adherent_id === adherentId))[0]
    : undefined, [adherentId, ventes, cordages])
  if (!groupe || !adherent) return null
  return <BoutonRelance groupe={groupe} adherent={adherent} compact />
}

/** Toutes les ventes (boutique + cordages) regroupées par adhérent : une ligne par personne, dépliable */
export function VentesParAdherentTable({ groupes }: { groupes: VentesAdherent[] }) {
  const adherents = useAdherentsMap()
  const [ouverts, setOuverts] = useState<Set<string>>(new Set())
  const basculer = (id: string) => setOuverts(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div className="card overflow-x-auto">
      <table className="table-sport">
        <thead><tr>
          <th className="w-8" /><th>Adhérent</th><th className="hidden sm:table-cell">Achats</th>
          <th className="hidden text-right sm:table-cell">Montant</th><th className="whitespace-nowrap text-right">Reste dû</th><th />
        </tr></thead>
        <tbody>
          {groupes.map(g => {
            const a = adherents.get(g.adherent_id)
            const ouvert = ouverts.has(g.adherent_id)
            const nbV = g.lignes.filter(l => l.type === 'vente' && !l.annulee).length
            const nbC = g.lignes.filter(l => l.type === 'cordage' && !l.annulee).length
            const aCorder = g.lignes.filter(l => l.type === 'cordage' && !l.annulee && l.cordage.statut === 'deposee').length
            const aRendre = g.lignes.filter(l => l.type === 'cordage' && !l.annulee && l.cordage.statut === 'cordee').length
            const groupeRelance = { adherent_id: g.adherent_id, ventes: [], cordages: [], montant: g.du, derniereRelance: g.derniereRelance }
            return (
              <Fragment key={g.adherent_id || 'aucun'}>
                <tr className="cursor-pointer" onClick={() => basculer(g.adherent_id)}>
                  <td className="text-slate-500">{ouvert ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                  <td>
                    {a ? <Link to={`/adherents/${a.id}`} onClick={e => e.stopPropagation()} className="font-semibold hover:text-aasc-orange-soft hover:underline">{nomComplet(a)}</Link>
                      : <span className="text-slate-500">Sans adhérent</span>}
                    <p className="text-[11px] text-slate-500">
                      dernière le {fmtDate(g.derniere, 'dd/MM/yy')}
                      {g.du > 0 && g.derniereRelance && ` · relancé le ${fmtDate(g.derniereRelance, 'dd/MM')}`}
                      {g.du > 0 && a && !emailValide(a) && " · pas d'e-mail"}
                    </p>
                  </td>
                  <td className="hidden max-w-xs sm:table-cell">
                    <p className="text-sm">
                      {[nbV && `${nbV} achat${nbV > 1 ? 's' : ''}`, nbC && `${nbC} cordage${nbC > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || '—'}
                      {aCorder > 0 && <span className="ml-1.5"><Badge tone="orange">{aCorder} à corder</Badge></span>}
                      {aRendre > 0 && <span className="ml-1.5"><Badge tone="blue">{aRendre} à rendre</Badge></span>}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{g.lignes.filter(l => !l.annulee).map(libelleLigne).join(' · ')}</p>
                  </td>
                  <td className="hidden whitespace-nowrap text-right tabular-nums sm:table-cell">{fmtEuro(g.montant)}</td>
                  <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${g.du > 0 ? 'text-red-300' : 'text-emerald-300'}`}>{g.du > 0 ? fmtEuro(g.du) : 'Soldé'}</td>
                  <td className="text-right" onClick={e => e.stopPropagation()}>{a && g.du > 0 && <BoutonRelance groupe={groupeRelance} adherent={a} />}</td>
                </tr>
                {ouvert && g.lignes.map(l => (
                  <Fragment key={l.id}>
                    {/* Ordinateur : une cellule par colonne */}
                    <tr className={`hidden bg-white/[0.02] text-sm sm:table-row ${l.annulee ? 'opacity-50' : ''}`}>
                      <td />
                      <td className="whitespace-nowrap text-slate-400">{fmtDate(l.date, 'dd/MM/yy')}</td>
                      <td><DetailLigne l={l} /></td>
                      <td className="whitespace-nowrap text-right tabular-nums">{fmtEuro(l.montant)}</td>
                      <td colSpan={2} className="text-right"><ActionsLigne l={l} /></td>
                    </tr>
                    {/* Téléphone : tout dans une seule cellule, boutons en dessous */}
                    <tr className={`bg-white/[0.02] text-sm sm:hidden ${l.annulee ? 'opacity-50' : ''}`}>
                      <td colSpan={6} className="pl-10">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-400">{fmtDate(l.date, 'dd/MM/yy')}</p>
                            <DetailLigne l={l} />
                          </div>
                          <span className="whitespace-nowrap font-semibold tabular-nums">{fmtEuro(l.montant)}</span>
                        </div>
                        <div className="mt-2"><ActionsLigne l={l} gauche /></div>
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Type, libellé, étape du cordage et commentaire d'une ligne */
function DetailLigne({ l }: { l: LigneVente }) {
  const note = l.type === 'vente' ? l.vente.note : l.cordage.note
  return <>
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge tone={l.type === 'cordage' ? 'blue' : 'orange'}>{l.type === 'cordage' ? 'Cordage' : 'Boutique'}</Badge>
      <span className={l.annulee ? 'line-through' : ''}>{libelleLigne(l)}</span>
      {l.type === 'cordage' && !l.annulee && <><StatutBadge statut={l.cordage.statut} /><BoutonEtapeSuivante cordage={l.cordage} /></>}
    </div>
    {l.type === 'cordage' && !l.annulee && (l.cordage.rendu_le ? <p className="text-[11px] text-slate-500">rendue le {fmtDate(l.cordage.rendu_le, 'dd/MM')}</p>
      : l.cordage.corde_le ? <p className="text-[11px] text-slate-500">cordée le {fmtDate(l.cordage.corde_le, 'dd/MM')}</p> : null)}
    {note && <p className="text-xs text-slate-500">{note}</p>}
  </>
}

/** Paiement, Modifier, Annuler d'une ligne */
function ActionsLigne({ l, gauche }: { l: LigneVente; gauche?: boolean }) {
  if (l.annulee) return <span className="text-xs text-slate-500">Annulé{l.type === 'vente' ? 'e' : ''}</span>
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${gauche ? '' : 'justify-end'}`}>
      {l.type === 'vente' ? <>
        <PaiementCell table="ventes" id={l.id} paye={l.vente.paye} moyen={l.vente.moyen_paiement} montant={l.vente.total} />
        <BoutonModifierVente vente={l.vente} />
        <BoutonAnnulerVente vente={l.vente} />
      </> : <>
        <PaiementCell table="cordages" id={l.id} paye={l.cordage.paye} moyen={l.cordage.moyen_paiement} montant={l.cordage.prix} />
        <BoutonModifierCordage cordage={l.cordage} />
        <BoutonAnnulerCordage cordage={l.cordage} />
      </>}
    </div>
  )
}

/** Libellé d'une ligne ; « Cordage » n'est ajouté que si le nom de l'offre ne le contient pas déjà */
const libelleLigne = (l: LigneVente) => {
  if (l.type === 'vente') return (l.vente.quantite > 1 ? `${l.vente.quantite} × ` : '') + l.vente.libelle
  const nom = /cordage/i.test(l.cordage.offre_nom) ? l.cordage.offre_nom : `Cordage ${l.cordage.offre_nom}`
  return nom + (l.cordage.raquette ? ` · ${l.cordage.raquette}` : '')
}

/** Relance globale : choix des adhérents puis un e-mail chacun */
export function RelanceGlobaleModal({ open, onClose, groupes }: { open: boolean; onClose: () => void; groupes: ImpayesAdherent[] }) {
  const adherents = useAdherentsMap()
  const relancer = useRelancer()
  const toast = useToast()
  const lignes = useMemo(() => groupes.filter(g => g.adherent_id).map(g => ({ g, a: adherents.get(g.adherent_id) })), [groupes, adherents])
  const [choix, setChoix] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')
  const [resultat, setResultat] = useState<ResultatRelance | null>(null)
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      // Par défaut : tous ceux qui ont un e-mail et n'ont pas été relancés dans les 24 h
      setChoix(new Set(lignes.filter(l => emailValide(l.a) && !relanceRecente(l.g.derniereRelance)).map(l => l.g.adherent_id)))
      setMessage(''); setResultat(null)
    }
  }

  const selection = lignes.filter(l => choix.has(l.g.adherent_id))
  const total = selection.reduce((s, l) => s + l.g.montant, 0)
  const basculer = (id: string) => setChoix(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const avecEmail = lignes.filter(l => emailValide(l.a))
  const tousCoches = avecEmail.length > 0 && avecEmail.every(l => choix.has(l.g.adherent_id))

  async function envoyer() {
    if (!selection.length) return
    if (!confirm(`Envoyer ${selection.length} e-mail${selection.length > 1 ? 's' : ''} de relance (${fmtEuro(total)}) ?`)) return
    try {
      const r = await relancer.mutateAsync({ adherentIds: selection.map(l => l.g.adherent_id), message })
      setResultat(r)
      toast(bilan(r), r.erreurs.length ? 'err' : 'ok')
    } catch (err) { toast(errMsg(err), 'err') }
  }

  const nom = (id: string) => { const a = adherents.get(id); return a ? nomComplet(a) : id }

  return (
    <Modal open={open} onClose={onClose} title="Relancer les impayés" wide>
      {resultat ? (
        <div className="space-y-3 text-sm">
          <p className="font-semibold">{bilan(resultat)}</p>
          {resultat.envoyes.length > 0 && <ul className="space-y-0.5 text-slate-300">{resultat.envoyes.map(e => <li key={e.adherent_id}>✓ {nom(e.adherent_id)} — {e.email} ({fmtEuro(e.montant)})</li>)}</ul>}
          {resultat.sans_email.length > 0 && <p className="text-slate-400">Sans e-mail : {resultat.sans_email.map(nom).join(', ')}</p>}
          {resultat.erreurs.length > 0 && <ul className="space-y-0.5 text-red-300">{resultat.erreurs.map(e => <li key={e.adherent_id}>✗ {nom(e.adherent_id)} : {e.message}</li>)}</ul>}
          <button className="btn-primary w-full" onClick={onClose}>Fermer</button>
        </div>
      ) : !lignes.length ? (
        <p className="text-sm text-slate-400">Aucun impayé à relancer.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-400">Chaque adhérent coché reçoit un seul e-mail récapitulant tous ses achats et cordages restant à payer.</p>
          <div className="card divide-y divide-white/5">
            <label className="flex items-center gap-3 px-3 py-2 text-sm text-slate-400">
              <input type="checkbox" checked={tousCoches} onChange={() => setChoix(tousCoches ? new Set() : new Set(avecEmail.map(l => l.g.adherent_id)))} />
              Tout cocher
            </label>
            {lignes.map(({ g, a }) => {
              const ok = emailValide(a)
              return (
                <label key={g.adherent_id} className={`flex items-center gap-3 px-3 py-2 ${ok ? 'cursor-pointer' : 'opacity-50'}`}>
                  <input type="checkbox" disabled={!ok} checked={choix.has(g.adherent_id)} onChange={() => basculer(g.adherent_id)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{a ? nomComplet(a) : '—'}</p>
                    <p className="truncate text-xs text-slate-500">
                      {ok ? a!.email : 'pas d\'e-mail'}
                      {g.derniereRelance && <span className={relanceRecente(g.derniereRelance) ? 'text-aasc-orange-soft' : ''}> · relancé le {fmtDate(g.derniereRelance, 'dd/MM')}</span>}
                    </p>
                  </div>
                  <span className="whitespace-nowrap font-semibold tabular-nums">{fmtEuro(g.montant)}</span>
                </label>
              )
            })}
          </div>
          <Field label="Message personnel (facultatif)" hint="Ajouté dans chaque e-mail, ex. permanence du bureau, RIB…">
            <textarea className="input min-h-[72px]" value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} />
          </Field>
          <button className="btn-primary w-full" disabled={!selection.length || relancer.isPending} onClick={envoyer}>
            <Send size={16} /> {relancer.isPending ? 'Envoi…' : `Envoyer ${selection.length} relance${selection.length > 1 ? 's' : ''} (${fmtEuro(total)})`}
          </button>
        </div>
      )}
    </Modal>
  )
}
