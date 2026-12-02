import { useMemo, useState } from 'react'
import { HandCoins, Plus, Settings2 } from 'lucide-react'
import { AdminOnly } from '@/core/auth/guards'
import type { StatutCordage } from '@/core/types'
import { EmptyState, PageHeader, Spinner, StatTile } from '@/core/ui'
import { useAdherentsMap } from '@/modules/adherents/api'
import { useCordages } from '../api'
import { CordageForm } from '../components/shared'
import { OffresCordage } from '../components/offres'
import { CompteCordeur, useSoldeCordeur } from '../components/cordeur'
import { VentesParAdherentTable } from '../components/relances'
import { ChoixPaiement, RechercheAdherent, filtrerGroupes, type FiltrePaiement } from '../components/filtres'
import { STATUTS, fmtEuro, ventesParAdherent } from '../logic'

/** Cordages dans un seul tableau, regroupés par adhérent (même présentation que Ventes) */
export function CordagesPage() {
  const cordages = useCordages()
  const adherents = useAdherentsMap()
  const [filtre, setFiltre] = useState<FiltrePaiement>('toutes')
  const [statut, setStatut] = useState<StatutCordage | 'en_cours' | ''>('')
  const [recherche, setRecherche] = useState('')
  const [open, setOpen] = useState(false)
  const [offres, setOffres] = useState(false)
  const [cordeur, setCordeur] = useState(false)
  const { solde } = useSoldeCordeur()

  const all = cordages.data ?? []
  const groupes = useMemo(() => {
    // Un filtre d'étape masque les cordages annulés
    const cs = (cordages.data ?? []).filter(c => statut === '' || (!c.annulee && (statut === 'en_cours' ? c.statut !== 'rendue' : c.statut === statut)))
    return filtrerGroupes(ventesParAdherent([], cs), filtre, recherche, adherents)
  }, [cordages.data, statut, filtre, recherche, adherents])

  const actifs = all.filter(c => !c.annulee)
  const aCorder = actifs.filter(c => c.statut === 'deposee').length
  const aRendre = actifs.filter(c => c.statut === 'cordee').length
  const du = groupes.reduce((s, g) => s + g.du, 0)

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
        <ChoixPaiement value={filtre} onChange={setFiltre} toutes="Tous les cordages" />
        <select className="input w-auto" value={statut} onChange={e => setStatut(e.target.value as typeof statut)}>
          <option value="">Toutes les étapes</option>
          <option value="en_cours">En cours (déposées + cordées)</option>
          {STATUTS.map(s => <option key={s.v} value={s.v}>{s.label}s</option>)}
        </select>
        <RechercheAdherent value={recherche} onChange={setRecherche} />
      </div>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatTile label="À corder" value={aCorder} tone={aCorder ? 'orange' : 'green'} onClick={() => setStatut('deposee')} />
        <StatTile label="À rendre" value={aRendre} tone="blue" onClick={() => setStatut('cordee')} />
        <StatTile label="À encaisser" value={fmtEuro(du)} tone={du > 0 ? 'red' : 'green'} onClick={() => setFiltre('impayes')} />
      </div>
      {cordages.isLoading ? <Spinner />
        : groupes.length ? <VentesParAdherentTable groupes={groupes} />
        : <EmptyState title={filtre === 'impayes' ? 'Aucun cordage impayé' : 'Aucun cordage'} />}
      <CordageForm open={open} onClose={() => setOpen(false)} />
      <OffresCordage open={offres} onClose={() => setOffres(false)} />
      <CompteCordeur open={cordeur} onClose={() => setCordeur(false)} />
    </div>
  )
}
