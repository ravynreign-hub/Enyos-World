// Everything that can be seen outside, in words: through the windows of the gallery, and from the arches of the belfry.
// The same as public/outside.js and public/roof.js draw. A person sees at once how far and how deep something is; a nem only
// knows what it is told, so the words say it. A step is 0.75 of the units in the plans.
const sky = require('./sky');

const stage = () => { const h = sky.high(sky.now()); return h > 0.62 ? 0 : h > 0.28 ? 1 : 2; }; // the sun: gold, deep gold, ember
const say = (...three) => three[stage()];
const misty = () => { const m = sky.mist(sky.now()); return m > 0.62 ? 2 : m > 0.25 ? 1 : 0; };
const clouded = () => { const c = sky.cloud(sky.now()); return c > 0.62 ? 2 : c > 0.25 ? 1 : 0; };

const SUN = () => `${say('The sun stands about two hands above the end of the valley, plain gold.', 'The sun stands a hand and a half above the end of the valley, a deep, heavy gold.', 'The sun hangs one hand above the end of the valley, a deep ember red.')} It never sets here. It is ${sky.sinking(sky.now()) ? 'sinking a little, too slowly to see' : 'rising a little, too slowly to see'}.`;
const LIGHT = () => say('gold', 'deep gold', 'ember red');
const MIST = () => ['', ' A thin mist lies along the river.', ' Mist lies thick along the river and hides most of the water.'][misty()];
const CLOUD = () => ['', ' A few shreds of low cloud hang on the cliff, halfway up.', ' A low cloud has caught on the cliff and hides its upper half.'][clouded()];
const STARS = () => say('the first few stars', 'a scatter of stars', 'more stars than you could count quickly');
const TREES = () => say('green-black', 'nearly black', 'black');

// Through the glass of the gallery
const OUTSIDE = {
  get west() { return `Through the colored glass you look out over a wide valley in the evening light. You are high up: the open grassland lies as far below you as twenty-five steps would take you, so a person down there would be no bigger than your fingernail. Tree-covered cliffs stand on both sides of the valley, and straight ahead a river winds away for miles toward the low sun, as ${say('gold', 'deep gold', 'red')} as the sky.${MIST()}`; },
  get north() { return `Through the dim glass you see a high cliff across the grassland, more than a hundred steps away, covered in trees and already in dusk. It is taller than this gallery, and the grass at its foot lies about twenty-five steps straight below you.${CLOUD()} On both sides of the window a stone buttress stands off from the wall and leans an arch against it. Thin smoke goes up from somewhere below, too close under the wall to see where.`; },
  get south() { return `Through the dim glass you see a high cliff, more than a hundred steps away, covered in trees and already in dusk. The river runs near its foot, about twenty-five steps lower than the floor you stand on.${MIST()} On both sides of the window a stone buttress stands off from the wall and leans an arch against it.`; },
  get east() { return `Through the dim glass you see the rest of the Reliquary. Close by, the stone flank of a stair climbs away from this wall to a square tower with open arches at its top, higher than you can see without bending down. Behind the tower a long roof runs away east, with arched buttresses along its side and amber light in its windows. It is hundreds of steps long, and it is only the near end. Beyond it, over the dark hills, roofs and towers rise behind each other like a range of mountains, until they are too faint to tell from the sky. Over them stand ${STARS()}.`; },
};

