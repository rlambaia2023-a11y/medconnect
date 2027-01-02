# PsiCuidar: guia do projeto

Guia para continuar o PsiCuidar e para usar como base em projetos novos. As partes 1 a 8 tratam deste sistema. As partes 9 e 10 servem para qualquer outro.

Repositório público: nunca escrever aqui senha, chave, token ou dado de paciente.

## 1. O que é

Consultório de psicologia online para vários psicólogos, com agenda, prontuário, vídeo e área do paciente.

- **No ar:** https://psicuidar-web-production.up.railway.app
- **Código:** repositório `medconnect`, branch `psicuidar`. Enviar para esse branch publica sozinho no Railway, em cerca de 2 minutos.
- **Banco:** projeto Supabase `psicuidar` (São Paulo).
- **Idioma:** tudo em português do Brasil, na tela e na comunicação.
- **Créditos no rodapé:** criação e desenvolvimento, Mh.cuidarsaude@gmail.com; ideia, Fábio Ribeiro Araújo, psicólogo. Podem ser editados na administração.

É separado do PEPMH e do ConsultaOn. O ConsultaOn mora no mesmo repositório, no branch `medconecta`. Mudança em um não entra no outro.

## 2. Quem usa e o que cada um vê

| Perfil | Pode | Não pode |
|---|---|---|
| Psicólogo(a) | Cuidar dos próprios pacientes, agenda, prontuário e página | Ver paciente de outro sem aprovação; mudar o próprio CRP |
| Paciente | Agendar, aceitar contrato, entrar na sala, escrever o diário, receber documentos | Ver prontuário ou qualquer dado de outro paciente |
| Administração (master) | Aprovar psicólogos, pôr CRP, mudar identidade, ver acessos, aprovar compartilhamento, cadastrar paciente para um psicólogo | Ler paciente (nem o que ela mesma cadastrou), prontuário, anamnese ou documento |

Quem garante isso é o banco (RLS), não a tela.

## 3. Regras que não mudam

- Cadastro de psicólogo nasce pendente. Só a administração aprova, e sem CRP o banco recusa.
- Terminado o cadastro, o sistema volta na hora para a tela de entrar, com o e-mail preenchido e o aviso certo.
- Sair leva na hora para a tela de entrar, em todas as abas, e apaga a cópia deste aparelho.
- Todo paciente pertence a um consultório. Quem cadastra é o psicólogo ou a administração; a administração escolhe quem atende, não lê a ficha depois e nunca recebe o link de acesso do paciente.
- Cadastro de paciente não se apaga pela tela: arquiva. O prontuário tem prazo legal de guarda.
- Um usuário nunca vê nada do outro.
- Paciente só é compartilhado entre psicólogos se quem atende pedir e a administração aprovar, um a um ou todos. O colega só lê. Anotação restrita, arquivo, diário e financeiro nunca são compartilhados.
- A administração vê um código no lugar do nome do paciente no pedido de compartilhamento.
- Consultório nunca troca a senha de master, de outro psicólogo ou de paciente que também usa outro consultório.
- Anotação restrita fica separada do prontuário e fora da cópia entregue ao paciente (Resolução CFP 1/2009).
- Contrato do atendimento online segue a Resolução CFP 9/2024; documentos seguem a 6/2019.
- Toda tela precisa caber em celular, tablet e computador, em pé e deitada.
- O sistema precisa continuar funcionando sem internet.

## 4. Como é feito

JavaScript puro, sem framework. `scripts/build.py` junta tudo em `dist/index.tsx`, um servidor Bun único que entrega a página, os ícones, as páginas legais e a sinalização do vídeo.

