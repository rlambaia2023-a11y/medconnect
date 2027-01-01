/* ===== PsiCuidar · sala de vídeo (WebRTC ponto a ponto, sinalização pelo próprio servidor) ===== */
let ROOM = null;
window.__leave = () => { if (!ROOM) return; try { ROOM.stop(); } catch { } ROOM = null; };

const roomPanel = (a, p, note) => html`<aside class="rpanel" id="rPanel"><h3>${pname(p)}</h3><div class="tiny muted">${a.type_name || ''} · ${fTime(a.starts_at)}${p?.birth_date ? ' · ' + Math.floor((Date.now() - parseYmd(p.birth_date)) / 31557600000) + ' anos' : ''}</div>${a.reason ? html`<p class="small"><b>O que trouxe:</b> ${a.reason}</p>` : ''}
        <details class="small urg"><summary>${icon('heart')} Contatos para urgência</summary><p>${p?.emergency_name || 'Contato não informado'}${p?.emergency_phone ? html` · <a href="tel:${p.emergency_phone}">${fPhone(p.emergency_phone)}</a>` : ''}</p><p>Cidade: ${p?.session_city || 'não informada'}</p><p>SAMU 192 · CVV 188 · Polícia 190</p></details>
        <div class="fl">Link da sala para o paciente<div class="row">${roomLinkButtons(a, p)}</div></div>
        <label class="fl">Evolução da sessão (salva sozinho)<textarea class="in notes" id="apNote" data-id="${a.id}" rows="12">${note?.text || ''}</textarea></label><div class="tiny muted" id="noteSt"></div>
        <button class="btn sm block" data-act="docSend" data-pid="${a.patient_id}" data-aid="${a.id}">${icon('up')} Enviar documento ao paciente</button>
        <button class="btn danger block" data-act="rFinish" data-id="${a.id}">${icon('check')} Finalizar sessão</button></aside>`;
// sessão pelo Google Meet: o vídeo abre no Meet; aqui ficam o botão de entrar e, para quem atende, o painel com evolução e encerramento
const meetRoom = (a, staff, c, p, note) => html`<div class="room" id="room" data-id="${a.id}">
    <header class="room-top">${c.logo_path ? html`<img class="clogo" src="${db.publicUrl(c.logo_path)}" alt="">` : html`<span class="cmark sm">${initials(c.doctor_name)}</span>`}<div class="grow"><b>${staff ? p?.name : c.doctor_name}</b><div class="tiny">Sessão pelo Google Meet · ${fTime(a.starts_at)}</div></div><a class="btn sm" href="${staff ? '#/consulta/' + a.id : '#/minha-area'}">Voltar</a></header>
    <div class="room-body meet"><div class="stage"><div class="waiting"><div class="pulse">${icon('video')}</div>
      <p>${staff ? 'O vídeo abre no Google Meet. Deixe esta página aberta para escrever a evolução e finalizar a sessão.' : `Sua sessão com ${c.doctor_name} é pelo Google Meet. Toque no botão e aguarde: sua entrada é autorizada na hora.`}</p>
      <a class="btn primary lg" id="meetGo" target="_blank" rel="noopener noreferrer" href="${c.external_room_url}">${icon('video')} Entrar no Google Meet</a>
      <p class="tiny">${staff ? 'Entre com a conta Google dona do link. Antes de autorizar alguém, confira se é o paciente deste horário.' : 'Use o seu nome ao entrar, para ser reconhecido. Quando a sessão terminar, volte a esta página.'}</p></div></div>
      ${staff ? roomPanel(a, p, note) : ''}</div></div>`;
// o paciente fica nesta página enquanto fala no Meet: quando a sessão é finalizada, ela se atualiza sozinha
function meetWatch(id) {
  clearInterval(window.__meetT);
  window.__meetT = setInterval(async () => {
    if (document.getElementById('room')?.dataset.id !== id) return clearInterval(window.__meetT);
    const a = await db.one('appointments', { eq: { id } }).catch(() => null);
    if (a && ['finalizada', 'cancelado', 'faltou'].includes(a.status)) { clearInterval(window.__meetT); router(); }
  }, 10000);
}

