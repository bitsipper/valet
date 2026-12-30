// What a piece is called: brand, then color or wash, then type, the way a person would say it. Pure functions.
//
// The saved name never changes here. It is what Gemini, a store or the user gave, and what is shown is worked out from it and from
// the other pieces. `typed` on a piece says whose words they are: true means the user's, which are shown exactly as they are,
// and false means they are not. Pieces from before that field have neither, so their name decides (see `looksRead`).
import { KINDS } from './art.js';
import { colorName, toLch } from './color.js';
import { brandKey, spelling } from './filter.js';

const set = text => new Set(text.split(' '));
const TYPES = set('tee tees knit knitwear mockneck rollneck halfzip quarterzip rugby popover camisole cami trunks culottes mac poncho cape chukka chukkas chelseas derby brogue monks pumps heels flats tshirt tshirts shirt shirts polo polos sweater sweaters crewneck cardigan pullover jumper hoodie hoodies sweatshirt sweatshirts henley turtleneck tank top blouse tunic vest gilet jacket jackets blazer blazers coat coats overcoat topcoat raincoat peacoat trench parka anorak bomber puffer windbreaker overshirt shacket fleece trousers pants chino chinos khakis jeans shorts joggers sweatpants slacks leggings corduroys cargos sneaker sneakers trainers loafer loafers boot boots shoes oxfords derbies brogues sandals slides clogs mules moccasins espadrilles');
const COLORS = set('black white offwhite ivory cream ecru bone beige tan sand stone putty khaki camel brown chocolate espresso tobacco cognac rust copper bronze gold mustard yellow orange terracotta clay peach coral salmon pink rose blush red burgundy maroon wine oxblood crimson berry plum purple lavender lilac violet mauve navy blue indigo cobalt midnight teal turquoise aqua mint green olive sage forest emerald moss gray grey charcoal slate silver graphite anthracite heather oatmeal taupe mushroom natural multicolor greige aubergine eggplant fuchsia magenta sapphire ruby caramel mocha coffee champagne nude flax wheat ochre apricot brick smoke steel gunmetal pearl onyx sky pistachio lime jade pine spruce azure petrol');
const SHADES = set('light lighter dark darker medium mid pale deep bright dusty faded washed wash stonewash stonewashed rinse raw bleached acid');
const PATTERNS = set('striped stripe pinstriped pinstripe checked check plaid tartan gingham herringbone houndstooth floral camo printed patterned graphic');
const FITS = set('slim skinny straight relaxed loose tapered wide boxy oversized cropped fitted tailored bootcut baggy flared regular classic athletic');
const FABRICS = set('cotton linen wool merino cashmere corduroy flannel fleece jersey silk nylon polyester leather suede tweed oxford poplin twill seersucker chambray velvet canvas mesh down terry pique satin modal viscose rayon lyocell alpaca mohair');
const TEXTURES = set('ribbed waffle cable quilted brushed distressed textured pebbled nubby glossy');
const SHOWN = { striped: 'Striped', pinstriped: 'Pinstriped', checked: 'Checked', other: 'Patterned' };
const OWN = set('my the a an our his her old new favorite favourite best lucky'); // words nobody but the owner would use

const split = text => String(text ?? '').replace(/[™®©]/g, '').split(/\s+/).filter(Boolean);
const plain = word => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const title = text => text.replace(/(^|[\s-])\p{Ll}/gu, c => c.toUpperCase());
const is = (word, known) => known.has(plain(word)) || /[-/]/.test(word) && word.split(/[-/]/).some(w => known.has(plain(w))); // "Dark-Wash" and "Black/White" are two words
const has = (words, known) => words.some(w => is(w, known));
const CLOTHS = set('crew oxford flannel denim corduroy leather chambray'); // these are the type when they come last, as in "Pale Pink Oxford"
export const typeAt = words => { const at = words.findLastIndex(w => is(w, TYPES)); return at < 0 && words.length > 1 && CLOTHS.has(plain(words.at(-1))) ? words.length - 1 : at; }; // where the type stands in a name, or -1

