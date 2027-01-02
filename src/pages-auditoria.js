/* ===== PsiCuidar · Auditoria e Uso (só o master) =====
   Quem entrou, quem tentou e não conseguiu, cadastros e uso dos psicólogos.
   Os dados vêm da função auditoria_resumo no banco (migração 002), que só
   responde para o master. Sem a migração aplicada, a tela avisa e mostra o
   erro real, sem fingir que está registrando. */
const AUD_TIPO = {
  login_sucesso: 'Entrou', login_falha: 'Falha ao entrar', logout: 'Saiu',
  cadastro_criado: 'Cadastro recebido', cadastro_aprovado: 'Cadastro aprovado',
  cadastro_recusado: 'Cadastro recusado', agenda_aberta: 'Agenda aberta',
  tela_visitada: 'Tela visitada', consulta_marcada: 'Sessão marcada',
  consulta_cancelada: 'Sessão cancelada', link_compartilhado: 'Link compartilhado',
  link_gerado: 'Link gerado',
  identidade_alterada: 'Identidade alterada', cadastro_editado: 'Cadastro editado', email_alterado: 'E-mail trocado',
  cadastro_excluido: 'Cadastro excluído', psicologo_criado: 'Psicólogo(a) cadastrado(a)', senha_redefinida: 'Senha redefinida',
  paciente_cadastrado: 'Paciente cadastrado pela administração', compartilhamento_aprovado: 'Compartilhamento aprovado', compartilhamento_recusado: 'Compartilhamento recusado', compartilhamento_encerrado: 'Compartilhamento encerrado', compartilhado_aberto: 'Paciente compartilhado aberto',
};
const AUD_MOTIVO = {
  credenciais: 'e-mail ou senha incorretos', aguardando_aprovacao: 'aguardando aprovação',
  cadastro_recusado: 'cadastro recusado/desativado', sem_conexao: 'sem conexão',
};
const audLista = (itens, linha, vazio) => itens?.length
  ? html`<div class="list">${itens.map(linha)}</div>`
  : html`<p class="muted small">${vazio}</p>`;

