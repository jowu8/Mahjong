const SUITS = ['character', 'dot', 'bamboo'];
const WINDS = ['east', 'south', 'west', 'north'];
const DRAGONS = ['red', 'green'];
const HAND_ROW_ORDER = ['bamboo', 'dot', 'character', 'wind', 'dragon'];
const HAND_ROW_LABELS = { bamboo: 'BAMBOO', dot: 'DOTS', character: 'CHARACTERS', wind: 'WINDS', dragon: 'DRAGONS' };
const SEAT_NAMES = ['You', 'Mei', 'Jun', 'Lin'];
const SEAT_WINDS = ['East', 'South', 'West', 'North'];
const FACE_LABELS = {
  'wind-east': ['東', 'E'], 'wind-south': ['南', 'S'], 'wind-west': ['西', 'W'], 'wind-north': ['北', 'N'],
  'dragon-red': ['中', 'R'], 'dragon-green': ['發', 'G']
};
const SUIT_MARKS = { character: '萬', dot: '●', bamboo: '〣' };
const NUMBER_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

const elements = {
  hand: document.querySelector('#hand'),
  rivers: document.querySelector('#rivers'),
  discardHistory: document.querySelector('#discard-history'),
  callContent: document.querySelector('#call-content'),
  playerMelds: document.querySelector('#player-melds'),
  tableMessage: document.querySelector('#table-message'),
  playerStatus: document.querySelector('#player-status'),
  wallCount: document.querySelector('#wall-count'),
  handCount: document.querySelector('#hand-count'),
  turnIndicator: document.querySelector('#turn-indicator'),
  dealerLabel: document.querySelector('#dealer-label'),
  discardCount: document.querySelector('#discard-count')
};

let state;
let botTimer;

function makeWall() {
  const wall = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= 9; rank += 1) {
      for (let copy = 0; copy < 4; copy += 1) wall.push(`${suit}-${rank}`);
    }
  }
  for (const type of [...WINDS.map((wind) => `wind-${wind}`), ...DRAGONS.map((dragon) => `dragon-${dragon}`)]) {
    for (let copy = 0; copy < 4; copy += 1) wall.push(type);
  }
  for (let index = wall.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [wall[index], wall[swapIndex]] = [wall[swapIndex], wall[index]];
  }
  return wall;
}

function startGame() {
  clearTimeout(botTimer);
  const wall = makeWall();
  state = {
    wall,
    hands: Array.from({ length: 4 }, () => []),
    melds: Array.from({ length: 4 }, () => []),
    discards: [],
    current: 0,
    dealer: 0,
    phase: 'discard',
    justDrew: true,
    drawnTile: null,
    pending: null,
    humanOptions: null,
    ended: false,
    log: []
  };
  for (let tile = 0; tile < 13; tile += 1) {
    for (let seat = 0; seat < 4; seat += 1) state.hands[seat].push(state.wall.pop());
  }
  state.hands[state.dealer].push(state.wall.pop());
  state.drawnTile = state.hands[state.dealer].at(-1);
  addLog('The wall is built. East opens the hand.');
  render();
}

function tileOrder(type) {
  const [suit, value] = type.split('-');
  const suitOrder = [...SUITS, 'wind', 'dragon'].indexOf(suit);
  if (suit === 'wind') return suitOrder * 10 + WINDS.indexOf(value) + 1;
  if (suit === 'dragon') return suitOrder * 10 + DRAGONS.indexOf(value) + 1;
  return suitOrder * 10 + Number(value);
}

function sortedHand(hand) {
  return [...hand].sort((first, second) => tileOrder(first) - tileOrder(second));
}

function handRows(hand) {
  const sorted = sortedHand(hand);
  return HAND_ROW_ORDER.map((suit) => ({
    suit,
    tiles: sorted.filter((type) => type.startsWith(`${suit}-`))
  })).filter((row) => row.tiles.length > 0);
}

function riverTileOrder(type) {
  const [suit, value] = type.split('-');
  const suitOrder = { bamboo: 0, dot: 1, character: 2, wind: 3, dragon: 4 }[suit];
  const rank = suit === 'wind' ? WINDS.indexOf(value) + 1
    : suit === 'dragon' ? DRAGONS.indexOf(value) + 1
      : Number(value);
  return suitOrder * 10 + rank;
}

