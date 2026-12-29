// Drawn garments. Used for the sample closet and for pieces added without a photo.
import { mix, toLch } from './color.js';

const TEE = 'M150 52C166 80 234 80 250 52L294 66C318 76 334 100 346 132L378 206C380 212 378 216 373 218L324 238C319 240 316 238 314 233L299 198C297 262 298 340 303 424C303 431 300 434 293 435C240 442 160 442 107 435C100 434 97 431 97 424C102 340 103 262 101 198L86 233C84 238 81 240 76 238L27 218C22 216 20 212 22 206L54 132C66 100 82 76 106 66Z';
const LONG = 'M150 52C166 78 234 78 250 52L292 65C320 76 334 104 342 142L380 384C381 392 378 396 371 397L336 403C329 404 325 401 324 394L298 236C297 300 298 360 303 430C303 437 300 440 293 441C240 448 160 448 107 441C100 440 97 437 97 430C102 360 103 300 102 236L76 394C75 401 71 404 64 403L29 397C22 396 19 392 20 384L58 142C66 104 80 76 108 65Z';
const COAT = 'M150 46C166 66 234 66 250 46L294 60C324 72 336 100 344 140L382 400C383 408 380 412 373 413L336 419C329 420 325 417 324 410L300 244C301 340 306 460 314 574C314 582 311 585 304 586C240 593 160 593 96 586C89 585 86 582 86 574C94 460 99 340 100 244L76 410C75 417 71 420 64 419L27 413C20 412 17 408 18 400L56 140C64 100 76 72 106 60Z';
const LEGS = 'M84 26C130 20 190 20 236 26C243 27 246 30 247 37L268 250C274 350 276 440 272 548C272 555 269 558 262 559C236 562 212 562 190 559C184 558 181 555 180 548L162 176C161 171 159 171 158 176L140 548C139 555 136 558 130 559C108 562 84 562 58 559C51 558 48 555 48 548C44 440 46 350 52 250L73 37C74 30 77 27 84 26Z';
const SHORTS = 'M84 26C130 20 190 20 236 26C243 27 246 30 247 37L276 268C277 276 274 280 267 281C240 286 212 287 186 284C179 283 176 280 175 273L162 172C161 167 159 167 158 172L145 273C144 280 141 283 134 284C108 287 80 286 53 281C46 280 43 276 44 268L73 37C74 30 77 27 84 26Z';
const FOOT_L = 'M96 22C132 18 158 44 166 92C172 128 168 156 164 190C162 226 168 262 158 300C150 330 124 340 100 338C74 336 56 322 52 292C48 256 58 226 52 188C46 150 34 122 40 84C46 48 66 26 96 22Z';