route('/sala/:id', async ({ id }) => {
  if (!navigator.onLine || Sync.offline) return html`<div class="room-msg"><h2>Sem internet</h2><p class="muted">A videochamada precisa de conexão. Assim que a internet voltar, toque em “Tentar de novo”. O resto do sistema continua funcionando e salvando neste aparelho.</p><button class="btn primary" data-act="reload">Tentar de novo</button><a class="btn" href="${isStaff() ? '#/painel' : '#/minha-area'}">Voltar</a></div>`;
  const a = await db.one('appointments', { eq: { id } });
  if (!a) return html`<div class="room-msg"><h2>Sessão não encontrada</h2><a class="btn" href="#/">Voltar</a></div>`;
  const staff = isStaff();
  const c = staff ? S.clinic : await db.one('clinics', { eq: { id: a.clinic_id } });
  applyBrand(c);
  const p = staff ? await db.one('patients', { eq: { id: a.patient_id } }) : null;
  const note = staff ? await db.one('consult_notes', { eq: { appointment_id: id } }) : null;
  const backTo = staff ? '#/consulta/' + id : '#/minha-area';
  if (['cancelado', 'faltou'].includes(a.status)) return html`<div class="room-msg"><h2>Esta sessão foi ${a.status === 'faltou' ? 'encerrada por falta' : 'cancelada'}.</h2><a class="btn" href="${backTo}">Voltar</a></div>`;
  if (a.status === 'finalizada') return html`<div class="room-msg"><h2>Sessão finalizada</h2><p class="muted">Obrigado!</p>${staff ? '' : html`<button class="btn primary" data-act="pFeedback" data-id="${a.id}">${icon('star')} Avaliar atendimento</button>`}<a class="btn" href="${backTo}">Voltar</a></div>`;
  if (!staff && a.status === 'aguardando_pagamento') return html`<div class="room-msg"><h2>Pagamento ainda não confirmado</h2><p class="muted">Anexe o comprovante na sua área. Assim que o consultório confirmar, a sala libera.</p><a class="btn primary" href="#/minha-area">Ir para minha área</a></div>`;
  if (c.video_mode === 'meet' && c.external_room_url) { if (!staff) after(() => meetWatch(a.id)); return meetRoom(a, staff, c, p, note); }
  after(() => roomLobby(a, staff, c));
  return html`<div class="room" id="room" data-id="${a.id}">
    <header class="room-top">${c.logo_path ? html`<img class="clogo" src="${db.publicUrl(c.logo_path)}" alt="">` : html`<span class="cmark sm">${initials(c.doctor_name)}</span>`}<div class="grow"><b>${staff ? p?.name : c.doctor_name}</b><div class="tiny" id="rState">Preparando câmera e microfone…</div></div><span class="tiny" id="rTimer"></span>
      ${staff ? html`<button class="iconbtn" data-act="rPanel" aria-label="Painel">${icon('note')}</button>` : ''}<button class="iconbtn" data-act="rChat" aria-label="Chat">${icon('chat')}<span class="dot hidden" id="chatDot">•</span></button></header>
    <div class="room-body">
      <div class="stage">
        <video id="vRemote" autoplay playsinline></video>
        <div class="waiting" id="rWait"><div class="pulse">${icon('video')}</div><p id="rWaitTxt">${staff ? 'Aguardando o paciente entrar na sala…' : `Você está na sala de espera. ${c.doctor_name} vai entrar em instantes.`}</p>
          ${c.external_room_url ? html`<p class="tiny">Problema com a conexão? Use a sala reserva: <a href="${c.external_room_url}" target="_blank" rel="noopener">${c.external_room_url}</a></p>` : ''}</div>
        <video id="vLocal" autoplay playsinline muted></video>
        <div class="lobby" id="rLobby"><div class="card"><h2>${staff ? 'Pronto para atender?' : 'Pronto para entrar?'}</h2><p class="small muted">Confira se a câmera e o microfone estão funcionando. Use fone de ouvido se puder.</p><button class="btn primary lg block" data-act="rJoin">${icon('video')} Entrar na sala agora</button><p class="tiny muted" id="rLobbyErr"></p></div></div>
      </div>
      ${staff ? roomPanel(a, p, note) : ''}
      <aside class="rchat hidden" id="rChatBox"><div class="msgs" id="rMsgs"></div><form class="row" id="rChatForm"><input class="in grow" id="rChatIn" placeholder="Mensagem" autocomplete="off"><button class="btn sm primary">${icon('send')}</button></form></aside>
    </div>
    <div class="controls">
      <button class="cbtn" data-act="rMic" id="bMic" aria-label="Microfone">${icon('mic')}</button>
      <button class="cbtn" data-act="rCam" id="bCam" aria-label="Câmera">${icon('cam')}</button>
      <button class="cbtn only-m" data-act="rFlip" aria-label="Trocar câmera">${icon('flip')}</button>
      ${staff ? html`<button class="cbtn hide-m" data-act="rScreen" aria-label="Compartilhar tela">${icon('screen')}</button>` : ''}
      <button class="cbtn end" data-act="rLeave" aria-label="Sair">${icon('phone')}</button>
    </div>
  </div>`;
}, { shell: false, need: 'user' });

