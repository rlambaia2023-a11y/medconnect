-- Cada consultório escolhe onde a sessão acontece: sala do sistema (padrão) ou link fixo do Google Meet (external_room_url).
alter table public.clinics add column if not exists video_mode text not null default 'sistema';
alter table public.clinics drop constraint if exists clinics_video_mode_check;
alter table public.clinics add constraint clinics_video_mode_check
  check (video_mode = 'sistema' or (video_mode = 'meet' and coalesce(external_room_url, '') ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'));
