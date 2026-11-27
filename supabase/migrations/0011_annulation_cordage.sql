-- =====================================================================
-- AASC Manager — 0011 : annulation d'un cordage (admin)
-- Comme une vente annulée : le cordage reste visible (barré), ne compte plus
-- dans les impayés ni dans la rémunération du cordeur, et la garniture
-- éventuellement sortie du stock y revient.
-- À exécuter dans Supabase › SQL Editor, APRÈS 0010_cordeur.sql.
-- =====================================================================

alter table public.cordages add column if not exists annulee boolean not null default false;

-- L'état « annulé » ne change que via annuler_cordage, et un cordage annulé n'avance plus
create or replace function public.protect_cordage() returns trigger
language plpgsql as $$
begin
  if old.annulee and (new.statut is distinct from old.statut or new.stock_sorti is distinct from old.stock_sorti) then
    raise exception 'Ce cordage est annulé.';
  end if;
  if current_setting('aasc.rpc', true) is distinct from 'on' then
    if new.statut is distinct from old.statut or new.stock_sorti is distinct from old.stock_sorti then
      raise exception 'Le statut d''un cordage se change avec les boutons d''étape.';
    end if;
    if new.annulee is distinct from old.annulee then
      raise exception 'Pour annuler un cordage, utilisez le bouton « Annuler ».';
    end if;
  end if;
  return new;
end $$;

-- Annuler un cordage (admin) : la garniture sortie revient dans sa caisse d'origine
create or replace function public.annuler_cordage(p_cordage uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c cordages%rowtype;
  m record;
  v_lot uuid;
  v_new numeric;
begin
  if not is_admin() then raise exception 'Annulation réservée aux administrateurs'; end if;
  select * into c from cordages where id = p_cordage for update;
  if not found then raise exception 'Cordage introuvable'; end if;
  if c.annulee then raise exception 'Cordage déjà annulé'; end if;

  perform set_config('aasc.rpc', 'on', true);
  for m in select * from mouvements where cordage_id = p_cordage and type = 'sortie' loop
    continue when m.caisse_id is null or m.produit_id is null;
    if m.lot_id is not null and exists (select 1 from lots where id = m.lot_id) then
      update lots set quantite = quantite - m.quantite where id = m.lot_id returning id, quantite into v_lot, v_new;
    else
      insert into lots (caisse_id, produit_id, quantite, note)
      values (m.caisse_id, m.produit_id, -m.quantite, 'Retour cordage annulé')
      returning id, quantite into v_lot, v_new;
    end if;
    insert into mouvements (lot_id, produit_id, caisse_id, type, quantite, quantite_apres, motif, cordage_id)
    values (v_lot, m.produit_id, m.caisse_id, 'entree', -m.quantite, v_new, 'Annulation cordage : ' || _nom_adherent(c.adherent_id), p_cordage);
  end loop;

  update cordages set annulee = true where id = p_cordage;
end $$;

revoke execute on function public.annuler_cordage(uuid) from public, anon;
grant execute on function public.annuler_cordage(uuid) to authenticated;