async function roomLobby(a, staff, c) {
  if (window.innerWidth < 900) document.getElementById('rPanel')?.classList.add('closed');
  ROOM = new Room(a, staff, c);
  try { await ROOM.media(); }
  catch (e) { document.getElementById('rLobbyErr').textContent = 'Não conseguimos acessar câmera/microfone: ' + (e.name === 'NotAllowedError' ? 'permita o acesso no navegador (ícone de cadeado ao lado do endereço) e recarregue a página.' : e.message); }
}
act('rJoin', async () => { if (!ROOM) return; if (!ROOM.local) { try { await ROOM.media(); } catch (e) { toast('Permita o acesso à câmera e ao microfone.', 'bad'); return; } } document.getElementById('rLobby').remove(); ROOM.join(); });
act('rTakeBack', async () => { if (!ROOM) return; ROOM.alive = true; ROOM.retry = 0; try { await ROOM.media(); } catch (e) { toast('Permita o acesso à câmera e ao microfone.', 'bad'); return; } document.getElementById('rWaitTxt').textContent = 'Reconectando…'; ROOM.join(); });
act('rMic', () => ROOM?.toggle('audio'));
act('rCam', () => ROOM?.toggle('video'));
act('rFlip', () => ROOM?.flip());
act('rScreen', () => ROOM?.screen());
act('rPanel', () => document.getElementById('rPanel')?.classList.toggle('closed'));
act('rChat', () => { document.getElementById('rChatBox').classList.toggle('hidden'); document.getElementById('chatDot').classList.add('hidden'); });
act('rLeave', async () => { if (ROOM?.test) { if (await confirmBox('Sair da sala de teste?', 'Sair')) go(isStaff() ? '#/testar-sala' : '#/'); return; } if (ROOM?.staff) { if (await confirmBox('Sair da sala? A sessão continua “em andamento” até você finalizar.', 'Sair')) go('#/consulta/' + ROOM.a.id); } else if (await confirmBox('Sair da sessão?', 'Sair')) go('#/minha-area'); });
act('rFinish', async el => {
  if (!await confirmBox('Finalizar a sessão? O paciente recebe a pesquisa de atendimento.', 'Finalizar')) return;
  const id = ROOM?.a.id || el.dataset.id;
  await db.update('appointments', { id }, { status: 'finalizada', finished_at: new Date().toISOString() });
  ROOM?.send({ t: 'end' }); setTimeout(() => go('#/consulta/' + id), 300); toast('Sessão finalizada.', 'ok');
});

