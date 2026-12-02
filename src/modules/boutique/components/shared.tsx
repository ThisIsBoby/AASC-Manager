import { useMemo, useState, type FormEvent } from 'react'
import { ChevronRight, Pencil, Undo2 } from 'lucide-react'
import { useAuth } from '@/core/auth/AuthProvider'
import { errMsg } from '@/core/supabase'
import type { Cordage, MoyenPaiement, OffreCordage, StatutCordage, Vente } from '@/core/types'
import { Badge, Field, Modal, fmtQ, useToast } from '@/core/ui'
import { useStockProduits } from '@/modules/stock/api'
import { estVendu, grouperProduits } from '@/modules/stock/logic'
import { AdherentPicker } from '@/modules/adherents/components/AdherentPicker'
import { useAnnulerCordage, useAnnulerVente, useAvancerCordage, useCreerCordage, useEnregistrerVente, useModifierCordage, useModifierVente, useOffresCordage, usePaiement } from '../api'
import { MOYENS, STATUTS, etapeSuivante, fmtEuro, libelleMoyen, libelleStatut } from '../logic'

/** Bouton « Annuler » d'une vente (admin uniquement) : la vente est barrée et les quantités reviennent en stock */
export function BoutonAnnulerVente({ vente }: { vente: Pick<Vente, 'id' | 'libelle' | 'quantite' | 'annulee'> }) {
  const { isAdmin } = useAuth()
  const annuler = useAnnulerVente()
  const toast = useToast()
  if (!isAdmin || vente.annulee) return null

  async function doAnnuler() {
    const art = (vente.quantite > 1 ? `${vente.quantite} × ` : '') + vente.libelle
    if (!confirm(`Annuler la vente « ${art} » ?

Elle restera visible (barrée), ne comptera plus dans les montants ni les impayés, et les quantités seront remises en stock.`)) return
    try { await annuler.mutateAsync(vente.id); toast('Vente annulée, stock remis à jour') }
    catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <button type="button" className="chip border border-red-400/30 text-red-300 hover:bg-red-500/10 disabled:opacity-40"
      title="Annuler la vente (remise en stock)" disabled={annuler.isPending} onClick={e => { e.stopPropagation(); doAnnuler() }}>
      <Undo2 size={13} /> Annuler
    </button>
  )
}

/** Bouton « Annuler » d'un cordage (admin uniquement) : barré, hors impayés et hors rémunération du cordeur */
export function BoutonAnnulerCordage({ cordage }: { cordage: Pick<Cordage, 'id' | 'offre_nom' | 'raquette' | 'stock_sorti' | 'annulee'> }) {
  const { isAdmin } = useAuth()
  const annuler = useAnnulerCordage()
  const toast = useToast()
  if (!isAdmin || cordage.annulee) return null

  async function doAnnuler() {
    const nom = `${/cordage/i.test(cordage.offre_nom) ? "" : "Cordage "}${cordage.offre_nom}${cordage.raquette ? ` (${cordage.raquette})` : ''}`
    const stock = cordage.stock_sorti ? ' La garniture sortie sera remise en stock.' : ''
    if (!confirm(`Annuler « ${nom} » ?

Il restera visible (barré), ne comptera plus dans les impayés ni dans le compte du cordeur.${stock}`)) return
    try { await annuler.mutateAsync(cordage.id); toast('Cordage annulé') }
    catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <button type="button" className="chip border border-red-400/30 text-red-300 hover:bg-red-500/10 disabled:opacity-40"
      title="Annuler le cordage" disabled={annuler.isPending} onClick={e => { e.stopPropagation(); doAnnuler() }}>
      <Undo2 size={13} /> Annuler
    </button>
  )
}

const btnModifier = 'chip border border-white/10 text-slate-300 hover:bg-white/5'

