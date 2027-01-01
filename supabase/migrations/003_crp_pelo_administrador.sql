-- O administrador registra o CRP. Ninguém fica aprovado sem CRP válido, mesmo pela API.
alter table public.clinics add constraint aprovado_tem_crp check (approval <> 'aprovado' or coalesce(council, '') ~ '^CRP [0-9]{2}/[0-9]{3,6}$');
