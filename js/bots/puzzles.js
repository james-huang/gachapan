import { canFit } from "../../games/split.js";

// An intentionally small, original word list keeps Word Hive entirely offline.
// It is a vocabulary for suggestions, not an English-language validator.
export const hiveWords = Object.freeze(`
APPLE APPLES APRICOT AVOCADO BANANA BEANS BERRY BREAD BROCCOLI BUTTER CABBAGE
CAKE CARROT CHEESE CHERRY CHICKEN CHOCOLATE COFFEE COOKIE CORN CUCUMBER DINNER
EGGPLANT FISH FLOUR FOOD FRUIT GARLIC GRAPE HONEY LEMON LENTIL LETTUCE LIME
MANGO MELON MILK MUSHROOM NOODLE OLIVE ONION ORANGE PANCAKE PASTA PEACH PEANUT
PEAR PEPPER PICKLE PIE PINEAPPLE PIZZA PLUM POTATO PUMPKIN RADISH RICE SALAD
SALT SANDWICH SOUP SPINACH SQUASH STRAWBERRY SUGAR TEA TOAST TOMATO WATER
ANIMAL BADGER BEAR BEAVER BIRD BUTTERFLY CAMEL CAT CHICKEN COW CRAB CROW DEER
DOG DOLPHIN DONKEY DRAGON DUCK EAGLE ELEPHANT FOX FROG GIRAFFE GOAT GOOSE
GORILLA HAMSTER HAWK HORSE JELLYFISH KANGAROO KITTEN KOALA LAMB LEOPARD LION
LIZARD LOBSTER MOUSE OTTER OWL PANDA PARROT PENGUIN PIG PIGEON PUPPY RABBIT
RACCOON RAT RHINO ROBIN SEAL SHARK SHEEP SNAIL SNAKE SPIDER SQUID SWAN TIGER
TURTLE WHALE WOLF WORM ZEBRA
AUTUMN BEACH BLOSSOM BRANCH BREEZE CLOUD COAST DESERT EARTH FIRE FLOWER FOREST
GARDEN GRASS HILL ISLAND LAKE LEAF LIGHT LIGHTNING MOON MOUNTAIN MUD OCEAN
PLANET PLANT POND RAIN RAINBOW RIVER ROCK ROOT SAND SEA SEED SHADOW SKY SNOW
SOIL SPRING STAR STONE STORM STREAM SUMMER SUN SUNSHINE THUNDER TREE VALLEY
WAVE WIND WINTER WOOD
ACT ACTION ACTOR ADVENTURE AFTER AGAIN AIR ALARM ALBUM ANGEL ANSWER APRON ART
ARTIST AUNT BABY BACK BAG BALL BALLOON BANK BASKET BATH BED BELL BELT BENCH
BICYCLE BLANKET BLOCK BOAT BODY BOOK BOTTLE BOX BRACELET BRIDGE BROOM BRUSH
BUCKET BUILDING BUS BUTTON CAMERA CANDLE CAP CARD CARPET CASTLE CHAIR CHILD
CIRCLE CITY CLOCK CLOTH COAT COIN COLOR COMET COMPASS COMPUTER COOK COTTON
COUNTRY COUSIN CROWN CUP CURTAIN DANCE DAUGHTER DAY DESK DIAMOND DIARY DOCTOR
DOOR DREAM DRESS DRUM DUST EAR EGG ENGINE ENVELOPE EVENING EYE FACE FAMILY
FARM FATHER FEATHER FENCE FINGER FLAG FLOOR FLUTE FOOT FORK FRIEND GAME GATE
GIFT GIRL GLASS GLOVE GOLD GRANDMOTHER GREEN GUITAR HAIR HAMMER HAND HAT
HEART HOME HOSPITAL HOUR HOUSE ICE INK JACKET JAR JEWEL JOURNEY JUDGE KEY
KING KITCHEN KITE KNIFE LADDER LAMP LAND LANGUAGE LAUGH LETTER LIBRARY LINE
LIST LOVE MAGIC MAIL MAN MAP MARKET MASK MATCH MEDAL MEMORY METAL MIDDLE
MIRROR MONEY MORNING MOTHER MOTOR MUSIC NAIL NAME NECK NEEDLE NEIGHBOR NIGHT
NOISE NORTH NOTE NUMBER NURSE OFFICE OPERA PAINT PAPER PARK PARTY PATTERN
PENCIL PEOPLE PERSON PHONE PHOTO PIANO PICTURE PILLOW PIN PIPE PLACE PLATE
POCKET POINT POLICE POST POT PRINCE PRINCESS PRIZE PUZZLE QUEEN QUESTION
QUILT RACE RADIO RIBBON RING ROAD ROBOT ROCKET ROOF ROOM ROPE ROUND RULE
RULER SAIL SCHOOL SCIENCE SCISSORS SCREEN SEA SEAT SHAPE SHEET SHELF SHIP
SHIRT SHOE SHOP SHOULDER SHOWER SIDE SIGN SILK SILVER SINGER SISTER SKIRT
SLEEP SMILE SOAP SOCK SONG SOUND SOUTH SPACE SPEAKER SPOON SQUARE STAGE
STAIR STAMP STATION STEAM STEEL STEP STICK STORY STREET STRING STUDENT
SUIT TABLE TAIL TAPE TEACHER TEAM TENT THEATER THING THREAD THROAT THUMB
TICKET TIME TOOL TOOTH TOWER TOWN TOY TRACK TRAIL TRAIN TRAVEL TREASURE
TRIANGLE TRUCK TUNNEL UMBRELLA UNCLE UNIFORM VASE VILLAGE VIOLIN VOICE WALL
WATCH WEIGHT WHEEL WHISTLE WINDOW WING WIRE WISH WOMAN WORD WORLD WRIST
WRITE YARD YEAR YELLOW
BALANCE BEAUTIFUL BRIGHT BRING BUILD CALM CLEAN CLIMB CLOSE COLLECT COMMON
CREATE DIFFERENT DRAW EARLY EMPTY ENERGY ENGLISH ENOUGH ENTER EVERY EXAMPLE
EXPLAIN FAMILY FINISH FIRST FOLLOW FORGET FREE FRESH FUNNY GENTLE GIANT
GREAT GROW HAPPY HARD HELP HIGH HISTORY HUMAN IDEA IMAGINE INSIDE INTEREST
INVITE JUMP KIND LARGE LAST LATE LEARN LEAVE LEFT LITTLE LONG LOUD LUCKY
MAKE MANY MEAN MIGHT MIND MORE MOVE NATURAL NEVER NEXT NICE OPEN OTHER
OUTSIDE PAIR PEACE PERFECT PLAY PLEASE PRETTY PROBLEM PUBLIC QUICK QUIET
READ READY REAL REMEMBER RIGHT SAFE SAME SECRET SEVEN SHARE SHORT SIMPLE
SMALL SMART SOFT SOLVE SOME SPECIAL SPEED START STILL STOP STRANGE STRONG
SWEET TAKE TALL THANK THESE THINK THREE THROW TIRED TOGETHER TRUE TURN
UNDER USEFUL VERY VISIT WALK WARM WASH WHITE WHOLE WIDE WINNER WONDER WORK
YOUNG
`.trim().split(/\s+/).filter((word, index, words) => words.indexOf(word) === index));

