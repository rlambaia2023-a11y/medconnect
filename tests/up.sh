B=$(ls -d /usr/lib/postgresql/*/bin); D=/tmp/pgpsi; id postgres >/dev/null
if ! $B/pg_isready -h 127.0.0.1 -p 5544 -q; then rm -rf $D; install -d -o postgres $D; su postgres -c "$B/initdb -D $D -A trust >/dev/null; $B/pg_ctl -D $D -o '-p 5544 -k /tmp' -l $D/log -w start >/dev/null"; fi
X="psql -h 127.0.0.1 -p 5544 -U postgres -v ON_ERROR_STOP=1 -q"
pkill -f '^bun '; sleep .5
$X -c "drop database if exists psi with (force)" -c "create database psi"; M=/home/claude/psicuidar/supabase/migrations
$X -d psi -f /tmp/f/stub.sql && $X -d psi -f <(grep -v "create extension" $M/001_base.sql) && $X -d psi -f $M/002_auditoria_uso.sql && $X -d psi -f $M/003_crp_pelo_administrador.sql && $X -d psi -f $M/004_administracao.sql && $X -d psi -f $M/005_sala_google_meet.sql || exit 1
cd /tmp/f; (echo 'const Deno:any={env:{get:(k:string)=>({SUPABASE_URL:"http://127.0.0.1:5600",SUPABASE_SERVICE_ROLE_KEY:"service",SITE_URL:"http://localhost:4173"} as any)[k]},serve:(h:any)=>Bun.serve({port:5601,fetch:h})};'; sed 's/npm:@supabase/@supabase/;s/supabase-js@2/supabase-js/' /home/claude/psicuidar/supabase/functions/conta/index.ts) > conta.local.ts
nohup bun shim.ts > shim.log 2>&1 & nohup bun conta.local.ts > conta.log 2>&1 &
cd /home/claude/psicuidar; SUPABASE_URL=http://127.0.0.1:5600 SUPABASE_KEY=anon PORT=4173 nohup bun dist/index.tsx > /tmp/f/web.log 2>&1 &
sleep 2; curl -s localhost:4173/health; cat /tmp/f/*.log | head
