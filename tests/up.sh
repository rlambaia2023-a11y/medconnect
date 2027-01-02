B=$(ls -d /usr/lib/postgresql/*/bin); D=/tmp/pgpsi; id postgres >/dev/null
if ! $B/pg_isready -h 127.0.0.1 -p 5544 -q; then rm -rf $D; install -d -o postgres $D; su postgres -c "$B/initdb -D $D -A trust >/dev/null; $B/pg_ctl -D $D -o '-p 5544 -k /tmp' -l $D/log -w start >/dev/null"; fi
X="psql -h 127.0.0.1 -p 5544 -U postgres -v ON_ERROR_STOP=1 -q"
pkill -f '^bun '; sleep .5
$X -c "drop database if exists psi with (force)" -c "create database psi"; M=/home/claude/psicuidar/supabase/migrations
$X -d psi -f /tmp/f/stub.sql && $X -d psi -f <(grep -v "create extension" $M/001_base.sql) && $X -d psi -f $M/002_auditoria_uso.sql && $X -d psi -f $M/003_crp_pelo_administrador.sql && $X -d psi -f $M/004_administracao.sql && $X -d psi -f $M/005_sala_google_meet.sql && $X -d psi -f $M/006_login_anamnese_compartilhamento.sql && $X -d psi -f $M/007_desempenho.sql && $X -d psi -f $M/008_cadastro_completo_paciente.sql || exit 1
cd /tmp/f; rm -f brevo.on
env_js='import {existsSync} from "fs"; const Deno:any={env:{get:(k:string)=>({SUPABASE_URL:"http://127.0.0.1:5600",SUPABASE_SERVICE_ROLE_KEY:"service",SITE_URL:"http://localhost:4173",...(existsSync("/tmp/f/brevo.on")?{BREVO_API_KEY:"x",BREVO_SENDER:"a@b.com"}:{})} as any)[k]},serve:(h:any)=>Bun.serve({port:PORTA,fetch:h})};'
for x in conta:5601 passkey:5602; do n=${x%%:*}; (echo "${env_js/PORTA/${x##*:}}"; sed -E 's#"npm:(@[a-z]+/[a-z-]+)@[0-9]+#"\1#; s#https://api.brevo.com/v3/smtp/email#http://127.0.0.1:5600/brevo#' /home/claude/psicuidar/supabase/functions/$n/index.ts) > $n.local.ts; done
nohup bun shim.ts > shim.log 2>&1 & for n in conta passkey; do nohup bun $n.local.ts > $n.log 2>&1 & done
cd /home/claude/psicuidar; SUPABASE_URL=http://127.0.0.1:5600 SUPABASE_KEY=anon PORT=4173 nohup bun dist/index.tsx > /tmp/f/web.log 2>&1 &
sleep 2; curl -s localhost:4173/health; cat /tmp/f/*.log | head
