-- =====================================================================
-- AASC Manager — 0010 : compte du cordeur
-- Le cordeur touche une somme fixe par raquette cordée (calculée dans l'appli
-- à partir des cordages « cordée » / « rendue »). Cette table enregistre ce
-- que le club lui a déjà versé ; reste dû = gagné − versé.
-- À exécuter dans Supabase › SQL Editor, APRÈS 0009_buvette.sql.
-- =====================================================================

create table public.paiements_cordeur (
  id          uuid primary key default gen_random_uuid(),
  montant     numeric(10,2) not null check (montant > 0),
  paye_le     date not null default current_date,
  note        text not null default '',
  user_id     uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index paiements_cordeur_date_idx on public.paiements_cordeur(paye_le desc);

alter table public.paiements_cordeur enable row level security;
-- Tous les membres voient le solde ; seuls les admins saisissent les paiements
create policy "lecture actifs" on public.paiements_cordeur for select using (public.is_actif());
create policy "admin écrit" on public.paiements_cordeur for all using (public.is_admin()) with check (public.is_admin());
