alter table public.clinics alter column color_primary set default '#00628C', alter column color_accent set default '#0098B4';
update public.clinics set color_primary = '#00628C', color_accent = '#0098B4' where color_primary = '#6A1B55' and color_accent = '#C2457A';
create or replace function public._guard_plan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_master() and (new.plan_status is distinct from old.plan_status or new.trial_until is distinct from old.trial_until
     or new.paid_until is distinct from old.paid_until or new.master_notes is distinct from old.master_notes or new.owner_id is distinct from old.owner_id) then
    raise exception 'Somente a administração do ConsultaOn altera o plano.' using errcode = 'P0001';
  end if;
  new.slug := lower(new.slug);
  return new;
end $$;
revoke all on function public._guard_plan() from public, anon, authenticated;
