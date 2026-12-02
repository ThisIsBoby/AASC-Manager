import { Search } from 'lucide-react'
import type { Adherent } from '@/core/types'
import { nomComplet } from '@/modules/adherents/logic'
import type { VentesAdherent } from '../logic'

export type FiltrePaiement = 'toutes' | 'impayes'

/** Sélecteur « Toutes / Impayés » commun aux pages Ventes et Cordages */
export function ChoixPaiement({ value, onChange, toutes }: { value: FiltrePaiement; onChange: (v: FiltrePaiement) => void; toutes: string }) {
  return (
    <div className="flex rounded-xl border border-white/10 p-0.5">
      {([['toutes', toutes], ['impayes', 'Impayés']] as const).map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${value === v ? 'bg-aasc-orange/25 text-white' : 'text-slate-400 hover:text-white'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function RechercheAdherent({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input className="input w-56 pl-9" placeholder="Rechercher un adhérent" value={value} onChange={e => onChange(e.target.value)} />
    </label>
  )
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Applique « Impayés » (ne garde que ce qui reste à payer) et la recherche par nom */
export function filtrerGroupes(groupes: VentesAdherent[], filtre: FiltrePaiement, recherche: string, adherents: Map<string, Adherent>) {
  const impayes = filtre === 'impayes'
  const q = sansAccents(recherche.trim())
  return groupes
    .map(g => impayes ? { ...g, lignes: g.lignes.filter(l => l.du > 0) } : g)
    .filter(g => g.lignes.length && (!impayes || g.du > 0))
    .filter(g => {
      if (!q) return true
      const a = adherents.get(g.adherent_id)
      return sansAccents(a ? nomComplet(a) : 'sans adherent').includes(q)
    })
}
