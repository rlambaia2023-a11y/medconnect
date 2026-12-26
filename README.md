# ConsultaOn
**Conecte seu consultório ao mundo.**

Plataforma de atendimento online para médicos autônomos, vendida por assinatura. Cada médico cria a conta, coloca nome, logomarca e cores, e ganha o link próprio de agendamento (`/#/m/<endereco>`). Sistema separado do PEPMH: banco, servidor e código próprios.

## Módulos
- **Apresentação** (`/#/`) para médicos, com cadastro em `/#/criar-conta` sujeito à aprovação do administrador master; depois de aprovado, teste grátis de 14 dias. A página mostra os planos com o preço de `billing_plans` (o mesmo que o master edita no painel).
- **Página do médico** (`/#/m/<endereco>`): foto, apresentação, tipos de consulta com valor, horários livres, cadastro obrigatório do paciente (nome, CPF, nascimento, e-mail, senha, WhatsApp), termo de teleconsulta (Res. CFM 2.314/2022) e aceite das condições de pagamento.
- **Área do paciente** (`/#/minha-area`): consultas, PIX, envio de comprovante (1ª/2ª parte), sala de espera, entrar na consulta, cancelar até 2 h antes, documentos do médico, envio de exames, pesquisa de atendimento (3 perguntas).
- **Painel do médico**: início com link, checklist e "Hoje no consultório virtual" (em atendimento, sala de espera, próximas), agenda semanal com bloqueios, consulta (pagamento, anotações, documentos, status), pacientes (ficha e nova senha), financeiro (conferir comprovantes), avaliações, marca e página (logo, foto, cores, textos, endereço do link), consultas e valores, horários, regras de pagamento (50%+50%, integral ou sem antecipação; prazos; cancelamento automático), sala reserva e meu plano (assinatura automática pelo Asaas). Sino de avisos.
- **Sala de vídeo própria** (`/#/sala/<id>`): WebRTC ponto a ponto, sinalização por WebSocket no próprio servidor (`/ws`), chat, microfone/câmera, trocar câmera, compartilhar tela, painel de anotações e "Finalizar consulta".
- **Painel master** (`/#/master`, conta `mh.cuidarsaude@gmail.com`): aprovar/recusar cadastros novos, consultórios, teste/ativo/suspenso, prorrogar, pago até, anotações e redefinir senha do médico.

