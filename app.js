let knownAnswers = new Set();
function showAnswerToast(name) {
  let box = document.getElementById("answerToastBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "answerToastBox";
    document.body.appendChild(box);
  }
  const item = document.createElement("div");
  item.className = "answer-toast-item";
  item.innerHTML = `<span class="toast-dot"></span><span>Ответили: <strong>${escapeHtml(name)}</strong></span>`;
  box.appendChild(item);
  setTimeout(() => {
    item.classList.add("hide");
    setTimeout(() => item.remove(), 400);
  }, 3200);
}
let shuffledRoles = [];
function maskLetters(el) {
  el.value = el.value.replace(/[^а-яА-ЯёЁa-zA-Z0-9\s\-]/g, "");
}
const FIREBASE_DB_URL =
  "https://" + "ruma-quiz-default-rtdb" + ".firebaseio.com";
const SITE_URL = "https://github.io";
const QUIZ_DATA = [
  {
    id: "c1",
    name: "Гремлин",
    img: "char1.jpg",
    correctRole: "Стоит на руках",
  },
  {
    id: "c2",
    name: "Гейша",
    img: "char2.jpg",
    correctRole: "Достает языком до носа",
  },
  {
    id: "c3",
    name: "Коза",
    img: "char3.jpg",
    correctRole: "Поет новогоднюю песню",
  },
  { id: "c4", name: "Монах", img: "char4.jpg", correctRole: "Жонглирует" },
];
let selectedHeroId = null,
  userMatches = {},
  questionStartTime = null,
  lastScreenMode = null;
let isJoining = false,
  isSubmitting = false,
  isAdminBusy = false;