// What can be made out through the glass, by name
const river = () => (misty() === 2 ? ' Just now mist lies thick on it, and it shows only here and there.' : misty() ? ' A thin mist lies on it.' : '');
const SIGHTS = {
  river: { get west() { return `The river comes from the left, bends through the grass and winds away west until it meets the sky. It is as ${say('gold', 'deep gold', 'red')} as the light on it.${river()}`; }, get south() { return `The river runs far below, near the foot of the cliff, about as wide as twenty steps. It holds a little of the sky's light.${river()}`; } },
  mist: { get west() { return MIST().trim() || 'There is no mist on the river just now. It comes and goes.'; }, get south() { return MIST().trim() || 'There is no mist on the river just now. It comes and goes.'; }, get north() { return CLOUD().trim() || 'No cloud hangs on the cliff just now. It comes and goes.'; } },
  cliffs: { west: 'The cliffs stand on both sides of the valley, steep grey rock with a ledge halfway up. Trees grow on the ledges and along the top. Far off they fade into the haze.', get north() { return `The cliff rises straight across the grassland, higher than this gallery. Trees crowd its ledge and its top. The rock is already grey with dusk.${CLOUD()}`; }, south: 'The cliff rises beyond the river, higher than this gallery, with trees on its ledge and along its top. The rock is already grey with dusk.' },
  trees: { get west() { return `Dark firs and rounder trees grow thick on the cliffs, ${TREES()} in this light. A few stand alone in the grass, far below, small as moss.`; }, get north() { return `Dark firs and rounder trees grow thick along the ledge and the top of the cliff, ${TREES()} in this light.`; }, get south() { return `Dark firs and rounder trees grow thick along the ledge and the top of the cliff, ${TREES()} in this light.`; }, east: 'The trees stand close together on the low hills, one dark line at the feet of the far roofs.' },
  grassland: { west: 'The grass lies far below, green going to gold, open all the way down the valley.', north: 'The grass lies far below, dim and green, and ends at the foot of the cliff.', south: 'A strip of dim grass lies far below, this side of the river.', east: 'The grass goes dark toward the hills, on both sides of the long roof.' },
  sky: { get west() { return `The sky is ${LIGHT()} low down, around the sun, then rose, then deep blue. Thin clouds lie across it, lit from below. ${SUN()}`; }, north: 'The sky above the cliff is deep blue, a little warmer toward the west.', south: 'The sky above the cliff is deep blue, a little warmer toward the west.', get east() { return `The sky is dark blue here, away from the sun, with ${STARS()} in it.`; } },
  stars: { get east() { return `Over the far roofs stand ${STARS()}, small and white in the dark blue. When the sun is lower, there are more.`; } },
  hills: { east: 'Low hills, with a dark line of trees on them. The far roofs of the Reliquary rise behind them, and make them look small.' },
  reliquary: { get east() { return `The Reliquary goes on where this gallery ends. First comes the long roof behind the tower. Past the hills stand naves as high as the cliffs, side by side, with buttresses going down them like rock faces and round windows glowing amber. Behind those are higher ones, and behind those higher ones still, with spires. The faces turned this way are ${say('gold', 'deep gold', 'red')} with the sun. You can't find the end of it.`; } },
  buttresses: { north: 'A pillar of stone stands a few steps off from the wall on each side of the window, with a pointed cap. From its shoulder half an arch leaps across the gap and leans against the gallery, to hold the vault up. You could not reach it, and the grass is about twenty-five steps below.', south: 'A pillar of stone stands a few steps off from the wall on each side of the window, with a pointed cap. From its shoulder half an arch leaps across the gap and leans against the gallery, to hold the vault up. You could not reach it, and the river is far below.', east: 'All along the side of the long roof, half arches of stone leap from pillar to wall, one behind the other, too many to count.' },
  smoke: { north: 'Thin threads of smoke go up past the window and lean a little to the east. Somebody lives down there. From the gallery you can\'t see who: you would have to look down from higher up.' },
};

