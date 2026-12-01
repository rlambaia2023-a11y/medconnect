create or replace function public._guard_patient() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not (old.clinic_id in (select my_clinic_ids()) or is_master()) then
    if new.clinic_id is distinct from old.clinic_id or new.user_id is distinct from old.user_id or new.cpf is distinct from old.cpf
       or new.email is distinct from old.email or new.notes is distinct from old.notes or new.birth_date is distinct from old.birth_date then
      raise exception 'Para alterar CPF, e-mail ou nascimento, fale com o consultório.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger patients_guard before update on public.patients for each row execute function public._guard_patient();
