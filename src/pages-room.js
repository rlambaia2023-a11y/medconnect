/* ===== ConsultaOn · sala de vídeo (WebRTC ponto a ponto, sinalização pelo próprio servidor) ===== */
let ROOM = null;
window.__leave = () => { if (!ROOM) return; try { ROOM.stop(); } catch { } ROOM = null; };

route('/sala/:id', async ({ id }) => {
  const a = await db.one('appointments', { eq: { id } });
  if (!a) return html`<div class="room-msg"><h2>Consulta não encontrada</h2><a class="btn" href="#/">Voltar</a></div>`;
  const staff = isStaff();
  const c = staff ? S.clinic : await db.one('clinics', { eq: { id: a.clinic_id } });
  applyBrand(c);
  const p = staff ? await db.one('patients', { eq: { id: a.patient_id } }) : null;
  const note = staff ? await db.one('consult_notes', { eq: { appointment_id: id } }) : null;
  const backTo = staff ? '#/consulta/' + id : '#/minha-area';
  if (['cancelado', 'faltou'].includes(a.status)) return html`<div class="room-msg"><h2>Esta consulta foi ${a.status === 'faltou' ? 'encerrada por falta' : 'cancelada'}.</h2><a class="btn" href="${backTo}">Voltar</a></div>`;
  if (a.status === 'finalizada') return html`<div class="room-msg"><h2>Consulta finalizada</h2><p class="muted">Obrigado!</p>${staff ? '' : html`<button class="btn primary" data-act="pFeedback" data-id="${a.id}">${icon('star')} Avaliar atendimento</button>`}<a class="btn" href="${backTo}">Voltar</a></div>`;
  if (!staff && a.status === 'aguardando_pagamento') return html`<div class="room-msg"><h2>Pagamento ainda não confirmado</h2><p class="muted">Anexe o comprovante na sua área. Assim que o consultório confirmar, a sala libera.</p><a class="btn primary" href="#/minha-area">Ir para minha área</a></div>`;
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
      ${staff ? html`<aside class="rpanel" id="rPanel"><h3>${p?.name}</h3><div class="tiny muted">${a.type_name || ''} · ${fTime(a.starts_at)}${p?.birth_date ? ' · ' + Math.floor((Date.now() - parseYmd(p.birth_date)) / 31557600000) + ' anos' : ''}</div>${a.reason ? html`<p class="small"><b>Motivo:</b> ${a.reason}</p>` : ''}
        <div class="fl">Link da sala para o paciente<div class="row">${roomLinkButtons(a, p)}</div></div>
        <label class="fl">Anotações (salva sozinho)<textarea class="in notes" id="apNote" data-id="${a.id}" rows="12">${note?.text || ''}</textarea></label><div class="tiny muted" id="noteSt"></div>
        <button class="btn sm block" data-act="docSend" data-pid="${a.patient_id}" data-aid="${a.id}">${icon('up')} Enviar documento ao paciente</button>
        <button class="btn danger block" data-act="rFinish">${icon('check')} Finalizar consulta</button></aside>` : ''}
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
act('rMic', () => ROOM?.toggle('audio'));
act('rCam', () => ROOM?.toggle('video'));
act('rFlip', () => ROOM?.flip());
act('rScreen', () => ROOM?.screen());
act('rPanel', () => document.getElementById('rPanel')?.classList.toggle('closed'));
act('rChat', () => { document.getElementById('rChatBox').classList.toggle('hidden'); document.getElementById('chatDot').classList.add('hidden'); });
act('rLeave', async () => { if (ROOM?.test) { if (await confirmBox('Sair da sala de teste?', 'Sair')) go(isStaff() ? '#/testar-sala' : '#/'); return; } if (ROOM?.staff) { if (await confirmBox('Sair da sala? A consulta continua “em andamento” até você finalizar.', 'Sair')) go('#/consulta/' + ROOM.a.id); } else if (await confirmBox('Sair da consulta?', 'Sair')) go('#/minha-area'); });
act('rFinish', async () => {
  if (!await confirmBox('Finalizar a consulta? O paciente recebe a pesquisa de atendimento.', 'Finalizar')) return;
  await db.update('appointments', { id: ROOM.a.id }, { status: 'finalizada', finished_at: new Date().toISOString() });
  ROOM.send({ t: 'end' }); const id = ROOM.a.id; setTimeout(() => go('#/consulta/' + id), 300); toast('Consulta finalizada.', 'ok');
});

class Room {
  constructor(a, staff, c) { Object.assign(this, { a, staff, c, local: null, pc: null, ws: null, pend: [], facing: 'user', alive: true, t0: null, retry: 0, remoteOn: false }); }
  $(id) { return document.getElementById(id); }
  state(t) { const e = this.$('rState'); if (e) e.textContent = t; }
  async media() {
    this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
    this.$('vLocal').srcObject = this.local; this.state('Câmera pronta');
  }
  join() {
    this.state('Conectando…');
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = this.ws = new WebSocket(`${proto}://${location.host}/ws?room=${this.a.room_token}&role=${this.staff ? 'medico' : 'paciente'}`);
    ws.onopen = () => { this.retry = 0; this.state(this.staff ? 'Na sala · aguardando o paciente' : 'Na sala de espera'); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.onMsg(m); };
    ws.onclose = () => { if (!this.alive) return; this.state('Reconectando…'); setTimeout(() => this.alive && this.join(), Math.min(8000, 800 * (++this.retry))); };
    clearInterval(this.ping); this.ping = setInterval(() => this.send({ t: 'ping' }), 25000);
    const form = this.$('rChatForm'); if (form) form.onsubmit = e => { e.preventDefault(); const i = this.$('rChatIn'); const v = i.value.trim(); if (!v) return; this.send({ t: 'chat', text: v }); this.addMsg(v, true); i.value = ''; };
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  async onMsg(m) {
    if (m.t === 'peers') { if (m.n > 0 && this.staff) this.offer(); if (m.n > 0 && !this.staff) this.state('Conectando com o médico…'); }
    else if (m.t === 'joined') { if (this.staff) this.offer(); else this.state('O médico entrou. Conectando…'); }
    else if (m.t === 'left') { this.showWait(true); this.state(this.staff ? 'O paciente saiu da sala' : 'O médico saiu da sala por um momento'); }
    else if (m.t === 'offer' && !this.staff) { this.newPc(); await this.pc.setRemoteDescription(m.sdp); await this.flush(); const ans = await this.pc.createAnswer(); await this.pc.setLocalDescription(ans); this.send({ t: 'answer', sdp: this.pc.localDescription }); }
    else if (m.t === 'answer' && this.staff && this.pc) { await this.pc.setRemoteDescription(m.sdp); await this.flush(); }
    else if (m.t === 'ice') { if (this.pc?.remoteDescription) { try { await this.pc.addIceCandidate(m.c); } catch { } } else this.pend.push(m.c); }
    else if (m.t === 'chat') { this.addMsg(m.text, false); if (this.$('rChatBox').classList.contains('hidden')) this.$('chatDot').classList.remove('hidden'); }
    else if (m.t === 'end' && !this.staff) { this.stop(); document.getElementById('room').innerHTML = `<div class="room-msg"><h2>Consulta finalizada</h2><p class="muted">Obrigado por se consultar com ${esc(this.c.doctor_name)}. Os documentos enviados ficam na sua área.</p><button class="btn primary" data-act="pFeedback" data-id="${this.a.id}">${String(icon('star'))} Avaliar atendimento</button><a class="btn" href="#/minha-area">Ir para minha área</a></div>`; feedbackModal(this.a.id); }
    else if (m.t === 'full') { this.state('Sala cheia: já há outra pessoa conectada nesta consulta.'); }
  }
  async flush() { for (const c of this.pend.splice(0)) { try { await this.pc.addIceCandidate(c); } catch { } } }
  newPc() {
    try { this.pc?.close(); } catch { }
    const pc = this.pc = new RTCPeerConnection({ iceServers: CFG.ice && CFG.ice.length ? CFG.ice : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] });
    this.local.getTracks().forEach(t => pc.addTrack(t, this.local));
    pc.onicecandidate = e => { if (e.candidate) this.send({ t: 'ice', c: e.candidate }); };
    pc.ontrack = e => { const v = this.$('vRemote'); if (v.srcObject !== e.streams[0]) { v.srcObject = e.streams[0]; v.play().catch(() => { }); } };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') { this.showWait(false); this.state('Conectado'); if (!this.t0) { this.t0 = Date.now(); this.timer = setInterval(() => { const e = this.$('rTimer'); if (!e) return; const s = Math.floor((Date.now() - this.t0) / 1000); e.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; }, 1000); } }
      else if (s === 'disconnected') this.state('Conexão instável…');
      else if (s === 'failed') { this.state('A conexão caiu. Tentando de novo…'); if (this.staff) setTimeout(() => this.alive && this.offer(), 1500); }
    };
    return pc;
  }
  async offer() { const pc = this.newPc(); const o = await pc.createOffer(); await pc.setLocalDescription(o); this.send({ t: 'offer', sdp: pc.localDescription }); }
  showWait(on) { this.$('rWait')?.classList.toggle('hidden', !on); }
  toggle(kind) { const t = this.local?.getTracks().find(x => x.kind === kind); if (!t) return; t.enabled = !t.enabled; const b = this.$(kind === 'audio' ? 'bMic' : 'bCam'); b.classList.toggle('off', !t.enabled); b.innerHTML = String(icon(kind === 'audio' ? (t.enabled ? 'mic' : 'micoff') : (t.enabled ? 'cam' : 'camoff'))); }
  async replaceVideo(track) { const s = this.pc?.getSenders().find(x => x.track?.kind === 'video'); if (s) await s.replaceTrack(track); }
  async flip() {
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