function tileMarkup(type, options = {}) {
  const [suit, value] = type.split('-');
  const face = FACE_LABELS[type];
  const mark = face ? face[0] : SUIT_MARKS[suit];
  const small = face ? face[1] : NUMBER_CHARS[Number(value)];
  const className = `tile suit-${suit}${options.discarded ? ' discarded' : ''}${options.drawn ? ' is-drawn' : ''}`;
  const button = options.button !== false;
  const tag = button ? 'button' : 'span';
  const label = `${tileName(type)}${options.drawn ? ', newly drawn' : ''}`;
  const attrs = button ? `type="button" data-type="${type}" aria-label="${label}"` : `aria-label="${label}"`;
  return `<${tag} class="${className}" ${attrs}><span class="tile-face"><span class="tile-small">${small}</span><span class="tile-mark">${mark}</span></span></${tag}>`;
}

function tileName(type) {
  const [suit, value] = type.split('-');
  if (suit === 'wind') return `${value} wind`;
  if (suit === 'dragon') return `${value} dragon`;
  return `${value} ${suit}`;
}

function countOf(hand, type) {
  return hand.reduce((total, tile) => total + Number(tile === type), 0);
}

function countsFrom(hand) {
  const counts = new Map();
  for (const type of hand) counts.set(type, (counts.get(type) || 0) + 1);
  return counts;
}

function canWin(hand, openMeldCount = 0) {
  const meldsNeeded = 4 - openMeldCount;
  if (hand.length !== meldsNeeded * 3 + 2) return false;
  const counts = countsFrom(hand);
  for (const [pair, count] of counts) {
    if (count < 2) continue;
    counts.set(pair, count - 2);
    if (completeMelds(counts, meldsNeeded)) {
      counts.set(pair, count);
      return true;
    }
    counts.set(pair, count);
  }
  return false;
}

function completeMelds(counts, remaining) {
  let first = null;
  for (const [type, count] of counts) {
    if (count > 0 && (first === null || tileOrder(type) < tileOrder(first))) first = type;
  }
  if (first === null) return remaining === 0;
  if (remaining <= 0) return false;

  const count = counts.get(first);
  if (count >= 3) {
    counts.set(first, count - 3);
    if (completeMelds(counts, remaining - 1)) {
      counts.set(first, count);
      return true;
    }
    counts.set(first, count);
  }

  const [suit, rankText] = first.split('-');
  const rank = Number(rankText);
  if (SUITS.includes(suit) && rank <= 7 && counts.get(`${suit}-${rank + 1}`) > 0 && counts.get(`${suit}-${rank + 2}`) > 0) {
    const next = `${suit}-${rank + 1}`;
    const last = `${suit}-${rank + 2}`;
    counts.set(first, count - 1);
    counts.set(next, counts.get(next) - 1);
    counts.set(last, counts.get(last) - 1);
    if (completeMelds(counts, remaining - 1)) {
      counts.set(first, count);
      counts.set(next, counts.get(next) + 1);
      counts.set(last, counts.get(last) + 1);
      return true;
    }
    counts.set(first, count);
    counts.set(next, counts.get(next) + 1);
    counts.set(last, counts.get(last) + 1);
  }
  return false;
}

function chowOptions(hand, type) {
  const [suit, rankText] = type.split('-');
  const rank = Number(rankText);
  if (!SUITS.includes(suit)) return [];
  const choices = [];
  for (const start of [rank - 2, rank - 1, rank]) {
    if (start < 1 || start > 7) continue;
    const sequence = [`${suit}-${start}`, `${suit}-${start + 1}`, `${suit}-${start + 2}`];
    const needed = sequence.filter((tile) => tile !== type);
    if (needed.every((tile) => countOf(hand, tile) > 0)) choices.push(sequence);
  }
  return choices;
}

function claimOptions(seat, discarder, type) {
  const hand = state.hands[seat];
  const options = [];
  if (canWin([...hand, type], state.melds[seat].length)) options.push({ kind: 'win' });
  if (countOf(hand, type) >= 3) options.push({ kind: 'kong' });
  if (countOf(hand, type) >= 2) options.push({ kind: 'pung' });
  if (seat === (discarder + 1) % 4) {
    for (const sequence of chowOptions(hand, type)) options.push({ kind: 'chow', sequence });
  }
  return options;
}

function priority(option) {
  if (option.kind === 'win') return 3;
  if (option.kind === 'pung' || option.kind === 'kong') return 2;
  return 1;
}

function processDiscard(seat, type) {
  state.hands[seat].splice(state.hands[seat].indexOf(type), 1);
  state.discards.push({ seat, type });
  if (seat === 0) state.drawnTile = null;
  state.pending = { seat, type };
  state.justDrew = false;
  state.current = seat;
  state.phase = 'claim';
  state.humanOptions = null;
  addLog(`${SEAT_NAMES[seat]} discarded ${tileName(type)}.`);
  resolveClaims();
}

function resolveClaims() {
  const { seat: discarder, type } = state.pending;
  const candidates = [];
  for (let seat = 0; seat < 4; seat += 1) {
    if (seat === discarder) continue;
    const options = claimOptions(seat, discarder, type);
    if (options.length) candidates.push({ seat, options, best: Math.max(...options.map(priority)) });
  }
  if (!candidates.length) {
    advanceAfterDiscard(discarder);
    return;
  }

  const bestPriority = Math.max(...candidates.map((candidate) => candidate.best));
  const bestCandidates = candidates.filter((candidate) => candidate.best === bestPriority);
  const humanCandidate = bestCandidates.find((candidate) => candidate.seat === 0);
  if (humanCandidate) {
    state.humanOptions = humanCandidate.options.filter((option) => priority(option) === bestPriority);
    render();
    return;
  }
  const chosen = closestSeat(bestCandidates, discarder);
  const option = chooseBotOption(chosen.options.filter((candidate) => priority(candidate) === bestPriority));
  executeClaim(chosen.seat, option);
}

function closestSeat(candidates, from) {
  return [...candidates].sort((first, second) => ((first.seat - from + 4) % 4) - ((second.seat - from + 4) % 4))[0];
}

function chooseBotOption(options) {
  return [...options].sort((first, second) => {
    const order = { win: 0, kong: 1, pung: 2, chow: 3 };
    return order[first.kind] - order[second.kind];
  })[0];
}

function passHumanClaims() {
  state.humanOptions = null;
  const { seat: discarder, type } = state.pending;
  const candidates = [];
  for (let seat = 1; seat < 4; seat += 1) {
    if (seat === discarder) continue;
    const options = claimOptions(seat, discarder, type);
    if (options.length) candidates.push({ seat, options, best: Math.max(...options.map(priority)) });
  }
  if (candidates.length) {
    const bestPriority = Math.max(...candidates.map((candidate) => candidate.best));
    const chosen = closestSeat(candidates.filter((candidate) => candidate.best === bestPriority), discarder);
    executeClaim(chosen.seat, chooseBotOption(chosen.options.filter((option) => priority(option) === bestPriority)));
    return;
  }
  advanceAfterDiscard(discarder);
}

function executeClaim(seat, option) {
  const discarded = state.pending.type;
  const discarder = state.pending.seat;
  if (option.kind === 'win') {
    finishHand(seat, seat === discarder + 1 ? 'Ron' : 'Ron');
    return;
  }

  const hand = state.hands[seat];
  const meld = { kind: option.kind, tiles: [] };
  if (option.kind === 'pung') {
    removeTiles(hand, [discarded, discarded]);
    meld.tiles = [discarded, discarded, discarded];
  } else if (option.kind === 'kong') {
    removeTiles(hand, [discarded, discarded, discarded]);
    meld.tiles = [discarded, discarded, discarded, discarded];
  } else {
    const ownTiles = option.sequence.filter((tile) => tile !== discarded);
    removeTiles(hand, ownTiles);
    meld.tiles = [...option.sequence];
  }
  state.melds[seat].push(meld);
  state.pending = null;
  state.humanOptions = null;
  state.current = seat;
  state.phase = 'discard';
  state.justDrew = false;
  state.drawnTile = null;
  addLog(`${SEAT_NAMES[seat]} called ${option.kind}${option.kind === 'chow' ? ` ${option.sequence.join(' · ')}` : ''}.`);

  if (option.kind === 'kong') {
    if (!drawForSeat(seat)) return;
    if (seat === 0) render();
    else scheduleBotTurn(seat, 430);
  } else if (seat === 0) {
    render();
  } else {
    scheduleBotDiscard(seat, 430);
  }
}