## Aprovação de cadastro novo (desde 22/12/2026)
- Médico que se cadastra em `/#/criar-conta` volta para a tela de entrar com o aviso de que está **aguardando aprovação do administrador master**; tentando entrar antes da aprovação, vê a mesma mensagem e não entra. Recusado/desativado vê mensagem própria.
- O master aprova ou recusa em `/#/master` (filtro **Pendentes**, botões **Aprovar**/**Recusar**, ou em **Gerenciar → Aprovação do cadastro**). Ao aprovar, o médico entra normalmente e os 14 dias de teste começam na aprovação (pago até no futuro mantém **ativo**).
- Consultórios criados antes de 22/12/2026 e consultórios ativos nunca são travados por essa regra. O estado fica registrado em `clinics.master_notes` (campo que só o master altera, pelo gatilho `_guard_plan`). Testes: `node tests/aprovacao-cadastro.test.mjs`.
- **Trava também no banco (migração `013_aprovacao_no_banco.sql`, aditiva):** políticas restritivas barram a equipe pendente/recusada de ler ou escrever nos dados do consultório pela API direta, fecham a página pública para agendamento enquanto não aprova e liberam a leitura pública dos planos ativos para o preço da página de apresentação. Aplicar no Supabase (SQL Editor) — sem ela, vale só a trava da tela. As funções `conta`, `cobranca` e `google` também passaram a exigir consultório aprovado (master nunca é travado); republicar as três no Supabase para valer.

## Auditoria de acesso e uso (desde 26/12/2026)
- Tela **Auditoria e Uso** (`/#/auditoria`, só o master; atalho no menu Plataforma e no painel master), com filtro Hoje/7 dias/30 dias: médicos ativos, entradas recentes, falhas ao entrar, médicos mais ativos, consultas marcadas/canceladas por consultório, links compartilhados/gerados, cadastros recentes e aprovados que nunca entraram.
- Eventos gravados no banco (tabela `eventos_auditoria`, leitura só do master pela função `auditoria_resumo`): `login_sucesso`, `login_falha` (e-mail + motivo, nunca a senha), `logout`, `cadastro_criado/aprovado/recusado` (com quem fez), `agenda_aberta`, `tela_visitada` (telas principais da equipe), `consulta_marcada/cancelada` (gatilho no banco, só IDs internos e origem) e `link_compartilhado/gerado`. Nunca nome, telefone ou qualquer dado de paciente; IP só como hash. Falha ao registrar nunca quebra login, agenda ou consulta.
- **Aplicar a migração `supabase/migrations/014_auditoria_uso.sql`** no Supabase (SQL Editor, projeto medconecta): aditiva e idempotente, completa sozinha uma tabela parcial antiga. Sem ela, a tela avisa que o registro falta e nada é gravado. Retenção de ~180 dias, com limpeza manual pelo botão na tela (sem rotina nova). Testes: `node tests/auditoria-uso.test.mjs` e, com `@electric-sql/pglite` instalado, `node tests/auditoria-pg.test.mjs` (Postgres real descartável).

## Status da consulta
Aguardando confirmação de pagamento → Confirmado (quando o consultório confirma o mínimo: 50% ou integral) → Em andamento (ao atender) → Consulta finalizada. Também: Cancelada (pelo paciente, pelo consultório ou automática por falta de comprovante) e Faltou.

## Arquitetura
- Front-end em JavaScript puro (`src/`), `python3 scripts/build.py` gera um único servidor Bun em `dist/index.tsx`.
- Banco/login/arquivos: Supabase, projeto `medconecta` (`vfmejfpkmmthswqbvhst`, sa-east-1). Migrações em `supabase/migrations`, função `conta` (cadastro já confirmado e troca de senha) em `supabase/functions/conta`.
- Rotina a cada minuto (pg_cron `medconecta_auto_jobs`): cancela consultas sem comprovante no prazo e encerra atendimentos esquecidos.
- Hospedagem: Railway (Dockerfile).

## Variáveis de ambiente (Railway)
- `SUPABASE_URL=https://vfmejfpkmmthswqbvhst.supabase.co`
- `SUPABASE_KEY` = chave publicável do projeto
- `ICE_SERVERS` (opcional) = JSON com servidores TURN, ex.: `[{"urls":"stun:stun.l.google.com:19302"},{"urls":"turn:relay.exemplo.com:3478","username":"u","credential":"s"}]`. Sem TURN a chamada funciona na maioria das redes; redes muito fechadas (algumas operadoras/empresas) precisam de TURN.
- `CANONICAL_HOST` (opcional) = domínio próprio.

## Cobrança da assinatura (Asaas)
- Planos em `billing_plans` (mensal R$ 99, anual R$ 990; editáveis no painel master). O médico assina em **Meu plano** (CPF/CNPJ, nome, e-mail) e paga por PIX, boleto ou cartão na página do Asaas.
- Função `cobranca` (Supabase): cria cliente e assinatura, troca plano, cancela e recebe o webhook. A primeira cobrança vence no fim do teste grátis.
- Pagamento confirmado → consultório `ativo` e "pago até" estendido. Rotina diária (`consultaon_billing_daily`): avisa no vencimento e 3 dias antes do fim do teste; suspende após 5 dias de atraso.
- Segredos (Supabase → Edge Functions → Secrets): `ASAAS_API_KEY` e `ASAAS_ENV` (`sandbox` ou `production`). Depois, no master, clicar em **Configurar webhook no Asaas**.

## Desenvolvimento
```bash
python3 scripts/build.py
SUPABASE_URL=... SUPABASE_KEY=... PORT=4173 bun dist/index.tsx
```

Ideia e Criação: HarrisonCosta@2026
