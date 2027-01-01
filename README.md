# PsiCuidar
Consultório de psicologia online para vários psicólogos. Sistema separado do PEPMH e do ConsultaOn: banco, servidor e código próprios.

## Quem usa
- **Psicólogo(a)**: cria conta e entra depois que a administração confere o CRP e aprova. Página própria, agenda, sessões recorrentes, sala de vídeo, prontuário, anotações restritas, documentos (Res. CFP 6/2019), contrato, financeiro com PIX e comprovante.
- **Paciente**: agenda, aceita o contrato, entra na sala, escreve o diário de humor, recebe documentos.
- **Master** (`mh.cuidarsaude@gmail.com`): aprova, suspende, redefine senha de psicólogo e vê a auditoria de uso. Não lê dado de paciente: a regra está nas políticas do banco (RLS).

## Publicar, desenvolver e testar
O passo a passo completo, as regras do sistema e as lições para outros projetos estão em [CLAUDE.md](CLAUDE.md).

Criação e desenvolvimento: Mh.cuidarsaude@gmail.com · Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO
