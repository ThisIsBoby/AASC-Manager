import { useState } from 'react'
import { HandCoins, Plus, Settings2 } from 'lucide-react'
import { AdminOnly } from '@/core/auth/guards'
import type { StatutCordage } from '@/core/types'
import { EmptyState, PageHeader, Spinner } from '@/core/ui'
import { useCordages } from '../api'
import { CordageForm } from '../components/shared'
import { OffresCordage } from '../components/offres'
import { CompteCordeur, useSoldeCordeur } from '../components/cordeur'
import { CordagesTable } from '../components/tables'
import { STATUTS, fmtEuro } from '../logic'

export function CordagesPage() {
  const cordages = useCordages()
  const [statut, setStatut] = useState<StatutCordage | 'en_cours' | ''>('en_cours')
  const [paye, setPaye] = useState<'' | 'oui' | 'non'>('')
  const [open, setOpen] = useState(false)
  const [offres, setOffres] = useState(false)
  const [cordeur, setCordeur] = useState(false)
  const { solde } = useSoldeCordeur()

  const all = cordages.data ?? []
  // « À payer » montre tous les impayés, y compris les raquettes déjà rendues,
  // sauf si un statut précis est choisi
  const statutFiltre = paye === 'non' && statut === 'en_cours' ? '' : statut
  // Les cordages annulés n'apparaissent que dans « Toutes »
  const list = all.filter(c =>
    (statutFiltre === '' || !c.annulee) &&
    (statutFiltre === '' || (statutFiltre === 'en_cours' ? c.statut !== 'rendue' : c.statut === statutFiltre)) &&
    (paye === '' || (!c.annulee && (paye === 'oui' ? c.paye || Number(c.prix) === 0 : !c.paye && Number(c.prix) > 0))))

  return (
    <div>
      <PageHeader kicker="Boutique & Cordage" title="Cordages"
        actions={<>
          <button className="btn-ghost" onClick={() => setCordeur(true)} title="Montant dû au cordeur et paiements">
            <HandCoins size={18} /> Cordeur{solde.reste > 0 && <span className="rounded-full bg-aasc-orange/20 px-2 py-0.5 text-xs font-bold text-aasc-orange-soft">{fmtEuro(solde.reste)}</span>}
          </button>
          <AdminOnly><button className="btn-ghost" onClick={() => setOffres(true)} title="Prix et garnitures"><Settings2 size={18} /> Offres</button></AdminOnly>
          <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={18} /> Nouveau cordage</button>
        </>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <select className="input w-auto" value={statut} onChange={e => setStatut(e.target.value as typeof statut)}>
          <option value="en_cours">En cours (déposées + cordées)</option>
          {STATUTS.map(s => <option key={s.v} value={s.v}>{s.label}s</option>)}
          <option value="">Toutes</option>
        </select>
        <select className="input w-auto" value={paye} onChange={e => setPaye(e.target.value as typeof paye)}>
          <option value="">Payées et à payer</option>
          <option value="non">À payer</option>
          <option value="oui">Payées / offertes</option>
        </select>
      </div>
      {cordages.isLoading ? <Spinner /> : list.length ? <CordagesTable cordages={list} /> : <EmptyState title="Aucun cordage" />}
      <CordageForm open={open} onClose={() => setOpen(false)} />
      <OffresCordage open={offres} onClose={() => setOffres(false)} />
      <CompteCordeur open={cordeur} onClose={() => setCordeur(false)} />
    </div>
  )
}
