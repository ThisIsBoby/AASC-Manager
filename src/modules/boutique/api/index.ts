import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/core/supabase'
import type { Cordage, MoyenPaiement, OffreCordage, PaiementCordeur, StatutCordage, Vente } from '@/core/types'

async function q<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

// ---------------- Lectures ----------------
export const useOffresCordage = () =>
  useQuery({ queryKey: ['offres_cordage'], queryFn: () => q<OffreCordage[]>(supabase.from('offres_cordage').select('*').order('ordre').order('nom')) })

export const useVentes = (adherentId?: string) =>
  useQuery({
    queryKey: ['ventes', adherentId ?? 'all'],
    queryFn: () => {
      let r = supabase.from('ventes').select('*')
      if (adherentId) r = r.eq('adherent_id', adherentId)
      return q<Vente[]>(r.order('created_at', { ascending: false }).limit(1000))
    },
  })

export const useCordages = (adherentId?: string) =>
  useQuery({
    queryKey: ['cordages', adherentId ?? 'all'],
    queryFn: () => {
      let r = supabase.from('cordages').select('*')
      if (adherentId) r = r.eq('adherent_id', adherentId)
      return q<Cordage[]>(r.order('created_at', { ascending: false }).limit(1000))
    },
  })

/** Nombre de raquettes cordées (statut « cordée » ou « rendue », hors annulées) : base de la rémunération du cordeur */
export const useNbCordagesFaits = () =>
  useQuery({
    queryKey: ['cordages', 'nb_faits'],
    queryFn: async () => {
      const { count, error } = await supabase.from('cordages').select('id', { count: 'exact', head: true }).in('statut', ['cordee', 'rendue']).eq('annulee', false)
      if (error) throw error
      return count ?? 0
    },
  })

export const usePaiementsCordeur = () =>
  useQuery({
    queryKey: ['paiements_cordeur'],
    queryFn: () => q<PaiementCordeur[]>(supabase.from('paiements_cordeur').select('*').order('paye_le', { ascending: false }).order('created_at', { ascending: false })),
  })

// ---------------- Écritures ----------------
/** Une vente ou un cordage touche le stock : on rafraîchit aussi les vues du module Stock */
function useInvalidateBoutique() {
  const qc = useQueryClient()
  return () => Promise.all(['ventes', 'cordages', 'lots', 'stock', 'mouvements', 'peremptions']
    .map(k => qc.invalidateQueries({ queryKey: [k] })))
}

export function useEnregistrerVente() {
  const inv = useInvalidateBoutique()
  return useMutation({
    mutationFn: (p: { adherent: string; produit: string; quantite: number; prix: number; paye: boolean; moyen: MoyenPaiement; note: string }) =>
      q<string>(supabase.rpc('enregistrer_vente', {
        p_adherent: p.adherent, p_produit: p.produit, p_quantite: p.quantite, p_prix: p.prix,
        p_paye: p.paye, p_moyen: p.moyen, p_note: p.note,
      })),
    onSuccess: inv,
  })
}

export function useAnnulerVente() {
  const inv = useInvalidateBoutique()
  return useMutation({
    mutationFn: (id: string) => q(supabase.rpc('annuler_vente', { p_vente: id })),
    onSuccess: inv,
  })
}

export function useAnnulerCordage() {
  const inv = useInvalidateBoutique()
  return useMutation({
    mutationFn: (id: string) => q(supabase.rpc('annuler_cordage', { p_cordage: id })),
    onSuccess: inv,
  })
}

export function useAvancerCordage() {
  const inv = useInvalidateBoutique()
  return useMutation({
    mutationFn: (p: { id: string; statut: StatutCordage }) =>
      q<string | null>(supabase.rpc('avancer_cordage', { p_cordage: p.id, p_statut: p.statut })),
    onSuccess: inv,
  })
}

export function useCreerCordage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (row: Partial<Cordage>) => q(supabase.from('cordages').insert(row)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cordages'] }),
  })
}

/** Corrige un cordage (offre, prix, raquette…). Un prix à 0 = offert : plus rien à payer. */
export function useModifierCordage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { id: string; patch: Partial<Pick<Cordage, 'offre_id' | 'offre_nom' | 'prix' | 'raquette' | 'cordage_ref' | 'tension' | 'note'>> }) => {
      const patch: Partial<Cordage> = { ...p.patch }
      if (patch.prix !== undefined && Number(patch.prix) === 0) { patch.paye = false; patch.moyen_paiement = '' }
      return q(supabase.from('cordages').update(patch).eq('id', p.id))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cordages'] }),
  })
}

/** Corrige une vente : prix unitaire (admin) et note. Un prix à 0 = offert. */
export function useModifierVente() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { id: string; patch: Partial<Pick<Vente, 'prix_unitaire' | 'note'>> }) => {
      const patch: Partial<Vente> = { ...p.patch }
      if (patch.prix_unitaire !== undefined && Number(patch.prix_unitaire) === 0) { patch.paye = false; patch.moyen_paiement = '' }
      return q(supabase.from('ventes').update(patch).eq('id', p.id))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ventes'] }),
  })
}

export function useAjouterPaiementCordeur() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (row: Pick<PaiementCordeur, 'montant' | 'paye_le' | 'note'>) => q(supabase.from('paiements_cordeur').insert(row)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['paiements_cordeur'] }),
  })
}

export function useSupprimerPaiementCordeur() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => q(supabase.from('paiements_cordeur').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['paiements_cordeur'] }),
  })
}

/** Marque payé / à payer une vente ou un cordage */
export function usePaiement(table: 'ventes' | 'cordages') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { id: string; paye: boolean; moyen: MoyenPaiement }) =>
      q(supabase.from(table).update({ paye: p.paye, moyen_paiement: p.paye ? p.moyen : '' }).eq('id', p.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: [table] }),
  })
}

// ---------------- Relances ----------------
export interface ResultatRelance {
  envoyes: { adherent_id: string; email: string; montant: number }[]
  sans_email: string[]
  erreurs: { adherent_id: string; message: string }[]
}

/** Envoie un e-mail de relance (un par adhérent) via la fonction Edge « relance-paiements » */
export function useRelancer() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { adherentIds: string[]; message?: string }) => {
      const { data, error } = await supabase.functions.invoke<ResultatRelance>('relance-paiements', {
        body: { adherent_ids: p.adherentIds, message: p.message ?? '' },
      })
      if (error) {
        // Le corps de la réponse porte le message d'erreur de la fonction
        const ctx = (error as { context?: Response }).context
        const detail = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null
        throw new Error(detail?.error ?? (error.message.includes('Failed to send') || error.message.includes('not found')
          ? 'Fonction « relance-paiements » injoignable : est-elle déployée sur Supabase ?' : error.message))
      }
      return data as ResultatRelance
    },
    onSuccess: () => Promise.all(['ventes', 'cordages'].map(k => qc.invalidateQueries({ queryKey: [k] }))),
  })
}