function getDeviceId() {
  let id = localStorage.getItem("ruma_device_uid");
  if (!id) {
    id =
      "dev_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 8);
    localStorage.setItem("ruma_device_uid", id);
  }
  return id;
}
function escapeHtml(s) {
  return String(s || "").replace(
    /[&<>"]/g,
    (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m],
  );
}
async function dbGet(p) {
  const r = await fetch(FIREBASE_DB_URL + "/" + p + ".json?t=" + Date.now());
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function dbSet(p, d) {
  const r = await fetch(FIREBASE_DB_URL + "/" + p + ".json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(d),
  });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
function getScreenMode() {
  const p = new URLSearchParams(location.search).get("screen");
  return p === "hall" || p === "admin" ? p : "player";
}
function switchScreen(m) {
  if (lastScreenMode === m) return;
  lastScreenMode = m;
  document
    .getElementById("playerScreen")
    .classList.toggle("hidden", m !== "player");
  document
    .getElementById("hallScreen")
    .classList.toggle("hidden", m !== "hall");
  document
    .getElementById("adminScreen")
    .classList.toggle("hidden", m !== "admin");
  if (m === "hall") initHall();
  if (m === "admin") initAdmin();
}
let tapCount = 0,
  tapTimer = null;
document.addEventListener("click", (e) => {
  if (e.target.closest(".custom-logo")) {
    tapCount++;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => (tapCount = 0), 1200);
    if (tapCount >= 5) {
      tapCount = 0;
      switchScreen("admin");
    }
  }
  if (e.target.closest(".event-title")) {
    tapCount++;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => (tapCount = 0), 1200);
    if (tapCount >= 5) {
      tapCount = 0;
      switchScreen("hall");
    }
  }
});
async function joinGame() {
  if (isJoining) return;
  const capEl = document.getElementById("capName"),
    teamEl = document.getElementById("teamName"),
    err = document.getElementById("regError");
  err.classList.add("hidden");
  capEl.classList.remove("invalid");
  teamEl.classList.remove("invalid");
  const cap = capEl.value.trim(),
    team = teamEl.value.trim();
  if (cap.length < 2) {
    capEl.classList.add("invalid");
    err.textContent = "Введите имя капитана";
    err.classList.remove("hidden");
    return;
  }
  if (team.length < 2) {
    teamEl.classList.add("invalid");
    err.textContent = "Введите название команды";
    err.classList.remove("hidden");
    return;
  }
  const btn = document.getElementById("joinBtn");
  isJoining = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Входим...";
  }
  try {
    let st = await dbGet("gameState");
    if (!st || !st.sessionId) {
      st = { state: "lobby", sessionId: "session_" + Date.now() };
      await dbSet("gameState", st);
    }
    const label = cap + " • «" + team + "»",
      uid = getDeviceId();
    await dbSet("sessions/" + st.sessionId + "/players/" + uid, {
      name: label,
      joinedAt: Date.now(),
    });
    localStorage.setItem("ruma_session_id", st.sessionId);
    localStorage.setItem("ruma_player_id", uid);
    localStorage.setItem("ruma_player_label", label);
    localStorage.removeItem("ruma_answered_" + st.sessionId);
    document.getElementById("playerBadge").textContent = label;
    document.getElementById("playerRegStep").classList.add("hidden");
    document.getElementById("playerWaitStep").classList.remove("hidden");
  } catch (e) {
    err.textContent = "Ошибка: " + (e.message || e);
    err.classList.remove("hidden");
  } finally {
    isJoining = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Войти в игру";
    }
  }
}
function renderPlayerQuiz() {
  const grid = document.getElementById("playerCardsContainer"),
    pool = document.getElementById("talentsPool");
  if (!grid || !pool) return;
  grid.innerHTML = QUIZ_DATA.map((h) => {
    const m = userMatches[h.id],
      s = selectedHeroId === h.id;
    return (
      '<div class="vip-card ' +
      (s ? "selected " : "") +
      (m ? "matched" : "") +
      '" onclick="selectHero(\x27' +
      h.id +
      '\x27)"><div class="vip-photo-wrap"><img src="' +
      h.img +
      '"/><button type="button" class="zoom-btn" onclick="event.stopPropagation();openZoom(\x27' +
      h.img +
      '\x27)">🔍</button><button type="button" class="zoom-btn" onclick="event.stopPropagation();openZoom(\x27' +
      h.img +
      '\x27)">🔍</button></div><div class="vip-name">' +
      escapeHtml(h.name) +
      '</div><div class="vip-slot">' +
      (m ? escapeHtml(m) : "Нажмите и выберите") +
      "</div></div>"
    );
  }).join("");
  const used = Object.values(userMatches);
  const _rList =
    typeof shuffledRoles !== "undefined" && shuffledRoles.length
      ? shuffledRoles
      : QUIZ_DATA.map((x) => x.correctRole).sort(() => Math.random() - 0.5);
  pool.innerHTML = _rList
    .map(
      (r) =>
        `<button type="button" class="talent-pill ${used.includes(r) ? "used" : ""}" onclick="pickTalent('${escapeHtml(r)}')">${escapeHtml(r)}</button>`,
    )
    .join("");
  const b = document.getElementById("sendAnswerBtn");
  if (b) b.disabled = Object.keys(userMatches).length < QUIZ_DATA.length;
}
window.selectHero = (id) => {
  if (userMatches[id]) delete userMatches[id];
  selectedHeroId = selectedHeroId === id && !userMatches[id] ? null : id;
  renderPlayerQuiz();
};
window.pickTalent = (role) => {
  if (!selectedHeroId) {
    const e = QUIZ_DATA.find((h) => !userMatches[h.id]);
    if (e) selectedHeroId = e.id;
  }
  if (!selectedHeroId) return;
  for (const k in userMatches)
    if (userMatches[k] === role) delete userMatches[k];
  userMatches[selectedHeroId] = role;
  selectedHeroId = null;
  renderPlayerQuiz();
};
window.resetUserMatches = () => {
  userMatches = {};
  selectedHeroId = null;
  renderPlayerQuiz();
};
window.openZoom = (src) => {
  const m = document.getElementById("imgModal"),
    im = document.getElementById("modalImg");
  if (m && im) {
    im.src = src;
    m.classList.remove("hidden");
  }
};
async function submitQuiz() {
  if (isSubmitting || Object.keys(userMatches).length < QUIZ_DATA.length)
    return;
  const btn = document.getElementById("sendAnswerBtn");
  isSubmitting = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Отправляем...";
  }
  try {
    let score = 0;
    QUIZ_DATA.forEach((h) => {
      if (userMatches[h.id] === h.correctRole) score++;
    });
    const sec = questionStartTime
      ? ((Date.now() - questionStartTime) / 1000).toFixed(1)
      : "0.0";
    const sid = localStorage.getItem("ruma_session_id") || "session_1",
      uid = getDeviceId();
    await dbSet("sessions/" + sid + "/answers/" + uid, {
      name: localStorage.getItem("ruma_player_label") || "Команда",
      score,
      total: QUIZ_DATA.length,
      timeSec: parseFloat(sec),
    });
    localStorage.setItem("ruma_answered_" + sid, "1");
    document.getElementById("spentTimeLabel").textContent =
      "Ваше время: " + sec + " сек.";
    document.getElementById("playerQuizStep").classList.add("hidden");
    document.getElementById("playerDoneStep").classList.remove("hidden");
  } finally {
    isSubmitting = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Отправить ответ";
    }
  }
}
async function syncPlayerLoop() {
  if (lastScreenMode !== "player") return;
  try {
    const st = (await dbGet("gameState")) || {
      state: "lobby",
      sessionId: "session_1",
    };
    const sSid = localStorage.getItem("ruma_session_id"),
      sPid = localStorage.getItem("ruma_player_id");
    if (!sSid || sSid !== st.sessionId || !sPid) {
      ["playerWaitStep", "playerQuizStep", "playerDoneStep"].forEach((i) =>
        document.getElementById(i).classList.add("hidden"),
      );
      document.getElementById("playerRegStep").classList.remove("hidden");
      questionStartTime = null;
      return;
    }
    document.getElementById("playerBadge").textContent =
      localStorage.getItem("ruma_player_label") || "";
    if (localStorage.getItem("ruma_answered_" + st.sessionId) === "1") {
      ["playerRegStep", "playerWaitStep", "playerQuizStep"].forEach((i) =>
        document.getElementById(i).classList.add("hidden"),
      );
      document.getElementById("playerDoneStep").classList.remove("hidden");
      return;
    }
    if (st.state === "question") {
      ["playerRegStep", "playerWaitStep", "playerDoneStep"].forEach((i) =>
        document.getElementById(i).classList.add("hidden"),
      );
      const q = document.getElementById("playerQuizStep");
      if (q.classList.contains("hidden")) {
        userMatches = {};
        selectedHeroId = null;
        shuffledRoles = QUIZ_DATA.map((x) => x.correctRole).sort(
          () => Math.random() - 0.5,
        );
        questionStartTime = Date.now();
        renderPlayerQuiz();
        q.classList.remove("hidden");
      }
    } else {
      ["playerRegStep", "playerQuizStep", "playerDoneStep"].forEach((i) =>
        document.getElementById(i).classList.add("hidden"),
      );
      document.getElementById("playerWaitStep").classList.remove("hidden");
    }
  } catch (e) {}
}
function initHall() {
  const hg = document.getElementById("hallCardsGrid"),
    rp = document.getElementById("hallRolesPreview");
  if (hg)
    hg.innerHTML = QUIZ_DATA.map(
      (h) =>
        '<div class="vip-card"><div class="vip-photo-wrap"><img src="' +
        h.img +
        '"/><button type="button" class="zoom-btn" onclick="event.stopPropagation();openZoom(\x27' +
        h.img +
        '\x27)">🔍</button></div><div class="vip-name">' +
        escapeHtml(h.name) +
        "</div></div>",
    ).join("");
  if (rp) {
    const sh = QUIZ_DATA.map((h) => h.correctRole).sort(
      () => Math.random() - 0.5,
    );
    rp.innerHTML = sh
      .map((r) => '<div class="player-chip">' + escapeHtml(r) + "</div>")
      .join("");
  }
  syncHallLoop();
}
async function syncHallLoop() {
  if (lastScreenMode !== "hall") return;
  try {
    const st = (await dbGet("gameState")) || {
      state: "lobby",
      sessionId: "session_1",
    };
    const players = Object.values(
      (await dbGet("sessions/" + st.sessionId + "/players")) || {},
    );
    const answers = Object.values(
      (await dbGet("sessions/" + st.sessionId + "/answers")) || {},
    );
    document
      .getElementById("hallLobbyView")
      .classList.toggle("hidden", st.state !== "lobby");
    document
      .getElementById("hallQuestionView")
      .classList.toggle("hidden", st.state !== "question");
    document
      .getElementById("hallWinnersView")
      .classList.toggle("hidden", st.state !== "winners");
    if (st.state === "lobby") {
      knownAnswers.clear();
      const _ag = document.getElementById("hallAnsweredGrid");
      if (_ag) _ag.innerHTML = "";
      document.getElementById("hallPlayerCount").textContent = players.length;
      const g = document.getElementById("hallPlayersGrid");
      g.classList.toggle("crowded", players.length > 45);
      const hash = players.map((p) => p.name).join("|");
      if (g.dataset.hash !== hash) {
        g.dataset.hash = hash;
        g.innerHTML = players
          .map(
            (p) => '<div class="player-chip">' + escapeHtml(p.name) + "</div>",
          )
          .join("");
      }
    } else if (st.state === "question") {
      const b = document.getElementById("hallStatusBadgeText");
      if (b)
        b.textContent =
          players.length > 0
            ? "ПРИНЯТО ОТВЕТОВ: " + answers.length + " ИЗ " + players.length
            : "ИДЕТ ПРИЕМ ОТВЕТОВ";
      const ag = document.getElementById("hallAnsweredGrid");
      if (ag) {
        ag.classList.toggle("crowded", answers.length > 40);
        if (answers.length === 0) {
          knownAnswers.clear();
          ag.innerHTML = "";
        }
        answers.forEach((a) => {
          if (!knownAnswers.has(a.name)) {
            knownAnswers.add(a.name);
            const chip = document.createElement("div");
            chip.className = "player-chip answered-chip pop-in-chip";
            chip.textContent = a.name;
            ag.appendChild(chip);
            showAnswerToast(a.name);
          }
        });
      }
    } else if (st.state === "winners") {
      knownAnswers.clear();
      const ag = document.getElementById("hallAnsweredGrid");
      if (ag) ag.innerHTML = "";
      const win = [...answers].sort(
        (a, b) =>
          Number(b.score) - Number(a.score) ||
          Number(a.timeSec) - Number(b.timeSec),
      );
      const list = document.getElementById("hallWinnersList");
      if (!win.length) {
        list.innerHTML = `<div style="text-align:center;padding:30px 16px;background:rgba(4,33,27,0.75);border:1px solid rgba(216,184,106,0.3);border-radius:18px;"><div class="gold-line" style="width:60%;margin:0 auto 18px;"></div><div style="font-size:24px;color:var(--gold-champagne);font-weight:700;margin-bottom:8px;">Ответов пока нет</div><div style="font-size:18px;color:var(--text-muted);">Ни одна команда не успела отправить результат</div></div>`;
      } else {
        const top3 = win
          .slice(0, 3)
          .map(
            (w, i) =>
              `<div class="winner-row rank-${i + 1}"><strong><span class="rank-num">${i + 1}</span>${escapeHtml(w.name)}</strong><span class="win-meta">${Number(w.score)}/${QUIZ_DATA.length} • ${w.timeSec} сек.</span></div>`,
          )
          .join("");
        const rest =
          win.length > 3
            ? `<div class="winners-rest-grid" id="autoScrollWinners">` +
              win
                .slice(3)
                .map(
                  (w, i) =>
                    `<div class="winner-row"><strong>${i + 4}. ${escapeHtml(w.name)}</strong><span class="win-meta">${Number(w.score)}/${QUIZ_DATA.length} • ${w.timeSec} сек.</span></div>`,
                )
                .join("") +
              `</div>`
            : "";
        list.innerHTML = top3 + rest;
      }
    }
  } catch (e) {}
}
function initAdmin() {
  document.getElementById("adminLockBox").classList.remove("hidden");
  document.getElementById("adminControlsBox").classList.add("hidden");
  const inp = document.getElementById("adminPinInput");
  if (inp) {
    inp.value = "";
    inp.classList.remove("invalid");
  }
  syncAdminLoop();
}
window.unlockAdmin = () => {
  const inp = document.getElementById("adminPinInput"),
    err = document.getElementById("adminPinErr");
  if (inp && inp.value.trim() === "1812") {
    if (err) err.classList.add("hidden");
    document.getElementById("adminLockBox").classList.add("hidden");
    document.getElementById("adminControlsBox").classList.remove("hidden");
  } else {
    if (err) err.classList.remove("hidden");
    if (inp) inp.classList.add("invalid");
  }
};
async function syncAdminLoop() {
  if (lastScreenMode !== "admin") return;
  try {
    const st = (await dbGet("gameState")) || {
      state: "lobby",
      sessionId: "session_1",
    };
    document.getElementById("adminStateLabel").textContent =
      { lobby: "Ожидание", question: "Вопрос", winners: "Рейтинг" }[st.state] ||
      "Ожидание";
    document.getElementById("adminPlayersNum").textContent = Object.keys(
      (await dbGet("sessions/" + st.sessionId + "/players")) || {},
    ).length;
    document.getElementById("adminAnswersNum").textContent = Object.keys(
      (await dbGet("sessions/" + st.sessionId + "/answers")) || {},
    ).length;
    const bq = document.getElementById("btnStateQuestion"),
      bw = document.getElementById("btnStateWinners");
    if (bq) {
      bq.classList.toggle("btn-outline", st.state !== "question");
      bq.disabled = st.state === "question";
    }
    if (bw) {
      bw.classList.toggle("btn-outline", st.state !== "winners");
      bw.disabled = st.state === "winners";
    }
  } catch (e) {}
}
window.setGameState = async (s) => {
  if (isAdminBusy) return;
  const btn = document.getElementById(
      s === "question" ? "btnStateQuestion" : "btnStateWinners",
    ),
    def = s === "question" ? "ЗАПУСК" : "РЕЙТИНГ";
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "ПОДТВЕРДИТЬ " + def + "?";
    setTimeout(() => {
      if (btn.dataset.armed) {
        delete btn.dataset.armed;
        btn.textContent = def;
      }
    }, 3500);
    return;
  }
  if (btn) {
    delete btn.dataset.armed;
    btn.textContent = def;
  }
  isAdminBusy = true;
  try {
    const st = (await dbGet("gameState")) || {
      state: "lobby",
      sessionId: "session_" + Date.now(),
    };
    st.state = s;
    await dbSet("gameState", st);
    await syncAdminLoop();
  } finally {
    setTimeout(() => (isAdminBusy = false), 600);
  }
};
window.resetFullGame = async () => {
  if (isAdminBusy) return;
  const btn = document.getElementById("btnStateLobby");
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "ПОДТВЕРДИТЬ СБРОС?";
    setTimeout(() => {
      if (btn.dataset.armed) {
        delete btn.dataset.armed;
        btn.textContent = "СБРОС";
      }
    }, 3500);
    return;
  }
  if (btn) {
    delete btn.dataset.armed;
    btn.textContent = "СБРОС";
  }
  isAdminBusy = true;
  try {
    await dbSet("gameState", {
      state: "lobby",
      sessionId: "session_" + Date.now(),
    });
    await syncAdminLoop();
  } finally {
    setTimeout(() => (isAdminBusy = false), 600);
  }
};
let scrollDir = {
  autoScrollWinners: 1,
  hallPlayersGrid: 1,
  hallAnsweredGrid: 1,
};
setInterval(() => {
  ["autoScrollWinners", "hallPlayersGrid", "hallAnsweredGrid"].forEach((id) => {
    const b = document.getElementById(id);
    if (!b || b.scrollHeight <= b.clientHeight + 4) return;
    b.scrollTop += scrollDir[id];
    if (b.scrollTop + b.clientHeight >= b.scrollHeight - 2) scrollDir[id] = -1;
    else if (b.scrollTop <= 1) scrollDir[id] = 1;
  });
}, 35);
(function () {
  const c = document.getElementById("goldParticles");
  if (!c) return;
  const ctx = c.getContext("2d");
  let w,
    h,
    sparks = Array.from({ length: 45 }, () => ({
      x: Math.random() * 1920,
      y: Math.random() * 1080,
      r: Math.random() * 2.5 + 1,
      vy: Math.random() * 1.4 + 0.5,
      vx: (Math.random() - 0.5) * 0.6,
    }));
  const rz = () => {
    w = c.width = innerWidth;
    h = c.height = innerHeight;
  };
  addEventListener("resize", rz);
  rz();
  (function tk() {
    ctx.clearRect(0, 0, w, h);
    const wv = document.getElementById("hallWinnersView");
    if (
      wv &&
      !wv.classList.contains("hidden") &&
      document.querySelectorAll("#hallWinnersList .winner-row").length > 0
    )
      sparks.forEach((s) => {
        s.y += s.vy * 2.2;
        s.x += s.vx;
        if (s.y > h) {
          s.y = -10;
          s.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 1.4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(245,224,163,0.85)";
        ctx.fill();
      });
    requestAnimationFrame(tk);
  })();
})();
switchScreen(getScreenMode());
setInterval(() => {
  if (lastScreenMode === "player") syncPlayerLoop();
  if (lastScreenMode === "hall") syncHallLoop();
  if (lastScreenMode === "admin") syncAdminLoop();
}, 1500);

window.resetFullGame = async () => {
  if (isAdminBusy) return;
  const btn = document.getElementById("btnStateLobby");
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "ПОДТВЕРДИТЬ СБРОС?";
    setTimeout(() => {
      if (btn.dataset.armed) {
        delete btn.dataset.armed;
        btn.textContent = "СБРОС";
      }
    }, 3500);
    return;
  }
  if (btn) {
    delete btn.dataset.armed;
    btn.textContent = "СБРОС";
  }
  isAdminBusy = true;
  try {
    await dbSet("gameState", {
      state: "lobby",
      sessionId: "session_" + Date.now(),
    });
    await syncAdminLoop();
  } finally {
    setTimeout(() => (isAdminBusy = false), 600);
  }
};