| Onde | O quê |
|---|---|
| `src/core.js` | Utilitários, acesso ao Supabase, login, roteador, janelas |
| `src/offline.js` | Cópia cifrada no aparelho, fila de envio, conflitos |
| `src/shell.js` | Topo, menu, avisos |
| `src/pages-login.js` | Entrar, biometria, esqueci a senha, confirmar e-mail |
| `src/pages-public.js` | Apresentação, cadastro, página do psicólogo, agendamento |
| `src/pages-patient.js` | Área do paciente |
| `src/pages-staff.js` | Painel, agenda, pacientes, consulta, financeiro |
| `src/pages-paciente-form.js` | Cadastrar e editar paciente (psicólogo e administração) |
| `src/pages-clinico.js` | Ficha, anamnese, prontuário, documentos, PDF |
| `src/pages-share.js` | Compartilhamento e aprovação |
| `src/pages-config.js` | Configurações do consultório e administração |
| `src/pages-auditoria.js` | Quem entrou |
| `src/pages-room.js`, `pages-test.js` | Sala de vídeo e teste de câmera |
| `src/styles.css` | Estilos; as regras gerais de ajuste à tela ficam no fim |
| `src/sw.js` | Abre o sistema sem internet |
| `supabase/migrations/` | Banco, em ordem numérica |
| `supabase/functions/conta` | Contas, senhas, convites, códigos por e-mail |
| `supabase/functions/passkey` | Face ID e biometria |
| `tests/` | Testes (parte 7) |

`dist/` é gerado, mas vai para o repositório: rode `python3 scripts/build.py` antes de gravar.

**Padrões do código:** tela nova é `route('/caminho', fn, { need })`; botão é `data-act` com `act()`; formulário é `data-form` com `onForm()`. Texto de usuário entra sempre por `html\`\``, que já protege contra código malicioso.

## 5. Banco

| Migração | O que faz |
|---|---|
| 001 | Base: tabelas, RLS, agenda, pagamento, arquivos |
| 002 | Auditoria de acesso, só metadado |
| 003 | CRP posto pela administração |
| 004 | Identidade editável e histórico de alterações |
| 005 | Google Meet como sala |
| 006 | Códigos por e-mail, biometria, anamnese, compartilhamento |
| 007 | Índices e regras de acesso mais rápidas |
| 008 | Cadastro completo do paciente, arquivar, contagem para a administração |

- Tabela nova: ligar RLS, tirar permissão do anônimo, criar índice em cada ligação.
- Função `security definer`: fixar `search_path`, conferir quem chama e revogar de `public`.
- Nas regras, escrever `(select auth.uid())`, para calcular uma vez por consulta.
- O compartilhamento não afrouxa as tabelas: sai só pela função `compartilhado_abrir`, que confere a aprovação a cada abertura.
- Migração já aplicada não se edita. Crie a próxima.

## 6. Publicar

Nesta ordem: **banco, funções, site.** O site novo pode depender do banco novo.

1. Rodar os testes.
2. Aplicar a migração no Supabase.
3. Publicar as funções alteradas, com `verify_jwt` desligado (cada ação confere o login por conta própria). No ar, elas importam o arquivo do GitHub fixado em um commit: mudou a função, publique de novo com o commit novo.
4. Enviar o branch `psicuidar` e esperar o Railway terminar.
5. Abrir o site e conferir.