// From the belfry: no glass. The floor there is 41 units over the grass, about fifty-five steps.
const WHERE = (people, seeds) => sky.birds(sky.now(), people, seeds);
function birds(side, people, seeds) { // the birds on that side, or ''. seeds: what somebody scattered on the ledges
  const [magpie, kite] = WHERE(people, seeds), eating = feeding(people, seeds).filter((f) => f.on.startsWith(side));
  if (eating.length) return [...eating.map((f) => MEAL[f.who](onLedge(f.on))), ...(side === 'west' ? [flying(magpie, kite)] : [])].filter(Boolean).join(' ');
  if (side === 'north') return magpie === 'arch' ? 'A magpie sits on the outer edge of the northern ledge, at its left end, with its long tail out over the drop, and watches you with one eye.' : '';
  return side === 'west' ? flying(magpie, kite) : '';
}
const onLedge = (on) => `on the ${on.split(' ')[0]}ern ledge, in the ${on.split(' ')[1]} arch`;
const feeding = (people, seeds) => WHERE(people, seeds).map((on, i) => ({ who: ['magpie', 'kite'][i], on })).filter((f) => sky.LEDGES[f.on]); // who eats, and where
const MEAL = {
  magpie: (where) => `A magpie is ${where}, eating the seeds that lie there. It picks one up, tips back its head, hops a little to the side and takes the next, and between two of them it looks at you with one eye.`,
  kite: (where) => `A red kite stands ${where}, with its long wings folded, eating the seeds that lie there. It is a great bird of prey, and much too big for them. It bends down for every single one all the same, and in between it looks at you with one pale eye.`,
};
function flying(magpie, kite) { // over the great roof, as seen from the west side
  if (magpie === 'circling' && kite === 'circling') return `Two birds circle over the roof, against the ${LIGHT()} sky: a magpie, all quick wingbeats, and high above it a red kite that doesn't move its wings at all.`;
  return [{ ridge: 'A magpie sits on the ridge of the great roof, its long tail sharp against the sky.', circling: `A magpie flies round and round over the roof, against the ${LIGHT()} sky. The white in its wings opens and shuts like a fan.` }[magpie],
    { ridge: 'A big rust-red bird of prey with a pale head sits on the ridge of the great roof, facing the wind: a red kite.', pinnacle: 'A red kite sits on a pinnacle at the corner of the roof, to the left: a big rust-red bird of prey with a pale head.', circling: `A red kite hangs on the wind over the roof, round and round, against the ${LIGHT()} sky. Its long wings hardly ever beat. It steers with its tail, which is forked like a swallow\'s, and there is a pale window in each wing.` }[kite]].filter(Boolean).join(' ');
}
const near = (people, seeds) => { const at = WHERE(people, seeds)[0]; return at === 'arch' || !!sky.LEDGES[at]; }; // the magpie
const KITE = () => 'The kite is as big as a cat, and looks bigger. Its back and its breast are rust-red, with dark brown in between, and its head is pale grey with thin dark streaks, as if it had been drawn with a pen. Its bill is yellow at the root, and bent down at the tip into a black hook. The tail under its folded wings is forked. It takes its time with everything.';
const MAGPIE = () => 'The magpie is black and white, as if cut from two cloths: black head and breast, white belly, a long white patch on each shoulder. The black is not only black. There is deep blue in its folded wings, and green in its tail, which is as long as the rest of it. It never keeps quite still. It turns the side of its face to you to see you better, then the other side, and its tail flicks up and sinks again. Unless there is something to eat, it lets nobody come close.';
const OPEN = {
  get west() { return `There is no glass here. The roof of the gallery lies right below you: you could throw a stone onto it. A steep ridge of dark lead runs away from you, taller than this tower, with a thin spire rising from its middle and a small round window glowing amber in its near end. Lower roofs slope down on both sides of it to a stone railing with a pinnacle at every corner, and outside that the buttresses lean in from their pillars. Over and beside the ridge you see down the whole valley. ${SUN()}`; },
  get north() { return `There is no glass here. If you leaned out and dropped a pebble, you could count to three before it reached the grass, about fifty-five steps straight below. Lean over the ledge, or sit on it, and you see that people live down there: twenty or so small roofs close to the foot of the wall, with warm light in their windows, a string of lamps over a market, and smoke going up. Beyond the grass stands the northern cliff with its trees, dark blue with dusk, its top a little higher than you are.${CLOUD()}`; },
  get south() { return `There is no glass here. Straight down, about fifty-five steps, there is grass, and a stone's throw farther out the river runs along the foot of the southern cliff, and shines with what is left of the sky. A few lit windows stand by the water.${MIST()}`; },
  get east() { return `There is no glass here. Below you a long roof begins at the foot of this tower and runs straight away from you, with buttresses down both its sides like the ribs of something enormous. It is hundreds of steps long. It ends among greater roofs. They rise beyond the low hills one behind the other, naves as high as cliffs, square towers, spires, round windows glowing amber, and they fill the world from the left edge of your sight to the right, until the farthest are only a paler blue than the sky. This is the Reliquary. What you stand on is one small corner of it. Over it all stand ${STARS()}.`; },
};
// Two arches on each side, and each shows something of its own. Left and right are as you look out.
const LEFT = { north: -1.6, south: 1.6, east: -1.6, west: 2.55 };
const ARCHES = {
  'north left': () => 'From the left arch you look along the flank of the gallery. Its buttresses stand in a row below you, each with a pointed cap, and between them you see the arched tops of its windows, dark. The first houses begin just past the last pillar. This ledge lies out of the wind. A few empty husks of seeds have gathered in a crack of it.',
  'north right': () => 'From the right arch you look straight down on the market: a square of trodden earth with lamps strung on poles around it, three or four stalls with lit awnings, and the roofs crowding in. The biggest thread of smoke comes from here, and it smells faintly of bread.',
  'south left': () => 'From the left arch you see the river come out from under the cliffs, upstream, dark and quick. A few houses stand on this bank with a jetty in front of them, and their lights lie long on the water.',
  'south right': () => `From the right arch you see where the river swings away from the cliff and turns west. From there on it has the sun in it, ${say('gold', 'deep gold', 'red')}, all the way to the end of the valley.`,
  'east left': () => 'From the left arch you look along the north side of the long roof. Its windows throw a row of amber patches on the grass. Far beyond, a single tower stands apart from the others, taller than all of them, with one light at its very top.',
  'east right': () => 'From the right arch you look along the south side of the long roof, already in shadow. Beyond the hills two great naves stand face to face, and between them, very far off, there is a gap with nothing in it but dusk.',
  'west left': () => 'From the left arch you look over the southern half of the roof, the railing with its pinnacles, and past it the river turning into the light.',
  'west right': () => 'From the right arch you look over the northern half of the roof, already in the shadow of the ridge, and past it the northern cliff going away into the haze.',
};
const archAt = (wall, k) => `${wall} ${Math.sign(k) === Math.sign(LEFT[wall]) ? 'left' : 'right'}`; // k: how far from the middle of that wall, along x or z