function removeTiles(hand, tiles) {
  for (const type of tiles) hand.splice(hand.indexOf(type), 1);
}

function advanceAfterDiscard(discarder) {
  state.pending = null;
  state.humanOptions = null;
  const nextSeat = (discarder + 1) % 4;
  if (!drawForSeat(nextSeat)) return;
  if (nextSeat === 0) render();
  else scheduleBotTurn(nextSeat, 430);
}

function drawForSeat(seat) {
  if (state.wall.length === 0) {
    state.current = seat;
    state.pending = null;
    state.humanOptions = null;
    state.ended = true;
    state.phase = 'ended';
    addLog('The wall is empty. The hand is a draw.');
    render();
    return false;
  }
  const drawnTile = state.wall.pop();
  state.hands[seat].push(drawnTile);
  state.drawnTile = seat === 0 ? drawnTile : null;
  state.current = seat;
  state.phase = 'discard';
  state.justDrew = true;
  addLog(`${SEAT_NAMES[seat]} drew a tile.`);
  return true;
}

function scheduleBotTurn(seat, delay) {
  clearTimeout(botTimer);
  botTimer = setTimeout(() => botTurn(seat), delay);
  render();
}

function scheduleBotDiscard(seat, delay) {
  clearTimeout(botTimer);
  botTimer = setTimeout(() => botDiscard(seat), delay);
  render();
}

function botTurn(seat) {
  if (state.ended || state.current !== seat || state.phase !== 'discard') return;
  if (state.justDrew && canWin(state.hands[seat], state.melds[seat].length)) {
    finishHand(seat, 'Self-drawn win');
    return;
  }
  botDiscard(seat);
}

function botDiscard(seat) {
  if (state.ended || state.current !== seat || state.phase !== 'discard') return;
  const hand = state.hands[seat];
  const counts = countsFrom(hand);
  const options = sortedHand(hand);
  let chosen = options[0];
  let lowestScore = Infinity;
  for (const type of new Set(options)) {
    const [suit, rankText] = type.split('-');
    const rank = Number(rankText);
    const copies = counts.get(type);
    let score = copies > 1 ? 2.4 + copies : 0;
    if (SUITS.includes(suit)) {
      const neighbors = [rank - 2, rank - 1, rank + 1, rank + 2]
        .filter((other) => other >= 1 && other <= 9)
        .reduce((total, other) => total + (counts.get(`${suit}-${other}`) || 0), 0);
      score += Math.min(neighbors, 3) * 0.72;
      if (neighbors === 0) score -= 0.3;
    } else if (copies === 1) {
      score -= 0.45;
    }
    score += Math.random() * 0.12;
    if (score < lowestScore) {
      lowestScore = score;
      chosen = type;
    }
  }
  processDiscard(seat, chosen);
}

function humanDiscard(type) {
  if (state.ended || state.current !== 0 || state.phase !== 'discard' || state.humanOptions) return;
  if (!state.hands[0].includes(type)) return;
  processDiscard(0, type);
}

function selfKongOptions(hand) {
  const counts = countsFrom(hand);
  const options = [];
  for (const [type, count] of counts) {
    if (count >= 4) options.push({ type, added: false });
    else if (count >= 1 && state.melds[0].some((meld) => meld.kind === 'pung' && meld.tiles[0] === type)) options.push({ type, added: true });
  }
  return options;
}

function performSelfKong(type, added) {
  if (state.ended || state.current !== 0 || state.phase !== 'discard') return;
  if (added) {
    removeTiles(state.hands[0], [type]);
    const meld = state.melds[0].find((item) => item.kind === 'pung' && item.tiles[0] === type);
    meld.kind = 'kong';
    meld.tiles.push(type);
    addLog(`You added a fourth tile to ${tileName(type)}.`);
  } else {
    removeTiles(state.hands[0], [type, type, type, type]);
    state.melds[0].push({ kind: 'kong', tiles: [type, type, type, type], concealed: true });
    addLog(`You declared a concealed kong of ${tileName(type)}.`);
  }
  if (!drawForSeat(0)) return;
  render();
}