/** Bouton « Modifier » d'une vente : prix (admin) et note. L'article / la quantité se corrigent en annulant puis ressaisissant. */
export function BoutonModifierVente({ vente }: { vente: Vente }) {
  const { isAdmin } = useAuth()
  const modifier = useModifierVente()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ prix: '', note: '' })
  if (vente.annulee) return null

  function ouvrir() { setF({ prix: String(Number(vente.prix_unitaire)), note: vente.note }); setOpen(true) }
  const prix = Number(f.prix) || 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await modifier.mutateAsync({ id: vente.id, patch: { note: f.note.trim(), ...(isAdmin ? { prix_unitaire: prix } : {}) } })
      toast('Vente modifiée'); setOpen(false)
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <>
      <button type="button" className={btnModifier} title="Modifier la vente" onClick={e => { e.stopPropagation(); ouvrir() }}>
        <Pencil size={13} /> Modifier
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Modifier la vente">
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-400">{vente.quantite > 1 ? `${vente.quantite} × ` : ''}{vente.libelle}</p>
          <Field label="Prix unitaire (€)" hint={isAdmin ? 'Mettre 0 pour offrir l\'article' : 'Seul un administrateur peut corriger le prix'}>
            <div className="flex gap-2">
              <input className="input" type="number" min={0} step="0.01" required disabled={!isAdmin} value={f.prix} onChange={e => setF({ ...f, prix: e.target.value })} />
              {isAdmin && <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => setF({ ...f, prix: '0' })}>Offert</button>}
            </div>
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3">
            <span className="text-sm text-slate-400">Total</span>
            <span className="font-display text-2xl font-black italic">{prix === 0 ? 'Offert' : fmtEuro(prix * vente.quantite)}</span>
          </div>
          <Field label="Note (optionnel)"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
          <p className="text-xs text-slate-500">Pour changer l'article, la quantité ou l'adhérent, annulez la vente et ressaisissez-la.</p>
          <button className="btn-primary w-full" disabled={modifier.isPending}>Enregistrer</button>
        </form>
      </Modal>
    </>
  )
}

/** Bouton « Modifier » d'un cordage : offre, prix (0 = offert), raquette, cordage, tension, note */
export function BoutonModifierCordage({ cordage }: { cordage: Cordage }) {
  const offres = useOffresCordage().data ?? []
  const modifier = useModifierCordage()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ offre: '', prix: '', raquette: '', cordage_ref: '', tension: '', note: '' })
  if (cordage.annulee) return null

  function ouvrir() {
    setF({ offre: cordage.offre_id ?? '', prix: String(Number(cordage.prix)), raquette: cordage.raquette, cordage_ref: cordage.cordage_ref, tension: cordage.tension, note: cordage.note })
    setOpen(true)
  }
  // Offres actives + l'offre actuelle même si elle a été désactivée
  const choix = offres.filter(o => o.actif || o.id === cordage.offre_id)
  const offre = offres.find(o => o.id === f.offre)
  const prix = Number(f.prix) || 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await modifier.mutateAsync({
        id: cordage.id,
        patch: {
          ...(offre && offre.id !== cordage.offre_id ? { offre_id: offre.id, offre_nom: offre.nom } : {}),
          prix, raquette: f.raquette.trim(), cordage_ref: f.cordage_ref.trim(), tension: f.tension.trim(), note: f.note.trim(),
        },
      })
      toast('Cordage modifié'); setOpen(false)
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <>
      <button type="button" className={btnModifier} title="Modifier le cordage" onClick={e => { e.stopPropagation(); ouvrir() }}>
        <Pencil size={13} /> Modifier
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Modifier le cordage">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Offre" group hint={cordage.stock_sorti ? 'La garniture est déjà sortie du stock : changer d\'offre ne la modifie pas.' : undefined}>
            <div className="grid gap-2 sm:grid-cols-3">
              {choix.map(o => (
                <button type="button" key={o.id} onClick={() => setF({ ...f, offre: o.id, prix: String(Number(o.prix)) })}
                  className={`rounded-xl border px-3 py-2.5 text-left ${f.offre === o.id ? 'border-aasc-orange bg-aasc-orange/20' : 'border-white/10 hover:bg-white/5'}`}>
                  <p className="text-sm font-semibold">{o.nom}</p>
                  <p className="font-display text-xl font-black italic">{fmtEuro(o.prix)}</p>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Prix (€)" hint="Mettre 0 pour offrir le cordage">
            <div className="flex gap-2">
              <input className="input" type="number" min={0} step="0.01" required value={f.prix} onChange={e => setF({ ...f, prix: e.target.value })} />
              <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => setF({ ...f, prix: '0' })}>Offert</button>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Raquette"><input className="input" value={f.raquette} onChange={e => setF({ ...f, raquette: e.target.value })} /></Field>
            <Field label="Cordage"><input className="input" value={f.cordage_ref} onChange={e => setF({ ...f, cordage_ref: e.target.value })} /></Field>
            <Field label="Tension"><input className="input" value={f.tension} onChange={e => setF({ ...f, tension: e.target.value })} /></Field>
          </div>
          <Field label="Note (optionnel)"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="ex. offert par le club" /></Field>
          {prix === 0 && cordage.paye && <p className="text-xs text-amber-300">Ce cordage était marqué payé : en le passant à 0 €, il ne le sera plus (pensez à rembourser si besoin).</p>}
          <button className="btn-primary w-full" disabled={modifier.isPending}>Enregistrer</button>
        </form>
      </Modal>
    </>
  )
}

