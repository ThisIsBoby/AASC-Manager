import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Send } from 'lucide-react'
import { EmptyState, PageHeader, Spinner, StatTile } from '@/core/ui'
import { useAdherentsMap } from '@/modules/adherents/api'
import { useCordages, useVentes } from '../api'
import { VenteForm } from '../components/shared'
import { ChoixPaiement, RechercheAdherent, filtrerGroupes, type FiltrePaiement } from '../components/filtres'
import { RelanceGlobaleModal, VentesParAdherentTable } from '../components/relances'
import { fmtEuro, impayesParAdherent, ventesParAdherent } from '../logic'

/** Toutes les ventes (boutique + cordages) dans un seul tableau, regroupées par adhérent */
export function VentesPage() {
  const ventes = useVentes()
  const cordages = useCordages()
  const adherents = useAdherentsMap()
  const [params] = useSearchParams()
  const [filtre, setFiltre] = useState<FiltrePaiement>(params.get('paye') === 'non' ? 'impayes' : 'toutes')
  const [recherche, setRecherche] = useState('')
  const [depuis, setDepuis] = useState('')
  const [open, setOpen] = useState(false)
  const [relanceOpen, setRelanceOpen] = useState(false)

  const impayes = filtre === 'impayes'
  const groupes = useMemo(() => {
    const vs = (ventes.data ?? []).filter(v => !depuis || v.created_at >= depuis)
    const cs = (cordages.data ?? []).filter(c => !depuis || c.depose_le >= depuis)
    return filtrerGroupes(ventesParAdherent(vs, cs), filtre, recherche, adherents)
  }, [ventes.data, cordages.data, depuis, recherche, filtre, adherents])

  const montant = groupes.reduce((s, g) => s + (impayes ? g.du : g.montant), 0)
  const du = groupes.reduce((s, g) => s + g.du, 0)
  const nbLignes = groupes.reduce((s, g) => s + g.lignes.filter(l => !l.annulee).length, 0)
  // Relance globale : tous les impayés, indépendamment des filtres
  const tousImpayes = useMemo(() => impayesParAdherent(ventes.data ?? [], cordages.data ?? []), [ventes.data, cordages.data])

  return (
    <div>
      <PageHeader kicker="Boutique & Cordage" title="Ventes"
        actions={<>
          {tousImpayes.length > 0 && <button className="btn-ghost" onClick={() => setRelanceOpen(true)}><Send size={16} /> Relancer les impayés</button>}
          <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={18} /> Nouvelle vente</button>
        </>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <ChoixPaiement value={filtre} onChange={setFiltre} toutes="Toutes les ventes" />
        <RechercheAdherent value={recherche} onChange={setRecherche} />
        <label className="flex items-center gap-2 text-sm text-slate-400">Depuis
          <input type="date" className="input w-auto" value={depuis} onChange={e => setDepuis(e.target.value)} />
        </label>
      </div>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatTile label={impayes ? 'Lignes à payer' : 'Ventes'} value={nbLignes} tone="blue" />
        <StatTile label={impayes ? 'Adhérents' : 'Montant'} value={impayes ? groupes.length : fmtEuro(montant)} tone="green" />
        <StatTile label="À encaisser" value={fmtEuro(du)} tone={du > 0 ? 'red' : 'green'} />
      </div>
      {ventes.isLoading || cordages.isLoading ? <Spinner />
        : groupes.length ? <VentesParAdherentTable groupes={groupes} />
        : <EmptyState title={impayes ? 'Aucun impayé' : 'Aucune vente'} />}
      <VenteForm open={open} onClose={() => setOpen(false)} />
      <RelanceGlobaleModal open={relanceOpen} onClose={() => setRelanceOpen(false)} groupes={tousImpayes} />
    </div>
  )
}
