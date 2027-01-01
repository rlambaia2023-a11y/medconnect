# PsiCuidar
Consultório de psicologia online para vários psicólogos. Sistema separado do PEPMH e do ConsultaOn: banco, servidor e código próprios.

## Quem usa
- **Psicólogo(a)**: cria conta com CRP, entra depois da aprovação. Página própria, agenda, sessões recorrentes, sala de vídeo, prontuário, anotações restritas, documentos (Res. CFP 6/2019), contrato, financeiro com PIX e comprovante.
- **Paciente**: agenda, aceita o contrato, entra na sala, escreve o diário de humor, recebe documentos.
- **Master** (`mh.cuidarsaude@gmail.com`): aprova, suspende, redefine senha de psicólogo e vê a auditoria de uso. Não lê dado de paciente: a regra está nas políticas do banco (RLS).

## Publicar
1. Supabase novo, com `pg_cron` ativo: rodar `supabase/migrations/001_base.sql` e `002_auditoria_uso.sql`.
2. Publicar a função `supabase/functions/conta` com `verify_jwt` desligado. Segredos: `SITE_URL` e, para e-mail automático, `BREVO_API_KEY` e `BREVO_SENDER`.
3. Railway (Dockerfile). Variáveis: `SUPABASE_URL`, `SUPABASE_KEY` (chave publicável) e, para redes fechadas, `METERED_DOMAIN` + `METERED_API_KEY` (TURN).
4. Criar o usuário master no Auth.

## Desenvolver
`python3 scripts/build.py` gera `dist/`. Teste completo em `tests/` (Postgres local, com as regras de acesso valendo).

Criação e desenvolvimento: Mh.cuidarsaude@gmail.com · Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO
