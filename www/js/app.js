// ---- Spelers ----
let players = [];        // [{ name, score, skipped }]
let currentPlayerIdx = -1;
let playedThisRound = new Set();

function loadPlayers() {
  try { players = JSON.parse(localStorage.getItem('raadhet_players') || '[]'); } catch { players = []; }
  players.forEach(p => { if (p.skipped === undefined) p.skipped = 0; });
}
function savePlayers() {
  localStorage.setItem('raadhet_players', JSON.stringify(players));
}

function renderPlayerList() {
  const list = document.getElementById('player-list');
  list.innerHTML = '';
  players.forEach((p, i) => {
    const played = playedThisRound.has(i);
    const div = document.createElement('div');
    div.className = 'player-row' + (i === currentPlayerIdx ? ' player-selected' : '') + (played ? ' player-played' : '');
    div.innerHTML = `
      <span class="player-name-text" onclick="selectPlayer(${i})">${p.name}</span>
      <span class="player-score-badge">${p.score}</span>
      <button class="player-delete" onclick="deletePlayer(${i})">
        <i data-lucide="x" style="width:14px;height:14px;stroke:currentColor;stroke-width:2.5;fill:none"></i>
      </button>`;
    list.appendChild(div);
  });
  lucide.createIcons({ nodes: [...list.querySelectorAll('[data-lucide]')] });
  document.getElementById('btn-play').disabled = currentPlayerIdx < 0;
}

function selectPlayer(i) {
  currentPlayerIdx = i;
  renderPlayerList();
}

function addPlayer() {
  const input = document.getElementById('player-input');
  const name = input.value.trim();
  if (!name) return;
  players.push({ name, score: 0, skipped: 0 });
  savePlayers();
  currentPlayerIdx = players.length - 1;
  input.value = '';
  renderPlayerList();
}

function deletePlayer(i) {
  players.splice(i, 1);
  playedThisRound.delete(i);
  // rebuild playedThisRound with shifted indices
  const newPlayed = new Set();
  playedThisRound.forEach(idx => { if (idx < i) newPlayed.add(idx); else if (idx > i) newPlayed.add(idx - 1); });
  playedThisRound = newPlayed;
  if (currentPlayerIdx >= players.length) currentPlayerIdx = players.length - 1;
  if (currentPlayerIdx === i) currentPlayerIdx = -1;
  savePlayers();
  renderPlayerList();
}

// ---- Game state ----
let gameCards = [];
let cardIndex = 0;
let correctCount = 0;
let skippedCount = 0;
let gameResults = [];
let timerInterval = null;
let timeLeft = 90;
let feedbackTimer = null;
let wakeLock = null;

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  _lockLandscape();
  loadPlayers();
  document.getElementById('player-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') addPlayer();
  });
});

async function _lockLandscape() {
  try { await screen.orientation.lock('landscape'); } catch {}
}

// ---- Screen nav ----
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showHome() {
  _stopGame();
  playedThisRound = new Set();
  // reset scores for new game
  showScreen('screen-home');
}

// ---- Spelersscherm ----
function startGame() {
  loadPlayers();
  playedThisRound = new Set();
  // reset scores from previous game
  players.forEach(p => { p.score = 0; p.skipped = 0; });
  savePlayers();
  currentPlayerIdx = -1;
  renderPlayerList();
  showScreen('screen-players');
}

function nextPlayer() {
  renderPlayerList();
  showScreen('screen-players');
}

function playAgain() {
  players.forEach(p => { p.score = 0; p.skipped = 0; });
  savePlayers();
  playedThisRound = new Set();
  currentPlayerIdx = -1;
  renderPlayerList();
  showScreen('screen-players');
}

// ---- Build deck ----
function buildDeck() {
  const all = [];
  CATEGORIES.forEach(cat => {
    cat.cards.forEach(word => all.push({ word, icon: cat.icon }));
  });
  return shuffle(all);
}