| Variável | Onde | Para quê |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_KEY` | Railway | Banco e chave publicável |
| `METERED_DOMAIN` + `METERED_API_KEY`, ou `CF_TURN_KEY_ID` + `CF_TURN_API_TOKEN` | Railway | Vídeo em redes fechadas (TURN), opcional |
| `CANONICAL_HOST` | Railway | Domínio próprio, opcional |
| `BREVO_API_KEY`, `BREVO_SENDER` | Segredos do Supabase | E-mails e códigos de 6 números |
| `SITE_URL` | Segredos do Supabase | Endereço do site; obrigatório ao trocar de domínio |

Ao trocar de domínio, as biometrias ativadas deixam de valer e cada pessoa ativa de novo.

A conta master é criada direto no painel do Supabase, nunca pelo site.

## 7. Testes

Rodam em Postgres local, com as regras de acesso valendo e um simulador do Supabase (`shim.ts`). Nunca usam o banco real.

| Arquivo | Confere |
|---|---|
| `e2e.mjs` | Uso completo: cadastro, agenda, vídeo, anamnese, sigilo, compartilhamento, login, administração |
| `offline.mjs` | Trabalhar sem internet, recarregar, sincronizar, resolver conflito, apagar ao sair |
| `telas.mjs` | Se cabe em 16 tamanhos de tela |
| `carga.sql`, `mede.sh` | Velocidade com 20 mil pacientes e 200 mil sessões |

Como rodar: copiar `tests/` para `/tmp/f`, instalar ali `playwright-core`, `@supabase/supabase-js` e `@simplewebauthn/server`, rodar `bash up.sh` e depois `node e2e.mjs`. Rodar `up.sh` de novo antes de cada teste, porque ele zera o banco. Os caminhos dentro do `up.sh` apontam para `/home/claude/psicuidar`: ajuste se o projeto estiver em outro lugar.

Último resultado, em 01/01/2027: 169 certas no uso completo, 34 no modo sem internet, nenhuma falha, e nenhum problema de tela.

## 8. Situação em 01/01/2027

**Pronto e no ar:** tudo o que está descrito acima.

**Falta:**
- Ligar o e-mail (chave da Brevo). Até lá, "Esqueci minha senha" só orienta com quem falar. Depois de ligado, cadastro novo passa a confirmar o e-mail.
- Criar o link do Google Meet. O melhor é cada psicólogo usar o da própria conta, porque é ela que autoriza a entrada.
- Testar vídeo entre dois celulares em redes diferentes. Se falhar, configurar o TURN.
- Testar Face ID e modo avião em aparelho de verdade.

**Ideias ainda não aprovadas:** Google Agenda e acesso de secretária.

## 9. Lições para os próximos projetos

**Segurança**
- Sigilo se garante no banco. Esconder botão não protege nada.
- Teste o ataque, não só o uso: tente ler, gravar e trocar senha como outro usuário.
- Não deixe ninguém definir a senha de uma conta que já existia antes do convite. Essa falha veio do sistema usado como base.
- "Esqueci a senha" responde igual com ou sem conta, limita envios e queima o código depois de 5 erros.
- Ao copiar um sistema como base, copie também a desconfiança: revise o que veio junto.

**Sem internet**
- Cifre a cópia no aparelho e apague ao sair da conta.
- Internet travada é pior que sem internet: toda chamada precisa de tempo limite.
- Guarde o valor original de cada campo. Sem isso, não dá para saber se houve conflito.
- Não recarregue a tela enquanto a pessoa digita.
- Cada endereço guarda a própria página. Guardar qualquer uma no lugar da inicial estraga o aplicativo.

**Telas**
- Use `minmax(0, 1fr)` nas grades. Com `1fr` puro, um e-mail comprido empurra a tela.
- Campo com letra menor que 16px faz o iPhone dar zoom.
- Botão para dedo precisa de 40px ou mais.
- Use `100dvh` e `env(safe-area-inset-*)` para a barra do navegador e o recorte da câmera.
- Teste com nome, e-mail e clínica bem compridos. Com dado curto, tudo cabe.
- Medição automática não basta: olhe as fotos também.

**Banco**
- O Postgres não cria índice sozinho nas ligações entre tabelas.
- Meça com volume. Com dez linhas, tudo parece rápido.
- Dá para provar o sigilo no banco real sem deixar rastro: um bloco que cria os dados, confere e termina em erro proposital desfaz tudo.

**Entrega**
- Texto de tela simples. Se a frase precisa de explicação, troque a frase.
- Diga o que não foi testado.

## 10. Começar um sistema novo a partir deste

1. Copiar o código para um repositório próprio, com banco e servidor próprios.
2. Trocar nome, cores, logomarca (`scripts/make_logo.py`) e textos legais. Procurar por `PsiCuidar` e pelo prefixo `psi_` em todo o código.
3. Trocar o e-mail master em `001_base.sql`.
4. Rever as regras da profissão: conselho, documentos, prazo de guarda.
5. Redesenhar o que é próprio da área (anamnese, modelos de documento, tipos de sessão).
6. Aplicar as migrações em ordem e publicar funções e site.
7. Adaptar e rodar os testes antes de mostrar a alguém.
8. Atualizar este guia ao fim de cada etapa.

### Pedido pronto para colar

> Leia o CLAUDE.md inteiro antes de mexer. Quero um sistema novo de [área], chamado [nome], com base neste. Use repositório, banco e servidor novos e não altere o PsiCuidar. Mantenha o sigilo no banco, o modo sem internet e o ajuste a todas as telas. Pergunte o que faltar sobre as regras da profissão, teste como cada tipo de usuário e diga o que ficou sem testar.
