import {supplyArt} from './table-supplies.js';
import {trackKeyboardViewport} from './viewport.js';
import {createDialogFocus} from './dialog-focus.js';
import {isNative, inviteURL, copyText, shareInvite, shareSave, setupNative, minimizeApp} from './native.js';
import {preservedDraft,previewAction} from './interaction.js';
import {rulesVisuals} from './rules-visuals.js';
import {namesValid,randomId} from './utils.js';
import {localPrivacyKey,shouldCover} from './privacy.js';
import {resultMarkup} from './result.js';
import {cardArt,coverArt,captureTable,animateTable} from './art.js';
import { games, byId } from "./catalog.js";
import { NetworkRoom, normalizeRoomCode } from "./network.js";
import { decisionKey, isCurrentAction } from "./session.js";
import { normalizeBotSeats, nextBotDecision, publicBotCue, botNote } from "./bots.js";
const main = document.querySelector("#main"),
  modal = document.querySelector("#modal"),
  modalContent = document.querySelector("#modal-content");
const dialogFocus = createDialogFocus(modal, {fallback: () => {
  const target = main.querySelector('[data-game-menu], [data-resume], h1, h2');
  if (target?.matches('h1,h2')) target.tabIndex = -1;
  return target;
}});
const SAVE = "gachapan.save.v1";
const HAND_LAYOUT = "gachapan.hand-layout.v1";
trackKeyboardViewport();
let preferredHandLayout = "fan";
try {
  if (localStorage.getItem(HAND_LAYOUT) === "spread") preferredHandLayout = "spread";
} catch {}
let game = null,
  state = null,
  snapshot = null,
  viewer = 0,
  covered = true,
  mode = "home",
  room = null,
  roster = [],
  selectedGame = "bahamut",
  revision = 0,
  matchId = "",
  sequences = [],
  feedback = [],
  lastFeedback = "",
  filter = "all",
  disconnected = "",
  lastRoomCode = "",
  toastTimer;
let saveFailed = false;
let unreadableSave = null;
let rejectedSave = null;
let pendingConnection = null;
let joinDraft = { name: "Player", code: "" };
let setupDraft = { id: null, names: [], bots: [], host: "Player 1" };
let botSeats = [], botsPaused = false, botCursor = 0, botTimer = null;
let botWaiting = [], botCue = null, botError = '';
function localSaveData() {
  return { version: 1, gameId: game.id, state, viewer, savedAt: Date.now(),
    botSeats: mode === 'local' ? botSeats : [], botsPaused: mode === 'local' && botsPaused };
}
function clearBotSession() {
  clearTimeout(botTimer);
  botTimer = null;
  botSeats = [];
  botWaiting = [];
  botCue = null;
  botError = '';
  botsPaused = false;
  botCursor = 0;
}
function scheduleBots() {
  if (botTimer || mode !== 'local' || !state || state.winner || !botSeats.length || botsPaused) return;
  botTimer = setTimeout(runBotStep, 1600 + Math.random() * 800);
}
function runBotStep() {
  botTimer = null;
  if (mode !== 'local' || !state || state.winner || !botSeats.length || botsPaused) return;
  if (modal.open || document.hidden) { scheduleBots(); return; }
  try {
    botCue = publicBotCue(game, state, botSeats);
    const decision = nextBotDecision(game, state, botSeats, { cursor: botCursor, cue: botCue?.text });
    if (decision.move) {
      botCursor = (decision.seat + 1) % state.players.length;
      applyLocalMove(decision.move, decision.seat);
    } else {
      const changed = JSON.stringify(botWaiting) !== JSON.stringify(decision.waiting);
      botWaiting = decision.waiting;
      if (changed) renderGame();
    }
  } catch (error) {
    botsPaused = true;
    botError = error.message;
    save();
    renderGame();
  }
  scheduleBots();
}
function botToolbarMarkup(inMenu = false) {
  const label = inMenu ? `Local bots · ${botSeats.map(seat => esc(state.players[seat].name)).join(', ')}` : `Bots · ${botSeats.length}`;
  return `<div class="bot-toolbar"><strong>${label}</strong>${!state.winner ? button(botsPaused ? 'Resume bots' : 'Pause bots', 'data-bot-pause aria-pressed="' + botsPaused + '"', 'small ghost') : ''}</div>`;
}
function botPanelMarkup() {
  if (mode !== 'local' || !botSeats.length) return '';
  botCue = publicBotCue(game, state, botSeats);
  const requests = !state.winner && !botsPaused ? botWaiting.flatMap(seat => {
    // Only public judgments / board choices may be delegated back to a human.
    if (game.id === 'taboo' && state.phase !== 'vote') return [];
    if (!['rhyme','taboo','pakumogu','mitsukaruta'].includes(game.id)) return [];
    const actions = game.actions(state, seat);
    if (!actions.length) return [];
    return [`<div class="bot-help"><strong>${esc(state.players[seat].name)} needs your help</strong><p class="form-note">Choose for this bot using the public word, performance or discussion.</p><div class="actions-row">${actions.map((action, index) => action.input
      ? `<form data-bot-input="${seat}:${index}"><label>${esc(action.input.label)}<input name="value" required maxlength="${action.input.maxLength || 40}"></label>${button(esc(action.label), 'type="submit"', 'small')}</form>`
      : button(esc(action.label), `data-bot-help="${seat}:${index}"`, 'small ghost')).join('')}</div></div>`];
  }).join('') : '';
  return `<aside class="bot-panel" aria-label="Local bots">${botToolbarMarkup()}${botError ? `<p role="alert">${esc(botError)} You can resume to retry.</p>` : ''}${botCue && !state.winner ? `<blockquote class="bot-cue" aria-label="Bot performance"><strong>${esc(state.players[botCue.seat].name)}</strong><p>${esc(botCue.text)}</p></blockquote>` : ''}${requests}</aside>`;
}
function bindBotControls(root = main) {
  root.querySelector('[data-bot-pause]')?.addEventListener('click', () => {
    botsPaused = !botsPaused;
    botError = '';
    clearTimeout(botTimer);
    botTimer = null;
    save();
    renderGame();
    if (root === modalContent) openGameMenu();
  });
  const help = (key, value) => {
    const [seat, index] = key.split(':').map(Number);
    if (!botSeats.includes(seat) || !botWaiting.includes(seat)) return;
    const action = game.actions(state, seat)[index];
    if (!action) return;
    try { applyLocalMove({ id: action.id, value }, seat); }
    catch (error) { toast(error.message); }
  };
  root.querySelectorAll('[data-bot-help]').forEach(button => {
    button.onclick = () => help(button.dataset.botHelp);
  });
  root.querySelectorAll('[data-bot-input]').forEach(form => {
    form.onsubmit = event => { event.preventDefault(); help(form.dataset.botInput, form.elements.value.value); };
  });
  scheduleBots();
}
let keyboardNavigation = false;
let handPreviewReturn = null;
let handResizeObserver = null;
document.addEventListener('keydown', () => { keyboardNavigation = true; }, true);
document.addEventListener('pointerdown', () => { keyboardNavigation = false; }, true);
function focusGameControl() {
  if (modal.open || !keyboardNavigation) return;
  const target = main.querySelector('[data-reveal], [data-rematch], [data-input-action] input, [data-hand-card], [data-action]') || main.querySelector('.play-status');
  if (target && !target.matches('button,input')) target.tabIndex = -1;
  target?.focus();
}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const button = (text, attrs = "", cls = "") =>
  `<button class="button ${cls}" ${attrs}>${text}</button>`;