// Where a brand stands inside a name, as [from, to], however either was spelled. "Levis" and "Levi" are both Levi's.
function brandIn(words, brand) {
  const bare = t => brandKey(t).replace(/s$/, ''), key = bare(brand); if (!key || !plain(brand)) return null;
  const last = TYPES.has(plain(brand)) ? 1 : words.length; // a brand called Polo is only the brand at the start of "Polo Navy Shirt"
  for (let a = 0; a < last; a++) for (let b = a + 1; b <= words.length; b++) if (bare(words.slice(a, b).join(' ')) === key) return [a, b];
  return null;
}
// "Ralph Lauren Mesh Polo" by Polo Ralph Lauren: a name can begin with part of its brand.
function partOf(words, brand) { const key = brandKey(brand); for (let b = words.length - 1; b > 1; b--) if (key.endsWith(brandKey(words.slice(0, b).join(' '))) || key.startsWith(brandKey(words.slice(0, b).join(' ')))) return [0, b]; return null; }
export const saysBrand = (name, brand) => !!brandIn(split(name), brand);

// Before `typed` was kept, nothing said who wrote a name. One made of a color and a type, in title case, is what Gemini was asked for.
// Anything else is left alone, because it may be the user's.
function looksRead(name) {
  const words = split(name);
  return words.length > 1 && words.length < 7 && typeAt(words) === words.length - 1 && (has(words, COLORS) || has(words, SHADES) || is(words[0], CLOTHS)) && words.every(w => /^[\p{Lu}\p{N}]/u.test(w) && !/['’]/.test(w) && !OWN.has(plain(w)));
}
export const isTyped = i => !!i.sample || i.typed === true || i.typed !== false && (!!i.mine?.includes('name') || !looksRead(i.name));

// Brand, color, type. What the saved name leaves out is added from the piece's own details.
function base(i, brand) {
  let words = split(i.name); const at = brandIn(words, i.brand) || i.brand.trim() && partOf(words, i.brand); if (at) words.splice(at[0], at[1] - at[0]);
  if (/^(wo)?mens?$|^unisex$/.test(plain(words[0] || ''))) words = words.slice(1);
  if (!has(words, COLORS) && !(i.kind === 'jeans' && has(words, SHADES)) && !(i.kind !== 'jeans' && plain(words[0] || '') === 'denim')) words = [...split(title(colorName(i.color))), ...words];
  if (typeAt(words) < 0) words.push(title(KINDS[i.category]?.[i.kind] || 'Piece'));
  return { i, brand, words };
}
const say = ({ brand, words }) => [brand, ...words].filter(Boolean).join(' ');
// A word that tells two pieces apart goes after the color, or in front when the color comes later in the name.
function add(piece, word) {
  const { words } = piece; let at = 0; while (at < words.length - 1 && [COLORS, SHADES, PATTERNS].some(s => s.has(plain(words[at])))) at++;
  piece.words = ['Lighter', 'Darker'].includes(word) ? [word, ...words] : [...words.slice(0, at), word, ...words.slice(at)];
}

// Ways to tell pieces with one name apart, in the order a person would reach for them. Each gives one word per piece, or nothing.
const said = (text, known) => { const words = split(text); return words.filter((w, n) => known.has(plain(w)) && !/^(not?|never|without)$/i.test(words[n - 1] || '')).map(plain); };
const from = (key, known, skip = () => false) => group => {
  if (group.some(p => skip(p.i) || has(p.words, known))) return group.map(() => null);
  const all = group.map(p => said(p.i.profile?.[key], known)); return all.map(l => l.find(w => !all.every(o => o.includes(w))) || null).map(w => w && title(w));
};
function lightness(group) { // the lighter and the darker ones, when the difference is plain to see
  if (group.some(p => has(p.words, SHADES))) return group.map(() => null);
  const l = group.map(p => toLch(p.i.color).l), up = [...l].sort((a, b) => a - b); let gap = 0, cut = 0;
  for (let n = 1; n < up.length; n++) if (up[n] - up[n - 1] > gap) { gap = up[n] - up[n - 1]; cut = up[n]; }
  return l.map(v => gap < 0.1 ? null : v >= cut ? 'Lighter' : 'Darker');
}
const WAYS = [
  group => group.map(p => has(p.words, PATTERNS) ? null : SHOWN[p.i.pattern] || null),
  lightness, from('fit', FITS), from('fabric', FABRICS, i => i.kind === 'jeans'), from('texture', TEXTURES),
  group => group.map(p => has(p.words, set('lightweight heavyweight')) ? null : /\bheavy/i.test(p.i.profile?.weight) ? 'Heavyweight' : /\blight/i.test(p.i.profile?.weight) ? 'Lightweight' : null),
];
function tellApart(group, n = 0) {
  if (group.length < 2 || n === WAYS.length || group.every(p => p.typed)) return;
  const words = WAYS[n](group), parts = new Map(); group.forEach((p, k) => parts.set(words[k], [...(parts.get(words[k]) || []), p]));
  if (parts.size > 1) for (const [word, part] of parts) if (word) for (const p of part) if (!p.typed) add(p, word);
  for (const part of parts.values()) tellApart(part, n + 1);
}

// Every piece's name, as id -> name. No two are the same, unless the user typed the same words twice.
export function nameAll(items, isNew = () => false) {
  const out = new Map(items.map(i => [i.id, ''])), spellings = new Map(), groups = new Map(), taken = new Set(), auto = [];
  for (const i of items) if (i.brand.trim()) { const k = brandKey(i.brand); spellings.set(k, [...(spellings.get(k) || []), i.brand.trim()]); }
  for (const i of items) {
    if (isNew(i)) { out.set(i.id, i.name); continue; }
    const typed = isTyped(i) && !!i.name.trim(), p = typed ? { i, typed, words: split(i.name) } : base(i, i.brand.trim() && spelling(spellings.get(brandKey(i.brand)))), key = brandKey(typed ? i.name : say(p));
    if (typed) { out.set(i.id, i.name); taken.add(key); } else auto.push(p);
    groups.set(key, [...(groups.get(key) || []), p]);
  }
  for (const group of groups.values()) tellApart(group);
  // Nothing sets the rest apart, so the later ones are numbered.
  for (const p of auto.sort((a, b) => a.i.added.localeCompare(b.i.added) || (a.i.id < b.i.id ? -1 : 1))) {
    const name = say(p); let full = name; for (let n = 2; taken.has(brandKey(full)); n++) full = `${name} ${n}`;
    taken.add(brandKey(full)); out.set(p.i.id, full);
  }
  return out;
}

// The saved name after the user corrected the color or the type but not the name, so that it doesn't contradict them. `color` is the color it had.
export function corrected(i, { color, kind }) {
  let words = split(i.name);
  const now = split(title(colorName(i.color))), hue = w => is(w, COLORS) || SHADES.has(plain(w)), first = words.findIndex(hue), last = words.findLastIndex(hue);
  // A name with two colors, as in "Blue and White", is left alone, and so is one whose color still has the same word.
  const two = has(words, PATTERNS) && words.filter(w => is(w, COLORS)).length > 1;
  if (color && !two && colorName(color) !== colorName(i.color) && !words.some(w => w.includes('/')) && (first < 0 || words.slice(first, last + 1).every(hue))) words = first < 0 ? [...now, ...words] : [...words.slice(0, first), ...now, ...words.slice(last + 1)];
  if (kind) words = [...words.filter(w => !is(w, TYPES)), title(KINDS[i.category]?.[i.kind] || 'Piece')];
  return words.join(' ');
}

// Shorter and shorter versions of a name that doesn't fit, longest first. The middle goes, so the brand and what tells the piece apart stay as long as they can. The type is the last thing left.
export function shorter(name) {
  const words = split(name), at = typeAt(words), k = at < 0 ? 0 : at, out = [];
  for (let n = words.length - 1; n > k; n--) out.push(`${words.slice(0, n).join(' ')}…`);
  for (let n = 2; n <= k; n++) out.push(`${words[0]}… ${words.slice(n, k + 1).join(' ')}`);
  for (let n = 1; n <= k; n++) out.push(words.slice(n, k + 1).join(' '));
  return out;
}
