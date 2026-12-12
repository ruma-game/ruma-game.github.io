const QUIZ_DATA = [
  { id: "char1", name: "Гремлин", photo: "char1.jpg", correctRole: "Стоит на руках" },
  { id: "char2", name: "Гейша", photo: "char2.jpg", correctRole: "Достает языком до носа" },
  { id: "char3", name: "Коза", photo: "char3.jpg", correctRole: "Поет новогоднюю песню" },
  { id: "char4", name: "Монах", photo: "char4.jpg", correctRole: "Жонглирование" }
];
const ALL_ROLES = ["Жонглирование", "Достает языком до носа", "Поет новогоднюю песню", "Стоит на руках"];
const FIREBASE_DB_URL = "https://" + "ruma-quiz-default-rtdb" + ".firebaseio.com";
const screenMode = new URLSearchParams(location.search).get('screen') || 'player';
let questionStartTime = 0, activeHeroId = "char1", userMatches = {};

(function() {
  const layer = document.getElementById('sparksLayer');
  if (!layer) return;
  for (let i = 0; i < 36; i++) {
    const s = document.createElement('div'); s.className = 'spark';
    const sz = (Math.random() * 3.5 + 1.5).toFixed(1) + 'px';
    s.style.width = sz; s.style.height = sz; s.style.left = (Math.random() * 100).toFixed(1) + '%';
    s.style.animationDuration = (Math.random() * 9 + 7).toFixed(1) + 's'; s.style.animationDelay = (-Math.random() * 12).toFixed(1) + 's';
    layer.appendChild(s);
  }
})();