let uid = 0;
const line = (d, color, w = 2, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const fill = (d, color, extra = '') => `<path d="${d}" fill="${color}" ${extra}/>`;

function garment({ w, h, outline, color, folds = [], under = '', over = '', pattern = '', weave = 0.5, rib = false }) {
  const id = 'g' + (++uid);
  const { l } = toLch(color);
  const shadow = l < 0.35 ? '#000' : mix(color, '#0a0a18', 0.72);
  const light = l < 0.35 ? mix(color, '#fff', 0.5) : '#fff';
  const foldSvg = folds.map(([d, kind, width = 14]) =>
    `<path d="${d}" fill="none" stroke="${kind === 'l' ? light : shadow}" stroke-width="${width}" stroke-linecap="round" opacity="${kind === 'l' ? (l > 0.85 ? 0.5 : 0.1) : (l > 0.85 ? 0.13 : l < 0.35 ? 0.42 : 0.2)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 1.6}" height="${h * 1.6}">
<defs><clipPath id="${id}c"><path d="${outline}"/></clipPath>
<linearGradient id="${id}v" x1="0" x2="1"><stop offset="0" stop-color="${shadow}" stop-opacity=".3"/><stop offset=".2" stop-color="${shadow}" stop-opacity="0"/><stop offset=".42" stop-color="${light}" stop-opacity=".12"/><stop offset=".78" stop-color="${shadow}" stop-opacity="0"/><stop offset="1" stop-color="${shadow}" stop-opacity=".34"/></linearGradient>
<linearGradient id="${id}b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${light}" stop-opacity=".12"/><stop offset=".5" stop-color="${light}" stop-opacity="0"/><stop offset="1" stop-color="${shadow}" stop-opacity=".18"/></linearGradient>
<filter id="${id}s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${rib ? '.9 .12' : '.85 .6'}" numOctaves="2" seed="${uid}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1"/></filter>
<filter id="${id}e" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="3.5"/></filter>${pattern.defs?.(id) || ''}</defs>
${under}<g clip-path="url(#${id}c)"><path d="${outline}" fill="${color}"/>${pattern.use?.(id, w, h) || ''}
<rect width="${w}" height="${h}" fill="url(#${id}v)"/><rect width="${w}" height="${h}" fill="url(#${id}b)"/>
<g filter="url(#${id}s)">${foldSvg}</g>
<rect width="${w}" height="${h}" filter="url(#${id}n)" opacity="${weave * (l > 0.85 ? 0.12 : 0.34)}"/>
<path d="${outline}" fill="none" stroke="${shadow}" stroke-width="9" opacity="${l > 0.85 ? 0.2 : 0.42}" filter="url(#${id}e)"/></g>${over}</svg>`;
}

const bodyFolds = [
  ['M112 210C150 236 150 300 124 372', 'd'], ['M288 214C254 250 262 320 284 384', 'd'], ['M150 250C166 310 160 370 172 430', 'l', 18],
  ['M244 236C230 300 240 360 228 428', 'd', 12], ['M104 180C130 196 150 196 176 186', 'd', 10], ['M296 180C270 196 250 196 226 186', 'd', 10], ['M206 130C200 220 210 300 202 380', 'l', 20]];
const sleeveFolds = [['M52 200C64 220 70 260 58 330', 'd', 12], ['M348 200C336 220 330 260 342 330', 'd', 12], ['M44 260L82 250', 'd', 8], ['M356 260L318 250', 'd', 8], ['M40 310L74 304', 'd', 7], ['M360 310L326 304', 'd', 7]];
const armholes = c => line('M106 68C92 110 94 160 101 200', c, 1.6) + line('M294 68C308 110 306 160 299 200', c, 1.6);

const stripes = (c, gap = 22, thick = 7) => ({ defs: id => `<pattern id="${id}p" width="10" height="${gap}" patternUnits="userSpaceOnUse"><rect width="10" height="${thick}" fill="${c}"/></pattern>`, use: (id, w, h) => `<rect width="${w}" height="${h}" fill="url(#${id}p)"/>` });
const pin = c => ({ defs: id => `<pattern id="${id}p" width="9" height="10" patternUnits="userSpaceOnUse"><rect width="2" height="10" fill="${c}"/></pattern>`, use: (id, w, h) => `<rect width="${w}" height="${h}" fill="url(#${id}p)" opacity=".75"/>` });
const check = c => ({ defs: id => `<pattern id="${id}p" width="44" height="44" patternUnits="userSpaceOnUse"><rect width="20" height="44" fill="${c}" opacity=".34"/><rect width="44" height="20" fill="${c}" opacity=".34"/><rect x="31" width="2" height="44" fill="#fff" opacity=".3"/><rect y="31" width="44" height="2" fill="#fff" opacity=".3"/></pattern>`, use: (id, w, h) => `<rect width="${w}" height="${h}" fill="url(#${id}p)"/>` });
const ribs = c => ({ defs: id => `<pattern id="${id}p" width="8" height="10" patternUnits="userSpaceOnUse"><rect width="2.4" height="10" fill="${c}" opacity=".32"/></pattern>`, use: (id, w, h) => `<rect width="${w}" height="${h}" fill="url(#${id}p)"/>` });
const patterned = (color, pattern) => {
  const dark = toLch(color).l < 0.5 ? '#e9e7e2' : '#2b3a5c';
  return pattern === 'striped' ? stripes(dark) : pattern === 'pinstriped' ? pin('#86a6cf') : pattern === 'checked' ? check('#1c2233') : '';
};

const neck = (color, inner) => fill('M150 52C172 60 228 60 250 52C234 80 166 80 150 52Z', inner) + fill('M144 50C162 88 238 88 256 50L250 52C234 80 166 80 150 52Z', color, `stroke="${mix(color, '#000', 0.28)}" stroke-width="1.2"`);
const button = (x, y, c = '#efece4', r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#0004" stroke-width="1"/><circle cx="${x - 1}" cy="${y}" r=".7" fill="#0007"/><circle cx="${x + 1}" cy="${y}" r=".7" fill="#0007"/>`;

const DRAW = {
  tee(color, p) {
    const s = mix(color, '#000', 0.24);
    return garment({ w: 400, h: 470, outline: TEE, color, pattern: patterned(color, p), folds: bodyFolds, under: '', over: neck(mix(color, '#000', 0.05), mix(color, '#000', 0.4)) + line('M103 420C160 427 240 427 297 420', s, 1.2, 'opacity=".6"') + line('M33 206L82 226M367 206L318 226', s, 1.2, 'opacity=".6"') + `<g opacity=".5">${armholes(s)}</g>` });
  },
  polo(color, p) {
    const s = mix(color, '#000', 0.3), c = mix(color, '#fff', 0.05);
    return garment({ w: 400, h: 470, outline: TEE, color, pattern: patterned(color, p) || ribs(mix(color, '#000', 0.3)), folds: bodyFolds, rib: true, over: fill('M150 52C172 62 228 62 250 52L200 74Z', mix(color, '#000', 0.45)) + fill('M190 74H210V152H190Z', c, `stroke="${s}" stroke-width="1.2"`) + button(200, 100) + button(200, 128) + fill('M148 46L200 76L176 108C158 96 144 78 138 58Z', c, `stroke="${s}" stroke-width="1.3" stroke-linejoin="round"`) + fill('M252 46L200 76L224 108C242 96 256 78 262 58Z', c, `stroke="${s}" stroke-width="1.3" stroke-linejoin="round"`) + `<g opacity=".5">${armholes(s)}</g>` });
  },
  shirt(color, p) {
    const s = mix(color, '#1a2238', 0.34), c = mix(color, '#fff', 0.25);
    return garment({ w: 400, h: 470, outline: LONG, color, pattern: patterned(color, p), folds: [...bodyFolds, ...sleeveFolds], weave: 0.35, over: fill('M150 50C172 60 228 60 250 50L200 80Z', mix(color, '#0d1428', 0.3)) + line('M191 80V444M209 80V444', s, 1.2, 'opacity=".75"') + [112, 162, 212, 262, 312, 362, 412].map(y => button(200, y)).join('') + fill('M148 42L200 80L172 122C156 106 142 82 136 56Z', c, `stroke="${s}" stroke-width="1.4" stroke-linejoin="round"`) + fill('M252 42L200 80L228 122C244 106 258 82 264 56Z', c, `stroke="${s}" stroke-width="1.4" stroke-linejoin="round"`) + line('M234 160H278V204L256 216L234 204Z', s, 1.2, 'opacity=".7"') + line('M24 356L82 366M376 356L318 366', s, 1.4, 'opacity=".8"') + `<g opacity=".6">${armholes(s)}</g>` });
  },
  knit(color, p) {
    const s = mix(color, '#000', 0.32), band = mix(color, '#000', 0.1);
    return garment({ w: 400, h: 470, outline: LONG, color, pattern: p === 'striped' ? stripes(toLch(color).l < 0.5 ? '#ece9e2' : '#26345a', 34, 12) : ribs(s), folds: [...bodyFolds, ...sleeveFolds], weave: 1, rib: true, over: neck(band, mix(color, '#000', 0.5)) + line('M99 404C160 411 240 411 301 404', s, 1.6, 'opacity=".8"') + line('M22 362L81 372M378 362L319 372', s, 1.6, 'opacity=".8"') + `<g opacity=".55">${armholes(s)}</g>` });
  },
  hoodie(color) {
    const s = mix(color, '#000', 0.3), c = mix(color, '#fff', 0.06);
    return garment({ w: 400, h: 470, outline: LONG, color, folds: [...bodyFolds, ...sleeveFolds], weave: 0.8, over: fill('M132 62C134 26 168 12 200 12C232 12 266 26 268 62C262 104 232 122 200 126C168 122 138 104 132 62Z', c, `stroke="${s}" stroke-width="1.6"`) + fill('M152 58C158 36 180 30 200 30C220 30 242 36 248 58C240 88 222 102 200 106C178 102 160 88 152 58Z', mix(color, '#000', 0.48)) + line('M184 104C182 130 184 150 182 176M216 104C218 130 216 152 219 170', '#ece9e2', 3) + line('M138 304H262L284 384H116Z', s, 1.8, 'opacity=".8"') + line('M99 410C160 417 240 417 301 410M22 366L80 376M378 366L320 376', s, 1.6, 'opacity=".8"') + `<g opacity=".6">${armholes(s)}</g>` });
  },
  jacket(color) {
    const s = mix(color, '#000', 0.36), c = mix(color, '#fff', 0.05);
    return garment({ w: 400, h: 470, outline: LONG, color, folds: [...bodyFolds, ...sleeveFolds], weave: 0.7, over: fill('M150 50C172 60 228 60 250 50L200 88Z', mix(color, '#000', 0.55)) + line('M200 88V444', s, 2.4) + line('M212 90V444', s, 1.1, 'stroke-dasharray="4 3" opacity=".8"') + [124, 186, 248, 310, 372].map(y => button(206, y, mix(color, '#000', 0.5), 5)).join('') + ['M122 300H180V380H122Z', 'M226 300H284V380H226Z', 'M228 150H276V204H228Z'].map(d => fill(d, c, `stroke="${s}" stroke-width="1.4"`)).join('') + fill('M146 42L200 88L170 120C152 104 138 80 134 56Z', c, `stroke="${s}" stroke-width="1.5" stroke-linejoin="round"`) + fill('M254 42L200 88L230 120C248 104 262 80 266 56Z', c, `stroke="${s}" stroke-width="1.5" stroke-linejoin="round"`) + line('M22 366L80 376M378 366L320 376', s, 1.4, 'stroke-dasharray="4 3"') + `<g opacity=".7">${armholes(s)}</g>` });
  },
  blazer(color, p) { return tailored(color, p, LONG, 470, 236, 444); },
  coat(color, p) { return tailored(color, p, COAT, 610, 268, 588); },
  trousers(color, p) {
    const s = mix(color, '#000', 0.28);
    return garment({ w: 320, h: 580, outline: LEGS, color, pattern: patterned(color, p), folds: legFolds, weave: 0.5, over: line('M74 56C130 50 190 50 246 56', s, 1.5) + line('M160 24V150C160 162 154 168 146 170', s, 1.4) + line('M80 60C84 86 74 106 66 118M240 60C236 86 246 106 254 118', s, 1.6) + line('M106 64C102 200 98 380 94 548M214 64C218 200 222 380 226 548', mix(color, '#fff', 0.2), 2, 'opacity=".5"') + [96, 130, 190, 224].map(x => fill(`M${x - 3} 20h6v40h-6z`, mix(color, '#000', 0.1), `stroke="${s}" stroke-width=".8"`)).join('') + button(160, 40, mix(color, '#000', 0.4), 4.5) });
  },
  jeans(color) {
    const s = mix(color, '#000', 0.4), t = '#c98b45';
    return garment({ w: 320, h: 580, outline: LEGS, color, folds: [...legFolds, ['M92 200C96 290 92 360 98 430', 'l', 34], ['M226 200C224 290 228 360 222 430', 'l', 34]], weave: 1.1, over: line('M74 56C130 50 190 50 246 56', t, 1.6, 'stroke-dasharray="5 2.5"') + line('M160 24V160M168 58V124C168 144 164 152 160 158', t, 1.5, 'stroke-dasharray="5 2.5"') + line('M80 60C84 100 104 112 132 108L134 56M240 60C236 100 216 112 188 108L186 56', s, 2) + line('M83 60C88 96 106 107 130 104M237 60C232 96 214 107 190 104', t, 1.3, 'stroke-dasharray="4 2.5"') + line('M50 536C80 540 110 540 140 536M181 536C210 540 240 540 271 536', t, 1.5, 'stroke-dasharray="5 2.5"') + [92, 228].map(x => fill(`M${x - 4} 20h8v42h-8z`, color, `stroke="${s}" stroke-width="1"`)).join('') + button(160, 40, '#b98d55', 5.5) });
  },
  shorts(color) {
    const s = mix(color, '#000', 0.28);
    return garment({ w: 320, h: 300, outline: SHORTS, color, folds: [['M100 90C92 150 90 210 84 270', 'd'], ['M220 90C228 150 230 210 236 270', 'd'], ['M130 120C124 180 126 220 120 276', 'l', 18]], over: line('M74 56C130 50 190 50 246 56', s, 1.5) + line('M160 24V150', s, 1.4) + line('M80 60C84 86 74 106 66 118M240 60C236 86 246 106 254 118', s, 1.6) + line('M50 262C80 268 110 268 144 264M176 264C210 268 240 268 270 262', s, 1.2) + button(160, 40, mix(color, '#000', 0.4), 4.5) });
  },
  sneakers(color) { return pair(color, 'sneaker'); },
  loafers(color) { return pair(color, 'loafer'); },
  boots(color) { return pair(color, 'boot'); },
};
const legFolds = [['M100 120C88 220 86 330 92 460', 'd', 16], ['M220 120C232 220 234 330 228 460', 'd', 16], ['M130 180C124 280 126 380 116 520', 'l', 16], ['M192 180C198 280 196 380 206 520', 'l', 16], ['M160 170C140 160 118 156 100 160', 'd', 9], ['M160 170C180 160 202 156 220 160', 'd', 9], ['M60 330C84 340 110 336 134 322', 'd', 8], ['M260 340C236 350 210 346 186 332', 'd', 8]];

function tailored(color, p, outline, h, vee, hem) {
  const s = mix(color, '#000', 0.4), c = mix(color, '#fff', 0.06), lining = mix(color, '#000', 0.6), pk = vee + 62;
  return garment({ w: 400, h, outline, color, pattern: patterned(color, p), folds: [...bodyFolds, ...sleeveFolds, ...(h > 500 ? [['M130 400C126 460 134 520 122 580', 'd', 18], ['M268 400C276 460 266 520 282 580', 'd', 18], ['M160 420C162 480 158 530 164 580', 'l', 18]] : [])], weave: 0.8,
    over: fill(`M150 48C172 58 228 58 250 48L202 ${vee}Z`, lining) + line('M166 58C184 64 216 64 234 58', mix(lining, '#fff', 0.25), 1.2)
      + line(`M202 ${vee}C206 ${vee + 60} 207 ${hem - 60} 206 ${hem}`, s, 2)
      + fill(`M250 44C258 48 264 54 268 62L252 104L276 112L202 ${vee}C222 170 238 110 246 60Z`, c, `stroke="${s}" stroke-width="1.5" stroke-linejoin="round"`)
      + fill(`M150 44C142 48 136 54 132 62L148 104L124 112L202 ${vee}C180 170 162 110 154 60Z`, c, `stroke="${s}" stroke-width="1.5" stroke-linejoin="round"`)
      + button(196, vee + 14, mix(color, '#000', 0.55), 6) + button(197, vee + 58, mix(color, '#000', 0.55), 6) + (h > 500 ? button(198, vee + 102, mix(color, '#000', 0.55), 6) : '')
      + [`M116 ${pk}H172V${pk + 16}H116Z`, `M232 ${pk}H288V${pk + 16}H232Z`].map(d => fill(d, c, `stroke="${s}" stroke-width="1.4"`)).join('')
      + line('M238 176L276 170', s, 3) + [0, 11, 22].map(d => button(50 + d * .18, 374 - d, mix(color, '#000', 0.55), 3) + button(350 - d * .18, 374 - d, mix(color, '#000', 0.55), 3)).join('') + `<g opacity=".7">${armholes(s)}</g>` });
}

function pair(color, kind) {
  const { l } = toLch(color);
  const s = mix(color, '#000', 0.42), c = mix(color, '#fff', l < 0.4 ? 0.1 : 0.2), dark = mix(color, '#000', 0.68);
  const soleColor = kind === 'sneaker' ? '#f1efe9' : mix(color, '#000', 0.6), lace = kind === 'sneaker' ? '#fbfaf6' : dark;
  const upper = 'M97 34C128 32 150 56 157 98C162 130 158 158 154 192C152 226 157 262 148 294C141 318 122 327 101 326C79 324 66 314 62 290C58 256 67 226 62 190C56 152 45 124 50 88C55 56 72 36 97 34Z';
  let top = '';
  if (kind === 'loafer') top = fill('M72 176C88 150 124 150 142 178C146 236 146 262 138 292C128 310 82 310 74 290C66 262 66 226 72 176Z', dark) + fill('M78 190C92 170 122 170 136 192C139 236 139 262 132 286C124 300 88 300 81 284C74 260 74 226 78 190Z', mix('#a57c55', color, 0.3)) + fill('M55 150C84 134 126 134 158 152L156 178C126 158 86 158 59 176Z', c, `stroke="${s}" stroke-width="1.4"`) + fill('M92 147H122V158H92Z', dark) + line('M66 112C78 62 128 62 144 114', s, 2);
  else top = fill('M74 196C88 178 124 178 140 198C143 240 142 266 136 292C126 308 84 308 77 290C69 262 69 232 74 196Z', dark) + fill('M80 212C92 198 120 198 133 212C136 244 135 264 130 284C122 296 90 296 83 282C76 260 76 236 80 212Z', kind === 'sneaker' ? '#d9d6ce' : mix(color, '#d9b48a', 0.35)) + fill('M80 108C90 98 118 98 128 108L138 214C122 202 92 202 76 214Z', c, `stroke="${s}" stroke-width="1.4"`) + [118, 136, 154, 172, 190].map((y, i) => line(`M${80 - i} ${y}L${130 + i * 1.4} ${y + 5}`, lace, kind === 'sneaker' ? 6 : 4) + line(`M${80 - i} ${y}L${130 + i * 1.4} ${y + 5}`, '#0003', 1)).join('') + line('M62 104C74 66 130 66 146 106', s, 1.8, kind === 'sneaker' ? 'stroke-dasharray="4 3"' : '');
  const one = garment({ w: 205, h: 360, outline: upper, color, folds: [['M66 80C76 50 120 46 138 72', 'l', 20], ['M146 110C150 170 146 240 146 290', 'd', 14], ['M58 110C62 170 64 240 64 290', 'd', 12]], weave: 0.35,
    under: fill(FOOT_L, soleColor) + line(FOOT_L, '#0003', 1.6), over: top });
  const inner = n => one.replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/g(\d+)([a-z])(?=["\)])/g, `g$1${n}$2`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 360" width="640" height="576"><g transform="translate(396 0) scale(-1 1) rotate(4 100 180)">${inner('x')}</g><g transform="rotate(4 100 180) translate(4 0)">${inner('y')}</g></svg>`;
}

export const KINDS = {
  top: { tee: 'T-shirt', polo: 'Polo', shirt: 'Shirt', knit: 'Sweater', hoodie: 'Hoodie' },
  layer: { jacket: 'Jacket', blazer: 'Blazer', coat: 'Coat' },
  bottom: { trousers: 'Trousers', jeans: 'Jeans', shorts: 'Shorts' },
  shoes: { sneakers: 'Sneakers', loafers: 'Loafers', boots: 'Boots' },
};
const cache = new Map();
export function draw(kind, color = '#888888', pattern = '') {
  const key = kind + color + pattern;
  if (!cache.has(key)) cache.set(key, 'data:image/svg+xml,' + encodeURIComponent((DRAW[kind] || DRAW.tee)(color, pattern).replace(/\n/g, '')));
  return cache.get(key);
}
