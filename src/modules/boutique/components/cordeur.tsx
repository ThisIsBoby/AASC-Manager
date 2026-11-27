import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { AdminOnly } from '@/core/auth/guards'
import { useAuth } from '@/core/auth/AuthProvider'
import { errMsg } from '@/core/supabase'
import { Field, Modal, Spinner, StatTile, useToast } from '@/core/ui'
import { fmtDate } from '@/modules/stock/components/shared'
import { useAjouterPaiementCordeur, useNbCordagesFaits, usePaiementsCordeur, useSupprimerPaiementCordeur } from '../api'
import { REMUNERATION_CORDEUR, fmtEuro, soldeCordeur } from '../logic'

const aujourdhui = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-JJ, heure locale

/** Solde du cordeur, partagé entre le bouton de la page et la modale */
export function useSoldeCordeur() {
  const nb = useNbCordagesFaits()
  const paiements = usePaiementsCordeur()
  const solde = soldeCordeur(nb.data ?? 0, paiements.data ?? [])
  return { nb: nb.data ?? 0, paiements: paiements.data ?? [], solde, isLoading: nb.isLoading || paiements.isLoading }
}

/** Compte du cordeur : ce qu'il a gagné, ce qu'on lui a versé, ce qu'on lui doit encore */
export function CompteCordeur({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { nb, paiements, solde, isLoading } = useSoldeCordeur()
  const { isAdmin } = useAuth()
  const supprimer = useSupprimerPaiementCordeur()
  const toast = useToast()

  async function doSupprimer(id: string, montant: number) {
    if (!confirm(`Supprimer le paiement de ${fmtEuro(montant)} ? Le reste dû augmentera d'autant.`)) return
    try { await supprimer.mutateAsync(id); toast('Paiement supprimé') }
    catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <Modal open={open} onClose={onClose} title="Compte du cordeur" wide>
      {isLoading ? <Spinner /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Gagné" value={fmtEuro(solde.gagne)} tone="blue" />
            <StatTile label="Déjà payé" value={fmtEuro(solde.paye)} tone="green" />
            <StatTile label={solde.reste < 0 ? 'Avance' : 'Reste dû'} value={fmtEuro(Math.abs(solde.reste))} tone={solde.reste > 0 ? 'orange' : 'green'} />
          </div>
          <p className="text-sm text-slate-400">
            {nb} raquette{nb > 1 ? 's' : ''} cordée{nb > 1 ? 's' : ''} × {fmtEuro(REMUNERATION_CORDEUR)}
            {solde.reste < 0 && <> · le cordeur a reçu {fmtEuro(-solde.reste)} d'avance</>}
          </p>

          <AdminOnly><FormPaiement reste={solde.reste} /></AdminOnly>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Paiements au cordeur</h3>
            {paiements.length ? (
              <div className="space-y-1.5">
                {paiements.map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{fmtDate(p.paye_le, 'dd/MM/yyyy')}</span>
                      {p.note && <span className="block truncate text-xs text-slate-400">{p.note}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-semibold tabular-nums">{fmtEuro(p.montant)}</span>
                      {isAdmin && (
                        <button type="button" className="btn-icon btn-ghost" title="Supprimer ce paiement"
                          disabled={supprimer.isPending} onClick={() => doSupprimer(p.id, Number(p.montant))}><Trash2 size={14} /></button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">Aucun paiement enregistré pour l'instant.</p>}
          </div>
        </div>
      )}
    </Modal>
  )
}

function FormPaiement({ reste }: { reste: number }) {
  const ajouter = useAjouterPaiementCordeur()
  const toast = useToast()
  const [montant, setMontant] = useState('')
  const [date, setDate] = useState(aujourdhui)
  const [note, setNote] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const m = Number(montant || reste)
    if (!(m > 0)) { toast('Montant invalide', 'err'); return }
    try {
      await ajouter.mutateAsync({ montant: m, paye_le: date, note: note.trim() })
      toast(`Paiement de ${fmtEuro(m)} enregistré`)
      setMontant(''); setNote(''); setDate(aujourdhui())
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-white/10 p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Enregistrer un paiement</h3>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Montant (€)">
          <input className="input" type="number" min={0.01} step="0.01" value={montant}
            placeholder={reste > 0 ? String(reste) : ''} required={reste <= 0}
            onChange={e => setMontant(e.target.value)} />
        </Field>
        <Field label="Payé le"><input className="input" type="date" required value={date} onChange={e => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Note (facultatif)"><input className="input" value={note} placeholder="Espèces, virement…" onChange={e => setNote(e.target.value)} /></Field>
      <button className="btn-primary w-full" disabled={ajouter.isPending}>
        Enregistrer{!montant && reste > 0 ? ` (${fmtEuro(reste)})` : ''}
      </button>
    </form>
  )
}
