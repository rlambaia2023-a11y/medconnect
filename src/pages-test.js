/* ===== PsiCuidar · testar áudio, vídeo e compartilhamento de tela ===== */
let MT = null; // estado do teste: { cam, mic, screen, ctx, raf, rec }
function mtStop() {
  if (!MT) return;
  cancelAnimationFrame(MT.raf);
  [MT.cam, MT.mic, MT.screen].forEach(s => s?.getTracks().forEach(t => t.stop()));
  try { MT.rec?.state === 'recording' && MT.rec.stop(); } catch { }
  try { MT.ctx?.close(); } catch { }
  MT = null;
}
const __leaveRoom = window.__leave;
window.__leave = () => { mtStop(); __leaveRoom?.(); };

route('/testar-sala', async () => {
  const tok = uid();
  const base = location.origin + location.pathname + '#/sala-teste/' + tok;
  after(() => mtInit());
  return html`<div class="pagehead"><h1>Testar áudio e vídeo</h1></div>
    <p class="muted small">Confira câmera, microfone, alto-falante e compartilhamento de tela antes de atender. Nada aqui é gravado ou enviado.</p>
    <div class="grid g2 collapse">
      <div class="card"><h2>${icon('cam')} Câmera</h2>
        <video id="mtCam" class="mtvid mirror" autoplay playsinline muted></video>
        <label class="fl">Câmera<select class="in" id="mtCamSel"></select></label>
        <p class="tiny muted" id="mtCamSt">Pedindo acesso à câmera…</p></div>
      <div class="card"><h2>${icon('mic')} Microfone</h2>
        <label class="fl">Microfone<select class="in" id="mtMicSel"></select></label>
        <div class="mtmeter"><span id="mtLvl"></span></div>
        <p class="tiny muted" id="mtMicSt">Fale algo: a barra deve se mexer.</p>
        <div class="row"><button class="btn sm" data-act="mtRec">${icon('mic')} Gravar 5 s e ouvir</button></div>
        <audio id="mtPlay" controls class="mtaudio hidden"></audio></div>
      <div class="card"><h2>${icon('bell')} Alto-falante / fone</h2>
        <label class="fl">Saída de som<select class="in" id="mtOutSel"></select></label>
        <p class="tiny muted" id="mtOutSt">Clique para tocar um som curto. Você deve ouvir um bipe.</p>
        <div class="row"><button class="btn sm" data-act="mtTone">${icon('bell')} Tocar som de teste</button></div></div>
      <div class="card"><h2>${icon('screen')} Compartilhar tela</h2>
        <video id="mtScr" class="mtvid hidden" autoplay playsinline muted></video>
        <p class="tiny muted" id="mtScrSt">Escolha uma tela, janela ou aba. A prévia aparece aqui.</p>
        <div class="row"><button class="btn sm" data-act="mtScreen" id="mtScrBtn">${icon('screen')} Testar compartilhamento</button></div></div>
    </div>
    <div class="card hi"><h2>${icon('video')} Chamada de teste com outra pessoa</h2>
      <p class="small">Abra a sala de teste aqui e o link do convidado em outro aparelho (celular, outro computador ou outra pessoa). Testa a conexão real: vídeo dos dois lados, áudio, chat e compartilhamento de tela. Não cria sessão.</p>
      <label class="fl">Link do convidado<div class="row"><input class="in grow" readonly value="${base}" onclick="this.select()"><button class="btn sm" data-act="copy" data-text="${base}">${icon('copy')} Copiar</button><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Sala de teste ' + SYS.system_name + ': ' + base)}">WhatsApp</a></div></label>
      <div class="row" style="margin-top:12px"><a class="btn primary" href="#/sala-teste/${tok}?p=m">${icon('video')} Entrar na sala de teste</a></div></div>`;
}, { need: 'staff' });