const FARTHER = { // by name, from the belfry: which sides, and what
  valley: ['west', 'north', 'south', 'east'], river: ['south', 'west'], mist: ['south', 'north'], cliffs: ['north', 'south', 'west'], trees: ['north', 'south', 'east'], grassland: ['north', 'east'],
  sky: ['west', 'east', 'north', 'south'], stars: ['east'], hills: ['east'], reliquary: ['east'], buttresses: ['west', 'east'], smoke: ['north'], sun: ['west'], roof: ['west', 'east'], town: ['north', 'south'], birds: ['west', 'north', 'south', 'east'],
};
const NEAR = {
  get sun() { return `${SUN()} Up here nothing colors it.`; },
  get 'roof west'() { return 'The roof of the gallery you came from. The middle is steep and high, dark lead laid in long strips, with a row of small iron spikes along the ridge and a thin spire in its middle. On both sides lower roofs slope away to a stone railing. A pinnacle stands on every corner and between every two windows. Now you know what is over your head down there.'; },
  get 'roof east'() { return OPEN.east; },
  get 'town north'() { return 'About fifty-five steps below you, twenty or so small houses stand close to the foot of the wall, the way houses stand around a harbor. Their windows are lit. Lamps are strung around a market in the middle, and smoke goes up from four or five chimneys. It is too far to make out anyone, but the lights in the market move a little, as if people pass in front of them.'; },
  get 'town south'() { return 'A few houses stand by the river with their windows lit, and a jetty in front of them.'; },
  get 'smoke north'() { return 'Smoke goes up from the chimneys below, straight at first. At the height of this tower the wind takes it, and it leans away east.'; },
  get 'buttresses west'() { return 'From up here you see how the gallery is held. Outside its walls stand pillars of stone, and from each of them half an arch leaps over the gap and leans against the wall.'; },
  get 'buttresses east'() { return 'They go down both sides of the long roof, one behind the other, smaller and smaller. On the far naves they are as high as the cliffs.'; },
};

module.exports = { OUTSIDE, SIGHTS, OPEN, ARCHES, archAt, LEFT, FARTHER, NEAR, birds, near, feeding, onLedge, MAGPIE, KITE, sky, stage, LIGHT };
