const FIREBASE_DB_URL = "https://" + "ruma-quiz-default-rtdb" + ".firebaseio.com";
const SITE_URL = "https://" + "ruma-game" + ".github.io/";

const QUIZ_DATA = [
  { id: 'c1', name: 'Николай Козлов', img: 'char1.jpg', correctRole: 'Достает языком до носа' },
  { id: 'c2', name: 'Татьяна Орешникова', img: 'char2.jpg', correctRole: 'Стоит на руках' },
  { id: 'c3', name: 'Виктория Полякова', img: 'char3.jpg', correctRole: 'Жонглирование' },
  { id: 'c4', name: 'Ярослав Богданов', img: 'char4.jpg', correctRole: 'Поет новогоднюю песню' }
];

let selectedHeroId = null, userMatches = {}, questionStartTime = null, lastScreenMode = null;
let isJoining = false, isSubmitting = false, isAdminBusy = false;

function getDeviceId() {
  let id = localStorage.getItem('ruma_device_uid');
  if (!id) { id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6); localStorage.setItem('ruma_device_uid', id); }
  return id;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

async function dbGet(path) {
  const res = await fetch(FIREBASE_DB_URL + '/' + path + '.json?t=' + Date.now());
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.json();
}

async function dbSet(path, data) {
  const res = await fetch(FIREBASE_DB_URL + '/' + path + '.json', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await res.json();
}

function getScreenMode() {
  const p = new URLSearchParams(window.location.search).get('screen');
  return (p === 'hall' || p === 'admin') ? p : 'player';
}

function switchScreen(mode) {
  if (lastScreenMode === mode) return;
  lastScreenMode = mode;
  document.getElementById('playerScreen').classList.toggle('hidden', mode !== 'player');
  document.getElementById('hallScreen').classList.toggle('hidden', mode !== 'hall');
  document.getElementById('adminScreen').classList.toggle('hidden', mode !== 'admin');
  if (mode === 'hall') initHall();
  if (mode === 'admin') initAdmin();
}

let tapCount = 0, tapTimer = null;
document.addEventListener('click', (e) => {
  if (e.target.closest('.custom-logo') || e.target.closest('.ruma-wordmark')) {
    tapCount++; clearTimeout(tapTimer); tapTimer = setTimeout(() => { tapCount = 0; }, 1200);
    if (tapCount >= 5) { tapCount = 0; switchScreen('admin'); }
  }
  if (e.target.closest('.event-title')) {
    tapCount++; clearTimeout(tapTimer); tapTimer = setTimeout(() => { tapCount = 0; }, 1200);
    if (tapCount >= 5) { tapCount = 0; switchScreen('hall'); }
  }
});

async function joinGame() {
  if (isJoining) return;
  const capEl = document.getElementById('capName'), teamEl = document.getElementById('teamName'), err = document.getElementById('regError');
  err.classList.add('hidden'); capEl.classList.remove('invalid'); teamEl.classList.remove('invalid');
  const cap = capEl.value.trim(), team = teamEl.value.trim();
  if (cap.length < 2) { capEl.classList.add('invalid'); err.textContent = 'Введите имя капитана'; err.classList.remove('hidden'); return; }
  if (team.length < 2) { teamEl.classList.add('invalid'); err.textContent = 'Введите название команды'; err.classList.remove('hidden'); return; }

  const btn = document.getElementById('joinBtn');
  isJoining = true; if (btn) { btn.disabled = true; btn.textContent = 'Входим...'; }
  try {
    let st = await dbGet('gameState');
    if (!st || !st.sessionId) { st = { state: 'lobby', sessionId: 'session_' + Date.now() }; await dbSet('gameState', st); }
    const label = cap + ' • «' + team + '»', uid = getDeviceId();
    await dbSet('sessions/' + st.sessionId + '/players/' + uid, { name: label, joinedAt: Date.now() });
    localStorage.setItem('ruma_session_id', st.sessionId);
    localStorage.setItem('ruma_player_id', uid);
    localStorage.setItem('ruma_player_label', label);
    localStorage.removeItem('ruma_answered_' + st.sessionId);
    document.getElementById('playerBadge').textContent = label;
    document.getElementById('playerRegStep').classList.add('hidden');
    document.getElementById('playerWaitStep').classList.remove('hidden');
  } catch (e) {
    err.textContent = 'Ошибка: ' + (e.message || e); err.classList.remove('hidden');
  } finally {
    isJoining = false; if (btn) { btn.disabled = false; btn.textContent = 'Войти в игру'; }
  }
}
function renderPlayerQuiz() {
  const grid = document.getElementById('playerCardsContainer'), pool = document.getElementById('talentsPool');
  if (!grid || !pool) return;
  grid.innerHTML = QUIZ_DATA.map(h => {
    const matched = userMatches[h.id], isSel = selectedHeroId === h.id;
    return `<div class="vip-card ${isSel ? 'selected' : ''} ${matched ? 'matched' : ''}" onclick="selectHero('${h.id}')"><div class="vip-photo-wrap"><img src="${h.img}" alt="${escapeHtml(h.name)}" /><button type="button" class="zoom-btn" onclick="event.stopPropagation();openZoom('${h.img}')">🔍</button></div><div class="vip-name">${escapeHtml(h.name)}</div><div class="vip-slot">${matched ? escapeHtml(matched) : 'Нажмите и выберите'}</div></div>`;
  }).join('');
  const usedRoles = Object.values(userMatches);
  pool.innerHTML = QUIZ_DATA.map(h => `<button type="button" class="talent-pill ${usedRoles.includes(h.correctRole) ? 'used' : ''}" onclick="pickTalent('${escapeHtml(h.correctRole)}')">${escapeHtml(h.correctRole)}</button>`).join('');
  const sendBtn = document.getElementById('sendAnswerBtn');
  if (sendBtn) sendBtn.disabled = Object.keys(userMatches).length < QUIZ_DATA.length;
}

window.selectHero = function(id) { if (userMatches[id]) delete userMatches[id]; selectedHeroId = (selectedHeroId === id && !userMatches[id]) ? null : id; renderPlayerQuiz(); };
window.pickTalent = function(role) {
  if (!selectedHeroId) { const e = QUIZ_DATA.find(h => !userMatches[h.id]); if (e) selectedHeroId = e.id; }
  if (!selectedHeroId) return;
  for (const k in userMatches) if (userMatches[k] === role) delete userMatches[k];
  userMatches[selectedHeroId] = role; selectedHeroId = null; renderPlayerQuiz();
};
window.resetUserMatches = function() { userMatches = {}; selectedHeroId = null; renderPlayerQuiz(); };
window.openZoom = function(src) { const m = document.getElementById('imgModal'), im = document.getElementById('modalImg'); if (m && im) { im.src = src; m.classList.remove('hidden'); } };

async function submitQuiz() {
  if (isSubmitting || Object.keys(userMatches).length < QUIZ_DATA.length) return;
  const btn = document.getElementById('sendAnswerBtn');
  isSubmitting = true; if (btn) { btn.disabled = true; btn.textContent = 'Отправляем...'; }
  try {
    let score = 0; QUIZ_DATA.forEach(h => { if (userMatches[h.id] === h.correctRole) score++; });
    const sec = questionStartTime ? ((Date.now() - questionStartTime) / 1000).toFixed(1) : '0.0';
    const sid = localStorage.getItem('ruma_session_id') || 'session_1', uid = getDeviceId();
    await dbSet('sessions/' + sid + '/answers/' + uid, { name: localStorage.getItem('ruma_player_label') || 'Команда', score, total: QUIZ_DATA.length, timeSec: parseFloat(sec) });
    localStorage.setItem('ruma_answered_' + sid, '1');
    document.getElementById('spentTimeLabel').textContent = 'Ваше время: ' + sec + ' сек.';
    document.getElementById('playerQuizStep').classList.add('hidden');
    document.getElementById('playerDoneStep').classList.remove('hidden');
  } finally { isSubmitting = false; if (btn) { btn.disabled = false; btn.textContent = 'Отправить ответ'; } }
}

async function syncPlayerLoop() {
  if (lastScreenMode !== 'player') return;
  try {
    const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
    const savedSid = localStorage.getItem('ruma_session_id'), savedPid = localStorage.getItem('ruma_player_id');
    if (!savedSid || savedSid !== st.sessionId || !savedPid) {
      ['playerWaitStep','playerQuizStep','playerDoneStep'].forEach(id => document.getElementById(id).classList.add('hidden'));
      document.getElementById('playerRegStep').classList.remove('hidden'); questionStartTime = null; return;
    }
    document.getElementById('playerBadge').textContent = localStorage.getItem('ruma_player_label') || '';
    if (localStorage.getItem('ruma_answered_' + st.sessionId) === '1') {
      ['playerRegStep','playerWaitStep','playerQuizStep'].forEach(id => document.getElementById(id).classList.add('hidden'));
      document.getElementById('playerDoneStep').classList.remove('hidden'); return;
    }
    if (st.state === 'question') {
      ['playerRegStep','playerWaitStep','playerDoneStep'].forEach(id => document.getElementById(id).classList.add('hidden'));
      const qStep = document.getElementById('playerQuizStep');
      if (qStep.classList.contains('hidden')) { userMatches = {}; selectedHeroId = null; questionStartTime = Date.now(); renderPlayerQuiz(); qStep.classList.remove('hidden'); }
    } else {
      ['playerRegStep','playerQuizStep','playerDoneStep'].forEach(id => document.getElementById(id).classList.add('hidden'));
      document.getElementById('playerWaitStep').classList.remove('hidden');
    }
  } catch (e) {}
}
function initHall() {
  const c = document.getElementById('qrCanvas');
  if (c) { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => c.getContext('2d').drawImage(img, 0, 0, 240, 240); img.src = 'https://' + 'api.qrserver' + '.com/v1/create-qr-code/?size=240x240&color=04211b&data=' + encodeURIComponent(SITE_URL); }
  const hGrid = document.getElementById('hallCardsGrid'), rPrev = document.getElementById('hallRolesPreview');
  if (hGrid) hGrid.innerHTML = QUIZ_DATA.map(h => `<div class="vip-card"><div class="vip-photo-wrap"><img src="${h.img}" alt="${escapeHtml(h.name)}" /></div><div class="vip-name">${escapeHtml(h.name)}</div></div>`).join('');
  if (rPrev) rPrev.innerHTML = QUIZ_DATA.map(h => `<div class="player-chip">${escapeHtml(h.correctRole)}</div>`).join('');
  syncHallLoop();
}

async function syncHallLoop() {
  if (lastScreenMode !== 'hall') return;
  try {
    const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
    const players = Object.values((await dbGet('sessions/' + st.sessionId + '/players')) || {});
    const answers = Object.values((await dbGet('sessions/' + st.sessionId + '/answers')) || {});
    document.getElementById('hallLobbyView').classList.toggle('hidden', st.state !== 'lobby');
    document.getElementById('hallQuestionView').classList.toggle('hidden', st.state !== 'question');
    document.getElementById('hallWinnersView').classList.toggle('hidden', st.state !== 'winners');
    if (st.state === 'lobby') {
      document.getElementById('hallPlayerCount').textContent = players.length;
      const grid = document.getElementById('hallPlayersGrid');
      grid.classList.toggle('crowded', players.length > 60);
      grid.innerHTML = players.map(p => `<div class="player-chip">${escapeHtml(p.name)}</div>`).join('');
    } else if (st.state === 'question') {
      const badge = document.getElementById('hallStatusBadgeText');
      if (badge) badge.textContent = players.length > 0 ? ('ПРИНЯТО ОТВЕТОВ: ' + answers.length + ' ИЗ ' + players.length) : 'ИДЕТ ПРИЕМ ОТВЕТОВ';
    } else if (st.state === 'winners') {
      const win = answers.filter(a => a.score === QUIZ_DATA.length).sort((a, b) => a.timeSec - b.timeSec);
      const list = document.getElementById('hallWinnersList');
      list.innerHTML = !win.length ? `<div style="text-align:center;padding:30px 16px;background:rgba(4,33,27,0.75);border:1px solid rgba(216,184,106,0.3);border-radius:18px;"><div class="gold-line" style="width:60%;margin:0 auto 18px;"></div><div style="font-size:24px;color:var(--gold-champagne);font-weight:700;margin-bottom:8px;">Тайна Дракона осталась неразгаданной</div><div style="font-size:18px;color:var(--text-muted);">Ни одна команда не дала 4 правильных ответа</div></div>` : (win.slice(0, 3).map((w, i) => `<div class="winner-row rank-${i + 1}"><strong>${i + 1}. ${escapeHtml(w.name)}</strong><span style="color:#7dffb3;font-weight:700;">${w.timeSec} сек.</span></div>`).join('') + (win.length > 3 ? `<div class="winners-rest-grid" id="autoScrollWinners">` + win.slice(3).map((w, i) => `<div class="winner-row"><strong>${i + 4}. ${escapeHtml(w.name)}</strong><span style="color:#7dffb3;font-weight:700;">${w.timeSec} сек.</span></div>`).join('') + `</div>` : ''));
    }
  } catch (e) {}
}

function initAdmin() {
  document.getElementById('adminLockBox').classList.remove('hidden'); document.getElementById('adminControlsBox').classList.add('hidden');
  const inp = document.getElementById('adminPinInput'); if (inp) { inp.value = ''; inp.classList.remove('invalid'); }
  syncAdminLoop();
}

window.unlockAdmin = function() {
  const inp = document.getElementById('adminPinInput'), err = document.getElementById('adminPinErr');
  if (inp && inp.value.trim() === '1812') { if (err) err.classList.add('hidden'); document.getElementById('adminLockBox').classList.add('hidden'); document.getElementById('adminControlsBox').classList.remove('hidden'); }
  else { if (err) err.classList.remove('hidden'); if (inp) inp.classList.add('invalid'); }
};

async function syncAdminLoop() {
  if (lastScreenMode !== 'admin') return;
  try {
    const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
    document.getElementById('adminStateLabel').textContent = ({ lobby: 'Ожидание', question: 'Вопрос', winners: 'Рейтинг' })[st.state] || 'Ожидание';
    document.getElementById('adminPlayersNum').textContent = Object.keys((await dbGet('sessions/' + st.sessionId + '/players')) || {}).length;
    document.getElementById('adminAnswersNum').textContent = Object.keys((await dbGet('sessions/' + st.sessionId + '/answers')) || {}).length;
    const btnQ = document.getElementById('btnStateQuestion'), btnW = document.getElementById('btnStateWinners');
    if (btnQ) { btnQ.classList.toggle('btn-outline', st.state !== 'question'); btnQ.disabled = (st.state === 'question'); }
    if (btnW) { btnW.classList.toggle('btn-outline', st.state !== 'winners'); btnW.disabled = (st.state === 'winners'); }
  } catch (e) {}
}

window.setGameState = async function(s) {
  if (isAdminBusy) return;
  const btn = document.getElementById(s === 'question' ? 'btnStateQuestion' : 'btnStateWinners'), defText = s === 'question' ? 'ЗАПУСК' : 'РЕЙТИНГ';
  if (btn && !btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'ПОДТВЕРДИТЬ ' + defText + '?'; setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = defText; } }, 3500); return; }
  if (btn) { delete btn.dataset.armed; btn.textContent = defText; }
  isAdminBusy = true;
  try { const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_' + Date.now() }; st.state = s; await dbSet('gameState', st); await syncAdminLoop(); }
  finally { setTimeout(() => { isAdminBusy = false; }, 600); }
};

