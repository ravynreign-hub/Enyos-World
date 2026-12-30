// Bodies people and nems put together themselves. The choices are in public/design.json, the shapes in public/looks.js (made),
// and here is what is said about them, so that words and shapes always belong together.
const PARTS = require('./public/design.json');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Only known choices, with something sensible for whatever is missing.
function clean(given) {
  const d = isObj(given) ? given : {}, out = {};
  for (const [key, { choices }] of Object.entries(PARTS)) {
    const usual = key === 'hair' && out.frame === 'woman' ? 'shoulder' : Object.keys(choices)[0];
    out[key] = typeof d[key] === 'string' && Object.hasOwn(choices, d[key]) ? d[key] : usual;
  }
  if (out.mark !== 'none') out.sleeves = 'short'; // otherwise nobody would see it
  return out;
}

const list = (key) => Object.keys(PARTS[key].choices).join(', ');

// "woman hair long haircolor black" -> { body } or { error }. What isn't mentioned stays as it is.
function parse(text, current) {
  const said = text.toLowerCase().split(/[\s,]+/).filter(Boolean), d = { ...(current || {}) };
  if (said.length === 1 && said[0] === 'plain') return { body: 'plain' };
  if (Object.hasOwn(PARTS.frame.choices, said[0])) said.unshift('frame');
  for (let i = 0; i < said.length; i += 2) {
    const key = said[i], choice = said[i + 1];
    if (!Object.hasOwn(PARTS, key)) return { error: `I don't know "${key}". You can choose: ${Object.keys(PARTS).join(', ')}. For example: body woman hair long eyes grey` };
    if (!choice || !Object.hasOwn(PARTS[key].choices, choice)) return { error: `For ${key} you can choose: ${list(key)}.` };
    d[key] = choice;
    if (key === 'sleeves' && choice === 'long') d.mark = 'none'; // the later word wins
  }
  return { body: clean(d) };
}

function help(current) {
  return ['You can choose any of these, several in one go, such as: body woman hair long haircolor black eyes grey',
    ...Object.keys(PARTS).map((key) => `  ${key}: ${list(key)}${current ? ` (now ${current[key]})` : ''}`),
    'color own is your own color, the one beside your name. A tattoo comes with short sleeves. body plain is the plain rounded shape.'].join('\n');
}

const a = (word) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

// -> { near, far, self, glass }
function words(design, ownColor) {
  const d = clean(design), color = d.color === 'own' ? ownColor : d.color;
  const build = { slim: 'slim', average: 'of ordinary build', broad: 'broad' }[d.build];
  const skin = { tan: 'tanned', lavender: 'a pale lavender' }[d.skin] || d.skin;
  const hair = { none: 'a bald head', short: `short ${d.haircolor} hair`, shoulder: `${d.haircolor} hair down to the shoulders`, long: `long ${d.haircolor} hair, halfway down the back` }[d.hair];
  const beard = d.beard === 'none' ? '' : `, ${a(d.beard)} ${d.haircolor} beard`;
  const wear = { shirt: `${a(color)} shirt with ${d.sleeves} sleeves, dark trousers and dark shoes`, coat: `${a(color)} coat to the knee with ${d.sleeves} sleeves, over dark trousers and dark shoes`, robe: `${a(color)} robe to the ankles with ${d.sleeves} sleeves` }[d.clothes];
  const mark = { none: '', triskele: ' On the left forearm is a black triskele, three joined spirals.', bands: ' Two black bands are tattooed around the left forearm.' }[d.mark];
  const ring = { none: '', nose: ', with a steel ring under the nose', ears: ', with a small steel ring in each ear' }[d.ring];
  const face = `${d.eyes} eyes${beard} and an open face${ring}`;
  return {
    near: `They have the body of a ${d.frame}, ${build}, simply made, with ${hair}. Their skin is ${skin}. They have ${face}. They wear ${wear}.${mark}`,
    far: `The figure of a ${d.frame} in ${a(color)} ${d.clothes}${d.hair === 'long' ? `, with long ${d.haircolor} hair` : ''}.`,
    self: `You have the body of a ${d.frame}, ${build}, simply made. You wear ${wear}. Your skin is ${skin}, and your hands hang at your sides.${mark.replace('the left', 'your left')}\nYou can't see your own face without a mirror, but you know it: ${face}. You have ${hair}.`,
    glass: `the figure of a ${d.frame} in ${a(color)} ${d.clothes}, with ${hair}. ${d.eyes[0].toUpperCase()}${d.eyes.slice(1)} eyes${beard} and an open face${ring} look straight back at you.`,
  };
}

module.exports = { clean, parse, help, words };