function toast(text) {
  const el = modal.open
    ? modalContent.querySelector(".dialog-notice")
    : document.querySelector("#toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (modal.open) {
    el.scrollIntoView({ block: "nearest" });
    return;
  }
  toastTimer = setTimeout(() => (el.hidden = true), 6500);
}
function openModal(content, label) {
  const previousFocus = dialogFocus.capture();
  cancelPendingConnection();
  clearTimeout(toastTimer);
  document.querySelector("#toast").hidden = true;
  modalContent.innerHTML = content + '<p class="dialog-notice" role="alert" hidden></p>';
  modal.setAttribute("aria-label", label);
  if (!modal.open) modal.showModal();
  dialogFocus.restore(previousFocus);
}
function closeModal() {
  cancelPendingConnection();
  const privatePreview = modalContent.querySelector('[data-hand-preview]');
  modal.close();
  if (privatePreview) modalContent.replaceChildren();
}
modal.addEventListener('cancel', () => cancelPendingConnection());
modalContent.addEventListener("submit", () => {
  const notice = modalContent.querySelector(".dialog-notice");
  if (notice) {
    notice.hidden = true;
    notice.textContent = "";
  }
}, true);
document.querySelector(".modal-close").onclick = closeModal;
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeModal();
  }
});
function readSave() {
  unreadableSave = null;
  try {
    const raw = localStorage.getItem(SAVE);
    if (raw === null) return null;
    if (raw === rejectedSave) { unreadableSave = raw; return null; }
    try {
      const value = JSON.parse(raw);
      validateSave(value);
      return value;
    } catch {
      unreadableSave = raw;
      return null;
    }
  } catch {
    return null;
  }
}
function save() {
  if (!state || !game.localPlay || mode === "guest") return;
  try {
    localStorage.setItem(
      SAVE,
      JSON.stringify(localSaveData()),
    );
    saveFailed = false;
    unreadableSave = null;
    rejectedSave = null;
  } catch {
    saveFailed = true;
    toast(
      "Browser storage is unavailable. Keep this tab open or export your save.",
    );
  }
}
function connectionBusy(attempt, busy) {
  const {form, label} = attempt;
  if (!form?.isConnected) return;
  const cancelHadFocus = form.querySelector('[data-cancel-connection]') === document.activeElement;
  form.setAttribute('aria-busy', String(busy));
  const submit = form.querySelector('button[type=submit]');
  if (submit) {
    submit.disabled = busy;
    submit.textContent = busy ? 'Connecting…' : label;
  }
  form.querySelector('[data-cancel-connection]')?.remove();
  if (busy) {
    const controls = form.querySelector('.setup-submit') || form;
    controls.insertAdjacentHTML('beforeend', button('Cancel connection', 'type="button" data-cancel-connection', 'ghost full'));
    form.querySelector('[data-cancel-connection]').onclick = () => cancelPendingConnection();
  } else if (cancelHadFocus || document.activeElement === document.body) {
    submit?.focus({preventScroll: true});
  }
}
function cancelPendingConnection() {
  const attempt = pendingConnection;
  if (!attempt) return false;
  pendingConnection = null;
  connectionBusy(attempt, false);
  attempt.room.close();
  return true;
}
function requestTableChange(callback, {replaceSaved = false, keepRoom = false, actionLabel = 'Continue', title = 'Switch tables?'} = {}) {
  const emptyEndedRoom = disconnected && !state && !snapshot;
  const active = Boolean((room && !keepRoom && !emptyEndedRoom) || (state && !state.winner));
  const saved = !active && replaceSaved ? readSave() : null;
  const unreadable = !active && replaceSaved && unreadableSave !== null;
  if (!active && !unreadable && (!saved || saved.state.winner)) return callback();
  if (state && mode !== 'guest') save();
  const unsaved = Boolean(state && mode !== 'guest' && saveFailed);
  const exportable = state && mode !== 'guest' ? localSaveData() : saved;
  const message = room && !keepRoom
    ? disconnected
      ? mode === 'host'
        ? 'Your online room has ended. Switching replaces the game on this screen. Export a save or continue on one device to keep playing. This game stays here if the new connection fails or is canceled.'
        : 'Your connection to the host ended. Joining another room replaces this view. You can rejoin the previous room while its host keeps it open. This view stays here if the new connection fails or is canceled.'
      : mode === 'host'
      ? 'Switching closes your current room for everyone. Your table stays open if the new connection fails or is canceled.'
      : 'Switching leaves your current room. Your table stays open if the new connection fails or is canceled.'
    : active ? 'This replaces the table currently on screen.'
      : unreadable ? 'An unreadable saved table is stored on this device. Continuing replaces it. Download a backup first if you want to keep the original file.'
      : `This app keeps one saved table. Continuing replaces your ${esc(byId[saved.gameId].title)} save.`;
  openModal(`<h2>${esc(title)}</h2><p class="dialog-sub">${message}${unsaved ? ' Storage is unavailable; export a save to keep your current progress.' : ''}</p><div class="unsaved-actions">${exportable || unreadable ? button(unreadable ? 'Download save backup' : 'Export current save', 'data-change-export', 'ghost full') : ''}${button(unsaved ? 'Continue without saving' : esc(actionLabel), 'data-change-confirm', 'primary full')}${button(active ? 'Keep playing' : 'Keep saved game', 'data-change-cancel', 'ghost full')}</div>`, 'Switch tables');
  modalContent.querySelector('[data-change-export]')?.addEventListener('click', () => {
    if (unreadable) return exportUnreadableSave();
    if (state && mode !== 'guest') return exportSave();
    return exportTableSnapshot(readSave() ?? exportable);
  });
  modalContent.querySelector('[data-change-cancel]').onclick = closeModal;
  modalContent.querySelector('[data-change-confirm]').onclick = callback;
}
async function readImportedSave(file) {
  if (file.size > 524288) throw new Error('This save is too large. Choose a file smaller than 512 KB.');
  let value;
  try { value = JSON.parse(await file.text()); }
  catch { throw new Error('This file is not valid JSON. Choose an exported Gachapan save.'); }
  validateSave(value);
  return value;
}
function validateSave(value) {
  const g = byId[value?.gameId];
  const compatible = value?.version === 1 && g?.localPlay && value.state?.game === g.id &&
    Array.isArray(value.state.players) && value.state.players.length >= g.players[0] &&
    value.state.players.length <= g.players[1] && Array.isArray(value.state.log) &&
    value.state.players.every(p => typeof p?.name === 'string' && p.name.trim() && Array.from(p.name).length <= 24);
  if (!compatible) throw new Error('This is not a compatible Gachapan save.');
  try {
    for (let i = 0; i < value.state.players.length; i++) {
      g.actions(value.state, i);
      const visible = g.view(value.state, i);
      g.table(visible, i);
      g.status(visible, i);
      g.describe(visible, i);
    }
  } catch { throw new Error('This save is incomplete or incompatible. Choose another Gachapan save.'); }
}
function importTable(value) {
  requestTableChange(() => {
    try {
      localStorage.setItem(SAVE, JSON.stringify(value));
      rejectedSave = null;
      closeModal();
      if (restore()) toast('Saved game restored for one-device play.');
    } catch { toast('Could not store this save. Keep the file and try again when storage is available.'); }
  }, {replaceSaved: true, actionLabel: 'Import saved game', title: 'Replace the saved table?'});
}
function shapeSvg(cells, target = false) {
  if (!cells?.length) return "";
  const maxX = Math.max(...cells.map((c) => c[0])),
    maxY = Math.max(...cells.map((c) => c[1]));
  return `<svg class="shape${target ? " target-shape" : ""}" role="img" aria-label="${cells.length} square shape" viewBox="-1 -1 ${(maxX + 1) * 15 + 2} ${(maxY + 1) * 15 + 2}">${cells.map(([x, y]) => `<rect x="${x * 15}" y="${y * 15}" width="15" height="15" rx="1.5"/>`).join("")}</svg>`;
}
function face(card, target = false) {
  if (card.cells) return shapeSvg(card.cells, target);
  const illustration = cardArt(game?.id, card);
  if (illustration) return illustration;
  if (card.letter) return `<span class="letter-face">${esc(card.title)}</span>`;
  return `<span aria-hidden="true">${esc(card.icon || "✦")}</span>`;
}
function cardMarkup(card) {
  return `<article class="playing-card ${esc((card.type || "").toLowerCase())}${card.matched ? " matched" : ""}"><div class="card-face" ${card.color ? `style="background:${esc(card.color)}55"` : ""}>${face(card, card.title === "Target")}</div>${card.type ? `<span class="card-type">${esc(card.type)}</span>` : ""}<strong>${esc(card.title)}</strong>${card.text ? `<p>${esc(card.text)}</p>` : ""}</article>`;
}
function fieldCardMarkup(card, key) {
  return cardMarkup(card)
    .replace('<article ', `<button type="button" data-card-info="${key}" aria-label="${esc(card.title)} · card details" aria-haspopup="dialog" `)
    .replace('</article>', '</button>');
}
function tile(g) {
  return `<article class="game-tile game-${g.id}" style="--tile:${g.color}"><div class="tile-art">${coverArt(g.id)}<span class="tile-stamp">${esc(g.tag)}</span></div><div class="tile-body"><h3>${esc(g.title)}</h3><p>${esc(g.subtitle)}</p><div class="tile-meta"><span>♧ ${g.players[0] === g.players[1] ? g.players[0] : g.players.join("–")} players</span><span>◷ ${g.duration}</span></div><div class="tile-actions">${button(g.localPlay ? "Play game" : "Host game", `data-play="${g.id}" aria-label="${g.localPlay ? "Play game" : "Host game"} · ${esc(g.title)}"`)}<button class="text-button" data-rules="${g.id}" aria-label="How to play · ${esc(g.title)}">How to play</button></div></div></article>`;
}
function home() {
  handResizeObserver?.disconnect();
  document.body.classList.remove("game-active");
  const saved = readSave();
  const resumeMarkup = saved ? `<section class="resume resume-home" aria-label="Saved game"><div><span class="eyebrow">Saved on this device</span><h2>${esc(byId[saved.gameId].title)}</h2><p>${esc(saved.state.players.map(p => p.name).join(" · "))}</p></div>${button("Resume game", "data-resume", "primary")}</section>` : unreadableSave !== null ? `<section class="resume resume-home save-recovery" aria-label="Saved game recovery"><div><h2>Saved table couldn’t be opened</h2><p>Your original save is still on this device. Download a backup before replacing it, or import another save.</p></div><div class="recovery-actions">${button("Download save backup", "data-save-backup", "small")}${button("Import a save", "data-import", "small ghost")}</div></section>` : "";
  main.innerHTML = `${resumeMarkup}<section class="hero"><div class="hero-copy"><div class="eyebrow">The microgame collection</div><h1>Tiny games.<br> Big <span class="accent">table energy.</span></h1><p>A pocketful of Japanese microgames, reimagined in English. Bring your people. We’ll keep the score.</p><div class="hero-actions"><a class="button primary" href="#collection">Find your next game <span aria-hidden="true">✦</span></a>${button("Join a room", "data-join")}</div><div class="hero-notes"><span>Private online rooms</span><span>Play with friends</span><span>No account needed</span></div></div><div class="hero-art" aria-label="Hungry Bahamut illustrated game card"><div class="hero-art-scene"><div class="orbit"></div><div class="art-card behind"><span aria-hidden="true">✳</span></div><div class="art-card behind right"><span aria-hidden="true">☾</span></div><div class="art-card front"><div class="card-label"><span>CREATURE</span><span>04</span></div><div class="art">${coverArt('bahamut',{eager:true})}</div><strong>Hungry Bahamut</strong><span class="card-sub">A little dragon. A very big appetite.</span></div><div class="sticker">SMALL BOX.<br>BIG IDEAS.</div><span class="star" aria-hidden="true">✳</span><span class="art-tag">Just one more round.</span></div></div></section><section class="collection" id="collection"><div class="section-heading"><h2 class="eyebrow">Pick a capsule</h2><div class="save-import"><button class="text-button" data-import>Import a save</button><input type="file" id="save-file" accept="application/json,.json" hidden></div></div><div class="filters" role="group" aria-label="Filter games"><button class="filter ${filter === "all" ? "active" : ""}" data-filter="all" aria-pressed="${filter === "all"}">All games</button><button class="filter ${filter === "two" ? "active" : ""}" data-filter="two" aria-pressed="${filter === "two"}">For two</button><button class="filter ${filter === "party" ? "active" : ""}" data-filter="party" aria-pressed="${filter === "party"}">Bring a group</button><button class="filter ${filter === "quiet" ? "active" : ""}" data-filter="quiet" aria-pressed="${filter === "quiet"}">No talking needed</button></div><div class="game-grid">${games
    .filter(
      (g) =>
        filter === "all" ||
        (filter === "two" && g.players[0] === 2) ||
        (filter === "party" && g.players[1] > 2) ||
        (filter === "quiet" && ["bahamut", "split", "jelly"].includes(g.id)),
    )
    .map(tile)
    .join(
      "",
    )}${filter === "all" ? `<article class="game-tile study game-wizards"><div class="tile-art">${coverArt('wizards')}<span class="tile-stamp">RULE STUDY</span></div><div class="tile-body"><div class="study-label">The next capsule</div><h3>Wizard’s Cup</h3><p>A team of six. A tournament of magical duels.</p><div class="tile-meta"><span>♧ 2 players</span><span>◷ 20 min</span></div><div class="tile-actions">${button("Read the English guide", "data-wizards")}<a class="text-button" href="https://en.boardgamearena.com/gamepanel?game=wizardscup" target="_blank" rel="noopener noreferrer">Licensed online play</a></div></div></article>` : ""}</div><section class="how" aria-label="Ways to play"><div><div class="how-icon" aria-hidden="true">♧</div><h3>Everyone gets a seat.</h3><p>Play on your own devices. Private hands, prompts, and choices stay on the right screen.</p></div><div><div class="how-icon" aria-hidden="true">⌘</div><h3>Your table, anywhere.</h3><p>Host a private room and share the code. For charades and conversation games, bring your favorite video call.</p></div><div><div class="how-icon" aria-hidden="true">✦</div><h3>One device? Take turns.</h3><p>Choose One device for local play or testing. Switch between players, keep private screens to yourself, and pick up later with autosave.</p></div></section></section>`;
  bindCommon();
}
function rules(g) {
  const atTable = Boolean(state || snapshot);
  openModal(
    `<div class="dialog-art">${coverArt(g.id,{eager:true})}</div><h2>${esc(g.title)}</h2><p class="dialog-sub">${esc(g.subtitle)}</p><ol class="rules-list">${g.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ol>${rulesVisuals(g.id)}<div class="rules-actions">${button(atTable ? "Back to game" : "Play game", atTable ? "data-rules-back" : "data-rules-play", "primary full")}</div>`,
    `${g.title} rules`,
  );
  modalContent.querySelector('[data-rules-back]')?.addEventListener('click', closeModal);
  modalContent.querySelector('[data-rules-play]')?.addEventListener('click', () => openSetup(g.id));
}
function about() {
  openModal(
    `<div class="dialog-icon">✦</div><h2>Big ideas. Tiny games.</h2><p class="about-p">Gachapan is an unofficial English adaptation project inspired by the JELLY JELLY GAMES microboard game series. Game design credits belong to their original creators.</p><p class="about-p">The photographed Hungry Bahamut deck is translated in full. Other games use the publisher’s linked rules, with original English prompt decks or generated puzzles where the capsule components aren’t available. Every game explains its edition and changes.</p><p class="about-p">All nine games support one-device play with browser saves, plus online rooms with one device per player. Online rooms use a public signaling service to connect players’ browsers; the host keeps the game open and holds the full state. No account, game server, analytics, or microphone access is required. Restrictive networks may prevent a direct connection.</p><div class="field"><label for="import-save">Load an exported save</label><input type="file" id="import-save" accept=".json,application/json"></div><p class="about-p">Conversation and performance games need people to judge; use a separate voice or video call for online play.</p><div class="rules-source"><a href="https://jelly2games.com/microboardgames" target="_blank" rel="noopener noreferrer">Original collection</a><a href="https://github.com/james-huang/gachapan" target="_blank" rel="noopener noreferrer">Source & credits</a></div>`,
    "About Gachapan",
  );
  modalContent.querySelector("#import-save").onchange = async (e) => {
    try {
      const file = e.target.files[0];
      if (!file) return;
      importTable(await readImportedSave(file));
    } catch (error) {
      toast("Could not load save: " + error.message);
    } finally {
      e.target.value = '';
    }
  };
}
function wizards() {
  openModal(
    `<div class="dialog-art">${coverArt('wizards',{eager:true})}</div><h2>Wizard’s Cup</h2><p class="dialog-sub">English rule study · 2 players · about 20 minutes</p><ol class="rules-list"><li>Each side receives one random public wizard and chooses five more privately. Secretly order five of your six and keep one in reserve.</li><li>Reveal one duelist each. Resolve powers, elements, and magic values. A winner stays; a defeated wizard is discarded. Equal values discard both.</li><li>Exhaust the other team to earn a round point. Simultaneous exhaustion scores for both. First to two wins; if both reach two together, the lower printed total wins, with equal totals drawing.</li></ol><p class="about-p"><a href="https://github.com/james-huang/gachapan/blob/main/docs/wizards.md" target="_blank" rel="noopener noreferrer">Read the research and sources</a></p><a class="button dark full" href="https://en.boardgamearena.com/gamepanel?game=wizardscup" target="_blank" rel="noopener noreferrer">Play the licensed version on Board Game Arena</a>`,
    "Wizard’s Cup English guide",
  );
}
function openSetup(id, setupMode, count) {
  if (setupDraft.id !== id) setupDraft = { id, names: [], bots: [], host: "Player 1" };
  else {
    const hostInput = modalContent.querySelector("#host-name");
    if (hostInput) setupDraft.host = hostInput.value;
    modalContent.querySelectorAll('[name=player]').forEach((input, index) => {
      setupDraft.names[index] = input.value;
    });
    modalContent.querySelectorAll('[name=controller]').forEach((input, index) => {
      setupDraft.bots[index] = input.value === 'bot';
    });
  }
  const g = byId[id];
  setupMode = g.localPlay && setupMode !== "host" ? "local" : "host";
  selectedGame = id;
  count = count ?? setupDraft.count ?? g.players[0];
  setupDraft.count = count;
  openModal(
    `<div class="setup-dialog"><div class="setup-heading"><span class="setup-cover" aria-hidden="true">${coverArt(g.id,{eager:true})}</span><div><h2>${esc(g.title)}</h2><p class="form-note">${g.players[0] === g.players[1] ? g.players[0] : g.players.join("–")} players · ${esc(g.duration)}</p></div></div>${g.localPlay ? `<div class="mode-tabs" role="group" aria-label="Play mode"><button type="button" data-mode="local" aria-pressed="${setupMode === "local"}" class="${setupMode === "local" ? "active" : ""}">One device</button><button type="button" data-mode="host" aria-pressed="${setupMode === "host"}" class="${setupMode === "host" ? "active" : ""}">Host online</button></div>` : ""}<form id="setup-form">${
      setupMode === "local"
        ? `<p class="form-note setup-hint">Pass this device between players, or fill the other seats with bots.</p><div class="setup-options"><div class="field"><label for="player-count">Players</label><select id="player-count">${Array.from(
            { length: g.players[1] - g.players[0] + 1 },
            (_, i) => g.players[0] + i,
          ).map(n => `<option value="${n}" ${n === count ? "selected" : ""}>${n} players</option>`).join("")}</select></div>${button("Fill other seats with bots", 'type="button" data-fill-bots', 'small ghost')}</div><div class="name-grid">${Array.from({ length: count }, (_, i) => `<div class="setup-seat"><div><label for="player-${i}">Player ${i + 1}</label><input id="player-${i}" name="player" value="${esc(setupDraft.names[i] ?? `Player ${i + 1}`)}" maxlength="24" required autocomplete="off"></div><div><label for="controller-${i}">Control<span class="sr-only"> for Player ${i + 1}</span></label><select id="controller-${i}" name="controller"><option value="human">Human</option><option value="bot" ${setupDraft.bots[i] ? 'selected' : ''}>Local bot</option></select></div></div>`).join("")}</div><details class="setup-bot-notes"><summary>About local bots</summary><p class="form-note">Keep at least one human player. ${esc(botNote(g.id))} Pause or resume bots from the game menu.</p></details>`
        : `<p class="form-note setup-hint">Everyone plays on their own device. Share your room code once you connect.</p><div class="field"><label for="host-name">Your name</label><input id="host-name" name="host" value="${esc(setupDraft.host)}" maxlength="24" required autocomplete="nickname"></div><p class="form-note">Start when everyone is connected. Keep this screen open while hosting. A direct connection may not work on restrictive networks.</p>`
    }<div class="setup-submit">${button(setupMode === "local" ? "Start playing" : "Create room", 'type="submit"', "primary full")}</div></form></div>`,
    `${g.title} setup`,
  );
  modalContent
    .querySelectorAll("[data-mode]")
    .forEach((b) => (b.onclick = () => openSetup(id, b.dataset.mode, count)));
  modalContent
    .querySelector("#player-count")
    ?.addEventListener("change", (e) =>
      openSetup(id, "local", Number(e.target.value)),
    );
  modalContent.querySelector('[data-fill-bots]')?.addEventListener('click', () => {
    modalContent.querySelectorAll('[name=controller]').forEach((input, i) => { input.value = i === 0 ? 'human' : 'bot'; });
    setupDraft.bots = Array.from({length: count}, (_, i) => i > 0);
  });
  modalContent.querySelectorAll('[name=player]').forEach((input, i) => {
    input.oninput = () => { setupDraft.names[i] = input.value; };
  });
  modalContent.querySelectorAll('[name=controller]').forEach((input, i) => {
    input.onchange = () => { setupDraft.bots[i] = input.value === 'bot'; };
  });
  const hostDraftInput = modalContent.querySelector('#host-name');
  if (hostDraftInput) hostDraftInput.oninput = () => { setupDraft.host = hostDraftInput.value; };
  modalContent.querySelector("#setup-form").onsubmit = async (e) => {
    e.preventDefault();
    if (setupMode === "local") {
      const names = [...e.target.querySelectorAll("[name=player]")].map((x) =>
        x.value.trim(),
      );
      try {
        setupDraft.names = names;
        const seats = [...e.target.querySelectorAll('[name=controller]')].flatMap((input, i) => input.value === 'bot' ? [i] : []);
        if (seats.length === names.length) throw new Error('Keep at least one human player.');
        setupDraft.bots = names.map((_, i) => seats.includes(i));
        namesValid(names, g.players[0], g.players[1]);
        requestTableChange(() => {
          startLocal(g, names, seats);
          closeModal();
          focusGameControl();
        }, {replaceSaved: true, actionLabel: 'Start new game', title: 'Start a new table?'});
      } catch (error) {
        toast(error.message);
      }
    } else {
      const name = e.target.elements.host.value.trim();
      if (!name) { toast('Enter your name before creating a room.'); return; }
      setupDraft.host = name;
      requestTableChange(async () => {
        openSetup(id, 'host', count);
        const form = modalContent.querySelector('#setup-form');
        try {
          if (await createRoom(g, name, form)) closeModal();
        } catch (error) { toast(error.message); }
      }, {actionLabel: 'Create another room'});
    }
  };
}
function startLocal(g, names, seats = []) {
  if (!g.localPlay) throw new Error("Create an online room to play this game.");
  const nextState = g.setup(names);
  clearBotSession();
  botSeats = normalizeBotSeats(seats, names.length);
  room?.close();
  room = null;
  mode = "local";
  game = g;
  state = nextState;
  snapshot = null;
  viewer = state.turn ?? state.parent ?? 0;
  if (!g.actions(state, viewer).length) {
    const activeSeat = state.players.findIndex((_, seat) => g.actions(state, seat).length);
    if (activeSeat >= 0) viewer = activeSeat;
  }
  if (botSeats.includes(viewer)) viewer = state.players.findIndex((_, seat) => !botSeats.includes(seat));
  matchId = randomId();
  covered = localPrivacyKey(g, state, viewer, botSeats) !== null;
  disconnected = "";
  revision = 0;
  save();
  renderGame();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function restore() {
  const saved = readSave();
  if (!saved) {
    home();
    if (unreadableSave !== null) toast('This saved table could not be opened. Download a backup or import another save.');
    return false;
  }
  try {
    room?.close();
    room = null;
    mode = "local";
    game = byId[saved.gameId];
    state = saved.state;
    clearBotSession();
    botSeats = normalizeBotSeats(saved.botSeats, state.players.length);
    botsPaused = saved.botsPaused === true;
    viewer = Math.max(
      0,
      Math.min(Number(saved.viewer) || 0, state.players.length - 1),
    );
    if (botSeats.includes(viewer)) viewer = state.players.findIndex((_, seat) => !botSeats.includes(seat));
    covered = localPrivacyKey(game, state, viewer, botSeats) !== null;
    matchId = randomId();
    snapshot = null;
    disconnected = "";
    const next = game.tick?.(state);
    if (next) state = next;
    game.actions(state, viewer);
    renderGame();
    window.scrollTo({ top: 0, behavior: "instant" });
    return true;
  } catch {
    try { rejectedSave = localStorage.getItem(SAVE); } catch {}
    state = null;
    game = null;
    snapshot = null;
    mode = "home";
    home();
    toast('This saved table could not be opened. Download a backup or import another save.');
    return false;
  }
}
function applyRoomSnapshot(payload) {
  snapshot = payload;
  game = byId[payload.gameId];
  viewer = payload.viewer;
  revision = payload.revision;
  matchId = payload.matchId;
  covered = false;
  renderGame();
  if (payload.feedback && payload.feedback.id !== lastFeedback) {
    lastFeedback = payload.feedback.id;
    toast(payload.feedback.message);
  }
}
function wireRoom(activeRoom = room) {
  activeRoom.addEventListener("lobby", (e) => {
    if (room !== activeRoom) {
      if (pendingConnection?.room === activeRoom) pendingConnection.lobby = e.detail;
      return;
    }
    roster = e.detail.players;
    lastRoomCode = e.detail.code || room.roomCode || lastRoomCode;
    if (mode === "host" && state) broadcast();
    else if (!state && !snapshot) renderLobby();
  });
  activeRoom.addEventListener("state", (e) => {
    const payload = e.detail;
    if (
      !payload ||
      !byId[payload.gameId] ||
      !Array.isArray(payload.actions) ||
      !Array.isArray(payload.state?.players)
    )
      return;
    if (room !== activeRoom) {
      if (pendingConnection?.room === activeRoom) pendingConnection.snapshot = payload;
      return;
    }
    applyRoomSnapshot(payload);
  });
  activeRoom.addEventListener("action", (e) => {
    if (
      room !== activeRoom ||
      mode !== "host" ||
      !state ||
      e.detail.action.type !== "move"
    )
      return;
    const { action, playerIndex } = e.detail;
    if (!isCurrentAction(state, action, matchId, sequences[playerIndex] || 0)) {
      feedback[playerIndex] = {
        id: randomId(),
        message: "The table moved on. Please try your choice again.",
      };
      broadcast(playerIndex);
      return;
    }
    try {
      state = game.reduce(state, action, playerIndex);
      sequences[playerIndex] = (sequences[playerIndex] || 0) + 1;
      revision++;
      save();
      broadcast();
    } catch (error) {
      feedback[playerIndex] = {
        id: randomId(),
        message: error.message,
      };
      broadcast(playerIndex);
    }
  });
  activeRoom.addEventListener("error", (e) => {
    if (room === activeRoom || pendingConnection?.room === activeRoom) toast(e.detail);
  });
  activeRoom.addEventListener("disconnect", (e) => {
    if (room !== activeRoom) return;
    disconnected = e.detail.message;
    lastRoomCode = e.detail.code || lastRoomCode;
    if (snapshot) renderGame();
    else renderLobby();
  });
}
async function connectRoom({g, name, code, form}) {
  cancelPendingConnection();
  const attempt = {room: new NetworkRoom(), form, label: g ? 'Create room' : 'Join room', allowUnsaved: saveFailed};
  pendingConnection = attempt;
  connectionBusy(attempt, true);
  wireRoom(attempt.room);
  try {
    const lobby = g ? await attempt.room.host(name) : await attempt.room.join(code, name);
    if (pendingConnection !== attempt) return false;
    // Keep the current table, including its in-memory progress, until the
    // replacement really connects. A stale callback cannot close a newer room.
    save();
    if (state && mode !== 'guest' && saveFailed && !attempt.allowUnsaved)
      throw new Error('Your current progress could not be saved. Export a save before switching tables.');
    const previousRoom = room;
    pendingConnection = null;
    connectionBusy(attempt, false);
    clearBotSession();
    previousRoom?.close();
    room = attempt.room;
    state = null;
    snapshot = null;
    mode = g ? 'host' : 'guest';
    game = g ?? null;
    if (g) selectedGame = g.id;
    roster = (attempt.lobby ?? lobby).players;
    lastRoomCode = room.roomCode;
    disconnected = '';
    if (attempt.snapshot) applyRoomSnapshot(attempt.snapshot);
    else renderLobby();
    window.scrollTo({ top: 0, behavior: "instant" });
    return true;
  } catch (e) {
    if (pendingConnection !== attempt) return false;
    pendingConnection = null;
    attempt.room.close();
    throw e;
  } finally {
    connectionBusy(attempt, false);
  }
}
async function createRoom(g, name, form) {
  return connectRoom({g, name, form});
}
function joinCode(value) {
  const text = String(value ?? '').trim();
  const code = normalizeRoomCode(text.replace(/\s/g, ''));
  if (code) return code;
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol) && !(url.protocol === 'gachapan:' && url.hostname === 'room')) return '';
    const codes = url.searchParams.getAll('room');
    return codes.length === 1 ? normalizeRoomCode(codes[0]) : '';
  } catch { return ''; }
}
function openJoin(code = "") {
  if (code) joinDraft.code = code;
  openModal(
    `<div class="dialog-icon">⌘</div><h2>Pull up a chair.</h2><p class="dialog-sub">Ask your host for a room code or invite link.</p><form id="join-form"><div class="field"><label for="guest-name">Your name</label><input id="guest-name" maxlength="24" required value="${esc(joinDraft.name)}" autocomplete="nickname" enterkeyhint="next"></div><div class="field"><label for="room-code">Room code or invite link</label><input id="room-code" maxlength="2048" required value="${esc(joinDraft.code)}" placeholder="AB23" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-describedby="room-code-hint"><p id="room-code-hint" class="form-note">Paste a four-character code or the full invite link.</p></div>${button("Join room", 'type="submit"', "primary full")}</form>`,
    "Join a room",
  );
  modalContent.querySelector('#guest-name').oninput = e => { joinDraft.name = e.target.value; };
  modalContent.querySelector('#room-code').oninput = e => { joinDraft.code = e.target.value; };
  modalContent.querySelector("#join-form").onsubmit = async (e) => {
    e.preventDefault();
    joinDraft.name = e.target.elements['guest-name'].value.trim();
    const normalized = joinCode(e.target.elements['room-code'].value);
    if (!joinDraft.name) { toast('Enter your name before joining a room.'); return; }
    if (!normalized) { toast('Enter exactly four room-code characters, or paste a valid invite link.'); return; }
    joinDraft.code = normalized;
    const connect = async () => {
      openJoin(normalized);
      const form = modalContent.querySelector('#join-form');
      try {
        if (await connectRoom({name: joinDraft.name, code: normalized, form})) closeModal();
      } catch (error) { toast(error.message); }
    };
    const recovering = mode === 'guest' && disconnected &&
      normalized === normalizeRoomCode(room?.roomCode || lastRoomCode);
    if (recovering) connect();
    else requestTableChange(connect, {actionLabel: 'Join another room'});
  };
}
function recoveryMarkup() {
  return mode === 'host'
    ? `<div class="recovery-controls">${state && game.localPlay ? button('Continue on one device', 'data-continue-local', 'small') : ''}${button('Create new room', 'data-new-room', 'small ghost')}</div>`
    : button('Rejoin', 'data-rejoin', 'small');
}
function bindRecoveryControls() {
  main.querySelector('[data-rejoin]')?.addEventListener('click', () => openJoin(room?.roomCode || lastRoomCode));
  main.querySelector('[data-new-room]')?.addEventListener('click', () => openSetup(game?.id || selectedGame, 'host'));
  main.querySelector('[data-continue-local]')?.addEventListener('click', () => {
    if (mode !== 'host' || !disconnected || !state || !game.localPlay) return;
    cancelPendingConnection();
    const previousRoom = room;
    room = null;
    previousRoom?.close();
    clearBotSession();
    mode = 'local';
    snapshot = null;
    roster = [];
    disconnected = '';
    lastRoomCode = '';
    sequences = [];
    feedback = [];
    lastFeedback = '';
    revision = 0;
    matchId = randomId();
    if (!game.actions(state, viewer).length) {
      const ready = state.players.findIndex((_, seat) => game.actions(state, seat).length);
      if (ready >= 0) viewer = ready;
    }
    covered = localPrivacyKey(game, state, viewer, botSeats) !== null;
    save();
    renderGame();
    window.scrollTo({top: 0, behavior: 'instant'});
    focusGameControl();
  });
}
function renderLobby() {
  handResizeObserver?.disconnect();
  document.body.classList.remove("game-active");
  if (!room) return;
  const g = byId[selectedGame],
    host = mode === "host",
    code = room.roomCode || lastRoomCode;
  const rosterLabels = namesValid(roster.map(player => player.name), 1, 8);
  const valid =
    host &&
    !disconnected &&
    roster.length >= g.players[0] &&
    roster.length <= g.players[1] &&
    roster.every((p) => p.connected);
  main.innerHTML = `<section class="play-shell"><div class="lobby"><div class="eyebrow">${host ? "Your private table" : "You’re at the table"}</div><h2>${host ? esc(g.title) : "Waiting for the host"}</h2>${disconnected ? `<div class="disconnect">${esc(disconnected)} ${recoveryMarkup()}</div>` : ""}${host && disconnected ? `<p class="form-note">Previous room: <strong>${esc(code)}</strong></p>` : `<div class="room-code" aria-label="Room code">${esc(code)}</div>`}${!disconnected ? `<div class="invite-actions">${button("Share invite", "data-share", "primary small")}${button("Copy invite link", "data-copy", "small ghost")}</div>` : ""}<p class="form-note">${disconnected ? host ? "This room has ended. Create a new room to play online." : "Rejoin the same room to recover your seat while the host keeps it open." : `Share this code or invite link. ${host ? `This game needs ${(g.players[0] === g.players[1] ? String(g.players[0]) : g.players.join("–"))} players.` : "The host will choose and start the game."}`}</p><ul class="roster">${roster.map((p) => `<li><span>${esc(rosterLabels[p.index])}${p.index === 0 ? " · host" : ""}${p.index === room.playerIndex ? " · you" : ""}</span><small>${disconnected ? host ? "Room ended" : p.connected ? "Last seen connected" : "Disconnected" : p.connected ? "Connected" : "Disconnected"}</small></li>`).join("")}</ul>${host ? button(valid ? `Start game · ${roster.length} players` : disconnected ? "Room disconnected" : roster.length > g.players[1] ? `Too many players · maximum ${g.players[1]}` : roster.some(p => !p.connected) ? "Waiting for players to rejoin" : `Waiting · ${Math.max(0, g.players[0] - roster.filter(p => p.connected).length)} more needed`, `data-start-room ${valid ? "" : "disabled"}`, "primary full") : ""}<p class="form-note">The room closes if the host leaves or reloads. Guests may reload and rejoin in the same tab.</p>${button("Leave room", "data-leave", "ghost full")}</div></section>`;
  main.querySelector("[data-copy]")?.addEventListener("click", copyInvite);
  main.querySelector("[data-share]")?.addEventListener("click", shareRoomInvite);
  bindRecoveryControls();
  main.querySelector("[data-leave]").onclick = () => leave();
  main.querySelector("[data-start-room]")?.addEventListener("click", () => {
    if (!valid) return;
    requestTableChange(() => {
      if (!room || mode !== 'host' || roster.length < g.players[0] ||
          roster.length > g.players[1] || !roster.every(player => player.connected)) {
        toast('Wait until the required players are connected before starting.');
        return;
      }
      game = g;
      state = g.setup(roster.map((p) => p.name));
      matchId = randomId();
      sequences = roster.map(() => 0);
      feedback = [];
      revision++;
      room.lock();
      save();
      broadcast();
      closeModal();
    }, {replaceSaved: true, keepRoom: true, actionLabel: 'Start room game', title: 'Replace the saved table?'});
  });
}
function broadcast(playerIndex = null) {
  if (!room?.isHost || !state) return;
  const window = decisionKey(state);
  room.broadcast((i) => ({
    gameId: game.id,
    state: game.view(state, i),
    actions: game.actions(state, i),
    viewer: i,
    revision,
    matchId,
    window,
    seq: sequences[i] || 0,
    feedback: feedback[i] || null,
  }), playerIndex);
}
function localPayload() {
  return {
    gameId: game.id,
    state: game.view(state, viewer),
    actions: game.actions(state, viewer),
    viewer,
    revision,
  };
}
function historyMarkup(s, expanded = false) {
  if (expanded) return `<div class="log"><ol>${s.log.slice(-20).map(x => `<li>${esc(x)}</li>`).join("")}</ol></div>`;
  return `<details class="log"><summary>Table history · ${s.log.length} ${s.log.length === 1 ? "event" : "events"}</summary><ol>${s.log.slice(-20).map(x => `<li>${esc(x)}</li>`).join("")}</ol></details>`;
}
function duelPlayersMarkup(s, network) {
  const deciding = s.phase === "react"
    ? s.players.flatMap((p, i) => i !== s.turn && p.life > 0 && p.books > 0 && !Object.hasOwn(s.cancelVotes ?? {}, i) ? [i] : [])
    : [s.turn];
  const bookIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 0v13h14M3 18h16M14 3v7l-2-1-2 1V3"/></svg>';
  const cardsIcon = '<svg viewBox="0 0 28 28" aria-hidden="true"><rect x="7" y="4" width="10" height="13" rx="1.5" transform="rotate(-12 12 10.5)"/><rect x="12" y="2" width="10" height="13" rx="1.5"/><path d="M16 6h3m-3 3h3M7 25v-7l-3-3a1.6 1.6 0 0 1 2.3-2.2L12 18h6l3-3a1.5 1.5 0 0 1 2.2 2L20 22v3M6 25h15"/></svg>';
  return `<div class="duel-player-controls"><div class="duel-players" data-player-count="${s.players.length}" role="group" aria-label="${network ? "Player status" : "Choose a player"}">${s.players.map((p, i) => {
    const selected = viewer === i;
    const handCount = p.handCount ?? p.hand.length;
    const prompt = p.life <= 0 ? "Eliminated"
      : s.winner ? "Winner"
      : s.phase === "react" && Object.hasOwn(s.cancelVotes ?? {}, i) ? "Vote submitted · private"
      : !deciding.includes(i) ? (i === s.turn ? "Turn · awaiting response" : "Waiting")
      : s.phase === "react" ? "Respond · private cancellation vote"
      : s.phase === "counter" ? "Respond · cancellation"
      : s.phase === "attack" ? "Turn · creature attack"
      : s.phase === "trim" ? "Turn · discard to five"
      : s.phase === "choice" ? "Turn · choose a card"
      : `Turn · ${s.plays} ${s.plays === 1 ? "play" : "plays"} left`;
    const isBot = !network && botSeats.includes(i);
    const tag = network || isBot ? "div" : "button";
    const seatHint = isBot ? "Local bot" : selected ? (network ? "You" : "Viewing") : (network ? "Opponent" : "Select player");
    return `<${tag} class="player-status-card${selected ? " is-selected" : ""}${!s.winner && deciding.includes(i) ? " needs-action" : ""}${p.life <= 0 ? " is-eliminated" : ""}" title="${esc(seatHint)}" ${network || isBot ? "" : `type="button" data-seat="${i}" aria-pressed="${selected}"`}><span class="player-name-row"><strong class="player-name">${esc(p.name)}${isBot ? ' · Bot' : ''}</strong><span class="player-hearts" role="img" aria-label="${p.life} of 4 life"><span aria-hidden="true">${"♥".repeat(p.life)}<span class="heart-empty">${"♡".repeat(Math.max(0, 4 - p.life))}</span></span></span></span><span class="player-resources"><span role="img" title="Book" aria-label="${p.books} ${p.books === 1 ? "book" : "books"}">${bookIcon}<strong aria-hidden="true">${p.books}</strong></span><span role="img" title="Cards in hand" aria-label="${handCount} ${handCount === 1 ? "card" : "cards"} in hand">${cardsIcon}<strong aria-hidden="true">${handCount}</strong></span></span><span class="player-turn">${esc(prompt)}</span></${tag}>`;
  }).join("")}</div></div>`;
}
function openGameMenu() {
  const s = mode === "local" ? localPayload().state : snapshot?.state;
  if (!s) return;
  const network = mode !== "local";
  openModal(`<div class="game-menu"><div class="eyebrow">${esc(game.title)}</div><h2>Game menu</h2><p class="form-note">${network ? `Room ${esc(room?.roomCode || lastRoomCode)} · ${esc(s.players[viewer]?.name)}` : saveFailed ? "Progress is not saved. Export a save before leaving." : "One device · progress saves automatically"}</p><nav class="game-menu-actions" aria-label="Game options">${button("How to play", "data-menu-rules", "ghost")}${game.localPlay && (!network || mode === "host") ? button("Export save", "data-menu-export", "ghost") : ""}${network && !disconnected ? button("Share invite", "data-menu-share", "ghost") + button("Copy invite", "data-menu-copy", "ghost") : ""}${button("Join a room", "data-menu-join", "ghost")}${button(network ? "Leave room" : "Collection", "data-menu-leave", "ghost")}</nav>${!network && botSeats.length ? `<section class="bot-menu-settings" aria-label="Bot settings">${botToolbarMarkup(true)}<p class="form-note">${esc(botNote(game.id))}</p></section>` : ""}${historyMarkup(s)}</div>`, "Game menu");
  bindBotControls(modalContent);
  modalContent.querySelector('[data-menu-rules]').onclick = () => rules(game);
  modalContent.querySelector('[data-menu-export]')?.addEventListener('click', exportSave);
  modalContent.querySelector('[data-menu-copy]')?.addEventListener('click', copyInvite);
  modalContent.querySelector('[data-menu-share]')?.addEventListener('click', shareRoomInvite);
  modalContent.querySelector('[data-menu-join]').onclick = () => openJoin();
  modalContent.querySelector('[data-menu-leave]').onclick = () => { closeModal(); leave(); };
  modalContent.querySelector('[data-menu-hide]')?.addEventListener('click', () => {
    closeModal();
    covered = true;
    renderGame();
  });
}
function openDiscard() {
  const s = mode === "local" ? localPayload().state : snapshot?.state;
  if (!s) return;
  const pile = game.table(s, viewer).find(t => t.kind === "discard");
  if (!pile) return;
  openModal(`<h2>Discard pile</h2><p class="dialog-sub">Public · ${pile.cards.length} ${pile.cards.length === 1 ? "card" : "cards"}</p><div class="cards-row discard-cards">${pile.cards.length ? pile.cards.map(cardMarkup).join("") : '<p class="empty">No discarded cards yet.</p>'}</div>`, "Discard pile");
}
function openHistory() {
  const s = mode === "local" ? localPayload().state : snapshot?.state;
  if (!s) return;
  openModal(`<h2>Turn history</h2><p class="dialog-sub">Turn ${esc(s.turnNumber)} · ${s.log.length} ${s.log.length === 1 ? "event" : "events"}</p>${historyMarkup(s, true)}`, "Turn history");
}
function handIdentity() {
  return {game: game?.id, viewer, match: matchId, revision};
}
function visibleHand() {
  if (!game || (mode === "local" && (!state || (covered && !state.winner)))) return null;
  const payload = mode === "local" ? localPayload() : snapshot;
  if (!payload) return null;
  const hand = game.table(payload.state, viewer).find(t => t.kind === "hand");
  return hand ? {hand, payload} : null;
}
function handCardMarkup(card, index, count, action) {
  const offset = index - (count - 1) / 2;
  return `<button type="button" class="hand-card ${esc((card.type || "").toLowerCase())}${action ? " is-playable" : ""}" data-hand-card="${index}" data-hand-name="${esc(card.title)}" ${action ? `data-hand-action="${esc(action.id)}"` : ""} aria-label="${esc(card.title)} · card ${index + 1} of ${count} · ${action ? "preview and choose" : "preview"}" aria-haspopup="dialog" aria-describedby="hand-text-${index}" style="--fan-angle:${Math.max(-5, Math.min(5, offset * 1.5))}deg;--fan-lift:${Math.min(8, Math.abs(offset) * 2)}px;--card-index:${index}"><strong>${esc(card.title)}</strong><span class="hand-card-art">${face(card)}</span>${card.type ? `<span class="card-type">${esc(card.type)}</span>` : ""}<span class="hand-card-text" id="hand-text-${index}">${esc(card.text || "")}</span>${action ? '<span class="hand-card-ready" aria-hidden="true">✦</span>' : ""}</button>`;
}
function bindHand(scroller, previous) {
  if (!scroller) return;
  const section = scroller.closest('[data-section=hand]');
  const cards = [...scroller.querySelectorAll('[data-hand-card]')];
  const toggle = section.querySelector('[data-hand-spread]');
  const sameSeat = previous && previous.game === game.id && previous.viewer === String(viewer) && previous.match === matchId;
  let focused = sameSeat ? cards.findIndex(card => card.dataset.handName === previous.name) : -1;
  if (focused < 0) focused = sameSeat ? Math.min(Number(previous.focused) || 0, cards.length - 1) : Math.floor((cards.length - 1) / 2);
  let expanded = preferredHandLayout === "spread";
  const markFocused = index => {
    if (!cards[index]) return;
    const before = cards[index].getBoundingClientRect();
    const preservePosition = focused !== index && cards.some(card => card.classList.contains('is-focused'));
    focused = index;
    section.dataset.handFocused = String(index);
    cards.forEach((card, i) => {
      card.classList.toggle('is-focused', i === index);
      if (i === index) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
    });
    if (preservePosition) {
      const after = cards[index].getBoundingClientRect();
      scroller.scrollLeft += after.left + after.width / 2 - before.left - before.width / 2;
    }
    section.querySelector('[data-hand-position]').textContent = `Card ${index + 1} of ${cards.length}`;
  };
  const center = (index, behavior = 'instant') => {
    if (!cards[index]) return;
    const outer = scroller.getBoundingClientRect(), inner = cards[index].getBoundingClientRect();
    scroller.scrollTo({left: scroller.scrollLeft + inner.left + inner.width / 2 - outer.left - outer.width / 2, behavior});
  };
  const layout = (restoreScroll = false) => {
    section.dataset.handExpanded = String(expanded);
    toggle.setAttribute('aria-pressed', String(expanded));
    toggle.textContent = expanded ? 'Fan' : 'Spread';
    markFocused(focused);
    scroller.style.setProperty('--hand-edge', expanded || !cards.length ? '4px' : `${Math.max(4, (scroller.clientWidth - cards[focused].offsetWidth) / 2 - 8)}px`);
    if (expanded) {
      if (restoreScroll && sameSeat) scroller.scrollLeft = previous.scroll;
    } else center(focused);
  };
  layout(true);
  let frame = 0;
  scroller.addEventListener('scroll', () => {
    if (expanded || !scroller.isConnected || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!scroller.isConnected) return;
      const bounds = scroller.getBoundingClientRect();
      const middle = bounds.left + bounds.width / 2;
      let nearest = focused, distance = Infinity;
      cards.forEach((card, i) => {
        const rect = card.getBoundingClientRect();
        const delta = Math.abs(rect.left + rect.width / 2 - middle);
        if (delta < distance) { nearest = i; distance = delta; }
      });
      if (nearest !== focused) markFocused(nearest);
    });
  }, {passive: true});
  toggle.addEventListener('click', () => {
    expanded = !expanded;
    preferredHandLayout = expanded ? "spread" : "fan";
    try { localStorage.setItem(HAND_LAYOUT, preferredHandLayout); } catch {}
    layout();
    if (expanded) cards[focused]?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  });
  cards.forEach((card, index) => {
    card.addEventListener('hand-select', () => {
      markFocused(index);
      if (!expanded) center(index);
    });
    card.onclick = () => {
      if (!expanded && focused !== index) { markFocused(index); center(index); }
      else openHandPreview(index);
    };
    card.addEventListener('focus', () => {
      if (!keyboardNavigation) return;
      markFocused(index);
      if (!expanded) center(index);
    });
  });
  scroller.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !cards.length) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? cards.length - 1
      : Math.max(0, Math.min(cards.length - 1, focused + (e.key === 'ArrowRight' ? 1 : -1)));
    markFocused(next);
    cards[next].focus({preventScroll: true});
    if (expanded) cards[next].scrollIntoView({block: 'nearest', inline: 'nearest'});
    else center(next);
  });
  handResizeObserver = new ResizeObserver(() => {
    if (scroller.isConnected && scroller.clientWidth) layout();
  });
  handResizeObserver.observe(scroller);
}
function openHandPreview(index) {
  const visible = visibleHand();
  const card = visible?.hand.cards[index];
  if (!card) return;
  const {hand, payload} = visible;
  const action = disconnected ? null : payload.actions.find(a => a.id === card.actionId);
  const identity = {...handIdentity(), action: action?.id};
  handPreviewReturn = {...identity, index};
  const actionLabel = action?.id.startsWith("play:") ? `Play ${card.title}`
    : action && payload.state.choice?.kind === "summon" ? `Summon ${card.title}`
    : action?.label;
  openModal(`<div class="hand-preview" data-hand-preview><div class="hand-preview-nav">${button("←", `data-hand-previous aria-label="Previous card" ${index ? "" : "disabled"}`, "small ghost")}<span>${index + 1} / ${hand.cards.length}</span>${button("→", `data-hand-next aria-label="Next card" ${index < hand.cards.length - 1 ? "" : "disabled"}`, "small ghost")}</div><h2 tabindex="-1">${esc(card.title)}</h2><div class="hand-preview-art">${face(card)}</div>${card.type ? `<span class="card-type">${esc(card.type)}</span>` : ""}<p class="hand-preview-text">${esc(card.text || "")}</p>${disconnected ? '<p class="form-note">Reconnect to play cards. You can still read your hand.</p>' : !action ? '<p class="form-note">This card isn’t available for the current decision.</p>' : ""}<div class="hand-preview-actions">${action ? button(esc(actionLabel), "data-hand-confirm", "primary") : ""}${button("Back to hand", "data-hand-back", "ghost")}</div></div>`, `${card.title} · hand preview`);
  modalContent.querySelector('[data-hand-previous]').onclick = () => openHandPreview(index - 1);
  modalContent.querySelector('[data-hand-next]').onclick = () => openHandPreview(index + 1);
  modalContent.querySelector('[data-hand-back]').onclick = closeModal;
  modalContent.querySelector('[data-hand-confirm]')?.addEventListener('click', () => {
    const current = visibleHand();
    const chosen = current && !disconnected ? previewAction(identity, handIdentity(), current.payload.actions) : null;
    closeModal();
    if (chosen) move(chosen);
    else toast('The table changed. Choose a card again.');
  });
  modalContent.querySelector('h2').focus({preventScroll: true});
}
modal.addEventListener('keydown', e => {
  if (!modalContent.querySelector('[data-hand-preview]')) return;
  const direction = e.key === 'ArrowLeft' ? 'previous' : e.key === 'ArrowRight' ? 'next' : null;
  if (direction) {
    e.preventDefault();
    modalContent.querySelector(`[data-hand-${direction}]`)?.click();
  }
});
modal.addEventListener('close', () => {
  if (!modal.open && modalContent.querySelector('[data-hand-preview]')) modalContent.replaceChildren();
  const returning = handPreviewReturn;
  handPreviewReturn = null;
  const current = handIdentity();
  if (!returning || returning.game !== current.game || returning.viewer !== current.viewer ||
      returning.match !== current.match || returning.revision !== current.revision) return;
  const card = main.querySelector(`[data-hand-card="${returning.index}"]`);
  card?.dispatchEvent(new Event('hand-select'));
  card?.focus({preventScroll: true});
  card?.scrollIntoView({block: 'nearest', inline: 'nearest'});
});
modal.addEventListener('close', () => dialogFocus.returnFocus());
function actionMarkup(a, index) {
  const disabled = disconnected ? ' disabled' : '';
  if (a.input)
    return `<form class="input-action" data-input-action="${index}" data-draft-action="${esc(a.id)}"><label for="move-value">${esc(a.input.label)}</label><input id="move-value" name="value"${disabled} required maxlength="${a.input.maxLength || 80}" placeholder="${esc(a.input.placeholder || "")}">${button(esc(a.label), 'type="submit"' + disabled, "dark")}</form>`;
  if (a.card)
    return `<button class="action-card ${esc((a.card.type || "").toLowerCase())}" data-action="${index}"${disabled}><div class="card-face">${face(a.card)}</div><strong>${esc(a.label)}</strong>${a.card.text ? `<p>${esc(a.card.text)}</p>` : ""}</button>`;
  return button(
    esc(a.label),
    `data-action="${index}"${disabled}`,
    a.id === "end" ? "dark end-turn" : a.id === "stop" ? "dark" : "",
  );
}
function renderGame() {
  const previousBotCue = main.querySelector('.bot-cue p')?.textContent;
  const hadBotHelp = Boolean(main.querySelector('.bot-help'));
  handResizeObserver?.disconnect();
  if (!game) return;
  if (modal.open && modalContent.querySelector('[data-hand-preview]')) {
    handPreviewReturn = null;
    closeModal();
  }
  const hadResult = !!main.querySelector('[data-result]');
  const previousTable = captureTable(main);
  const previousShell = main.querySelector('[data-game]');
  const previousDecision = main.querySelector('[data-decisions]')?.dataset.decisions;
  const previousHand = main.querySelector('.hand-scroll');
  const previousHandLayout = previousHand && previousShell ? {
    game: previousShell.dataset.game, viewer: previousShell.dataset.viewer,
    match: previousShell.dataset.match, scroll: previousHand.scrollLeft,
    focused: previousHand.closest('[data-section=hand]').dataset.handFocused,
    name: previousHand.querySelector('.is-focused')?.dataset.handName,
  } : null;
  const previousInput = main.querySelector('[data-draft-action] input');
  const focusWasInMain = main.contains(document.activeElement);
  const inputHadFocus = previousInput === document.activeElement;
  const previousDraft = previousInput && previousShell ? {
    game: previousShell.dataset.game, viewer: previousShell.dataset.viewer,
    match: previousShell.dataset.match, action: previousInput.closest('form').dataset.draftAction,
    value: previousInput.value, start: previousInput.selectionStart, end: previousInput.selectionEnd,
  } : null;
  const payload = mode === "local" ? localPayload() : snapshot;
  if (!payload) return;
  const s = payload.state,
    actions = payload.actions,
    network = mode !== "local";
  if (!network && localPrivacyKey(game, state, viewer, botSeats) === null) covered = false;
  const show = network || !covered || s.winner;
  document.body.classList.add("game-active");
  const stats = game.describe(s, viewer);
  const tabletop = game.id === "bahamut";
  const tables = show ? game.table(s, viewer) : [];
  const offline = network ? roster.filter((p) => !p.connected) : [];
  const usedActions = new Set();
  const hand = tables.find(t => t.kind === "hand");
  const handCards = hand?.cards.map((card, cardIndex) => {
    const index = actions.findIndex(a => a.id === card.actionId);
    if (index >= 0) usedActions.add(index);
    return handCardMarkup(card, cardIndex, hand.cards.length, !disconnected && index >= 0 ? actions[index] : null);
  }).join("");
  const decidingWithHand = usedActions.size > 0;
  const spreadControl = hand ? button("Spread", 'data-hand-spread aria-pressed="false" aria-controls="hand-cards"', "small ghost") : "";
  const headerTools = !network && !covered && localPrivacyKey(game, state, viewer, botSeats) !== null ? button("Hide my screen", "data-hide", "small ghost") : "";
  const headerControls = headerTools ? `<div class="status-tools">${headerTools}</div>` : "";
  const decisionActions = show ? actions.map((a, i) => {
    if (usedActions.has(i) || (tabletop && a.id === "end")) return "";
    return a.id.startsWith("attack:") ? button(esc(a.label), `data-action="${i}"${disconnected ? ' disabled' : ''}`, "dark") : actionMarkup(a, i);
  }).join("") : "";
  const decisionSignature = JSON.stringify([viewer, s.phase, actions.map(a => a.id)]);
  const recentEvent = show && !s.winner && !['bahamut', 'henken'].includes(game.id) && s.log.length
    ? `<p class="recent-event" data-recent-event><strong>Last move:</strong> ${esc(s.log.at(-1))}</p>` : '';
  let decisionHand = "";
  let tableHand = "";
  let primaryContext = "";
  const moveContext = tables.find(t => t.kind === "resolving") || (s.winner ? tables.find(t => t.kind === "last-move") : null);
  const boardMarkup = tables.map((t, tableIndex) => {
    if (["discard", "resolving", "last-move"].includes(t.kind)) return "";
    if (t.kind === 'selection-summary') {
      const summary = `<section class="board-section selection-summary" data-section="selection-summary"><h4>${esc(t.title)}</h4><dl>${t.entries.map(entry => `<div><dt>${esc(entry.label)}</dt><dd>${esc(entry.value)}</dd></div>`).join('')}</dl></section>`;
      if (!s.winner) { primaryContext += summary; return ''; }
      return summary;
    }
    if (game.id === "bahamut" && t.kind === "player" && !t.cards.length) return "";
    const title = game.id === "bahamut" && t.kind === "player" ? `${s.players[tableIndex].name}’s creatures` : t.title;
    const heading = t.kind === "hand"
      ? `<h3>Hand</h3><span class="sr-only" data-hand-position aria-live="polite">${t.cards.length} ${t.cards.length === 1 ? "card" : "cards"}</span>`
      : `<h3>${esc(title)}</h3>`;
    const cards = t.kind === "hand" ? handCards : t.cards?.length
      ? t.cards.map((card, cardIndex) => t.kind === "player" ? fieldCardMarkup(card, `${tableIndex}:${cardIndex}`) : cardMarkup(card)).join("")
      : '<p class="empty">Nothing here yet.</p>';
    if (t.kind === "hand") {
      const markup = `<section class="board-section hand-area" data-section="hand" data-hand-expanded="${preferredHandLayout === "spread"}" tabindex="-1" aria-label="Your hand"><div class="hand-heading">${heading}<div class="hand-controls">${spreadControl}</div></div><div class="hand-scroll" id="hand-cards" role="region" aria-label="Hand cards · scroll sideways" tabindex="0"><div class="hand-track">${cards || '<p class="empty">Your hand is empty.</p>'}</div></div></section>`;
      if (tabletop) { tableHand = markup; return ""; }
      if (decidingWithHand) { decisionHand = markup; return ""; }
      return markup;
    }
    const markup = `<section class="board-section" data-section="${esc(t.kind || "table")}">${heading}<div class="cards-row">${cards}</div></section>`;
    if (((tableIndex === 0 && ['split', 'mitsukaruta', 'henken'].includes(game.id)) || t.kind === 'selected-piece' || t.kind === 'prompt') && !s.winner) {
      primaryContext += markup;
      return "";
    }
    return markup;
  }).join("");
  const decisionsMarkup = show && (!s.winner || moveContext) && (!tabletop || moveContext || decisionActions || disconnected) ? `<section class="actions-area decision-area" data-decisions="${esc(decisionSignature)}" tabindex="-1" aria-label="${s.winner ? "Final move" : "Game decisions"}"><h3>${s.winner ? "Final move" : disconnected ? "Reconnect to make a move" : actions.length ? network ? "Your move" : `${esc(s.players[viewer].name)}’s move` : "Waiting for the other players"}</h3>${primaryContext ? `<div class="decision-reference">${primaryContext}</div>` : ""}${moveContext ? `<div class="decision-context" data-move-context><h4>${esc(moveContext.title)}</h4>${moveContext.cards.map(cardMarkup).join("")}${moveContext.description ? `<p class="move-summary">${esc(moveContext.description)}</p>` : ""}</div>` : ""}${disconnected ? '<p class="reconnect-note">Your table is still visible. Rejoin the room to continue playing.</p>' : ""}<div class="actions-row">${(decisionActions || decidingWithHand) ? decisionActions : disconnected || network || s.winner ? "" : `<p class="empty">${botSeats.length ? 'Waiting for the next move. Bots play automatically; select another human seat if needed.' : 'Select the next player below and pass the device.'}</p>`}</div>${decisionHand}</section>` : "";
  const visualSupplies = stats.length > 0 && stats.every(x => x.visual);
  const hasTurnHistory = stats.some(x => x.visual === "turn");
  const countersTag = visualSupplies ? "footer" : "div";
  const counterMarkup = x => {
    const control = x.visual === "discard" ? "discard" : x.visual === "turn" ? "history" : null;
    const tag = control ? "button" : "div";
    return `<${tag}${control ? ` type="button" data-${control} aria-haspopup="dialog"` : ""} class="score${x.visual ? " supply" : ""}">${supplyArt(x.visual, x.value)}<small>${esc(x.label)}</small><strong>${esc(x.value)}</strong></${tag}>`;
  };
  const scoresMarkup = `<${countersTag} class="score-row${visualSupplies ? " table-supplies" : ""}" aria-label="Table counters">${stats.map(counterMarkup).join("")}</${countersTag}>`;
  const tableState = tabletop ? `<div class="table-state"><div class="score-row table-supplies resource-piles table-resources" aria-label="Game resources">${stats.filter(x => !["deck", "discard"].includes(x.visual)).map(counterMarkup).join("")}</div>${duelPlayersMarkup(s, network)}</div>` : "";
  const endIndex = actions.findIndex(a => a.id === "end");
  const handDock = tabletop && show ? `<footer class="hand-dock" aria-label="Your cards and turn controls"><div class="score-row table-supplies resource-piles hand-piles" aria-label="Deck and discard">${stats.filter(x => ["deck", "discard"].includes(x.visual)).map(counterMarkup).join("")}</div>${tableHand}<div class="turn-control">${endIndex >= 0 ? actionMarkup(actions[endIndex], endIndex) : ""}</div></footer>` : "";
  main.innerHTML = `<section class="play-shell game-${game.id}" data-game="${game.id}" data-viewer="${viewer}" data-match="${esc(matchId)}" style="--game-accent:${game.color}"><header class="play-top"><button class="brand game-home" data-game-home aria-label="Gachapan · return to collection"><img src="./assets/capsule.svg" alt="" width="32" height="32"><span>gachapan<span class="brand-dot">.</span></span></button><div class="play-title"><span class="play-emblem" aria-hidden="true">${coverArt(game.id,{eager:true})}</span><div><h1>${esc(game.title)}</h1><p class="form-note" style="margin:4px 0 0">${network ? `Room ${esc(room?.roomCode || lastRoomCode)} · ${esc(s.players[viewer]?.name)}` : `One device · ${esc(s.players[viewer]?.name)}`}</p></div></div><button class="game-menu-toggle" data-game-menu aria-label="Open game menu" aria-haspopup="dialog"><span aria-hidden="true">☰</span></button><div class="play-tools">${button("How to play", "data-game-rules", "ghost")}${game.localPlay && (!network || mode === "host") ? button("Export save", "data-export", "ghost") : ""}${network ? button("Share invite", "data-share", "ghost") : ""}${button(network ? "Leave room" : "Collection", "data-leave", "ghost")}</div></header>${disconnected ? `<div class="disconnect">${esc(disconnected)} ${recoveryMarkup()}</div>` : ""}${offline.length ? `<div class="disconnect">${esc(offline.map((p) => s.players[p.index]?.name || p.name).join(", "))} disconnected. Their seats are reserved for rejoining.</div>` : ""}${resultMarkup(game, s, {network, isHost: mode === "host"})}${botPanelMarkup()}<div class="play-status${headerControls ? " has-controls" : ""}"><div class="status-message" role="status" aria-live="polite"><h2>${esc(game.status(s, viewer))}</h2>${recentEvent}<span class="save-mark${saveFailed && !network ? " save-warning" : ""}">${network ? "Private room" : saveFailed ? "Progress not saved · export a save from the menu" : "✓ Progress saved"}</span></div>${headerControls}</div>${tabletop ? tableState : decisionsMarkup}${visualSupplies ? "" : scoresMarkup}${tabletop ? "" : !network ? `<div class="seat-row" role="group" aria-label="Choose a player"><span>Playing as ${esc(s.players[viewer].name)} · tap a player to switch:</span>${s.players.map((p, i) => `<button class="seat ${viewer === i ? "active" : ""}" ${botSeats.includes(i) ? 'disabled aria-label="' + esc(p.name) + ' · Local bot"' : `data-seat="${i}" aria-pressed="${viewer === i}"`}>${esc(p.name)}${botSeats.includes(i) ? ' · Bot' : ''}${state.winner ? "" : `<span class="seat-count">${game.actions(state, i).length ? botSeats.includes(i) ? "Bot can act" : "Can act" : "Waiting"}</span>`}</button>`).join("")}</div>` : ""}${!show ? `<div class="privacy"><div class="privacy-capsule" aria-hidden="true"><img src="./assets/capsule.svg" alt="" width="78" height="78"><span>✦</span></div><h2>Pass to ${esc(s.players[viewer].name)}.</h2><p>Other players, look away. Only ${esc(s.players[viewer].name)} should reveal this screen.${game.id === "taboo" ? " Read everyone else’s taboos silently; never show a player their own taboo." : ""}</p>${button("I’m " + esc(s.players[viewer].name) + " · show my screen", "data-reveal", "primary")}</div>` : `<div class="${tabletop ? "battlefield" : "game-board"}">${tabletop ? decisionsMarkup + `<div class="game-board">${boardMarkup || '<p class="empty battlefield-empty">Play creatures to build your board.</p>'}</div>` : boardMarkup}</div>`}${tabletop ? handDock : visualSupplies ? scoresMarkup : ""}${hasTurnHistory ? "" : historyMarkup(s)}</section>`;
  animateTable(main, previousTable);
  bindHand(main.querySelector('.hand-scroll'), previousHandLayout);
  const currentInput = main.querySelector('[data-draft-action] input');
  const draft = currentInput ? preservedDraft(previousDraft, {
    game: game.id, viewer: String(viewer), match: matchId,
    action: currentInput.closest('form').dataset.draftAction,
  }) : null;
  if (draft) {
    currentInput.value = draft.value;
    if (inputHadFocus) {
      currentInput.focus({preventScroll: true});
      if (draft.start !== null && draft.end !== null)
        currentInput.setSelectionRange(draft.start, draft.end);
    }
  }
  if (focusWasInMain && (!inputHadFocus || !draft)) focusGameControl();
  const result = main.querySelector('[data-result]');
  if (result && !hadResult && !modal.open) {
    result.scrollIntoView({ block: 'start', behavior: 'instant' });
    const heading = result.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  const decisions = main.querySelector('[data-decisions]');
  const newBotHelp = !hadBotHelp && main.querySelector('.bot-help');
  const newBotCue = botCue?.text && botCue.text !== previousBotCue;
  const decisionTarget = newBotCue || newBotHelp || botCue ? main.querySelector('.bot-panel') : decisions;
  if (decisionTarget && previousShell && (previousDecision !== decisionSignature || newBotCue || newBotHelp) && !s.winner) {
    const top = decisionTarget.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight / 2)
      decisionTarget.scrollIntoView({block: 'start', behavior: 'instant'});
  }
  main.querySelector('[data-game-home]')?.addEventListener('click', leave);
  main.querySelector('[data-game-menu]')?.addEventListener('click', openGameMenu);
  main.querySelector('[data-discard]')?.addEventListener('click', openDiscard);
  main.querySelector('[data-history]')?.addEventListener('click', openHistory);
  main.querySelectorAll('[data-card-info]').forEach(b => {
    b.onclick = () => {
      const [tableIndex, cardIndex] = b.dataset.cardInfo.split(':').map(Number);
      const card = tables[tableIndex].cards[cardIndex];
      openModal(`<h2>${esc(card.title)}</h2><div class="card-inspection">${cardMarkup(card)}</div>`, `${card.title} card details`);
    };
  });
  main.querySelector('[data-rematch]')?.addEventListener('click', () => {
    if (mode === 'local') {
      startLocal(game, state.players.map(player => player.name), botSeats);
    } else if (mode === 'host') {
      if (!roster.every(player => player.connected)) {
        toast('Wait for disconnected players to rejoin before starting another round.');
        return;
      }
      state = game.setup(roster.map(player => player.name));
      matchId = randomId();
      sequences = roster.map(() => 0);
      feedback = [];
      revision++;
      save();
      broadcast();
    }
  });
  main
    .querySelectorAll("[data-game-rules]")
    .forEach((b) => (b.onclick = () => rules(game)));
  main
    .querySelectorAll("[data-leave]")
    .forEach((b) => (b.onclick = () => leave()));
  main.querySelector("[data-export]")?.addEventListener("click", exportSave);
  main.querySelector("[data-copy]")?.addEventListener("click", copyInvite);
  main.querySelector("[data-share]")?.addEventListener("click", shareRoomInvite);
  bindRecoveryControls();
  main.querySelectorAll("[data-seat]").forEach(
    (b) =>
      (b.onclick = () => {
        if (Number(b.dataset.seat) === viewer || botSeats.includes(Number(b.dataset.seat))) return;
        viewer = Number(b.dataset.seat);
        covered = localPrivacyKey(game, state, viewer, botSeats) !== null;
        save();
        renderGame();
      }),
  );
  main.querySelector("[data-reveal]")?.addEventListener("click", () => {
    covered = false;
    renderGame();
  });
  main.querySelector("[data-hide]")?.addEventListener("click", () => {
    covered = true;
    renderGame();
  });
  main
    .querySelectorAll("[data-action]")
    .forEach(
      (b) => (b.onclick = () => move(actions[Number(b.dataset.action)])),
    );
  main.querySelectorAll("[data-input-action]").forEach(
    (form) =>
      (form.onsubmit = (e) => {
        e.preventDefault();
        move(
          actions[Number(form.dataset.inputAction)],
          form.elements.value.value,
        );
      }),
  );
  bindBotControls();
}
function applyLocalMove(packet, seat) {
  const previous = state, previousViewer = viewer;
  state = game.reduce(state, packet, seat);
  revision++;
  botWaiting = [];
  if (!state.winner && !game.actions(state, viewer).length) {
    const next = state.players.findIndex((_, i) => !botSeats.includes(i) && game.actions(state, i).length);
    if (next >= 0) viewer = next;
  }
  covered = localPrivacyKey(game, state, viewer, botSeats) !== null &&
    ((covered && viewer === previousViewer) || shouldCover(game, previous, previousViewer, state, viewer));
  save();
  renderGame();
}
function move(action, value) {
  if (disconnected) { toast('Rejoin the room before making a move.'); return; }
  try {
    const packet = {
      type: "move",
      id: action.id,
      value,
      revision,
      matchId,
      window: snapshot?.window,
      seq: snapshot?.seq,
    };
    if (mode === "local") {
      applyLocalMove(packet, viewer);
    } else {
      if (!room.sendAction(packet))
        toast("You are disconnected. Rejoin the room to continue.");
    }
  } catch (e) {
    toast(e.message);
  }
}
async function exportSave() {
  if (!state || !game.localPlay) return;
  return exportTableSnapshot(localSaveData());
}
async function exportTableSnapshot(data) {
  return exportSaveText(`gachapan-${data.gameId}-save.json`, JSON.stringify(data, null, 2));
}
async function exportUnreadableSave() {
  readSave();
  if (unreadableSave === null) { toast('There is no unreadable save to back up.'); return; }
  return exportSaveText('gachapan-save-backup.json', unreadableSave, 'Backup exported. Keep this original file before replacing the saved table.');
}
async function exportSaveText(filename, text, notice = 'Save exported. It includes all hands; keep it private.') {
  if (isNative()) {
    try {
      await shareSave(filename, text);
    } catch (error) {
      if (error.name !== 'AbortError' && error.message !== 'Share canceled') toast(`Could not share save: ${error.message}`);
    }
    return;
  }
  const blob = new Blob(
    [text],
    { type: "application/json" },
  );
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(notice);
}
async function shareRoomInvite() {
  if (!room) return;
  try {
    const result = await shareInvite(room.roomCode || lastRoomCode);
    if (result === 'copied') toast("Invite link copied. Share it with your friends.");
  } catch {
    await copyInvite();
  }
}
async function copyInvite() {
  if (!room) return;
  const url = inviteURL(room.roomCode || lastRoomCode);
  try {
    await copyText(url.href);
    toast("Invite link copied.");
  } catch {
    openModal(
      `<h2>Share your table</h2><p class="dialog-sub">Share room code <strong>${esc(room.roomCode || lastRoomCode)}</strong> or copy the invite link below.</p><label for="invite-link">Invite link</label><input id="invite-link" readonly value="${esc(url.href)}"><p class="form-note">Automatic copying is unavailable. The link is selected so you can copy it with your keyboard or touch menu.</p>`,
      "Share your table",
    );
    const input = modalContent.querySelector('#invite-link');
    input.focus();
    input.select();
  }
}
function leave() {
  if (!room && state) {
    save();
    if (saveFailed) {
      openModal(
        `<h2>Save your progress before leaving.</h2><p class="dialog-sub">Storage is unavailable. Export a save to keep this table, or keep playing here.</p><div class="unsaved-actions">${button("Export save", "data-unsaved-export", "primary full")}${button("Keep playing", "data-unsaved-stay", "ghost full")}${button("Leave without saving", "data-unsaved-leave", "ghost full")}</div>`,
        "Unsaved progress",
      );
      modalContent.querySelector('[data-unsaved-export]').onclick = exportSave;
      modalContent.querySelector('[data-unsaved-stay]').onclick = closeModal;
      modalContent.querySelector('[data-unsaved-leave]').onclick = () => { closeModal(); goHome(); };
      return;
    }
  }
  if (room) {
    if (mode === 'host' && state) save();
    const unsavedHost = mode === 'host' && state && saveFailed;
    openModal(
      `<h2>Leave this table?</h2><p class="dialog-sub">${mode === "host" ? !state ? "Leaving closes the room for everyone. No game has started yet." : unsavedHost ? "Leaving closes the room for everyone. Your latest progress is not saved; export a save to keep this table." : game.localPlay ? "Leaving closes the room for everyone. Your game is saved here for single-device play." : "Leaving closes the room for everyone and ends this game." : "You can rejoin from this tab while the host keeps the room open."}</p>${unsavedHost ? button('Export current save', 'data-leave-export', 'ghost full') : ''}${button(unsavedHost ? "Leave room without saving" : "Leave room", "data-confirm-leave", "primary full")}`,
      "Leave room",
    );
    modalContent.querySelector('[data-leave-export]')?.addEventListener('click', exportSave);
    modalContent.querySelector("[data-confirm-leave]").onclick = () => {
      closeModal();
      goHome();
    };
  } else goHome();
}
function goHome() {
  cancelPendingConnection();
  save();
  clearBotSession();
  room?.close();
  room = null;
  state = null;
  snapshot = null;
  mode = "home";
  game = null;
  disconnected = "";
  lastRoomCode = "";
  roster = [];
  home();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function bindCommon() {
  main.querySelectorAll('[data-import]').forEach(control =>
    control.addEventListener('click', () => main.querySelector('#save-file').click()));
  main.querySelector('[data-save-backup]')?.addEventListener('click', exportUnreadableSave);
  main.querySelector("#save-file")?.addEventListener("change", async (e) => {
    try {
      const file = e.target.files[0];
      if (!file) return;
      importTable(await readImportedSave(file));
    } catch (error) {
      toast(error.message || "That save could not be opened.");
    } finally {
      e.target.value = '';
    }
  });
  main
    .querySelectorAll("[data-play]")
    .forEach((b) => (b.onclick = () => openSetup(b.dataset.play)));
  main
    .querySelectorAll("[data-rules]")
    .forEach((b) => (b.onclick = () => rules(byId[b.dataset.rules])));
  main
    .querySelectorAll("[data-join]")
    .forEach((b) => (b.onclick = () => openJoin()));
  main.querySelector("[data-resume]")?.addEventListener("click", restore);
  main.querySelector("[data-wizards]")?.addEventListener("click", wizards);
  main.querySelectorAll("[data-filter]").forEach(
    (b) =>
      (b.onclick = () => {
        filter = b.dataset.filter;
        home();
        main.querySelector(`[data-filter="${filter}"]`)?.focus({preventScroll: true});
        document
          .querySelector("#collection")
          .scrollIntoView({ block: "start" });
      }),
  );
}
document.querySelector("[data-home]").onclick = () => {
  if (state || room) leave();
  else {
    home();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
};
document.querySelector("header [data-join]").onclick = () => openJoin();
function protectPrivateScreen() {
  cancelPendingConnection();
  if (!state) return;
  save();
  if (mode === 'local' && localPrivacyKey(game, state, viewer, botSeats) !== null) {
    const changed = !covered || modal.open;
    covered = true;
    closeModal();
    if (changed) renderGame();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) protectPrivateScreen();
});
window.addEventListener('beforeunload', event => {
  if (!isNative() && (room?.isHost || (state && mode !== 'guest' && saveFailed))) {
    event.preventDefault();
    event.returnValue = '';
  }
});
setInterval(() => {
  if (!state || mode === "guest" || !game?.tick) return;
  const next = game.tick(state);
  if (next !== state) {
    state = next;
    revision++;
    save();
    if (mode === "host") broadcast();
    else renderGame();
  }
}, 1000);
home();
const invite = new URLSearchParams(location.search).get("room");
if (invite) openJoin(invite);
setupNative({
  onBack() {
    if (modal.open) closeModal();
    else if (state || room) leave();
    else minimizeApp().catch(error => toast(error.message));
  },
  onBackground() {
    protectPrivateScreen();
  },
  onRoom(code) {
    // A link must never silently replace an active table.
    if (state || room) toast(`Room ${code}: leave your current table, then choose Join a room.`);
    else openJoin(code);
  },
}).catch(error => toast(`App integration unavailable: ${error.message}`));
