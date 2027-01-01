-- PsiCuidar · administração: identidade do sistema (nome, cores, logo, textos, rodapé), edição dos psicólogos e histórico de alterações.
create table public.platform_settings (
  id smallint primary key default 1 check (id = 1),
  system_name text not null default 'PsiCuidar' check (length(trim(system_name)) between 2 and 40),
  slogan text not null default 'Cuidado psicológico, perto de você.' check (length(slogan) <= 120),
  hero_title text not null default 'Atendimento psicológico online, com sigilo e cuidado.' check (length(trim(hero_title)) between 5 and 120),
  hero_text text not null default 'Agenda, sessões por vídeo, prontuário e documentos num só lugar. Para quem atende e para quem é atendido.' check (length(hero_text) <= 300),
  color_primary text not null default '#2F3F8F' check (color_primary ~ '^#[0-9A-Fa-f]{6}$'),
  color_accent text not null default '#7B68B5' check (color_accent ~ '^#[0-9A-Fa-f]{6}$'),
  logo_path text check (logo_path ~ '^plataforma/[A-Za-z0-9._-]+$'),
  icon_path text check (icon_path ~ '^plataforma/[A-Za-z0-9._-]+$'),
  contact_email text not null default 'mh.cuidarsaude@gmail.com' check (contact_email ~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' and length(contact_email) <= 120),
  support_whatsapp text check (support_whatsapp ~ '^[0-9]{10,13}$'),
  footer_creation text not null default 'Criação e desenvolvimento: Mh.cuidarsaude@gmail.com' check (length(footer_creation) <= 160),
  footer_idea text not null default 'Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO' check (length(footer_idea) <= 160),
  footer_text text not null default '' check (length(footer_text) <= 200),
  show_slogan boolean not null default true, show_creation boolean not null default true, show_idea boolean not null default true, show_contact boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings default values;
alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from public, anon, authenticated;
grant select on public.platform_settings to anon;
grant select, update on public.platform_settings to authenticated;
create policy ler on public.platform_settings for select to anon, authenticated using (true);
create policy master_altera on public.platform_settings for update to authenticated using (is_master()) with check (is_master());

-- logos do sistema e dos consultórios: o master também pode trocar
create policy marcas_master on storage.objects for all to authenticated
  using (bucket_id = 'marcas' and is_master()) with check (bucket_id = 'marcas' and is_master());

-- quem ainda usa as cores padrão acompanha a mudança; quem personalizou fica como está
create or replace function public._settings_update() returns trigger language plpgsql security definer set search_path = public as $$
declare campos text; a record;
begin
  new.updated_at := now();
  if (new.color_primary, new.color_accent) is distinct from (old.color_primary, old.color_accent) then
    update clinics set color_primary = new.color_primary, color_accent = new.color_accent
     where lower(color_primary) = lower(old.color_primary) and lower(color_accent) = lower(old.color_accent);
  end if;
  select string_agg(n.key, ',' order by n.key) into campos from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key) where n.value is distinct from o.value and n.key <> 'updated_at';
  if campos is not null then
    select * into a from _auditoria_ator(null);
    perform _auditoria_gravar('identidade_alterada', a.usuario_id, a.email, a.papel, jsonb_build_object('acao', campos, 'origem', 'administracao'));
  end if;
  return new;
end $$;
create trigger settings_update before update on public.platform_settings for each row execute function public._settings_update();

-- edição de um cadastro feita pelo master (a do próprio psicólogo não entra aqui)
create or replace function public._clinic_master_edit() returns trigger language plpgsql security definer set search_path = public as $$
declare campos text; a record;
begin
  if not is_master() or pg_trigger_depth() > 1 then return null; end if;
  select string_agg(n.key, ',' order by n.key) into campos from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key) where n.value is distinct from o.value and n.key <> 'approval';
  if campos is not null then
    select * into a from _auditoria_ator(null);
    perform _auditoria_gravar('cadastro_editado', a.usuario_id, a.email, a.papel, jsonb_build_object('acao', campos, 'clinic_id', new.id::text, 'motivo', new.doctor_name));
  end if;
  return null;
end $$;
create trigger clinics_master_edit after update on public.clinics for each row execute function public._clinic_master_edit();

create or replace function public.master_alteracoes() returns table (criado_em timestamptz, tipo text, quem text, campos text, alvo text) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query select e.criado_em, e.tipo, e.email, e.detalhe->>'acao', coalesce(c.doctor_name, e.detalhe->>'motivo')
    from eventos_auditoria e left join clinics c on c.id::text = e.detalhe->>'clinic_id'
    where e.tipo in ('identidade_alterada','cadastro_editado','email_alterado','cadastro_excluido','psicologo_criado','senha_redefinida','cadastro_aprovado','cadastro_recusado')
    order by e.criado_em desc limit 100;
end $$;
revoke all on function public._settings_update(), public._clinic_master_edit(), public.master_alteracoes() from public, anon, authenticated;
grant execute on function public.master_alteracoes() to authenticated;