async function mtFill() {
  const ds = await navigator.mediaDevices.enumerateDevices();
  const fill = (id, kind, cur) => {
    const el = document.getElementById(id); if (!el) return;
    const l = ds.filter(d => d.kind === kind);
    el.innerHTML = l.length ? l.map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === cur ? ' selected' : ''}>${esc(d.label || 'Dispositivo ' + (i + 1))}</option>`).join('') : '<option value="">Padrão do sistema</option>';
  };
  fill('mtCamSel', 'videoinput', MT?.cam?.getVideoTracks()[0]?.getSettings().deviceId);
  fill('mtMicSel', 'audioinput', MT?.mic?.getAudioTracks()[0]?.getSettings().deviceId);
  fill('mtOutSel', 'audiooutput', '');
  if (!('setSinkId' in HTMLMediaElement.prototype)) { const o = document.getElementById('mtOutSel'); if (o) { o.innerHTML = '<option value="">Padrão do sistema</option>'; o.disabled = true; } }
}
async function mtInit() {
  mtStop(); MT = {};
  if (!navigator.mediaDevices?.getUserMedia) { document.getElementById('mtCamSt').textContent = 'Este navegador não dá acesso à câmera. Use Chrome, Edge, Safari ou Firefox atualizados.'; return; }
  await Promise.allSettled([mtCam(), mtMic()]);
  await mtFill();
  document.getElementById('mtCamSel')?.addEventListener('change', e => mtCam(e.target.value));
  document.getElementById('mtMicSel')?.addEventListener('change', e => mtMic(e.target.value));
}
const mtErr = e => e.name === 'NotAllowedError' ? 'Acesso bloqueado. Clique no cadeado ao lado do endereço, permita e recarregue a página.' : e.name === 'NotFoundError' ? 'Nenhum dispositivo encontrado.' : e.name === 'NotReadableError' ? 'O dispositivo está em uso por outro programa (feche Zoom, Meet, Teams…).' : e.message;
async function mtCam(id) {
  const st = document.getElementById('mtCamSt');
  try {
    MT.cam?.getTracks().forEach(t => t.stop());
    MT.cam = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } } });
    document.getElementById('mtCam').srcObject = MT.cam;
    const s = MT.cam.getVideoTracks()[0].getSettings();
    st.textContent = `Câmera funcionando · ${s.width}×${s.height}`; st.className = 'tiny ok-t';
  } catch (e) { st.textContent = 'Câmera: ' + mtErr(e); st.className = 'tiny bad-t'; throw e; }
}
async function mtMic(id) {
  const st = document.getElementById('mtMicSt');
  try {
    MT.mic?.getTracks().forEach(t => t.stop()); cancelAnimationFrame(MT.raf);
    MT.mic = await navigator.mediaDevices.getUserMedia({ audio: id ? { deviceId: { exact: id }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true } });
    MT.ctx = MT.ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (MT.ctx.state === 'suspended') MT.ctx.resume().catch(() => { });
    const an = MT.ctx.createAnalyser(); an.fftSize = 512; MT.ctx.createMediaStreamSource(MT.mic).connect(an);
    const buf = new Uint8Array(an.fftSize); let heard = false;
    const tick = () => {
      if (!MT) return;
      an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      const bar = document.getElementById('mtLvl'); if (!bar) return;
      bar.style.width = Math.round(lvl * 100) + '%';
      if (lvl > 0.15 && !heard) { heard = true; st.textContent = 'Microfone funcionando: captamos sua voz.'; st.className = 'tiny ok-t'; }
      MT.raf = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) { st.textContent = 'Microfone: ' + mtErr(e); st.className = 'tiny bad-t'; throw e; }
}
async function mtSink(el) { const id = document.getElementById('mtOutSel')?.value; if (id && el.setSinkId) { try { await el.setSinkId(id); } catch { } } }
act('mtTone', async () => {
  // gera um bipe curto em WAV e toca num <audio>, assim respeita a saída de som escolhida
  const sr = 44100, n = sr * 0.8, data = new Int16Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr, f = t < 0.4 ? 660 : 880, env = Math.min(1, i / 800, (n - i) / 800); data[i] = Math.sin(2 * Math.PI * f * t) * 0.35 * env * 32767; }
  const hdr = new DataView(new ArrayBuffer(44)); const w = (o, s) => [...s].forEach((c, i) => hdr.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); hdr.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); hdr.setUint32(16, 16, true); hdr.setUint16(20, 1, true); hdr.setUint16(22, 1, true); hdr.setUint32(24, sr, true); hdr.setUint32(28, sr * 2, true); hdr.setUint16(32, 2, true); hdr.setUint16(34, 16, true); w(36, 'data'); hdr.setUint32(40, n * 2, true);
  const a = new Audio(URL.createObjectURL(new Blob([hdr, data], { type: 'audio/wav' })));
  await mtSink(a); await a.play();
  const st = document.getElementById('mtOutSt'); st.textContent = 'Tocando… Se não ouviu, confira o volume e a saída de som escolhida.';
});
act('mtRec', async el => {
  if (!MT?.mic) { toast('Permita o acesso ao microfone primeiro.', 'bad'); return; }
  if (!window.MediaRecorder) { toast('Este navegador não grava áudio.', 'bad'); return; }
  const chunks = []; const rec = MT.rec = new MediaRecorder(MT.mic);
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  rec.start(); let s = 5; el.textContent = `Gravando… ${s}`;
  const iv = setInterval(() => { s--; if (s > 0) el.textContent = `Gravando… ${s}`; }, 1000);
  await new Promise(r => setTimeout(r, 5000)); clearInterval(iv);
  if (rec.state === 'recording') rec.stop(); await done;
  el.innerHTML = String(html`${icon('mic')} Gravar 5 s e ouvir`);
  const au = document.getElementById('mtPlay'); if (!au) return;
  au.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); au.classList.remove('hidden');
  await mtSink(au); au.play().catch(() => { });
});
act('mtScreen', async () => {
  const v = document.getElementById('mtScr'), st = document.getElementById('mtScrSt'), b = document.getElementById('mtScrBtn');
  if (MT?.screen) { MT.screen.getTracks().forEach(t => t.stop()); return; }
  if (!navigator.mediaDevices?.getDisplayMedia) { st.textContent = 'Este navegador/aparelho não compartilha tela (celulares geralmente não permitem). Use um computador.'; st.className = 'tiny bad-t'; return; }
  try {
    MT.screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
    v.srcObject = MT.screen; v.classList.remove('hidden'); st.textContent = 'Compartilhamento funcionando. É isso que o paciente veria.'; st.className = 'tiny ok-t';
    b.innerHTML = String(html`${icon('screen')} Parar compartilhamento`);
    MT.screen.getVideoTracks()[0].onended = () => { if (!MT) return; MT.screen = null; v.srcObject = null; v.classList.add('hidden'); b.innerHTML = String(html`${icon('screen')} Testar compartilhamento`); st.textContent = 'Compartilhamento encerrado.'; st.className = 'tiny muted'; };
  } catch (e) { st.textContent = e.name === 'NotAllowedError' ? 'Compartilhamento cancelado ou bloqueado.' : e.message; st.className = 'tiny bad-t'; }
});

/* ---------- sala de teste: mesma sala de vídeo, sem sessão ---------- */
route('/sala-teste/:tok', async ({ tok }, q) => {
  if (!/^[0-9a-f-]{36}$/i.test(tok)) return html`<div class="room-msg"><h2>Link de teste inválido</h2><a class="btn" href="#/">Voltar</a></div>`;
  const host = q.get('p') === 'm';
  const c = (isStaff() && S.clinic) || { doctor_name: SYS.system_name };
  if (isStaff()) applyBrand(S.clinic);
  const a = { id: 'teste', room_token: tok };
  after(async () => { ROOM = new Room(a, host, c); ROOM.test = true; try { await ROOM.media(); } catch (e) { document.getElementById('rLobbyErr').textContent = 'Não conseguimos acessar câmera/microfone: ' + mtErr(e); } });
  return html`<div class="room" id="room">
    <header class="room-top"><span class="cmark sm">${icon('video')}</span><div class="grow"><b>Sala de teste</b><div class="tiny" id="rState">Preparando câmera e microfone…</div></div><span class="tiny" id="rTimer"></span>
      <button class="iconbtn" data-act="rChat" aria-label="Chat">${icon('chat')}<span class="dot hidden" id="chatDot">•</span></button></header>
    <div class="room-body">
      <div class="stage">
        <video id="vRemote" autoplay playsinline></video>
        <div class="waiting" id="rWait"><div class="pulse">${icon('video')}</div><p id="rWaitTxt">${host ? 'Aguardando a outra pessoa abrir o link de teste…' : 'Aguardando quem criou o teste entrar na sala…'}</p></div>
        <video id="vLocal" autoplay playsinline muted></video>
        <div class="lobby" id="rLobby"><div class="card"><h2>Sala de teste</h2><p class="small muted">Esta é uma chamada de teste, não uma sessão. Confira se a sua imagem aparece no canto e entre na sala.</p><button class="btn primary lg block" data-act="rJoin">${icon('video')} Entrar na sala de teste</button><p class="tiny muted" id="rLobbyErr"></p></div></div>
      </div>
      <aside class="rchat hidden" id="rChatBox"><div class="msgs" id="rMsgs"></div><form class="row" id="rChatForm"><input class="in grow" id="rChatIn" placeholder="Mensagem" autocomplete="off"><button class="btn sm primary">${icon('send')}</button></form></aside>
    </div>
    <div class="controls">
      <button class="cbtn" data-act="rMic" id="bMic" aria-label="Microfone">${icon('mic')}</button>
      <button class="cbtn" data-act="rCam" id="bCam" aria-label="Câmera">${icon('cam')}</button>
      <button class="cbtn only-m" data-act="rFlip" aria-label="Trocar câmera">${icon('flip')}</button>
      <button class="cbtn hide-m" data-act="rScreen" aria-label="Compartilhar tela">${icon('screen')}</button>
      <button class="cbtn end" data-act="rLeave" aria-label="Sair">${icon('phone')}</button>
    </div>
  </div>`;
}, { shell: false });