route('/auditoria', async (_, q) => {
  const dias = [1, 7, 30].includes(+q.get('d')) ? +q.get('d') : 1;
  const seg = html`<div class="seg">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(([d, l]) => html`<a class="${dias === d ? 'on' : ''}" href="#/auditoria?d=${d}">${l}</a>`)}</div>`;
  let r;
  try {
    r = await db.rpc('auditoria_resumo', { p_dias: dias });
  } catch (e) {
    return html`${admHead('#/auditoria')}
      <div class="card"><h2>Registro ainda não ligado no banco</h2>
        <p>Para começar a registrar acessos e uso, falta aplicar a migração
        <code>supabase/migrations/002_auditoria_uso.sql</code> no Supabase do PsiCuidar
        (projeto psicuidar → SQL Editor → colar o arquivo inteiro → Run).
        Ela é aditiva e pode ser rodada de novo sem efeito colateral.</p>
        <p class="small muted">Enquanto isso, o sistema funciona normalmente e nenhum evento é gravado.
        Erro devolvido pelo banco: <code>${e.message}</code></p></div>`;
  }
  const t = r.totais || {};
  const kpi = (l, v) => html`<div class="card kpi"><div class="l">${l}</div><div class="v">${v ?? 0}</div></div>`;
  return html`${admHead('#/auditoria')}
    ${seg}
    ${(r.avisos || []).length ? html`<div class="banner bad">Parte do resumo não carregou: ${r.avisos.map(a => `${a.bloco} (${a.erro})`).join(' · ')}</div>` : ''}
    <div class="grid g4" style="margin-bottom:14px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">
      ${kpi('Psicólogos ativos', t.ativos)}${kpi('Entradas', t.logins)}${kpi('Falhas ao entrar', t.falhas)}
      ${kpi('Sessões marcadas', t.marcadas)}${kpi('Sessões canceladas', t.canceladas)}
      ${kpi('Links compartilhados/gerados', t.links)}${kpi('Cadastros novos', t.cadastros)}
      ${kpi('Cadastros aprovados', t.aprovados)}${kpi('Agenda aberta', t.agenda)}
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Psicólogos mais ativos</h2>
        ${audLista(r.mais_ativos, m => html`<div class="li"><span class="grow"><span class="t">${m.email}</span><span class="tiny muted">${m.papel} · ${m.logins} entrada(s) · último uso ${fDT(m.ultimo)}</span></span><span class="pill">${m.eventos} eventos</span></div>`, 'Nenhum uso de psicólogo(a) no período.')}</div>
      <div class="card"><h2>Entradas recentes</h2>
        ${audLista(r.logins_recentes, m => html`<div class="li"><span class="grow"><span class="t">${m.email || '(paciente)'}</span><span class="tiny muted">${m.papel || ''}${m.dispositivo ? ' · ' + m.dispositivo : ''}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Ninguém entrou no período.')}</div>
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Falhas ao entrar</h2>
        ${audLista(r.falhas_por_email, m => html`<div class="li"><span class="grow"><span class="t">${m.email}</span><span class="tiny muted">última ${fDT(m.ultima)}</span></span><span class="pill ${m.falhas >= 5 ? 'bad' : 'warn'}">${m.falhas} falha(s)</span></div>`, 'Nenhuma falha no período.')}
        ${r.falhas_recentes?.length ? html`<h3 class="sub">Últimas tentativas</h3>${audLista(r.falhas_recentes.slice(0, 10), m => html`<div class="li"><span class="grow"><span class="t">${m.email || '—'}</span><span class="tiny muted">${AUD_MOTIVO[m.motivo] || m.motivo || ''}${m.dispositivo ? ' · ' + m.dispositivo : ''}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, '')}` : ''}</div>
      <div class="card"><h2>Sessões por consultório</h2>
        ${audLista(r.consultas_por_consultorio, m => html`<div class="li"><span class="grow"><span class="t">${m.consultorio}</span><span class="tiny muted">${m.medico || ''}</span></span><span class="pill ok">${m.marcadas} marcada(s)</span><span class="pill ${m.canceladas ? 'warn' : ''}">${m.canceladas} cancelada(s)</span></div>`, 'Nenhuma sessão marcada ou cancelada no período.')}</div>
    </div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Cadastros recentes</h2>
        ${audLista(r.cadastros_recentes, m => html`<div class="li"><span class="grow"><span class="t">${AUD_TIPO[m.tipo] || m.tipo} · ${m.consultorio || m.cadastro || m.quem || ''}</span><span class="tiny muted">${m.medico ? m.medico + ' · ' : ''}${m.tipo === 'cadastro_criado' ? (m.quem || '') : 'por ' + (m.quem || '—')}</span></span><span class="tiny muted">${fDT(m.criado_em)}</span></div>`, 'Nenhum cadastro no período.')}</div>
      <div class="card"><h2>Aprovados que nunca entraram</h2>
        ${audLista(r.nunca_entraram, m => html`<div class="li"><span class="grow"><span class="t">${m.consultorio}</span><span class="tiny muted">${m.medico || ''} · ${m.email || ''} · criado em ${fDate(m.criado_em)}</span></span></div>`, 'Todo consultório aprovado já entrou ao menos uma vez.')}</div>
    </div>
    <div class="card"><h2>Uso por tipo de evento</h2>
      ${audLista(r.por_tipo, m => html`<div class="li"><span class="grow"><span class="t">${AUD_TIPO[m.tipo] || m.tipo}</span></span><span class="pill">${m.total}</span></div>`, 'Nenhum evento no período.')}</div>
    <div class="card"><h2>Guardado por quanto tempo</h2>
      <p class="small muted">Os eventos ficam guardados por cerca de 180 dias, só com metadado
      (quem, o quê, quando): sem senha, sem token e sem nome, telefone ou qualquer dado de paciente.
      Entradas de pacientes aparecem só como “(paciente)”, sem nome, por sigilo.
      A limpeza dos eventos antigos é manual, por este botão.</p>
      <button class="btn" data-act="audLimpar">Limpar eventos com mais de 180 dias</button></div>`;
}, { need: 'master' });
act('audLimpar', async () => {
  if (!await confirmBox('Apagar os eventos de auditoria com mais de 180 dias? Os recentes continuam.', 'Limpar')) return;
  const n = await db.rpc('auditoria_limpar_antigos', {});
  toast(Number(n) ? `${n} evento(s) antigo(s) removido(s).` : 'Nenhum evento com mais de 180 dias.', 'ok');
  router();
});