function openPhoto(src, title) { document.getElementById('imgModalSrc').src = src; document.getElementById('imgModalTitle').textContent = title; document.getElementById('imgModal').classList.remove('hidden'); }
function maskLetters(el) { el.classList.remove('invalid'); let v = el.value.replace(/[^а-яА-ЯёЁa-zA-Z\s-]/g, '').replace(/\s{2,}/g, ' '); el.value = v ? v[0].toUpperCase() + v.slice(1) : ''; }
function maskTeam(el) { el.classList.remove('invalid'); let v = el.value.replace(/[^а-яА-ЯёЁa-zA-Z0-9\s"«»-]/g, '').replace(/\s{2,}/g, ' '); el.value = v ? v[0].toUpperCase() + v.slice(1) : ''; }

async function dbGet(p) {
  if (FIREBASE_DB_URL && location.protocol.startsWith('http')) { const r = await fetch(FIREBASE_DB_URL + '/' + p + '.json'); return await r.json(); }
  const s = JSON.parse(localStorage.getItem('ruma_local_db') || '{}');
  return p.split('/').reduce((a, k) => (a && a[k] !== undefined ? a[k] : null), s);
}
async function dbSet(p, v) {
  if (FIREBASE_DB_URL && location.protocol.startsWith('http')) { await fetch(FIREBASE_DB_URL + '/' + p + '.json', { method: 'PUT', body: JSON.stringify(v) }); return; }
  const s = JSON.parse(localStorage.getItem('ruma_local_db') || '{}'), keys = p.split('/'); let c = s;
  for (let i = 0; i < keys.length - 1; i++) { if (!c[keys[i]]) c[keys[i]] = {}; c = c[keys[i]]; }
  c[keys[keys.length - 1]] = v; localStorage.setItem('ruma_local_db', JSON.stringify(s));
}
async function dbPush(p, v) {
  if (FIREBASE_DB_URL && location.protocol.startsWith('http')) { const r = await fetch(FIREBASE_DB_URL + '/' + p + '.json', { method: 'POST', body: JSON.stringify(v) }); return (await r.json()).name; }
  const id = 'id_' + Date.now() + '_' + Math.floor(Math.random() * 1000); await dbSet(p + '/' + id, v); return id;
}

if (screenMode === 'hall') { document.getElementById('playerScreen').classList.add('hidden'); document.getElementById('hallScreen').classList.remove('hidden'); initHall(); }
else if (screenMode === 'admin') { document.getElementById('playerScreen').classList.add('hidden'); document.getElementById('adminScreen').classList.remove('hidden'); initAdmin(); }
else { initPlayer(); }
function renderVipQuiz() {
  const box = document.getElementById('playerCardsContainer'), pool = document.getElementById('talentsPool');
  box.innerHTML = '';
  QUIZ_DATA.forEach(h => {
    const chosen = userMatches[h.id] || '', card = document.createElement('div');
    card.className = 'vip-card' + (activeHeroId === h.id ? ' active' : '') + (chosen ? ' matched' : '');
    card.onclick = () => { if (chosen && activeHeroId === h.id) delete userMatches[h.id]; else activeHeroId = h.id; renderVipQuiz(); };
    card.innerHTML = '<span class="zoom-badge" onclick="event.stopPropagation();openPhoto(\'' + h.photo + '\',\'' + h.name + '\')">Фото</span><div class="vip-img-wrap"><img src="' + h.photo + '" onerror="if(!this.dataset.f){this.dataset.f=1;this.src=\'' + h.id + '.png\'}" /></div><div class="vip-name">' + h.name + '</div><div class="vip-slot">' + (chosen || 'Нажмите и выберите') + '</div>';
    box.appendChild(card);
  });
  const used = Object.values(userMatches); pool.innerHTML = '';
  ALL_ROLES.forEach(role => {
    const btn = document.createElement('div'); btn.className = 'talent-pill' + (used.includes(role) ? ' used' : ''); btn.textContent = role;
    btn.onclick = () => { if (!activeHeroId) return; userMatches[activeHeroId] = role; const nx = QUIZ_DATA.find(x => !userMatches[x.id]); if (nx) activeHeroId = nx.id; renderVipQuiz(); };
    pool.appendChild(btn);
  });
  document.getElementById('sendAnswerBtn').disabled = Object.keys(userMatches).length < QUIZ_DATA.length;
}

function initPlayer() { ALL_ROLES.sort(() => Math.random() - 0.5); renderVipQuiz(); syncPlayerLoop(); setInterval(syncPlayerLoop, 1500); }

async function joinGame() {
  const capEl = document.getElementById('capName'), teamEl = document.getElementById('teamName'), err = document.getElementById('regError'); err.classList.add('hidden');
  const cap = capEl.value.trim(), team = teamEl.value.trim();
  if (cap.length < 2) { capEl.classList.add('invalid'); err.textContent = "Введите имя капитана"; err.classList.remove('hidden'); return; }
  if (team.length < 2) { teamEl.classList.add('invalid'); err.textContent = "Введите название команды"; err.classList.remove('hidden'); return; }
  const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' }, label = cap + ' • «' + team + '»';
  const pid = await dbPush('sessions/' + st.sessionId + '/players', { name: label, joinedAt: Date.now() });
  localStorage.setItem('ruma_session_id', st.sessionId); localStorage.setItem('ruma_player_id', pid); localStorage.setItem('ruma_player_label', label); localStorage.removeItem('ruma_answered_' + st.sessionId);
  document.getElementById('playerBadge').textContent = label; document.getElementById('playerRegStep').classList.add('hidden'); document.getElementById('playerWaitStep').classList.remove('hidden');
}

async function syncPlayerLoop() {
  const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' }, pid = localStorage.getItem('ruma_player_id') || '';
  if (!pid || localStorage.getItem('ruma_session_id') !== st.sessionId) { ['playerWaitStep','playerQuizStep','playerDoneStep'].forEach(i => document.getElementById(i).classList.add('hidden')); document.getElementById('playerRegStep').classList.remove('hidden'); return; }
  document.getElementById('playerBadge').textContent = localStorage.getItem('ruma_player_label') || '';
  if (localStorage.getItem('ruma_answered_' + st.sessionId) === '1') { ['playerRegStep','playerWaitStep','playerQuizStep'].forEach(i => document.getElementById(i).classList.add('hidden')); document.getElementById('playerDoneStep').classList.remove('hidden'); return; }
  if (st.state === 'question') { if (!questionStartTime) questionStartTime = Date.now(); ['playerRegStep','playerWaitStep'].forEach(i => document.getElementById(i).classList.add('hidden')); document.getElementById('playerQuizStep').classList.remove('hidden'); }
  else { questionStartTime = 0; ['playerRegStep','playerQuizStep'].forEach(i => document.getElementById(i).classList.add('hidden')); document.getElementById('playerWaitStep').classList.remove('hidden'); }
}

async function submitQuiz() {
  if (Object.keys(userMatches).length < QUIZ_DATA.length) return;
  let score = 0; QUIZ_DATA.forEach(h => { if (userMatches[h.id] === h.correctRole) score++; });
  const sec = questionStartTime ? ((Date.now() - questionStartTime) / 1000).toFixed(1) : "0.0", sid = localStorage.getItem('ruma_session_id') || 'session_1';
  await dbPush('sessions/' + sid + '/answers', { name: localStorage.getItem('ruma_player_label'), score, total: QUIZ_DATA.length, timeSec: parseFloat(sec) });
  localStorage.setItem('ruma_answered_' + sid, '1'); document.getElementById('spentTimeLabel').textContent = 'Ваше время: ' + sec + ' сек.';
  document.getElementById('playerQuizStep').classList.add('hidden'); document.getElementById('playerDoneStep').classList.remove('hidden');
}
function initHall() {
  const qrBox = document.getElementById("hallQr"); qrBox.innerHTML = ""; const targetUrl = location.protocol.startsWith("http") ? location.href.split("?")[0] : ("https://" + "ruma-game.github.io/"); new QRCode(qrBox, { text: targetUrl, width: 240, height: 240, colorDark: "#04211b", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M });" />';
  const rBox = document.getElementById('hallRolesPreview'); ALL_ROLES.forEach(r => { const b = document.createElement('div'); b.className = 'player-chip'; b.style.textAlign = 'center'; b.textContent = r; rBox.appendChild(b); });
  const box = document.getElementById('hallCharactersPreview');
  QUIZ_DATA.forEach(c => { const d = document.createElement('div'); d.className = 'vip-card'; d.style.cursor = 'default'; d.innerHTML = '<div class="vip-img-wrap"><img src="' + c.photo + '" onerror="if(!this.dataset.f){this.dataset.f=1;this.src=\'' + c.id + '.png\'}" /></div><div class="vip-name">' + c.name + '</div>'; box.appendChild(d); });
  syncHallLoop(); setInterval(syncHallLoop, 1500);
}

async function syncHallLoop() {
  const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
  const players = Object.values((await dbGet('sessions/' + st.sessionId + '/players')) || {}), answers = Object.values((await dbGet('sessions/' + st.sessionId + '/answers')) || {});
  document.getElementById('hallPlayerCount').textContent = players.length; document.getElementById('hallTotalPlayers').textContent = players.length; document.getElementById('hallAnsweredCount').textContent = answers.length;
  document.getElementById('hallPlayersGrid').innerHTML = players.length ? [...players].reverse().map(p => '<div class="player-chip">' + escapeHtml(p.name) + '</div>').join('') : '<span style="color:var(--text-muted);font-size:16px;">Ожидаем команды...</span>';
  ['hallLobbyView','hallQuestionView','hallWinnersView'].forEach(i => document.getElementById(i).classList.add('hidden'));
  if (st.state === 'question') document.getElementById('hallQuestionView').classList.remove('hidden');
  else if (st.state === 'winners') {
    document.getElementById('hallWinnersView').classList.remove('hidden');
    const win = answers.filter(a => a.score === a.total).sort((a, b) => a.timeSec - b.timeSec);
    document.getElementById('hallWinnersList').innerHTML = win.length ? win.map((w, i) => '<div class="winner-row ' + (i===0?'rank-1':'') + '"><strong>' + (i+1) + '. ' + escapeHtml(w.name) + '</strong><span style="color:#7dffb3;font-weight:700;">' + w.timeSec + ' сек.</span></div>').join('') : '<div style="margin: 8vh auto; padding: 36px 24px; border: 1.5px solid var(--gold-main); border-radius: 20px; background: rgba(3, 24, 19, 0.85); text-align: center; box-shadow: 0 15px 40px rgba(0,0,0,0.6);"><div class="gold-line" style="width:60%;margin:0 auto 18px;"></div><h3 style="font-family: \'Georgia\', serif; color: var(--gold-champagne); font-size: 26px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 12px;">Тайна Дракона осталась неразгаданной</h3><p style="color: var(--text-muted); font-size: 18px; line-height: 1.5;">В этом раунде никому не удалось безошибочно угадать таланты всех героев</p></div>';
  } else document.getElementById('hallLobbyView').classList.remove('hidden');
}

function initAdmin() { syncAdminLoop(); setInterval(syncAdminLoop, 1500); }
async function syncAdminLoop() {
  const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
  document.getElementById('adminPlayersNum').textContent = Object.keys((await dbGet('sessions/' + st.sessionId + '/players')) || {}).length;
  document.getElementById('adminAnswersNum').textContent = Object.keys((await dbGet('sessions/' + st.sessionId + '/answers')) || {}).length;
  const map = { lobby: 'Ожидание', question: 'Запуск (вопрос)', winners: 'Рейтинг' };
  document.getElementById('adminStateLabel').textContent = map[st.state] || st.state;
  ['btnStateQuestion','btnStateWinners','btnStateLobby'].forEach(i => document.getElementById(i).classList.add('btn-outline'));
  if (st.state === 'question') document.getElementById('btnStateQuestion').classList.remove('btn-outline');
  if (st.state === 'winners') document.getElementById('btnStateWinners').classList.remove('btn-outline');
  if (st.state === 'lobby') document.getElementById('btnStateLobby').classList.remove('btn-outline');
}
async function setGameState(s) { const c = (await dbGet('gameState')) || { sessionId: 'session_1' }; await dbSet('gameState', { state: s, sessionId: c.sessionId }); syncAdminLoop(); }
async function resetFullGame() { if (confirm("Сбросить игру и выкинуть всех?")) { await dbSet('gameState', { state: 'lobby', sessionId: 'session_' + Date.now() }); syncAdminLoop(); } }
function escapeHtml(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
(function() {
  let rainTimer = null;
  function spawnOneGold() {
    const layer = document.getElementById('sparksLayer');
    if (!layer) return;
    const el = document.createElement('div');
    const left = Math.random() * 100;
    const size = 5 + Math.random() * 7;
    const dur = 4 + Math.random() * 3;
    const isSpark = Math.random() > 0.5;
    el.style.cssText = 'position:fixed;left:' + left + '%;top:-20px;width:' + size + 'px;height:' + (isSpark ? size : size * 1.6) + 'px;border-radius:' + (isSpark ? '50%' : '2px') + ';background:linear-gradient(135deg,#fff8dc,#f5e1a4,#d8b86a);box-shadow:0 0 10px rgba(245,225,164,0.8);opacity:0.95;pointer-events:none;z-index:999;transition:top ' + dur + 's linear,transform ' + dur + 's ease-in-out,opacity 1s;';
    layer.appendChild(el);
    requestAnimationFrame(() => {
      el.style.top = '106vh';
      el.style.transform = 'translateX(' + ((Math.random() - 0.5) * 160) + 'px) rotate(' + (360 + Math.random() * 540) + 'deg)';
    });
    setTimeout(() => { el.style.opacity = '0'; }, (dur - 0.8) * 1000);
    setTimeout(() => el.remove(), dur * 1000 + 200);
  }
  setInterval(() => {
    const wv = document.getElementById('hallWinnersView');
    const isVis = wv && !wv.classList.contains('hidden') && document.querySelectorAll('#hallWinnersList .winner-row').length > 0;
    if (isVis && !rainTimer) {
      for (let i = 0; i < 35; i++) setTimeout(spawnOneGold, i * 60);
      rainTimer = setInterval(spawnOneGold, 130);
    } else if (!isVis && rainTimer) {
      clearInterval(rainTimer);
      rainTimer = null;
    }
  }, 300);
})();
(function() {
  function bindSecretTap(selector, targetMode) {
    let taps = 0, timer = null;
    document.querySelectorAll(selector).forEach(el => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        taps++;
        clearTimeout(timer);
        timer = setTimeout(() => { taps = 0; }, 2000);
        if (taps >= 5) {
          taps = 0;
          ['playerScreen', 'hallScreen', 'adminScreen'].forEach(id => {
            const box = document.getElementById(id);
            if (box) box.classList.add('hidden');
          });
          if (targetMode === 'admin') {
            document.getElementById('adminScreen').classList.remove('hidden');
            initAdmin();
          } else if (targetMode === 'hall') {
            document.getElementById('hallScreen').classList.remove('hidden');
            initHall();
          }
        }
      });
    });
  }
  bindSecretTap('.ruma-wordmark, .custom-logo', 'admin');
  bindSecretTap('.event-title', 'hall');
})();

initAdmin = function() {
  document.getElementById('adminLockBox').classList.remove('hidden');
  document.getElementById('adminControlsBox').classList.add('hidden');
  const inp = document.getElementById('adminPinInput');
  if (inp) { inp.value = ''; inp.classList.remove('invalid'); }
  syncAdminLoop();
  setInterval(syncAdminLoop, 2000);
};

window.unlockAdmin = function() {
  const inp = document.getElementById('adminPinInput');
  const err = document.getElementById('adminPinErr');
  if (inp && inp.value.trim() === '1812') {
    if (err) err.classList.add('hidden');
    document.getElementById('adminLockBox').classList.add('hidden');
    document.getElementById('adminControlsBox').classList.remove('hidden');
  } else {
    if (err) err.classList.remove('hidden');
    if (inp) inp.classList.add('invalid');
  }
};

const origSetGameState = setGameState;
setGameState = async function(s) {
  const btnId = s === 'question' ? 'btnStateQuestion' : 'btnStateWinners';
  const defText = s === 'question' ? 'ЗАПУСК' : 'РЕЙТИНГ';
  const btn = document.getElementById(btnId);
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'ПОДТВЕРДИТЬ ' + defText + '?';
    setTimeout(() => {
      if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = defText; }
    }, 3500);
    return;
  }
  if (btn) { delete btn.dataset.armed; btn.textContent = defText; }
  await origSetGameState(s);
};