async function beginRound() {
  if (currentPlayerIdx < 0) return;
  gameCards = buildDeck();
  cardIndex = 0;
  correctCount = 0;
  skippedCount = 0;
  gameResults = [];
  timeLeft = 90;

  const name = players[currentPlayerIdx].name;
  document.getElementById('game-player-name').textContent = name;
  document.getElementById('countdown-name').textContent = `${name} is aan de beurt!`;

  showScreen('screen-game');
  updateTimer();
  updateScore();
  _keepScreenOn();

  await _countdown();

  showCard();
  timerInterval = setInterval(_tick, 1000);
}

function _countdown() {
  return new Promise(resolve => {
    const overlay = document.getElementById('countdown-overlay');
    const numEl   = document.getElementById('countdown-num');
    overlay.style.display = 'flex';
    let n = 3;
    numEl.textContent = n;
    const iv = setInterval(() => {
      n--;
      if (n > 0) { numEl.textContent = n; }
      else { clearInterval(iv); overlay.style.display = 'none'; resolve(); }
    }, 1000);
  });
}

function _tick() {
  timeLeft--;
  updateTimer();
  if (timeLeft <= 0) endGame();
}

function updateTimer() {
  const el = document.getElementById('timer');
  el.textContent = timeLeft;
  el.classList.toggle('urgent', timeLeft <= 10);
}

function updateScore() {
  document.getElementById('score-display').textContent = correctCount;
}

// ---- Cards ----
function showCard() {
  if (cardIndex >= gameCards.length) { gameCards = buildDeck(); cardIndex = 0; }
  document.getElementById('card-word').textContent = gameCards[cardIndex].word;
  document.getElementById('card').className = 'card';
}

let _answerCooldown = false;

function _answer(correct) {
  if (_answerCooldown || timeLeft <= 0) return;
  _answerCooldown = true;
  setTimeout(() => { _answerCooldown = false; }, 900);

  const { word, icon } = gameCards[cardIndex];
  gameResults.push({ word, icon, correct });
  if (correct) correctCount++; else skippedCount++;
  cardIndex++;
  updateScore();
  _showFeedback(correct);
}

function _showFeedback(correct) {
  if (feedbackTimer) clearTimeout(feedbackTimer);
  const fb   = document.getElementById('feedback');
  const card = document.getElementById('card');
  fb.className = `feedback show ${correct ? 'fb-correct' : 'fb-skip'}`;
  const icon = document.getElementById('fb-icon');
  icon.setAttribute('data-lucide', correct ? 'check' : 'arrow-right');
  lucide.createIcons({ nodes: [icon] });
  card.classList.add(correct ? 'card-correct' : 'card-skip');
  feedbackTimer = setTimeout(() => { fb.className = 'feedback'; showCard(); }, 550);
}

// ---- Touch: kort tikken = goed, lang indrukken = overslaan ----
let _touchTimer = null;
const HOLD_MS = 600;

function _vibrate(pattern) {
  try { navigator.vibrate(pattern); } catch {}
  try {
    const { Haptics, ImpactStyle } = Capacitor.Plugins;
    if (Array.isArray(pattern)) Haptics.impact({ style: ImpactStyle.Heavy });
    else Haptics.impact({ style: ImpactStyle.Light });
  } catch {}
}

function touchStart(e) {
  e.preventDefault();
  _touchTimer = setTimeout(() => {
    _touchTimer = null;
    _vibrate([60, 40, 60]); // lang = overslaan
    _answer(false);
  }, HOLD_MS);
}

function touchEnd(e) {
  e.preventDefault();
  if (_touchTimer !== null) {
    clearTimeout(_touchTimer);
    _touchTimer = null;
    _vibrate([80, 60, 80]); // kort = goed
    _answer(true);
  }
}

function touchCancel() {
  if (_touchTimer !== null) { clearTimeout(_touchTimer); _touchTimer = null; }
}

