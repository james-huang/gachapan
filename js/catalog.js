import bahamut from "../games/bahamut.js";
import split from "../games/split.js";
import mitsukaruta from "../games/mitsukaruta.js";
import jelly from "../games/jelly.js";
import { rhyme, pakumogu, henken, taboo, poiyone } from "../games/party.js";
export const games = [
  bahamut,
  split,
  mitsukaruta,
  pakumogu,
  rhyme,
  henken,
  jelly,
  taboo,
  poiyone,
];
export const byId = Object.fromEntries(games.map((g) => [g.id, g]));