const vocabulary = new Set(hiveWords);
const pick = (items, random) => items.length
  ? items[Math.min(items.length - 1, Math.max(0, Math.floor(random() * items.length)))]
  : null;

function matchingLetters(word, piles) {
  const counts = {};
  for (const letter of word) counts[letter] = (counts[letter] || 0) + 1;
  return piles.reduce((total, pile) => {
    if (pile.count && counts[pile.letter] > 0) {
      counts[pile.letter]--;
      return total + 1;
    }
    return total;
  }, 0);
}

function bestWords(piles) {
  let best = 2;
  let words = [];
  for (const word of hiveWords) {
    const score = matchingLetters(word, piles);
    if (score > best) { best = score; words = [word]; }
    else if (score === best && score >= 3) words.push(word);
  }
  return words;
}

function chooseSplit(view, player, actions, random) {
  const available = new Set(actions.map((action) => action.id));
  const shapes = view.pieces.map((piece) => piece.sides[piece.face]);
  const first = view.selected[player];
  const matches = [];
  for (let i = 0; i < shapes.length; i++) {
    for (let j = i + 1; j < shapes.length; j++) {
      if (first !== undefined && first !== i && first !== j) continue;
      const index = first === undefined || first === j ? i : j;
      if (available.has(`piece:${index}`) && shapes[i] && shapes[j] &&
          canFit(shapes[i], shapes[j], view.target)) matches.push(index);
    }
  }
  const index = pick(matches, random);
  if (index !== null) return { id: `piece:${index}` };
  // A human's partial selection can be cleared without claiming a wrong pair.
  return available.has("clear") ? { id: "clear" } : null;
}