window.resetFullGame = async function() {
  if (isAdminBusy) return;
  const btn = document.getElementById('btnStateLobby');
  if (btn && !btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'ПОДТВЕРДИТЬ СБРОС?'; setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = 'СБРОС'; } }, 3500); return; }
  if (btn) { delete btn.dataset.armed; btn.textContent = 'СБРОС'; }
  isAdminBusy = true;
  try { await dbSet('gameState', { state: 'lobby', sessionId: 'session_' + Date.now() }); await syncAdminLoop(); }
  finally { setTimeout(() => { isAdminBusy = false; }, 600); }
};

setInterval(() => {
  ['autoScrollWinners','hallPlayersGrid'].forEach(id => { const b = document.getElementById(id); if (b && b.scrollHeight > b.clientHeight) b.scrollTop = (b.scrollTop + b.clientHeight >= b.scrollHeight - 2) ? 0 : b.scrollTop + 1; });
}, 50);

(function() {
  const c = document.getElementById('goldParticles'); if (!c) return;
  const ctx = c.getContext('2d'); let w, h, sparks = Array.from({ length: 45 }, () => ({ x: Math.random() * 1920, y: Math.random() * 1080, r: Math.random() * 2.5 + 1, vy: Math.random() * 1.4 + 0.5, vx: (Math.random() - 0.5) * 0.6 }));
  const resize = () => { w = c.width = window.innerWidth; h = c.height = window.innerHeight; }; window.addEventListener('resize', resize); resize();
  (function tick() {
    ctx.clearRect(0, 0, w, h);
    const wv = document.getElementById('hallWinnersView');
    if (wv && !wv.classList.contains('hidden') && document.querySelectorAll('#hallWinnersList .winner-row').length > 0) {
      sparks.forEach(s => { s.y += s.vy * 2.2; s.x += s.vx; if (s.y > h) { s.y = -10; s.x = Math.random() * w; } ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 1.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(245,224,163,0.85)'; ctx.fill(); });
    }
    requestAnimationFrame(tick);
  })();
})();

switchScreen(getScreenMode());
setInterval(() => { if (lastScreenMode === 'player') syncPlayerLoop(); if (lastScreenMode === 'hall') syncHallLoop(); if (lastScreenMode === 'admin') syncAdminLoop(); }, 1500);