class Room {
  // sid: identifica esta página; rsid: a página do outro lado com quem a conexão de vídeo (pc) foi feita
  constructor(a, staff, c) { Object.assign(this, { a, staff, c, local: null, pc: null, ws: null, pend: [], facing: 'user', alive: true, t0: null, retry: 0, remoteOn: false, sid: uid(), rsid: '' }); }
  live() { return !!this.pc && ['connected', 'connecting'].includes(this.pc.connectionState); }
  $(id) { return document.getElementById(id); }
  state(t) { const e = this.$('rState'); if (e) e.textContent = t; }
  async media() {
    // câmera + microfone; se um dos dois falhar (sem câmera, bloqueado, em uso), entra com o que tiver.
    // Sem nenhum, entra só assistindo/ouvindo: o outro lado continua aparecendo.
    this.loadIce();
    const audio = { echoCancellation: true, noiseSuppression: true }, video = { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 720 } };
    let err = null;
    for (const c of [{ audio, video }, { audio }, { video }]) {
      try { this.local = await navigator.mediaDevices.getUserMedia(c); break; } catch (e) { err = err || e; }
    }
    if (!this.local) { this.local = new MediaStream(); this.noMedia = err; }
    this.$('vLocal').srcObject = this.local;
    const a = this.local.getAudioTracks().length, v = this.local.getVideoTracks().length;
    this.state(a && v ? 'Câmera pronta' : a ? 'Sem câmera: você entra só com áudio' : v ? 'Sem microfone: o outro lado não vai te ouvir' : 'Sem câmera e microfone: você só vai ver e ouvir');
    if (!a) this.$('bMic')?.classList.add('off');
    if (!v) this.$('bCam')?.classList.add('off');
    if (!a || !v) { const e = this.$('rLobbyErr'); if (e) e.textContent = (err?.name === 'NotAllowedError' ? 'O navegador bloqueou ' + (!a && !v ? 'câmera e microfone' : !v ? 'a câmera' : 'o microfone') + ' (libere no cadeado ao lado do endereço e recarregue). ' : '') + 'Você pode entrar mesmo assim.'; }
  }
  loadIce() {
    // servidores TURN (retransmissão) vêm do servidor, com credenciais temporárias
    if (!this.iceP) this.iceP = fetch('/ice', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(j => { this.ice = Array.isArray(j.iceServers) ? j.iceServers : []; }).catch(() => { this.ice = []; });
    return this.iceP;
  }
  async join() {
    if (!this.live()) this.state('Conectando…');
    await Promise.race([this.loadIce(), new Promise(r => setTimeout(r, 3000))]);
    if (!this.alive) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    try { if (this.ws) { this.ws.onclose = null; this.ws.close(); } } catch { }
    const ws = this.ws = new WebSocket(`${proto}://${location.host}/ws?room=${this.a.room_token}&role=${this.staff ? 'medico' : 'paciente'}&sid=${this.sid}`);
    ws.onopen = () => { if (ws !== this.ws) return; this.retry = 0; if (!this.live()) this.state(this.staff ? 'Na sala · aguardando o paciente' : 'Na sala de espera'); };
    ws.onmessage = e => { if (ws !== this.ws) return; let m; try { m = JSON.parse(e.data); } catch { return; } this.onMsg(m).catch(err => console.warn('sala:', err)); };
    ws.onclose = e => {
      if (!this.alive || ws !== this.ws) return;
      // 4000 = esta sala foi aberta em outra aba/aparelho do mesmo lado: não reconecta (senão as duas ficam se derrubando)
      if (e.code === 4000) { this.takenOver(); return; }
      if (e.code === 4001) return;
      // a chamada de vídeo continua pelo caminho direto; só o canal de controle reconecta
      if (!this.live()) this.state('Reconectando…');
      setTimeout(() => this.alive && ws === this.ws && this.join(), Math.min(8000, 800 * (++this.retry)));
    };
    clearInterval(this.ping); this.ping = setInterval(() => this.send({ t: 'ping' }), 25000);
    const form = this.$('rChatForm'); if (form) form.onsubmit = e => { e.preventDefault(); const i = this.$('rChatIn'); const v = i.value.trim(); if (!v) return; this.send({ t: 'chat', text: v }); this.addMsg(v, true); i.value = ''; };
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  async onMsg(m) {
    // o(a) psicólogo(a) (staff) faz a oferta. Só recria a conexão de vídeo se o outro lado é outra página (sid novo) ou se ela não está de pé.
    if (m.t === 'peers' || m.t === 'joined') {
      const other = m.t === 'joined' || m.n > 0; if (!other) return;
      this.peerGone = false;
      if (this.staff) { if (m.sid && m.sid === this.rsid && this.live()) return; this.offer(m.sid); }
      else if (!this.live()) this.state(m.t === 'joined' ? 'O(a) psicólogo(a) entrou. Conectando…' : 'Conectando com o(a) psicólogo(a)…');
    }
    else if (m.t === 'left') { this.peerGone = true; if (!this.live()) { this.showWait(true); this.state(this.staff ? 'O paciente saiu da sala' : 'O(a) psicólogo(a) saiu da sala por um momento'); } }
    else if (m.t === 'offer' && !this.staff) {
      if (!this.pc || m.sid !== this.rsid || ['failed', 'closed'].includes(this.pc.connectionState) && !m.restart) { this.newPc(); this.rsid = m.sid; }
      await this.pc.setRemoteDescription(m.sdp); await this.flush();
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      this.send({ t: 'answer', sdp: this.pc.localDescription, sid: this.sid });
    }
    else if (m.t === 'answer' && this.staff && this.pc) {
      if (m.sid !== this.rsid || this.pc.signalingState !== 'have-local-offer') return; // resposta antiga/de outra página
      await this.pc.setRemoteDescription(m.sdp); await this.flush();
    }
    else if (m.t === 'ice') {
      if (m.sid && m.sid !== this.rsid) { if (!this.staff) this.pend.push(m); return; } // paciente pode receber ICE antes da oferta
      if (this.pc?.remoteDescription) { try { await this.pc.addIceCandidate(m.c); } catch { } } else this.pend.push(m);
    }
    else if (m.t === 'chat') { this.addMsg(m.text, false); if (this.$('rChatBox').classList.contains('hidden')) this.$('chatDot').classList.remove('hidden'); }
    else if (m.t === 'end' && !this.staff) { this.stop(); document.getElementById('room').innerHTML = `<div class="room-msg"><h2>Sessão finalizada</h2><p class="muted">Obrigado por vir à sessão com ${esc(this.c.doctor_name)}. Os documentos enviados ficam na sua área.</p><button class="btn primary" data-act="pFeedback" data-id="${this.a.id}">${String(icon('star'))} Avaliar atendimento</button><a class="btn" href="#/minha-area">Ir para minha área</a></div>`; feedbackModal(this.a.id); }
    else if (m.t === 'full') { this.state('Sala cheia: já há outra pessoa conectada nesta sessão.'); }
  }
  async flush() { for (const m of this.pend.splice(0)) { if (m.sid && m.sid !== this.rsid) continue; try { await this.pc.addIceCandidate(m.c); } catch { } } }
  takenOver() {
    // outra aba/aparelho do mesmo lado assumiu a sala: libera câmera e mostra a opção de voltar a usar esta
    this.alive = false; clearInterval(this.ping); try { this.pc?.close(); } catch { } this.pc = null; this.rsid = '';
    this.local?.getTracks().forEach(t => t.stop()); this.local = null;
    this.showWait(true); this.state('Sala aberta em outra aba ou aparelho');
    const w = this.$('rWaitTxt'); if (w) w.innerHTML = `Esta sala foi aberta em outra aba ou aparelho, e a chamada passou para lá.<br><button class="btn primary" data-act="rTakeBack" style="margin-top:12px">Usar a chamada aqui</button>`;
  }
  newPc() {
    try { this.pc?.close(); } catch { }
    const ice = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...(this.ice && this.ice.length ? this.ice : (CFG.ice || []))];
    const pc = this.pc = new RTCPeerConnection({ iceServers: ice });
    this.local.getTracks().forEach(t => pc.addTrack(t, this.local));
    // quem faz a oferta pede áudio e vídeo do outro lado mesmo sem câmera/microfone próprios
    if (this.staff) for (const k of ['audio', 'video']) if (!this.local.getTracks().some(t => t.kind === k)) pc.addTransceiver(k, { direction: 'recvonly' });
    pc.onicecandidate = e => { if (e.candidate && pc === this.pc) this.send({ t: 'ice', c: e.candidate, sid: this.sid }); };
    pc.ontrack = e => {
      const v = this.$('vRemote'); if (!v) return;
      // o outro lado pode mandar a faixa sem stream (entrou sem câmera/microfone e ligou depois): junta numa stream só
      const s = e.streams[0] || (v.srcObject instanceof MediaStream ? v.srcObject : new MediaStream());
      if (!e.streams[0] && !s.getTracks().includes(e.track)) s.addTrack(e.track);
      if (v.srcObject !== s) v.srcObject = s;
      v.play().catch(() => { this.state('Toque na tela para ouvir o outro lado'); v.addEventListener('click', () => v.play().catch(() => { }), { once: true }); });
    };
    // se em 20 s os aparelhos não se ligarem, explica em vez de ficar só "Conectando…"
    clearTimeout(this.stuckT);
    this.stuckT = setTimeout(() => { if (pc === this.pc && this.alive && pc.connectionState !== 'connected') this.state('Os dois aparelhos não conseguem se ligar por esta rede (precisa do servidor de retransmissão TURN)' + (this.c?.external_room_url ? '. Use a sala reserva.' : '.')); }, 20000);
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      const s = pc.connectionState;
      if (s === 'connected') { this.fails = 0; this.showWait(false); this.state('Conectado'); if (!this.t0) { this.t0 = Date.now(); this.timer = setInterval(() => { const e = this.$('rTimer'); if (!e) return; const s = Math.floor((Date.now() - this.t0) / 1000); e.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; }, 1000); } }
      else if ((s === 'disconnected' || s === 'failed') && this.peerGone) { this.showWait(true); this.state(this.staff ? 'O paciente saiu da sala' : 'O(a) psicólogo(a) saiu da sala por um momento'); }
      else if (s === 'disconnected') this.state('Conexão instável…');
      else if (s === 'failed') {
        this.state('A conexão caiu. Tentando de novo…');
        // tenta reiniciar o caminho de rede na mesma conexão (ICE restart) em vez de derrubar tudo
        if (this.staff) setTimeout(() => { if (this.alive && pc === this.pc && pc.connectionState === 'failed') this.offer(this.rsid, true); }, 1500);
        if (++this.fails >= 3) this.state('Não foi possível ligar os dois aparelhos diretamente. A rede pode estar bloqueando a chamada' + (this.c?.external_room_url ? ': use a sala reserva.' : '.'));
      }
    };
    return pc;
  }
  async offer(rsid, restart) {
    // restart = mesma página do outro lado: reaproveita a conexão e só reinicia o caminho de rede
    const reuse = restart && this.pc && rsid === this.rsid && this.pc.connectionState !== 'closed';
    const pc = reuse ? this.pc : this.newPc(); this.rsid = rsid || '';
    if (!reuse) this.pend = [];
    const o = await pc.createOffer(reuse ? { iceRestart: true } : undefined);
    if (pc !== this.pc) return;
    await pc.setLocalDescription(o);
    this.send({ t: 'offer', sdp: pc.localDescription, sid: this.sid, restart: !!reuse });
  }
  showWait(on) { this.$('rWait')?.classList.toggle('hidden', !on); }
  toggle(kind) { const t = this.local?.getTracks().find(x => x.kind === kind); if (!t) return; t.enabled = !t.enabled; const b = this.$(kind === 'audio' ? 'bMic' : 'bCam'); b.classList.toggle('off', !t.enabled); b.innerHTML = String(icon(kind === 'audio' ? (t.enabled ? 'mic' : 'micoff') : (t.enabled ? 'cam' : 'camoff'))); }
  async replaceVideo(track) { const s = this.pc?.getSenders().find(x => x.track?.kind === 'video'); if (s) await s.replaceTrack(track); }
  async flip() {
    if (!this.local?.getVideoTracks().length) { toast('Câmera indisponível neste aparelho.', 'bad'); return; }
    this.facing = this.facing === 'user' ? 'environment' : 'user';
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing } }); const nt = st.getVideoTracks()[0];
    const old = this.local.getVideoTracks()[0]; this.local.removeTrack(old); old.stop(); this.local.addTrack(nt); this.$('vLocal').srcObject = this.local; await this.replaceVideo(nt);
  }
  async screen() {
    if (!navigator.mediaDevices.getDisplayMedia) { toast('Este navegador não compartilha tela.', 'bad'); return; }
    const st = await navigator.mediaDevices.getDisplayMedia({ video: true }); const t = st.getVideoTracks()[0];
    await this.replaceVideo(t); toast('Compartilhando a tela. Para parar, use o botão do navegador.', 'ok');
    t.onended = () => this.replaceVideo(this.local.getVideoTracks()[0]);
  }
  addMsg(text, me) { const b = this.$('rMsgs'); if (!b) return; const d = document.createElement('div'); d.className = 'msg ' + (me ? 'me' : ''); d.textContent = text; b.appendChild(d); b.scrollTop = b.scrollHeight; }
  stop() { this.alive = false; clearInterval(this.ping); clearInterval(this.timer); try { this.ws?.close(); } catch { } try { this.pc?.close(); } catch { } this.local?.getTracks().forEach(t => t.stop()); }
}