function chooseHive(view, player, actions, random) {
  const available = new Set(actions.map((action) => action.id));
  if (view.phase === "opening") {
    // Remove a rare visible letter; unseen stack contents never enter the choice.
    const frequency = Object.fromEntries([...
      "ETAOINSHRDLUCMFPGWYBVKXJQZ"
    ].map((letter, index) => [letter, index]));
    const removals = actions.filter((action) => action.id.startsWith("remove:"));
    removals.sort((a, b) => frequency[view.piles[Number(b.id.split(":")[1])].letter] -
      frequency[view.piles[Number(a.id.split(":")[1])].letter]);
    return removals[0] ? { id: removals[0].id } : null;
  }
  if (view.phase === "judge") {
    const word = String(view.claim?.word ?? "").toUpperCase();
    // Unknown words need human judgment; absence from this list proves nothing.
    return available.has("yes") && vocabulary.has(word) &&
      matchingLetters(word, view.piles) >= 3 ? { id: "yes" } : null;
  }
  if (!available.has("word")) return null;
  const word = pick(bestWords(view.piles), random);
  // Refreshing the table requires group agreement, so leave it to the people.
  return word ? { id: "word", value: word } : null;
}

function chooseJelly(view, player, actions) {
  const available = new Set(actions.map((action) => action.id));
  if (!available.has("take") || !available.has("stop")) return null;
  const bank = view.players[player].bank;
  const run = view.run;
  if (!run.length) return { id: "take" }; // Never strand the table in passing.
  if (new Set([...bank, ...run]).size === 7) return { id: "stop" };
  const collected = [...run, view.current];
  const seen = [...view.players.flatMap((seat) => seat.bank), ...view.discard,
    ...collected];
  const remaining = Array.from({ length: 7 }, (_, color) =>
    Math.max(0, 9 - seen.filter((id) => id === color).length));
  const runColors = new Set(collected);
  const bad = remaining.reduce((count, amount, color) =>
    count + (runColors.has(color) ? amount : 0), 0);
  // The rainbow was inserted in the bottom half. Its exact position stays hidden.
  const rainbowPossible = view.deckCount <= 31 ? 1 : 0;
  const total = remaining.reduce((sum, amount) => sum + amount, rainbowPossible);
  const survival = total ? 1 - bad / total : 1;
  const colorsBefore = new Set(bank);
  const value = (cards) => cards.length +
    0.5 * [...new Set(cards)].filter((color) => !colorsBefore.has(color)).length +
    (new Set([...bank, ...cards]).size === 7 ? 25 : 0);
  return { id: survival * value(collected) > value(run) ? "take" : "stop" };
}

export function choosePuzzle(view, playerIndex, actions, { random = Math.random } = {}) {
  if (view.winner || !actions.length) return null;
  if (view.game === "split") return chooseSplit(view, playerIndex, actions, random);
  if (view.game === "mitsukaruta") return chooseHive(view, playerIndex, actions, random);
  if (view.game === "jelly") return chooseJelly(view, playerIndex, actions);
  return null;
}

export function puzzleBotNote(view) {
  if (view.game === "mitsukaruta") return view.phase === "judge"
    ? "This word is outside the bot’s small offline vocabulary. Please judge it."
    : "The bot found no word in its offline vocabulary. Agree as a group before refreshing the letters.";
  if (view.game === "split") return "The bot has no fitting visible pair. Agree as a group before skipping the puzzle.";
  return "The bot is waiting for an available move.";
}
