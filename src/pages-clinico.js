/* ===== PsiCuidar · prontuário psicológico, documentos (Res. CFP 6/2019) e PDF ===== */

/* ---------- gerador de PDF mínimo, feito no próprio aparelho: o texto clínico não passa por outro serviço ---------- */
const WIN = { 0x20ac: 0x80, 0x201a: 0x82, 0x201e: 0x84, 0x2026: 0x85, 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2122: 0x99, 0x2080: 0x30, 0x2081: 0x31, 0x2082: 0x32 };
const winByte = ch => { const c = ch.codePointAt(0); if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) return c; return WIN[c] ?? 0x3f; };
const pdfStr = s => { let o = ''; for (const ch of String(s)) { const b = winByte(ch); const c = String.fromCharCode(b); o += c === '(' || c === ')' || c === '\\' ? '\\' + c : c; } return '(' + o + ')'; };
const FONTS = { r: 'F1', b: 'F2', i: 'F3', bi: 'F4' };
const FONTCSS = { r: '', b: 'bold ', i: 'italic ', bi: 'italic bold ' };
const _mctx = document.createElement('canvas').getContext('2d');
const textW = (s, size, st = 'r') => { _mctx.font = `${FONTCSS[st]}100px Arial, Helvetica, "Liberation Sans", sans-serif`; return _mctx.measureText(s).width / 100 * size; };
const hex2rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };
class MiniPDF {
  constructor() { this.W = 595.28; this.H = 841.89; this.pages = []; this.images = []; this.addPage(); }
  addPage() { this.cur = []; this.pages.push(this.cur); }
  text(x, y, s, size = 11, st = 'r', color = '#111111') { this.cur.push(`BT ${hex2rgb(color)} rg /${FONTS[st]} ${size} Tf ${x.toFixed(2)} ${(this.H - y).toFixed(2)} Td ${pdfStr(s)} Tj ET`); }
  line(x1, y1, x2, y2, w = 0.6, color = '#999999') { this.cur.push(`${hex2rgb(color)} RG ${w} w ${x1.toFixed(2)} ${(this.H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H - y2).toFixed(2)} l S`); }
  rect(x, y, w, h, lw = 0.6, color = '#333333') { this.cur.push(`${hex2rgb(color)} RG ${lw} w ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`); }
  image(jpeg, iw, ih, x, y, w, h) { const n = this.images.push({ jpeg, iw, ih }); this.cur.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} cm /Im${n} Do Q`); }
  output() {
    const enc = new TextEncoder(); const chunks = []; let len = 0; const offs = [];
    const push = s => { const b = typeof s === 'string' ? Uint8Array.from(s, c => c.charCodeAt(0) & 255) : s; chunks.push(b); len += b.length; };
    const objs = []; const add = (body) => objs.push(body) ; // body: string or [string, bytes, string]
    add('<< /Type /Catalog /Pages 2 0 R >>'); add(null); // 2 = pages (filled later)
    const fontIds = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'].map(n => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`));
    const imgIds = this.images.map(im => add([`<< /Type /XObject /Subtype /Image /Width ${im.iw} /Height ${im.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>\nstream\n`, im.jpeg, '\nendstream']));
    const res = `<< /Font << ${fontIds.map((id, i) => `/F${i + 1} ${id} 0 R`).join(' ')} >> /XObject << ${imgIds.map((id, i) => `/Im${i + 1} ${id} 0 R`).join(' ')} >> >>`;
    const pageIds = this.pages.map(ops => { const content = ops.join('\n'); const bytes = Uint8Array.from(content, c => c.charCodeAt(0) & 255); const cid = add([`<< /Length ${bytes.length} >>\nstream\n`, bytes, '\nendstream']); return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources ${res} /Contents ${cid} 0 R >>`); });
    objs[1] = `<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
    const info = add(`<< /Producer (PsiCuidar) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
    push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    objs.forEach((body, i) => { offs[i] = len; push(`${i + 1} 0 obj\n`); if (Array.isArray(body)) body.forEach(push); else push(body); push('\nendobj\n'); });
    const xref = len; push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
    push(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const out = new Uint8Array(len); let p = 0; chunks.forEach(c => { out.set(c, p); p += c.length; }); return out;
  }
}

async function logoJpeg(url, maxH = 140) {
  if (!url) return null;
  try {
    const b = await (await fetch(url)).blob(), u = URL.createObjectURL(b), img = new Image(); img.src = u; await img.decode();
    const w0 = img.naturalWidth || 360, h0 = img.naturalHeight || 120, k = maxH / h0, cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
    return { bytes: Uint8Array.from(atob(cv.toDataURL('image/jpeg', .92).split(',')[1]), c => c.charCodeAt(0)), w: cv.width, h: cv.height };
  } catch { return null; }
}
/* texto simples: linha começando com "# " vira título de seção */
async function textPdf({ title, body, sign = true, footer = '', date = new Date() }) {
  const c = S.clinic, pdf = new MiniPDF(), M = 56, W = pdf.W - 2 * M, size = 11.5, lh = 17, brand = c.color_primary, logo = await logoJpeg(db.publicUrl(c.logo_path));
  const wrap = (s, st = 'r', sz = size) => { const out = []; let cur = ''; for (const w of String(s).split(/\s+/)) { let word = w; const t = cur ? cur + ' ' + word : word; if (textW(t, sz, st) <= W) { cur = t; continue; } if (cur) out.push(cur); cur = ''; while (textW(word, sz, st) > W) { let n = word.length; while (textW(word.slice(0, n), sz, st) > W) n--; out.push(word.slice(0, n)); word = word.slice(n); } cur = word; } if (cur) out.push(cur); return out; };
  const head = () => {
    let y = 44; if (logo) { const w = Math.min(190, logo.w * 42 / logo.h); pdf.image(logo.bytes, logo.w, logo.h, M, y, w, w * logo.h / logo.w); } else pdf.text(M, y + 20, c.name, 15, 'b', brand);
    const R = (s, yy, sz, st, col) => s && pdf.text(pdf.W - M - textW(s, sz, st), yy, s, sz, st, col);
    R(c.doctor_name, y + 14, 11, 'b', '#222222'); R(c.council, y + 28, 9.5, 'r', '#555555');
    pdf.line(M, 100, pdf.W - M, 100, 1.1, brand); return 130;
  };
  let y = head(); const need = h => { if (y + h > pdf.H - 78) { pdf.addPage(); y = head(); } };
  for (const l of wrap(title.toUpperCase(), 'b', 14)) { pdf.text((pdf.W - textW(l, 14, 'b')) / 2, y, l, 14, 'b'); y += 19; } y += 14;
  for (const raw of String(body).split('\n')) {
    const s = raw.trim(); if (!s) { y += 8; continue; }
    if (s.startsWith('# ')) { need(56); y += 6; for (const l of wrap(s.slice(2), 'b', 12)) { pdf.text(M, y, l, 12, 'b', brand); y += 18; } continue; }
    for (const l of wrap(s)) { need(lh); pdf.text(M, y, l, size); y += lh; }
  }
  if (sign) {
    need(150); y += 26; const dt = `${c.address ? c.address + ', ' : ''}${new Date(date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    for (const l of wrap(dt, 'r', 10.5)) { pdf.text(pdf.W - M - textW(l, 10.5), y, l, 10.5); y += 15; }
    y += 52; const cx = pdf.W / 2; pdf.line(cx - 130, y, cx + 130, y, .7, '#222222'); pdf.text(cx - textW(c.doctor_name, 11, 'b') / 2, y + 15, c.doctor_name, 11, 'b'); const cr = 'Psicólogo(a) · ' + (c.council || ''); pdf.text(cx - textW(cr, 9.5) / 2, y + 29, cr, 9.5, 'r', '#444444');
  }
  const n = pdf.pages.length; pdf.pages.forEach((pg, k) => { pdf.cur = pg; pdf.line(M, pdf.H - 56, pdf.W - M, pdf.H - 56, .5, '#bbbbbb'); wrap(footer, 'r', 8).slice(0, 2).forEach((l, q) => pdf.text(M, pdf.H - 44 + q * 10, l, 8, 'r', '#666666')); const t = `${k + 1}/${n}`; pdf.text(pdf.W - M - textW(t, 8), pdf.H - 24, t, 8, 'r', '#666666'); });
  return new Blob([pdf.output()], { type: 'application/pdf' });
}
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .-]+/g, ' ').trim() + '.pdf'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

/* ---------- modelos: estrutura mínima de cada documento na Resolução CFP nº 6/2019 ---------- */
const SIGILO = 'Documento de caráter sigiloso, emitido conforme a Resolução CFP nº 6/2019. Não pode ser usado para fim diferente do indicado.';
const ident = (p, fim = '[finalidade do documento]') => `# 1. Identificação\nPessoa atendida: ${pname(p)}\nSolicitante: [quem pediu o documento]\nFinalidade: ${fim}\nAutor(a): ${S.clinic.doctor_name}, ${S.clinic.council || 'CRP'}`;
const MODELOS = {
  declaracao: ['Informa comparecimento, dias e horários. Não pode citar sintoma, situação ou estado psicológico.', (p, l) => `Declaro, para [finalidade], que ${pname(p)} ${l ? `compareceu a sessão de atendimento psicológico on-line em ${fDate(l.starts_at)}, das ${fTime(l.starts_at)} às ${fTime(l.ends_at)}.` : 'está em acompanhamento psicológico on-line sob minha responsabilidade, às [dias e horários].'}`],
  atestado: ['Certifica uma condição psicológica, com base em avaliação. O texto vai corrido, num parágrafo só, para não deixar espaço em branco.', p => `Atesto, a pedido de [solicitante] e para fins de [finalidade], que ${pname(p)} foi avaliado(a) por mim e apresenta [condição psicológica], necessitando de [afastamento ou dispensa, se for o caso] por [período].`],
  relatorio: ['Comunica o trabalho feito ou em andamento. Não traz resultado de avaliação psicológica: para isso, use o laudo.', p => `${ident(p)}\n\n# 2. Descrição da demanda\n\n\n# 3. Procedimento\n\n\n# 4. Análise\n\n\n# 5. Conclusão\n`],
  relatorio_multi: ['Feito com outros profissionais. Cada um responde pela sua parte, e o sigilo de cada área é mantido.', p => `${ident(p)}\nOutros profissionais: [nome, categoria e registro]\n\n# 2. Descrição da demanda\n\n\n# 3. Procedimento\n\n\n# 4. Análise\n\n\n# 5. Conclusão\n`],
  laudo: ['Resultado de um processo de avaliação psicológica. Precisa de referências e de prazo de validade.', p => `${ident(p)}\n\n# 2. Descrição da demanda\n\n\n# 3. Procedimento\n\n\n# 4. Análise\n\n\n# 5. Conclusão\n\n\nValidade deste laudo: [prazo]\n\n# 6. Referências\n`],
  parecer: ['Responde a uma questão técnica. Não é resultado de avaliação nem de intervenção.', p => `${ident(p)}\n\n# 2. Descrição da demanda\n\n\n# 3. Análise\n\n\n# 4. Conclusão\n\n\n# 5. Referências\n`],
  encaminhamento: ['Conte só o necessário para a continuidade do cuidado.', p => `À(Ao) [profissional ou serviço],\n\nEncaminho ${pname(p)}, em acompanhamento psicológico comigo, para [avaliação ou serviço].\n\nMotivo: \n\nFico à disposição para conversar sobre o caso, com a autorização da pessoa atendida.`],
};

/* ---------- ficha do paciente ---------- */
const RST = { avaliacao_inicial: 'Avaliação inicial', em_acompanhamento: 'Em acompanhamento', pausa: 'Em pausa', encerrado: 'Encerrado', encaminhado: 'Encaminhado' };
const RF = [['demand', 'Avaliação da demanda e objetivos do trabalho', 'O que trouxe a pessoa e o que vocês combinaram buscar.'], ['background', 'História e contexto', 'Família, trabalho, saúde, tratamentos e medicações em uso.'], ['plan', 'Procedimentos e plano', 'Abordagem, frequência e técnicas.'], ['network', 'Rede de cuidado e urgência', 'Encaminhamentos, contatos com a rede de proteção, notificações e plano combinado para momentos de crise.'], ['closure', 'Encaminhamento ou encerramento', 'Como e por que terminou, e para onde seguiu.']];
const AN = [['queixa', 'Queixa principal', 'Com as palavras da pessoa, o que a trouxe.'], ['historia_queixa', 'História da queixa', 'Quando começou, o que piora, o que ajuda e como afeta a rotina.'], ['desenvolvimento', 'Infância e desenvolvimento', 'Gestação, marcos, escola e acontecimentos marcantes.'], ['familia', 'Família e relacionamentos', 'Com quem vive, vínculos, rede de apoio e histórico familiar.'], ['rotina', 'Trabalho, estudo e rotina', 'Ocupação, sono, alimentação, lazer e atividade física.'], ['saude', 'Saúde e medicações', 'Condições de saúde, remédios em uso e quem receita.'], ['substancias', 'Álcool e outras substâncias', 'O que usa, com que frequência e em que situações.'], ['tratamentos', 'Tratamentos anteriores', 'Psicoterapia, psiquiatria ou internações, e como foi a experiência.'], ['riscos', 'Riscos e proteção', 'Situações de risco, violência e o que protege a pessoa.'], ['expectativas', 'Expectativas', 'O que espera do atendimento.'], ['observacoes', 'Observações de quem atende', 'Impressões da entrevista inicial.']];
function moodChart(list) {
  const l = [...list].reverse().slice(-30); if (l.length < 2) return '';
  const W = 640, H = 170, L = 92, x = i => L + i * (W - L - 16) / (l.length - 1), y = m => 146 - (m - 1) * 32;
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Humor registrado pelo paciente, do mais antigo ao mais recente">${[1, 2, 3, 4, 5].map(m => `<line x1="${L}" x2="${W - 10}" y1="${y(m)}" y2="${y(m)}" class="gl"/><text x="${L - 10}" y="${y(m) + 4}" text-anchor="end">${MOODS[m - 1][0]}</text>`).join('')}<polyline points="${l.map((e, i) => x(i) + ',' + y(e.mood)).join(' ')}"/>${l.map((e, i) => `<circle cx="${x(i)}" cy="${y(e.mood)}" r="5" fill="${MOODS[e.mood - 1][1]}"><title>${fDate(e.created_at)}: ${MOODS[e.mood - 1][0]}</title></circle>`).join('')}</svg>`);
}
route('/paciente/:id', async ({ id }, q) => {
  const p = await db.one('patients', { eq: { id } }); if (!p) return html`<div class="card">Paciente não encontrado.</div>`;
  const tab = q.get('aba') || 'resumo', T = [['resumo', 'Resumo'], ['anamnese', 'Anamnese'], ['prontuario', 'Prontuário'], ['humor', 'Diário'], ['documentos', 'Documentos'], ['restrito', 'Restrito']];
  const age = ageOf(p.birth_date);
  const appts = await db.list('appointments', { eq: { patient_id: id }, order: 'starts_at.desc' });
  let body = '';
  if (tab === 'resumo') {
    const cons = await db.list('consents', { eq: { patient_id: id }, order: 'accepted_at.desc' }).catch(() => []);
    body = html`<div class="grid g2 collapse"><div class="card"><h2>Dados</h2><dl class="dl">${p.social_name ? html`<dt>Nome civil</dt><dd>${p.name}</dd>` : ''}<dt>WhatsApp</dt><dd>${p.phone ? html`<a target="_blank" rel="noopener" href="${waLink(p.phone, '')}">${fPhone(p.phone)}</a>` : '—'}</dd><dt>E-mail</dt><dd>${p.email || '—'}</dd><dt>CPF</dt><dd>${fCPF(p.cpf) || '—'}</dd><dt>Nascimento</dt><dd>${p.birth_date ? `${fDate(p.birth_date)} (${age} anos)` : '—'}</dd>
        <dt>Acesso</dt><dd>${p.validated_at ? html`<span class="pill ok">${icon('check')} validado em ${fDate(p.validated_at)}</span>` : html`<span class="pill warn">aguardando validação</span> <button class="btn sm" data-act="patInvite" data-id="${p.id}">${icon('send')} ${p.user_id ? 'Reenviar link' : 'Enviar link'}</button>`}</dd>
        <dt>Contrato</dt><dd>${cons[0] ? html`aceito em ${fDT(cons[0].accepted_at)} por ${cons[0].accepted_name} <button class="btn sm ghost2" data-act="consentView" data-id="${cons[0].id}">ver</button>` : html`<span class="pill warn">ainda não aceito</span>`}</dd>${[['Gênero', p.gender], ['Estado civil', p.marital_status], ['Escolaridade', p.education], ['Profissão', p.occupation], ['Endereço', [p.address, p.district, [p.city, p.uf].filter(Boolean).join('/'), p.cep?.replace(/^(\d{5})(\d{3})$/, 'CEP $1-$2')].filter(Boolean).join(', ')], ['Como chegou', p.referral]].filter(x => x[1]).map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}${p.notes ? html`<dt>Observações</dt><dd>${p.notes}</dd>` : ''}</dl></div>
      <div class="card"><h2>Em caso de urgência</h2><dl class="dl"><dt>Contato</dt><dd>${p.emergency_name || '—'}</dd><dt>Telefone</dt><dd>${p.emergency_phone ? html`<a href="tel:${p.emergency_phone}">${fPhone(p.emergency_phone)}</a>` : '—'}</dd><dt>Cidade</dt><dd>${p.session_city || '—'}</dd>${isMinor(p.birth_date) || p.guardian_name ? html`<dt>Responsável</dt><dd>${p.guardian_name ? html`${p.guardian_name}<br>CPF ${fCPF(p.guardian_cpf)} · <a href="tel:${p.guardian_phone}">${fPhone(p.guardian_phone)}</a>` : html`<span class="pill bad">menor de idade sem responsável cadastrado</span>`}</dd>` : ''}</dl>
        ${!p.emergency_phone ? html`<div class="termo warnbox">Peça um contato de emergência antes da primeira sessão. A Resolução CFP nº 9/2024 pede que você preveja como agir numa urgência.</div>` : ''}</div></div>
      <div class="card"><div class="row between"><h2>Sessões (${appts.length})</h2><button class="btn sm primary" data-act="newAppt" data-pid="${p.id}">${icon('plus')} Marcar sessão</button></div>${appts.length ? html`<div class="list">${appts.map(a => html`<a class="li" href="#/consulta/${a.id}"><span class="grow"><span class="t">${fDT(a.starts_at)}</span><span class="tiny muted">${a.type_name || 'Sessão'}${a.series_id ? ' · recorrente' : ''}</span></span>${stPill(a)}</a>`)}</div>` : html`<p class="muted small">Nenhuma sessão ainda.</p>`}</div>`;
  } else if (tab === 'anamnese') {
    const r = await db.one('patient_records', { eq: { patient_id: id } }), v = r?.anamnesis || {};
    body = html`<div class="card"><div class="row between"><h2>Anamnese</h2><span class="tiny muted" id="anSt"></span></div><p class="tiny muted">Só você lê. Salva sozinho enquanto digita. Preencha o que fizer sentido, na ordem que quiser.</p>${offNote(r)}
      ${AN.map(([k, l, h]) => html`<label class="fl recf">${l}<textarea class="in an" data-pid="${id}" data-k="${k}" rows="3" maxlength="12000" placeholder="${h}">${v[k] || ''}</textarea></label>`)}</div>`;
  } else if (tab === 'prontuario') {
    const ids = appts.map(a => a.id);
    const [r, notes] = await Promise.all([db.one('patient_records', { eq: { patient_id: id } }), ids.length ? db.list('consult_notes', { in: { appointment_id: ids } }) : []]);
    const nm = Object.fromEntries(notes.map(n => [n.appointment_id, n]));
    const held = appts.filter(a => nm[a.id]?.text || ['finalizada', 'em_atendimento'].includes(a.status));
    body = html`<div class="card"><div class="row between"><h2>Prontuário psicológico</h2><span class="tiny muted" id="recSt"></span></div>
        <p class="tiny muted">Só você lê. Salva sozinho. A pessoa atendida tem direito de receber uma cópia: use o botão no fim da página.</p>${offNote(r)}
        <label class="fl" style="max-width:260px">Situação<select class="in rec" data-pid="${id}" data-f="status">${Object.entries(RST).map(([k, v]) => html`<option value="${k}" ${(r?.status || 'em_acompanhamento') === k ? 'selected' : ''}>${v}</option>`)}</select></label>
        ${RF.map(([f, l, h]) => html`<label class="fl recf">${l}<textarea class="in rec" data-pid="${id}" data-f="${f}" rows="${f === 'closure' ? 2 : 4}" placeholder="${h}">${r?.[f] || ''}</textarea></label>`)}</div>
      <div class="card"><h2>Evolução das sessões</h2>${held.length ? held.map(a => html`<div class="evo"><div class="row between"><a href="#/consulta/${a.id}"><b>${fDT(a.starts_at)}</b></a>${stPill(a)}</div><p>${nm[a.id]?.text || html`<span class="muted">Sem registro ainda.</span>`}</p></div>`) : html`<p class="muted small">A evolução aparece aqui depois da primeira sessão.</p>`}
        <div class="row" style="margin-top:12px"><button class="btn" data-act="recPdf" data-id="${id}">${icon('down')} Gerar cópia do prontuário (PDF)</button></div><p class="tiny muted">A cópia não inclui as anotações restritas.</p></div>`;
  } else if (tab === 'humor') {
    const l = await db.list('mood_entries', { eq: { patient_id: id }, order: 'created_at.desc', limit: 90 });
    body = html`<div class="card"><h2>Diário de humor</h2><p class="tiny muted">Escrito pelo paciente entre as sessões. É um registro dele, não um teste psicológico.</p>${moodChart(l)}${l.length ? html`<div class="list">${l.map(m => html`<div class="li">${face(m.mood)}<span class="grow"><span class="t">${MOODS[m.mood - 1][0]}</span>${m.note ? html`<span class="small">${m.note}</span>` : ''}<span class="tiny muted">${fDT(m.created_at)}</span></span></div>`)}</div>` : html`<div class="empty">${icon('note')}<div>O paciente ainda não escreveu nada.</div></div>`}</div>`;
  } else if (tab === 'documentos') {
    const [drafts, docs] = await Promise.all([db.list('psy_documents', { eq: { patient_id: id }, order: 'created_at.desc' }), db.list('documents', { eq: { patient_id: id }, order: 'created_at.desc' })]);
    body = html`<div class="card"><h2>Escrever documento</h2><p class="small muted">Os modelos seguem a estrutura da Resolução CFP nº 6/2019.</p><div class="doctypes">${Object.entries(MODELOS).map(([k, m]) => html`<button class="doctype" data-act="docNew" data-k="${k}" data-pid="${id}"><b>${KIND[k]}</b><span>${m[0]}</span></button>`)}</div></div>
      <div class="card"><h2>Seus documentos</h2>${drafts.length ? html`<div class="list">${drafts.map(d => html`<div class="li"><span class="fi2">${icon('file')}</span><span class="grow"><a class="t" href="#/documento/${d.id}">${d.title}</a><span class="tiny muted">${KIND[d.kind]} · ${fDT(d.updated_at)}</span></span><button class="btn sm" data-act="docPdf" data-id="${d.id}">${icon('down')} PDF</button></div>`)}</div>` : html`<p class="muted small">Nenhum documento escrito.</p>`}</div>
      <div class="card"><div class="row between"><h2>Na área do paciente</h2><button class="btn sm primary" data-act="docSend" data-pid="${id}">${icon('up')} Enviar PDF assinado</button></div><p class="tiny muted">Gere o PDF, assine com seu certificado ou pelo gov.br e envie o arquivo assinado por aqui.</p>${docs.length ? html`<div class="list">${docs.map(docRow)}</div>` : html`<p class="muted small">Nada enviado ainda.</p>`}</div>`;
  } else {
    const n = await db.one('private_notes', { eq: { patient_id: id } });
    body = html`<div class="card restrito"><h2>${icon('lock')} Anotações restritas</h2><p class="small muted">Material de acesso só seu: hipóteses, supervisão, protocolos e resultados de testes. Fica separado do prontuário e não entra na cópia entregue ao paciente (Resolução CFP nº 1/2009).</p>${offNote(n)}<textarea class="in" id="privNote" data-pid="${id}" rows="16">${n?.text || ''}</textarea><div class="tiny muted" id="privSt"></div></div>`;
  }
  return html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/pacientes" aria-label="Voltar">${icon('back')}</a><div><h1>${pname(p)}</h1><span class="small muted">${age !== null ? age + ' anos' : ''}</span></div></div><div class="row"><button class="btn" data-act="patEdit" data-id="${p.id}">${icon('edit')} Editar</button><button class="btn" data-act="shNew" data-pid="${p.id}">${icon('user')} Compartilhar</button>${p.user_id && p.validated_at ? html`<button class="btn" data-act="patPw" data-id="${p.id}">${icon('lock')} Nova senha</button>` : ''}</div></div>
    <div class="seg tabs">${T.map(([k, l]) => html`<a class="${tab === k ? 'on' : ''}" href="#/paciente/${id}?aba=${k}">${l}</a>`)}</div>${body}`;
}, { need: 'staff', nav: 'pacientes' });

/* salvamento automático: uma fila por campo; se falhar, avisa e mantém o texto na tela */
const SAVE_T = {};
function autosave(key, el, st, fn) {
  const show = t => { const e = document.getElementById(st); if (e) e.textContent = t; };
  show('salvando…'); clearTimeout(SAVE_T[key]?.t);
  const run = async () => { delete SAVE_T[key]; try { await fn(); show((Sync.offline ? 'salvo neste aparelho às ' : 'salvo às ') + fTime(new Date())); } catch (e) { show('não salvo'); toast('Não foi possível salvar: ' + e.message + ' O texto continua na tela.', 'bad'); } };
  SAVE_T[key] = { run, t: setTimeout(run, 800) };
}
const flushSaves = () => Promise.all(Object.values(SAVE_T).map(x => { clearTimeout(x.t); return x.run(); }));
window.addEventListener('hashchange', () => flushSaves());
window.addEventListener('beforeunload', e => { if (Object.keys(SAVE_T).length) { flushSaves(); e.preventDefault(); } });
document.addEventListener('input', e => {
  const el = e.target, now = () => new Date().toISOString();
  if (el.classList?.contains('rec')) { const { pid, f } = el.dataset, v = el.value, cid = S.clinic.id; autosave('rec' + pid + f, el, 'recSt', () => db.upsert('patient_records', { patient_id: pid, clinic_id: cid, [f]: v, updated_at: now() }, 'patient_id')); }
  if (el.classList?.contains('an')) { const pid = el.dataset.pid, cid = S.clinic.id, v = {}; document.querySelectorAll('textarea.an').forEach(t => { if (t.value.trim()) v[t.dataset.k] = t.value; }); autosave('an' + pid, el, 'anSt', () => db.upsert('patient_records', { patient_id: pid, clinic_id: cid, anamnesis: v, updated_at: now() }, 'patient_id')); }
  if (el.id === 'privNote') { const pid = el.dataset.pid, v = el.value, cid = S.clinic.id; autosave('priv' + pid, el, 'privSt', () => db.upsert('private_notes', { patient_id: pid, clinic_id: cid, text: v, updated_at: now() }, 'patient_id')); }
  if (el.id === 'docBody' || el.id === 'docTitle') { const id = el.dataset.id, t = document.getElementById('docTitle').value.trim(), b = document.getElementById('docBody').value; autosave('doc' + id, el, 'docSt', () => db.update('psy_documents', { id }, { title: t || 'Documento', body: b, updated_at: now() })); }
});
act('consentView', async el => { const c = await db.one('consents', { eq: { id: el.dataset.id } }); modal('Contrato aceito', String(html`<p class="small muted">Aceito em ${fDT(c.accepted_at)} por ${c.accepted_name}.</p><div class="contract-view tall">${c.text}</div>`), { wide: true }); });

/* ---------- documentos ---------- */
act('docNew', async el => {
  const k = el.dataset.k, pid = el.dataset.pid, p = await db.one('patients', { eq: { id: pid } });
  const last = k === 'declaracao' ? (await db.list('appointments', { eq: { patient_id: pid, status: 'finalizada' }, order: 'starts_at.desc', limit: 1 }))[0] : null;
  const d = await db.insert('psy_documents', { clinic_id: S.clinic.id, patient_id: pid, kind: k, title: KIND[k], body: MODELOS[k][1](p, last) }); go('#/documento/' + d.id);
});
route('/documento/:id', async ({ id }) => {
  const d = await db.one('psy_documents', { eq: { id } }); if (!d) return html`<div class="card">Documento não encontrado.</div>`;
  const p = await db.one('patients', { eq: { id: d.patient_id } });
  return html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/paciente/${d.patient_id}?aba=documentos" aria-label="Voltar">${icon('back')}</a><div><h1>${KIND[d.kind]}</h1><span class="small muted">${pname(p)}</span></div></div><div class="row"><button class="btn danger" data-act="draftDel" data-id="${id}" data-pid="${d.patient_id}">Excluir</button><button class="btn primary" data-act="docPdf" data-id="${id}">${icon('down')} Gerar PDF</button></div></div>
    <div class="card"><div class="termo">${MODELOS[d.kind][0]}</div><label class="fl" style="margin-top:12px">Título<input class="in" id="docTitle" data-id="${id}" value="${d.title}"></label>
    <label class="fl" style="margin-top:12px">Texto<textarea class="in paper" id="docBody" data-id="${id}" rows="24">${d.body}</textarea></label><div class="row between"><span class="tiny muted">Linhas que começam com # viram títulos. Troque o que está entre [colchetes]. Seu nome, CRP e a data entram sozinhos.</span><span class="tiny muted" id="docSt"></span></div></div>`;
}, { need: 'staff', nav: 'pacientes' });
act('docPdf', async el => {
  await flushSaves(); const d = await db.one('psy_documents', { eq: { id: el.dataset.id } });
  const open = (d.title + d.body).match(/\[[^\]\n]{3,}\]/g);
  if (open && !await confirmBox(`Ainda há campos para preencher: ${open.slice(0, 3).join(', ')}. Gerar assim mesmo?`, 'Gerar assim mesmo')) return;
  const p = await db.one('patients', { eq: { id: d.patient_id } });
  saveBlob(await textPdf({ title: d.title, body: d.body, footer: SIGILO, date: d.created_at }), `${d.title} - ${pname(p)}`); toast('PDF gerado. Assine antes de entregar.', 'ok');
});
act('draftDel', async el => { if (!await confirmBox('Excluir este documento?', 'Excluir', true)) return; clearTimeout(SAVE_T['doc' + el.dataset.id]?.t); delete SAVE_T['doc' + el.dataset.id]; await db.remove('psy_documents', { id: el.dataset.id }); go('#/paciente/' + el.dataset.pid + '?aba=documentos'); });
act('recPdf', async el => {
  await flushSaves(); const id = el.dataset.id, p = await db.one('patients', { eq: { id } }), ap = await db.list('appointments', { eq: { patient_id: id }, order: 'starts_at' });
  const [r, notes] = await Promise.all([db.one('patient_records', { eq: { patient_id: id } }), ap.length ? db.list('consult_notes', { in: { appointment_id: ap.map(a => a.id) } }) : []]), nm = Object.fromEntries(notes.map(n => [n.appointment_id, n.text]));
  const body = [`# Identificação\nNome: ${p.name}${p.social_name ? ` (nome social: ${p.social_name})` : ''}\nCPF: ${fCPF(p.cpf) || '—'}\nNascimento: ${fDate(p.birth_date) || '—'}${p.guardian_name ? `\nResponsável legal: ${p.guardian_name}` : ''}\nSituação: ${RST[r?.status] || RST.em_acompanhamento}`, ...AN.filter(([k]) => r?.anamnesis?.[k]?.trim()).map(([k, l]) => `# Anamnese: ${l}\n${r.anamnesis[k]}`), ...RF.filter(([f]) => r?.[f]?.trim()).map(([f, l]) => `# ${l}\n${r[f]}`), '# Evolução das sessões', ...ap.filter(a => nm[a.id]?.trim()).map(a => `${fDT(a.starts_at)}\n${nm[a.id]}\n`)].join('\n\n');
  saveBlob(await textPdf({ title: 'Cópia do prontuário psicológico', body, footer: 'Documento sigiloso. Cópia entregue à pessoa atendida ou a quem ela autorizar.' }), `Prontuario - ${pname(p)}`);
});