setInterval(() => {
  ["autoScrollWinners", "hallPlayersGrid"].forEach((id) => {
    const b = document.getElementById(id);
    if (b && b.scrollHeight > b.clientHeight)
      b.scrollTop =
        b.scrollTop + b.clientHeight >= b.scrollHeight - 2
          ? 0
          : b.scrollTop + 1;
  });
}, 50);

switchScreen(getScreenMode());
setInterval(() => {
  if (lastScreenMode === "player") syncPlayerLoop();
  if (lastScreenMode === "hall") syncHallLoop();
  if (lastScreenMode === "admin") syncAdminLoop();
}, 1500);
(function () {
  let c = document.getElementById("goldParticles");
  if (!c) {
    c = document.createElement("canvas");
    c.id = "goldParticles";
    c.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99;";
    document.body.appendChild(c);
  }
  const ctx = c.getContext("2d");
  let w, h;
  const resize = () => {
    w = c.width = window.innerWidth;
    h = c.height = window.innerHeight;
  };
  window.addEventListener("resize", resize);
  resize();
  const sparks = Array.from({ length: 65 }, () => ({
    x: Math.random() * 1920,
    y: Math.random() * 1080,
    r: Math.random() * 3 + 1.2,
    vy: Math.random() * 1.8 + 0.8,
    vx: (Math.random() - 0.5) * 0.9,
  }));
  function tick() {
    ctx.clearRect(0, 0, w, h);
    const wv = document.getElementById("hallWinnersView");
    const hasWin =
      wv &&
      !wv.classList.contains("hidden") &&
      document.querySelectorAll("#hallWinnersList .winner-row").length > 0;
    if (hasWin) {
      sparks.forEach((s) => {
        s.y += s.vy * 2;
        s.x += s.vx;
        if (s.y > h) {
          s.y = -10;
          s.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(245, 224, 163, 0.9)";
        ctx.fill();
      });
    }
    requestAnimationFrame(tick);
  }
  tick();
})();
window.toggleHallRotate = function (force) {
  const next =
    typeof force === "boolean"
      ? force
      : !document.body.classList.contains("rotated-90");
  document.body.classList.toggle("rotated-90", next);
  localStorage.setItem("ruma_hall_rot90", next ? "1" : "0");
};
(function () {
  const b = document.getElementById("rotateHallBtn");
  if (b && getScreenMode() !== "hall") b.style.display = "none";
  if (
    getScreenMode() === "hall" &&
    new URLSearchParams(location.search).get("rotate") === "1"
  ) {
    window.toggleHallRotate(true);
  }
})();

// === SAFE AUTO-SCROLL FOR LOBBY & WINNERS ===
(function initSafeHallScrolls() {
  let lDir = 1,
    lPos = 0,
    lPause = 0,
    lastTs = 0;

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(ts - lastTs, 50);
    lastTs = ts;

    const grid = document.getElementById("hallPlayersGrid");
    const lobby = document.getElementById("hallLobbyView");
    if (grid && lobby && !lobby.classList.contains("hidden")) {
      const maxL = grid.scrollHeight - grid.clientHeight;
      if (maxL > 4) {
        grid.style.scrollBehavior = "auto";
        if (ts >= lPause) {
          lPos += lDir * (dt * 0.032);
          if (lDir === 1 && lPos >= maxL) {
            lPos = maxL;
            lDir = -1;
            lPause = ts + 1800;
          } else if (lDir === -1 && lPos <= 0) {
            lPos = 0;
            lDir = 1;
            lPause = ts + 1800;
          }
          grid.scrollTop = lPos;
        }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

// === AUTO CACHE-BUSTING VERSION WATCHER ===
(function initAutoCacheBustingWatcher() {
  let initialVersion = null;
  const basePath =
    location.pathname.includes("/hall") || location.pathname.includes("/admin")
      ? "../version.json"
      : "./version.json";

  async function checkServerVersion() {
    try {
      const res = await fetch(`${basePath}?_nc=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || typeof data.v === "undefined") return;

      if (initialVersion === null) {
        initialVersion = String(data.v);
        return;
      }

      if (String(data.v) !== initialVersion) {
        const url = new URL(window.location.href);
        url.searchParams.set("_t", String(data.v));
        window.location.replace(url.toString());
      }
    } catch (e) {}
  }

  checkServerVersion();
  setInterval(checkServerVersion, 12000);
})();