/** Bouton pour passer un cordage à l'étape suivante (déposée → cordée → rendue) */
export function BoutonEtapeSuivante({ cordage }: { cordage: Pick<Cordage, 'id' | 'statut' | 'annulee'> }) {
  const avancer = useAvancerCordage()
  const toast = useToast()
  const next = cordage.annulee ? null : etapeSuivante(cordage.statut)
  if (!next) return null
  const etape = STATUTS.find(s => s.v === next)

  async function suivant() {
    try {
      const warn = await avancer.mutateAsync({ id: cordage.id, statut: next! })
      if (warn) toast(warn, 'err')
      else toast(next === 'cordee' ? 'Raquette cordée' : 'Raquette rendue')
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <button className="chip border border-white/10 text-slate-300 hover:bg-white/5" disabled={avancer.isPending}
      onClick={e => { e.stopPropagation(); suivant() }} title={etape?.action}>
      {etape?.label} <ChevronRight size={12} />
    </button>
  )
}

export function StatutBadge({ statut }: { statut: StatutCordage }) {
  const tone = statut === 'deposee' ? 'orange' : statut === 'cordee' ? 'blue' : 'green'
  return <Badge tone={tone}>{libelleStatut(statut)}</Badge>
}

function ChoixMoyen({ value, onChange }: { value: MoyenPaiement; onChange: (m: MoyenPaiement) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {MOYENS.map(m => (
        <button type="button" key={m.v} onClick={() => onChange(m.v)}
          className={`chip border px-3 py-1.5 text-sm ${value === m.v ? 'border-aasc-orange bg-aasc-orange/25 text-white' : 'border-white/10 text-slate-300 hover:bg-white/5'}`}>
          {m.label}
        </button>
      ))}
    </div>
  )
}

/** Payé (avec moyen) ou bouton « À payer » qui ouvre le choix du moyen */
export function PaiementCell({ table, id, paye, moyen, montant, disabled }: {
  table: 'ventes' | 'cordages'; id: string; paye: boolean; moyen: MoyenPaiement; montant: number; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [m, setM] = useState<MoyenPaiement>('especes')
  const maj = usePaiement(table)
  const toast = useToast()
  if (Number(montant) === 0) return <Badge>Offert</Badge>

  async function enregistrer(payeNew: boolean) {
    try { await maj.mutateAsync({ id, paye: payeNew, moyen: m }); setOpen(false); toast(payeNew ? 'Paiement enregistré' : 'Remis à payer') }
    catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <>
      {paye
        ? <button type="button" onClick={() => !disabled && setOpen(true)} title="Modifier le paiement"><Badge tone="green">Payé{moyen ? ` · ${libelleMoyen(moyen)}` : ''}</Badge></button>
        : <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="chip bg-red-500/20 text-red-300 hover:bg-red-500/30">À payer</button>}
      <Modal open={open} onClose={() => setOpen(false)} title={paye ? 'Paiement' : `Encaisser ${fmtEuro(montant)}`}>
        <div className="space-y-4">
          <Field label="Moyen de paiement" group><ChoixMoyen value={m} onChange={setM} /></Field>
          <button className="btn-primary w-full" disabled={maj.isPending} onClick={() => enregistrer(true)}>{paye ? 'Mettre à jour' : 'Marquer payé'}</button>
          {paye && <button className="btn-ghost w-full" disabled={maj.isPending} onClick={() => enregistrer(false)}>Remettre « à payer »</button>}
        </div>
      </Modal>
    </>
  )
}

// ---------------------------------------------------------------------
// Saisie d'une vente
// ---------------------------------------------------------------------
export function VenteForm({ open, onClose, adherentId }: { open: boolean; onClose: () => void; adherentId?: string }) {
  const stockList = useStockProduits().data
  // Produits proposés à la vente, tailles regroupées
  const groupes = useMemo(() => grouperProduits((stockList ?? []).filter(estVendu)), [stockList])
  const vendre = useEnregistrerVente()
  const toast = useToast()
  const init = { adherent: adherentId ?? '', groupe: '', produit: '', quantite: '1', prix: '', paye: false, moyen: 'especes' as MoyenPaiement, note: '' }
  const [f, setF] = useState(init)
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) { setWasOpen(open); if (open) setF({ ...init }) }

  const groupe = groupes.find(g => g.cle === f.groupe)
  const tailles = groupe?.produits ?? []
  const produit = tailles.find(p => p.id === f.produit) ?? (groupe && !groupe.modele ? tailles[0] : undefined)
  const dispo = produit ? Number(produit.stock_valide) : null
  const prix = f.prix !== '' ? Number(f.prix) : produit ? Number(produit.prix_vente) : 0
  const total = prix * (Number(f.quantite) || 0)

  function choisirGroupe(cle: string) {
    const g = groupes.find(x => x.cle === cle)
    setF({ ...f, groupe: cle, produit: g && g.produits.length === 1 ? g.produits[0].id : '', prix: '' })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.adherent) return toast('Choisissez un adhérent', 'err')
    if (!produit) return toast('Choisissez une variante', 'err')
    try {
      await vendre.mutateAsync({ adherent: f.adherent, produit: produit.id, quantite: Number(f.quantite), prix, paye: f.paye, moyen: f.paye ? f.moyen : '', note: f.note })
      toast('Vente enregistrée'); onClose()
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouvelle vente">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Adhérent" group><AdherentPicker value={f.adherent} onChange={id => setF({ ...f, adherent: id })} autoFocus={!adherentId} /></Field>
        <Field label="Article" hint={groupes.length ? undefined : 'Aucun produit en vente : donnez un prix de vente à un produit dans Stock › Produits.'}>
          <select className="input" required value={f.groupe} onChange={e => choisirGroupe(e.target.value)}>
            <option value="">— Choisir —</option>
            {groupes.map(g => <option key={g.cle} value={g.cle}>{g.nom} · {fmtEuro(g.produits[0].prix_vente)}</option>)}
          </select>
        </Field>
        {groupe?.modele && (
          <Field label="Variante" group>
            <div className="flex flex-wrap gap-1.5">
              {tailles.map(p => {
                const s = Number(p.stock_valide)
                const vide = s <= 0
                return (
                  <button type="button" key={p.id} disabled={vide} onClick={() => setF({ ...f, produit: p.id, prix: '' })}
                    className={`chip border px-3 py-1.5 text-sm ${f.produit === p.id ? 'border-aasc-orange bg-aasc-orange/25 text-white' : 'border-white/10 text-slate-300 hover:bg-white/5'} ${vide ? 'opacity-40 line-through' : ''}`}>
                    {p.taille || '—'}<span className="ml-1 text-xs text-slate-400">({fmtQ(s)})</span>
                  </button>
                )
              })}
            </div>
          </Field>
        )}
        {produit && dispo !== null && (
          <p className={`text-sm ${dispo < (Number(f.quantite) || 0) ? 'text-red-300' : 'text-slate-400'}`}>En stock : {fmtQ(dispo)}</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantité"><input className="input" type="number" min={1} step={1} required value={f.quantite} onChange={e => setF({ ...f, quantite: e.target.value })} /></Field>
          <Field label="Prix unitaire (€)" hint="Pré-rempli, modifiable">
            <input className="input" type="number" min={0} step="0.01" value={f.prix !== '' ? f.prix : (produit ? String(prix) : '')}
              onChange={e => setF({ ...f, prix: e.target.value })} />
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3">
          <span className="text-sm text-slate-400">Total</span>
          <span className="font-display text-2xl font-black italic">{fmtEuro(total)}</span>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.paye} onChange={e => setF({ ...f, paye: e.target.checked })} className="h-4 w-4 accent-aasc-orange" /> Payé maintenant
        </label>
        {f.paye && <ChoixMoyen value={f.moyen} onChange={m => setF({ ...f, moyen: m })} />}
        <Field label="Note (optionnel)"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        <button className="btn-primary w-full" disabled={vendre.isPending}>Enregistrer la vente</button>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------
// Saisie d'un cordage
// ---------------------------------------------------------------------
export function CordageForm({ open, onClose, adherentId }: { open: boolean; onClose: () => void; adherentId?: string }) {
  const offres = (useOffresCordage().data ?? []).filter(o => o.actif)
  const creer = useCreerCordage()
  const toast = useToast()
  const init = { adherent: adherentId ?? '', offre: '', prix: '', raquette: '', cordage_ref: '', tension: '', paye: false, moyen: 'especes' as MoyenPaiement, note: '' }
  const [f, setF] = useState(init)
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) { setWasOpen(open); if (open) setF({ ...init }) }

  const offre: OffreCordage | undefined = offres.find(o => o.id === f.offre)
  const prix = f.prix !== '' ? Number(f.prix) : Number(offre?.prix ?? 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.adherent) return toast('Choisissez un adhérent', 'err')
    if (!offre) return toast('Choisissez une offre', 'err')
    try {
      await creer.mutateAsync({
        adherent_id: f.adherent, offre_id: offre.id, offre_nom: offre.nom, prix,
        raquette: f.raquette.trim(), cordage_ref: f.cordage_ref.trim(), tension: f.tension.trim(),
        paye: prix > 0 && f.paye, moyen_paiement: prix > 0 && f.paye ? f.moyen : '', note: f.note.trim(),
      })
      toast('Raquette enregistrée'); onClose()
    } catch (err) { toast(errMsg(err), 'err') }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouveau cordage">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Adhérent" group><AdherentPicker value={f.adherent} onChange={id => setF({ ...f, adherent: id })} autoFocus={!adherentId} /></Field>
        <Field label="Offre" group>
          <div className="grid gap-2 sm:grid-cols-3">
            {offres.map(o => (
              <button type="button" key={o.id} onClick={() => setF({ ...f, offre: o.id, prix: '' })}
                className={`rounded-xl border px-3 py-2.5 text-left ${f.offre === o.id ? 'border-aasc-orange bg-aasc-orange/20' : 'border-white/10 hover:bg-white/5'}`}>
                <p className="text-sm font-semibold">{o.nom}</p>
                <p className="font-display text-xl font-black italic">{fmtEuro(o.prix)}</p>
              </button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Raquette"><input className="input" value={f.raquette} onChange={e => setF({ ...f, raquette: e.target.value })} placeholder="Marque, modèle, couleur" /></Field>
          <Field label="Cordage"><input className="input" value={f.cordage_ref} onChange={e => setF({ ...f, cordage_ref: e.target.value })} placeholder="ex. BG65, fourni…" /></Field>
          <Field label="Tension"><input className="input" value={f.tension} onChange={e => setF({ ...f, tension: e.target.value })} placeholder="ex. 11 kg" /></Field>
          <Field label="Prix (€)"><input className="input" type="number" min={0} step="0.01" value={f.prix !== '' ? f.prix : offre ? String(prix) : ''} onChange={e => setF({ ...f, prix: e.target.value })} /></Field>
        </div>
        {prix > 0 && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.paye} onChange={e => setF({ ...f, paye: e.target.checked })} className="h-4 w-4 accent-aasc-orange" /> Payé maintenant
            </label>
            {f.paye && <ChoixMoyen value={f.moyen} onChange={m => setF({ ...f, moyen: m })} />}
          </>
        )}
        <Field label="Note (optionnel)"><input className="input" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        <button className="btn-primary w-full" disabled={creer.isPending}>Enregistrer la raquette</button>
      </form>
    </Modal>
  )
}