function humanWin() {
  if (state.ended || state.current !== 0 || state.phase !== 'discard') return;
  if (state.justDrew && canWin(state.hands[0], state.melds[0].length)) finishHand(0, 'Self-drawn win');
}

function finishHand(seat, result) {
  state.ended = true;
  state.phase = 'ended';
  state.pending = null;
  state.humanOptions = null;
  addLog(seat === 0 ? `You win by ${result.toLowerCase()}.` : `${SEAT_NAMES[seat]} wins by ${result.toLowerCase()}.`);
  render();
}

function addLog(message) {
  state.log.push(message);
}

function meldMarkup(meld, compact = false) {
  const faceTiles = meld.tiles.map((type) => tileMarkup(type, { button: false })).join('');
  return `<div class="${compact ? 'mini-meld' : 'meld-group'}" aria-label="${meld.kind}">${faceTiles}</div>`;
}

function recentDiscardMarkup(discard) {
  return `<li class="recent-discard" aria-label="${SEAT_NAMES[discard.seat]} discarded ${tileName(discard.type)}"><span class="recent-discard-seat">${SEAT_NAMES[discard.seat]}</span>${tileMarkup(discard.type, { button: false, discarded: true })}</li>`;
}

function discardStackMarkup(type, count) {
  return `<div class="discard-stack" aria-label="${tileName(type)}: ${count} of 4 discarded">${tileMarkup(type, { button: false, discarded: true })}<span class="discard-count">${count}/4</span></div>`;
}

function seatMarkup(seat) {
  const active = state.current === seat && !state.ended && state.phase !== 'claim';
  const exposed = state.melds[seat].map((meld) => meldMarkup(meld, true)).join('');
  const backTiles = seat === 0 ? '' : `<span class="back-tiles" aria-hidden="true">${'<i class="back-tile"></i>'.repeat(Math.min(state.hands[seat].length, 7))}</span>`;
  const descriptor = state.ended && state.log[state.log.length - 1].startsWith(`${SEAT_NAMES[seat]} wins`) ? 'Winner' : `${SEAT_WINDS[seat]} · ${state.hands[seat].length} concealed`;
  return `<div class="seat-avatar">${['東', '南', '西', '北'][seat]}</div><div class="seat-details"><span class="seat-name">${SEAT_NAMES[seat]}</span><span class="seat-meta">${descriptor}</span></div>${backTiles}<span class="seat-melds">${exposed}</span>${active ? '<span class="wall-indicator" aria-label="Current turn"></span>' : ''}`;
}

function actionButton(label, action, extra = '', data = '') {
  return `<button class="action-button ${extra}" type="button" data-action="${action}" ${data}>${label}</button>`;
}

function renderCalls() {
  if (state.ended) {
    const result = state.log[state.log.length - 1];
    elements.callContent.innerHTML = `<p class="call-prompt">${result}</p><div class="call-buttons">${actionButton('Deal again', 'new-game', 'primary')}</div>`;
    return;
  }
  if (state.humanOptions) {
    const { type } = state.pending;
    let buttons = '';
    for (const option of state.humanOptions) {
      if (option.kind === 'chow') {
        const sequence = option.sequence;
        const label = sequence.map((tile) => tile === type ? '◆' : tile.split('-')[1]).join(' · ');
        buttons += actionButton(`Chow ${label}`, 'claim', '', `data-kind="chow" data-sequence="${sequence.join(',')}"`);
      } else {
        const labels = { win: 'Win', pung: 'Pung', kong: 'Kong' };
        buttons += actionButton(labels[option.kind], 'claim', option.kind === 'win' ? 'primary' : '', `data-kind="${option.kind}"`);
      }
    }
    buttons += actionButton('Pass', 'pass', 'subtle');
    elements.callContent.innerHTML = `<p class="call-prompt">${SEAT_NAMES[state.pending.seat]} discarded ${tileName(type)}.</p><div class="call-buttons">${buttons}</div>`;
    return;
  }
  if (state.current !== 0 || state.phase !== 'discard') {
    elements.callContent.innerHTML = '<p class="idle-copy">Watching the table…</p>';
    return;
  }

  const actions = [];
  if (state.justDrew && canWin(state.hands[0], state.melds[0].length)) actions.push(actionButton('Declare win', 'win', 'primary'));
  for (const option of selfKongOptions(state.hands[0])) {
    actions.push(actionButton(`${option.added ? 'Added' : 'Concealed'} kong · ${tileName(option.type)}`, 'kong', '', `data-type="${option.type}" data-added="${option.added}"`));
  }
  if (actions.length) {
    elements.callContent.innerHTML = `<p class="call-prompt">A winning hand or kong is available.</p><div class="call-buttons">${actions.join('')}</div>`;
  } else {
    elements.callContent.innerHTML = '<p class="idle-copy">No calls available. Choose one tile from your hand to discard.</p>';
  }
}