// ---- End ----
function _stopGame() {
  clearInterval(timerInterval); timerInterval = null;
  if (feedbackTimer) { clearTimeout(feedbackTimer); feedbackTimer = null; }
  touchCancel();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

function endGame() {
  _stopGame();

  // Score opslaan
  if (currentPlayerIdx >= 0 && currentPlayerIdx < players.length) {
    players[currentPlayerIdx].score += correctCount;
    players[currentPlayerIdx].skipped += skippedCount;
    savePlayers();
    playedThisRound.add(currentPlayerIdx);
  }

  const allDone = players.length > 0 && playedThisRound.size >= players.length;

  // Resultaatscherm vullen
  const playerName = currentPlayerIdx >= 0 ? players[currentPlayerIdx].name : '';
  document.getElementById('result-player-name').textContent = playerName;
  document.getElementById('final-correct').textContent = correctCount;
  document.getElementById('final-skipped').textContent = skippedCount + ' overgeslagen';

  const starCount = correctCount >= 6 ? 3 : correctCount >= 3 ? 2 : 1;
  const starsEl = document.getElementById('result-stars');
  starsEl.innerHTML = Array.from({length: 3}, (_, i) =>
    `<i data-lucide="star" class="icon-star${i < starCount ? ' star-filled' : ''}"></i>`
  ).join('');
  lucide.createIcons({ nodes: [...starsEl.querySelectorAll('[data-lucide]')] });

  // Scorebord
  const scoreboard = document.getElementById('scoreboard');
  scoreboard.innerHTML = '';
  players.forEach((p, i) => {
    const div = document.createElement('div');
    div.className = 'sb-row' + (i === currentPlayerIdx ? ' sb-current' : '');
    div.innerHTML = `<span class="sb-name">${p.name}</span><span class="sb-pts">${p.score}</span>`;
    scoreboard.appendChild(div);
  });

  // Woordenlijst
  const list = document.getElementById('results-list');
  list.innerHTML = '';
  gameResults.forEach(r => {
    const div = document.createElement('div');
    div.className = `result-item ${r.correct ? 'ri-correct' : 'ri-skip'}`;
    div.innerHTML = `<span>${r.icon}</span><span>${r.word}</span>`;
    list.appendChild(div);
  });

  // Knoppen: iedereen geweest → winnaar zien, anders volgende speler
  document.getElementById('btn-next-player').style.display = allDone ? 'none' : '';
  document.getElementById('btn-show-winner').style.display = allDone ? '' : 'none';

  showScreen('screen-results');
}

// ---- Winnaar ----
function showWinner() {
  // Bepaal winnaar: meeste punten; gelijkspel → minste overgeslagen
  const sorted = [...players].map((p, i) => ({ ...p, _i: i }))
    .sort((a, b) => b.score - a.score || a.skipped - b.skipped);
  const winner = sorted[0];

  document.getElementById('winner-name').textContent = winner.name;
  document.getElementById('winner-stats').textContent =
    `${winner.score} goed · ${winner.skipped} overgeslagen`;

  // Volledig scorebord gesorteerd
  const sb = document.getElementById('winner-scoreboard');
  sb.innerHTML = '';
  sorted.forEach((p, rank) => {
    const div = document.createElement('div');
    div.className = 'sb-row' + (rank === 0 ? ' sb-current' : '');
    div.innerHTML = `<span class="sb-name">${rank === 0 ? '🏆 ' : ''}${p.name}</span><span class="sb-pts">${p.score} <span class="sb-skip">(${p.skipped} skip)</span></span>`;
    sb.appendChild(div);
  });

  lucide.createIcons();
  _launchConfetti();
  showScreen('screen-winner');
}

function _launchConfetti() {
  const container = document.getElementById('confetti-container');
  container.innerHTML = '';
  const colors = ['#F4A896','#E8B4B8','#C4A99A','#F2C4CE','#FAD4C0','#EDD8D4'];
  for (let i = 0; i < 60; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';
    el.style.cssText = `
      left:${Math.random()*100}%;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      width:${6 + Math.random()*8}px;
      height:${6 + Math.random()*8}px;
      border-radius:${Math.random() > 0.5 ? '50%' : '2px'};
      animation-delay:${Math.random()*1.5}s;
      animation-duration:${2 + Math.random()*2}s;
    `;
    container.appendChild(el);
  }
}

// ---- Wake lock ----
async function _keepScreenOn() {
  if ('wakeLock' in navigator) {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
  }
}

// ---- Util ----
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