const strictPlayerSync = syncPlayerLoop;
syncPlayerLoop = async function() {
  const st = (await dbGet('gameState')) || { state: 'lobby', sessionId: 'session_1' };
  const pid = localStorage.getItem('ruma_player_id') || '';
  if (pid && localStorage.getItem('ruma_session_id') === st.sessionId && !localStorage.getItem('ruma_joined_at_' + st.sessionId)) {
    localStorage.setItem('ruma_joined_at_' + st.sessionId, String(Date.now()));
  }
  await strictPlayerSync();
};


(function() {
  function renderLocalQr() {
    const c = document.getElementById('qrCanvas');
    if (!c) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, 240, 240); };
    img.onerror = () => {
      const box = document.getElementById('hallQr');
      if (box) box.innerHTML = '<div style="width:240px;height:240px;display:flex;align-items:center;justify-content:center;text-align:center;color:#04211b;font-weight:700;font-size:15px;padding:12px;">ruma-game.github.io/</div>';
    };
    const u = encodeURIComponent('https://' + 'ruma-game.github.io/');
    img.src = 'https://' + 'api.qrserver' + '.com/v1/create-qr-code/?size=240x240&color=04211b&data=' + u;
  }
  const oldHall = window.initHall;
  window.initHall = function() {
    if (typeof oldHall === 'function') oldHall();
    setTimeout(renderLocalQr, 100);
  };
  if (location.search.indexOf('screen=hall') !== -1) setTimeout(renderLocalQr, 100);
})();