function render() {
  for (let seat = 1; seat < 4; seat += 1) {
    const seatElement = document.querySelector(`#seat-${seat}`);
    seatElement.innerHTML = seatMarkup(seat);
    seatElement.classList.toggle('active', state.current === seat && !state.ended && state.phase !== 'claim');
  }

  const discardCounts = new Map();
  for (const discard of state.discards) discardCounts.set(discard.type, (discardCounts.get(discard.type) || 0) + 1);
  const pooledTiles = [...discardCounts]
    .sort(([first], [second]) => riverTileOrder(first) - riverTileOrder(second))
    .map(([type, count]) => discardStackMarkup(type, count))
    .join('');
  elements.rivers.innerHTML = `<div class="river pooled-river" aria-label="Shared discards">${pooledTiles || '<span class="river-empty">No discards yet</span>'}</div>`;
  const recentDiscards = state.discards.slice(-5).reverse();
  elements.discardHistory.innerHTML = recentDiscards.length
    ? recentDiscards.map(recentDiscardMarkup).join('')
    : '<li class="discard-history-empty">No discards yet</li>';
  elements.discardCount.textContent = `${recentDiscards.length} / 5`;
  let drawnTileMarked = false;
  elements.hand.innerHTML = handRows(state.hands[0]).map(({ suit, tiles }) => {
    const tileMarkupForRow = tiles.map((type) => {
      const isDrawn = !drawnTileMarked && state.current === 0 && state.phase === 'discard' && type === state.drawnTile;
      if (isDrawn) drawnTileMarked = true;
      return tileMarkup(type, { drawn: isDrawn });
    }).join('');
    return `<div class="hand-row hand-row-${suit}"><span class="hand-row-label">${HAND_ROW_LABELS[suit]}</span><div class="hand-row-tiles">${tileMarkupForRow}</div></div>`;
  }).join('');
  elements.playerMelds.innerHTML = state.melds[0].map((meld) => meldMarkup(meld)).join('');
  elements.wallCount.textContent = String(state.wall.length);
  elements.handCount.textContent = String(state.hands[0].length);
  elements.dealerLabel.textContent = state.dealer === 0 ? 'DEALER' : `${SEAT_WINDS[state.dealer].toUpperCase()} DEALER`;
  elements.turnIndicator.classList.toggle('live', state.current === 0 && !state.ended);
  elements.tableMessage.textContent = state.ended
    ? (state.log[state.log.length - 1].includes('draw') ? 'Wall exhausted · draw' : 'Hand complete')
    : state.humanOptions ? 'Your response' : state.current === 0 ? 'Your turn' : `${SEAT_NAMES[state.current]} is thinking`;
  elements.playerStatus.textContent = state.ended
    ? 'Hand complete · deal another'
    : state.humanOptions ? 'A tile is available to call'
      : state.current === 0 ? 'Your turn · choose a tile to discard'
        : 'Other players are taking their turns';
  renderCalls();
}

document.addEventListener('click', (event) => {
  const tile = event.target.closest('#hand .tile');
  if (tile) {
    humanDiscard(tile.dataset.type);
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action } = button.dataset;
  if (action === 'new-game') startGame();
  else if (action === 'pass') passHumanClaims();
  else if (action === 'win') humanWin();
  else if (action === 'kong') performSelfKong(button.dataset.type, button.dataset.added === 'true');
  else if (action === 'claim') {
    const option = button.dataset.kind === 'chow'
      ? { kind: 'chow', sequence: button.dataset.sequence.split(',') }
      : { kind: button.dataset.kind };
    executeClaim(0, option);
  }
});

document.querySelector('#new-game').addEventListener('click', startGame);
startGame();