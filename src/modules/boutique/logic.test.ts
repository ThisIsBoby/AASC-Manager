import { describe, expect, it } from 'vitest'
import type { Cordage, Vente } from '@/core/types'
import { etapeSuivante, fmtEuro, impayesParAdherent, relanceRecente, resteAPayer, soldeCordeur, ventesParAdherent } from './logic'

describe('boutique', () => {
  it('calcule le solde du cordeur (5 € par raquette)', () => {
    expect(soldeCordeur(0, [])).toEqual({ gagne: 0, paye: 0, reste: 0 })
    expect(soldeCordeur(7, [])).toEqual({ gagne: 35, paye: 0, reste: 35 })
    expect(soldeCordeur(7, [{ montant: 20 }, { montant: 5.5 }])).toEqual({ gagne: 35, paye: 25.5, reste: 9.5 })
    expect(soldeCordeur(2, [{ montant: 15 }]).reste).toBe(-5)
  })

  it('enchaîne les étapes de cordage', () => {
    expect(etapeSuivante('deposee')).toBe('cordee')
    expect(etapeSuivante('cordee')).toBe('rendue')
    expect(etapeSuivante('rendue')).toBeNull()
  })

  it('calcule le reste à payer', () => {
    const r = resteAPayer(
      [
        { adherent_id: 'a', paye: false, annulee: false, total: 18.5 },
        { adherent_id: 'a', paye: true, annulee: false, total: 30 },
        { adherent_id: 'b', paye: false, annulee: true, total: 12 },
      ],
      [
        { adherent_id: 'a', paye: false, annulee: false, prix: 15 },
        { adherent_id: 'b', paye: false, annulee: false, prix: 0 },
        { adherent_id: 'b', paye: false, annulee: false, prix: 5 },
        { adherent_id: 'b', paye: false, annulee: true, prix: 20 },
      ],
    )
    expect(r.total).toBe(38.5)
    expect(r.parAdherent.get('a')).toBe(33.5)
    expect(r.parAdherent.get('b')).toBe(5)
  })

  it('formate les euros', () => {
    expect(fmtEuro(15).replace(/\s/g, ' ')).toBe('15 €')
    expect(fmtEuro(18.5).replace(/\s/g, ' ')).toBe('18,50 €')
  })

  it('regroupe les impayés par adhérent', () => {
    const v = (id: string, adherent: string, total: number, o: Partial<Vente> = {}) =>
      ({ id, adherent_id: adherent, total, paye: false, annulee: false, relance_le: null, ...o }) as Vente
    const c = (id: string, adherent: string, prix: number, o: Partial<Cordage> = {}) =>
      ({ id, adherent_id: adherent, prix, paye: false, annulee: false, relance_le: null, ...o }) as Cordage
    const g = impayesParAdherent(
      [v('v1', 'a', 10), v('v2', 'a', 8.5, { relance_le: '2026-11-01T10:00:00Z' }), v('v3', 'b', 30, { paye: true }), v('v4', 'b', 5, { annulee: true })],
      [c('c1', 'b', 15), c('c2', 'a', 0), c('c3', 'a', 12, { relance_le: '2026-11-05T10:00:00Z' }), c('c4', 'a', 15, { annulee: true })],
    )
    expect(g.map(x => [x.adherent_id, x.montant])).toEqual([['a', 30.5], ['b', 15]])
    expect(g[0].ventes.map(x => x.id)).toEqual(['v1', 'v2'])
    expect(g[0].cordages.map(x => x.id)).toEqual(['c3'])
    expect(g[0].derniereRelance).toBe('2026-11-05T10:00:00Z')
    expect(g[1].derniereRelance).toBeNull()
  })

  it('regroupe toutes les ventes et cordages par adhérent', () => {
    const v = (id: string, adherent: string | null, total: number, date: string, o: Partial<Vente> = {}) =>
      ({ id, adherent_id: adherent, total, created_at: date, paye: false, annulee: false, relance_le: null, ...o }) as Vente
    const c = (id: string, adherent: string, prix: number, date: string, o: Partial<Cordage> = {}) =>
      ({ id, adherent_id: adherent, prix, depose_le: date, paye: false, annulee: false, relance_le: null, ...o }) as Cordage
    const g = ventesParAdherent(
      [v('v1', 'a', 10, '2026-11-01', { paye: true }), v('v2', 'b', 8, '2026-11-03'), v('v3', 'c', 20, '2026-11-10', { paye: true }), v('v4', 'b', 5, '2026-11-04', { annulee: true })],
      [c('c1', 'a', 15, '2026-11-02', { paye: true }), c('c2', 'b', 12, '2026-11-05', { relance_le: '2026-11-06' })],
    )
    // Impayés d'abord (b), puis par activité la plus récente (c avant a)
    expect(g.map(x => [x.adherent_id, x.montant, x.du])).toEqual([['b', 20, 20], ['c', 20, 0], ['a', 25, 0]])
    expect(g[0].lignes.map(l => l.id)).toEqual(['c2', 'v4', 'v2'])
    expect(g[0].derniereRelance).toBe('2026-11-06')
    expect(g[2].lignes.map(l => l.type)).toEqual(['cordage', 'vente'])
  })

  it('détecte une relance récente', () => {
    const now = new Date('2026-11-13T12:00:00Z').getTime()
    expect(relanceRecente('2026-11-13T01:00:00Z', now)).toBe(true)
    expect(relanceRecente('2026-11-11T12:00:00Z', now)).toBe(false)
    expect(relanceRecente(null, now)).toBe(false)
  })
})
