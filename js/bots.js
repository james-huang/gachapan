import { chooseBahamut } from './bots/bahamut.js';
import { choosePuzzle } from './bots/puzzles.js';
import { chooseParty, partyBotCue, partyBotNote } from './bots/party.js';

// Seat metadata belongs to the local session, not the rules or online roster.
// Keep one human seat so private bot views never need to be shown on screen.
export function normalizeBotSeats(seats, playerCount) {
  const valid = [...new Set(Array.isArray(seats) ? seats : [])]
    .filter(seat => Number.isInteger(seat) && seat >= 0 && seat < playerCount)
    .sort((a, b) => a - b);
  return valid.length === playerCount ? valid.filter(seat => seat !== 0) : valid;
}

export function chooseBotMove(game, state, seat, options = {}) {
  const actions = game.actions(state, seat);
  if (!actions.length || state.winner) return null;
  const view = game.view(state, seat);
  const choose = game.id === 'bahamut' ? chooseBahamut
    : ['split', 'mitsukaruta', 'jelly'].includes(game.id) ? choosePuzzle : chooseParty;
  const move = choose(view, seat, actions, options);
  if (!move) return null;
  // Revalidate the strategy's output at the boundary; reduce validates again.
  if (!actions.some(action => action.id === move.id))
    throw new Error(`Bot selected an unavailable move in ${game.id}.`);
  return { id: move.id, ...(move.value !== undefined ? { value: move.value } : {}) };
}

export function nextBotDecision(game, state, seats, { cursor = 0, ...options } = {}) {
  const waiting = [];
  const order = [...seats].sort((a, b) =>
    (a - cursor + state.players.length) % state.players.length -
    (b - cursor + state.players.length) % state.players.length);
  for (const seat of order) {
    if (!game.actions(state, seat).length) continue;
    const move = chooseBotMove(game, state, seat, options);
    if (move) return { seat, move, waiting };
    waiting.push(seat);
  }
  return { seat: null, move: null, waiting };
}

export function publicBotCue(game, state, seats) {
  let performer = null;
  if (game.id === 'rhyme' && state.phase === 'vote') performer = state.claim?.player;
  if (game.id === 'pakumogu') performer = state.turn;
  if (game.id === 'taboo' && state.phase === 'talk') {
    const talkingBots = seats.filter(seat => !state.players[seat].out);
    if (talkingBots.length) performer = talkingBots[(state.round - 1) % talkingBots.length];
  }
  if (!seats.includes(performer)) return null;
  const text = partyBotCue(game.view(state, performer), performer);
  return text ? { game: game.id, round: state.round, seat: performer, text } : null;
}

export function botNote(id) {
  if (id === 'bahamut') return 'Bots weigh cards, combat and cancellation using their own hand and the public board.';
  if (id === 'split') return 'Bots solve the visible shapes locally. Their move delay gives you time to race.';
  if (id === 'jelly') return 'Bots balance the run against public color counts and bust risk.';
  if (id === 'mitsukaruta') return 'Bots use a small offline word list. Judge unfamiliar words for them, or help refresh a stuck board.';
  return partyBotNote(id);
}
