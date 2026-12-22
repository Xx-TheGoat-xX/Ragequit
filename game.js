"use strict";
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const W = 960, H = 540, GY = 460;
const GRAV = 2000, JUMP = 690, SPEED = 260;

/* ---------------- Entrées ---------------- */
const keys = {}, touch = { l: 0, r: 0, j: 0 };
addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if (!keys[e.code]) { if (cheatCode(e)) return; onPress(e.code); }
  keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
// e.code = position physique : KeyW/KeyA/KeyD = ZQSD en AZERTY, WASD en QWERTY
function input() {
  return {
    l: keys.ArrowLeft || keys.KeyA || touch.l,
    r: keys.ArrowRight || keys.KeyD || touch.r,
    j: keys.ArrowUp || keys.KeyW || keys.Space || touch.j,
  };
}
if (matchMedia('(pointer:coarse)').matches) document.getElementById('touch').style.display = 'flex';
document.querySelectorAll('.tb').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); touch[k] = 1; if (k === 'j') onPress('Space'); });
  for (const ev of ['pointerup','pointerleave','pointercancel']) b.addEventListener(ev, () => { touch[k] = 0; });
});

/* ---------------- Son ---------------- */
let ac;
function beep(f, d, type = 'square', vol = .07, slide = 0) {
  try {
    ac = ac || new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
  } catch (e) {}
}
const SFX = {
  jump: () => beep(420, .12, 'square', .05, 760),
  die: () => beep(320, .5, 'sawtooth', .09, 40),
  win: () => [523,659,784,1046].forEach((f,i) => setTimeout(() => beep(f, .16, 'triangle', .1), i * 90)),
  troll: () => beep(160, .28, 'square', .07, 80),
  bonk: () => beep(200, .09, 'square', .08),
  item: () => beep(880, .2, 'triangle', .08, 1400),
  poop: () => beep(700, .15, 'sine', .06, 200),
  rumble: () => beep(55, .7, 'sawtooth', .09, 30),
  sneeze: () => beep(900, .25, 'sawtooth', .06, 120),
};

/* ---------------- Objets ---------------- */
const solid   = (x, y, w, h, o) => ({ k:'solid', x, y, w, h, vis:true, on:true, ...o });
const floor   = (x, w, o) => solid(x, GY, w, H - GY + 40, o);
const spike   = (x, y, w, dir = 'up', o) => ({ k:'spike', x, y, w, h:20, dir, vis:true, on:true, ...o });
const goal    = (x, o) => ({ k:'goal', x, y:GY - 64, w:30, h:64, vis:true, on:true, ...o });
const crusher = (x, o) => ({ k:'crusher', x, y:40, w:70, h:56, stop:GY, vis:true, on:true, ...o });
const item    = (x, y, o) => ({ k:'item', x, y, w:26, h:26, vis:true, on:true, ...o });

const get = id => L.objs.find(o => o.id === id);
const say = (m, d = 1.6) => { L.msg = m; L.msgT = d; };
const after = (t, fn) => L.timers.push({ t, fn });
const moveTo = (o, x, y, sp) => { o.tx = x; o.ty = y; o.sp = sp; };
const isSolid = o => o.on && (o.k === 'solid' || (o.k === 'crusher' && o.landed));
const overlap = (a, b, e = 0) => a.x + e < b.x + b.w && a.x + a.w - e > b.x && a.y + e < b.y + b.h && a.y + a.h - e > b.y;
const dropCrusher = c => { if (!c.trig) { c.trig = 1; c.falling = true; c.vy = 0; } };

/* --- Monde 2 : dangers et bestioles --- */
const haz    = (x, y, w, h, o) => ({ k:'haz', x, y, w, h, vis:true, on:true, inset:3, ...o });
const cactus = x => haz(x, GY - 44, 24, 44, { draw:'cactus', inset:4, msg:'Piqué par un cactus. 🌵' });
const poop   = (x, y) => haz(x - 6, y, 12, 12, { draw:'poop', fall:true, splat:true, inset:5, msg:"Un pigeon t'a chié dessus. 💩" });
const worm   = (x, w) => haz(x, GY + 10, w, 280, { draw:'worm', inset:6, msg:'Avalé par un ver des sables.' });
const tumble = x => haz(x, GY - 30, 30, 30, { draw:'tumble', vel:[-240, 0], inset:5, msg:'Renversé par un buisson qui roule. 🌾' });
const bird   = (x, y, o) => ({ k:'bird', x, y, w:34, h:20, vis:true, on:true, cd:.6, face:-1, ...o });
const sign   = (x, y, text) => ({ k:'sign', x, y, w:0, h:0, text, vis:true, on:true });

// Le pigeon se place au-dessus de l'endroit où tu SERAS, et lâche sa bombe.
function birdAI(b, p, dt, sp = 320, cd = 1.1, hy = 90) {
  const target = p.x + 11 + p.vx * .55, dx = target - (b.x + 17);
  b.face = dx < 0 ? -1 : 1;
  b.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);
  b.y += (hy - b.y) * Math.min(1, dt * 3);
  b.cd -= dt;
  b.active = true;
  if (cd && b.cd <= 0 && Math.abs(dx) < 14) { b.cd = cd; L.objs.push(poop(b.x + 17, b.y + 18)); SFX.poop(); } // cd = 0 : pas de bombes "normales"
}
// Quand tu sautes, le pigeon fonce au-dessus de ton point d'atterrissage (saut complet, vitesse constante)
// et lâche une fiente qui tombe tout droit pile au moment où tu atterris.
// Pour l'esquiver il faut le savoir : saut plus court (relâcher tôt) ou plus long / freiner en l'air.
// Simule le saut complet (vitesse constante) pour trouver où et quand tu vas atterrir, plateformes comprises.
function predictLanding(p) {
  let x = p.x, y = p.y, vy = p.vy; const dt = 1 / 60;
  for (let t = dt; t < 1.6; t += dt) {
    const ny = y + vy * dt; vy += GRAV * L.grav * dt; x += p.vx * dt;
    if (vy > 0) for (const o of L.objs)
      if (isSolid(o) && x + p.w > o.x && x < o.x + o.w && y + p.h <= o.y + 1 && ny + p.h >= o.y) return { x: x + 11, y: o.y - 20, t };
    y = ny;
  }
  return { x: p.x + 11 + p.vx * .7, y: GY - 20, t: .7 };
}

function birdSnipe(b, p) {
  if (b.cd > 0) return;
  const land = predictLanding(p);
  const Tl = land.t, lx = land.x, ly = land.y;       // centre du joueur à l'atterrissage
  b.x = lx - 17; b.face = p.vx < 0 ? -1 : 1;         // le pigeon fonce
  const by = b.y + 18, o = poop(lx, by);
  o.vy = (ly - by - GRAV * Tl * Tl / 2) / Tl;
  L.objs.push(o); SFX.poop(); b.cd = 1.2;
}
// Déplace o vers (x,y) ; renvoie true une fois arrivé.
function flyTo(o, x, y, sp, dt) {
  const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy), st = sp * dt;
  if (dx) o.face = dx < 0 ? -1 : 1;
  if (d <= st) { o.x = x; o.y = y; return true; }
  o.x += dx / d * st; o.y += dy / d * st; return false;
}
function eruptWorm(cx, w = 90, hold = .9) {
  const o = worm(cx - w / 2, w); L.objs.push(o);
  L.shake = .4; SFX.rumble();
  moveTo(o, o.x, GY - 190, 1100);
  after(hold, () => moveTo(o, o.x, GY + 20, 500));
  after(hold + 1, () => { o.on = false; });
  return o;
}
function forceJump(p, m = .85) {
  if (!p.ground) return;
  p.vy = -JUMP * m * L.grav; p.ground = null; p.coy = 0; SFX.jump();
}

/* ---------------- Niveaux ---------------- */
const LEVELS = [
  { // 1 — pics surprise
    name: 'Premier toit', width: 1400, intro: 'Niveau 1 : un petit saut de toit à toit.',
    build: () => [floor(0, 600), floor(720, 680), spike(1150, GY, 60, 'up', { id:'pop' }), goal(1320)],
    tick(p, s) {
      const o = get('pop');
      if (!s.a && p.x > 1070) { s.a = 1; moveTo(o, o.x, GY - 20, 1200); SFX.troll(); }
    },
  },
  { // 2 — contrôles inversés au bord du vide
    name: 'Au bord du gratte-ciel', width: 1600, intro: 'Niveau 2 : ne regarde pas en bas.',
    build: () => [floor(0, 520), floor(650, 270), floor(1050, 550), goal(1500)],
    tick(p, s) {
      if (!s.a && p.ground && p.x > 400 && p.x < 520) { s.a = 1; L.invert = true; SFX.troll(); }
      if (s.a === 1 && p.ground && p.x >= 650 && p.x < 920) { s.a = 2; L.invert = false; }
      if (!s.b && p.ground && p.x > 820 && p.x < 920) { s.b = 1; say('⚠ CONTRÔLES INVERSÉS ⚠', 1.5); SFX.troll(); }
      if (!s.c && p.ground && p.x > 1250) { s.c = 1; L.invert = true; say('...', 1); }
    },
  },
  { // 3 — la plateforme fuit quand tu sautes
    name: 'Plateformes volantes', width: 1700, intro: 'Niveau 3 : saute sur la plateforme volante.',
    build: () => [
      floor(0, 320), solid(440, 400, 110, 20, { id:'a' }), solid(680, 340, 100, 20, { id:'b' }),
      floor(900, 550), floor(1450, 100, { id:'t' }), floor(1550, 150), goal(1620),
    ],
    onJump(p, s) {
      if (!s.a && p.x > 180 && p.x < 330 && p.y > GY - 40) {
        s.a = 1; const a = get('a'); SFX.troll();
        moveTo(a, 700, 400, 700); after(1.3, () => moveTo(a, 440, 400, 300));
      }
    },
    tick(p, s) {
      const b = get('b'), t = get('t');
      if (!s.b && p.ground === b) { s.b = 1; after(.25, () => { b.fall = true; }); }
      if (!s.t && p.ground === t) { s.t = 1; t.fall = true; SFX.troll(); }
    },
  },
  { // 4 — bloc invisible + faux sol
    name: 'Rien de spécial', width: 1700, intro: 'Niveau 4 : rien de spécial ici.',
    build: () => [
      floor(0, 400), solid(412, 300, 30, 30, { vis:false }), floor(530, 420),
      floor(950, 100, { on:false }), floor(1050, 650), goal(1600),
    ],
  },
  { // 5 — le drapeau s'enfuit
    name: 'Attrape la balise', width: 2000, intro: 'Niveau 5 : la balise est juste là.',
    build: () => [
      floor(0, 1490), floor(1620, 380), spike(1000, GY - 20, 60), spike(1260, GY - 20, 60),
      spike(1760, GY, 40, 'up', { id:'pop' }), goal(640, { id:'g' }),
    ],
    tick(p, s) {
      const g = get('g');
      if (!s.a && p.x + 22 > g.x - 110) { s.a = 1; say('Hihi 🏃', 1.2); SFX.troll(); moveTo(g, 1400, GY - 64, 600); }
      if (s.a === 1 && g.tx === undefined && p.x + 22 > g.x - 110) { s.a = 2; say('Trop lent !', 1.2); SFX.troll(); moveTo(g, 1860, GY - 64, 650); }
      const pop = get('pop');
      if (!s.p && p.x > 1690) { s.p = 1; moveTo(pop, pop.x, GY - 20, 1200); }
    },
  },
  { // 6 — écraseurs
    name: 'Hangar à presses', width: 1800, intro: 'Niveau 6 : un hangar tranquille.',
    build: () => [
      floor(0, 1800), solid(0, 0, 1800, 40, { ceil:1 }),
      crusher(380, { id:'c1' }), crusher(700, { id:'c2' }), crusher(1000, { id:'c3' }),
      spike(1440, GY - 20, 60), crusher(1435, { id:'c4', stop:GY - 20 }), goal(1680),
    ],
    tick(p) {
      const cx = p.x + 11;
      const c1 = get('c1'), c2 = get('c2'), c3 = get('c3');
      if (cx > c1.x - 5) dropCrusher(c1);
      if (cx > c2.x - 100) dropCrusher(c2);
      if (cx > c3.x + c3.w + 10) dropCrusher(c3);
    },
    onJump(p) { if (p.x > 1150 && p.x < 1440) dropCrusher(get('c4')); },
  },
  { // 7 — gravité inversée
    name: 'Anti-gravité', width: 1900, intro: 'Niveau 7 : le générateur de gravité est stable.',
    build: () => [
      floor(0, 700), solid(480, 0, 940, 40, { ceil:1 }),
      spike(860, 40, 60, 'down'), spike(1080, 40, 60, 'down'),
      floor(1250, 650), spike(1560, 190, 140, 'down'), goal(1800),
    ],
    tick(p, s) {
      if (!s.a && p.ground && p.x > 600) { s.a = 1; L.grav = -1; SFX.troll(); }
      if (s.a === 1 && p.x > 1235) { s.a = 2; L.grav = 1; }
      if (!s.c && p.ground && p.x > 1580) { s.c = 1; L.grav = -1; SFX.troll(); after(.32, () => { L.grav = 1; }); }
    },
  },
  { // 8 — glace + bonus piégés
    name: 'Toits en verre', width: 2100, intro: 'Niveau 8 : verre ciré, ça glisse.',
    build: () => [
      floor(0, 480, { ice:1 }), floor(600, 120, { ice:1 }), floor(840, 120, { ice:1 }),
      floor(1080, 660), floor(1840, 260),
      item(1250, GY - 34, { icon:'⚡', get() { L.speedMul = 1.9; say('⚡ VITESSE x2 !', 1.5); SFX.troll(); } }),
      spike(1450, GY - 20, 40),
      item(1620, GY - 34, { icon:'🦵', get() { L.jumpMul = .7; say('Jambes en coton 🦵', 1.5); SFX.troll(); } }),
      goal(1990),
    ],
  },
  { // 9 — dans le noir + plateformes clignotantes
    name: 'Panne de courant', width: 2000, dark: true, intro: 'Niveau 9 : qui a coupé le courant de la ville ?',
    build: () => [
      floor(0, 300), solid(410, 400, 100, 20), solid(620, 350, 100, 20),
      solid(830, 400, 100, 20, { blink:[2.4, 0] }), solid(1040, 330, 100, 20),
      solid(1250, 400, 100, 20, { blink:[2.4, 1.2] }), floor(1460, 540),
      spike(1640, GY - 20, 60), goal(1900),
    ],
    tick(p, s, dt) {
      s.f = (s.f ?? 1.2) - dt;
      if (s.f < 0) { L.flash = .35; s.f = 2 + Math.random() * 2.5; }
    },
  },
  { // 10 — tout à la fois
    name: 'Le dernier toit (promis)', width: 2500, intro: 'Niveau 10 : le dernier toit. Promis.',
    build: () => [
      floor(0, 600), goal(420, { fake:true }),
      floor(730, 230), solid(972, 300, 30, 30, { vis:false }),
      floor(1090, 420), spike(1320, GY, 60, 'up', { id:'pop' }),
      solid(1630, 400, 110, 20, { id:'a' }),
      floor(1860, 340), floor(2200, 100, { id:'t' }), floor(2300, 200),
      goal(2060, { id:'g' }),
    ],
    tick(p, s) {
      if (!s.a && p.ground && p.x > 500 && p.x < 600) { s.a = 1; L.invert = true; SFX.troll(); }
      if (s.a === 1 && p.ground && p.x >= 730) { s.a = 2; L.invert = false; }
      const pop = get('pop');
      if (!s.p && p.x > 1235) { s.p = 1; moveTo(pop, pop.x, GY - 20, 1200); SFX.troll(); }
      const g = get('g');
      if (!s.g && p.x + 22 > g.x - 110) { s.g = 1; say('Pas si vite !', 1.2); SFX.troll(); moveTo(g, 2420, GY - 64, 650); }
      const t = get('t');
      if (!s.t && p.ground === t) { s.t = 1; t.fall = true; SFX.troll(); }
    },
    onJump(p, s) {
      if (!s.j && p.x > 1380 && p.x < 1510 && p.y > GY - 40) {
        s.j = 1; const a = get('a'); SFX.troll();
        moveTo(a, 1900, 400, 700); after(1.3, () => moveTo(a, 1630, 400, 300));
      }
    },
  },
];

/* ================= MONDE 2 : LE DÉSERT =================
   Ici les pièges ne s'esquivent PAS au réflexe : il faut les connaître (mourir une fois)
   puis anticiper. Les pigeons visent aussi l'endroit où tu atterris quand tu sautes. */
LEVELS.push(
  { // 2-1 — le pigeon sniper
    world:2, name:'Bienvenue au désert', width:1600, intro:'Monde 2 — Le désert. Il fait chaud, rien de grave.',
    build: () => [floor(0, 500), floor(620, 500), floor(1240, 360), cactus(860), goal(1520), bird(-200, -100, { id:'b' })],
    tick(p, s, dt) {
      const b = get('b');
      if (!s.a && p.x > 700) { s.a = 1; b.x = L.camX + W + 40; b.y = 30; say('Rrrou rrrou 🐦', 1.2); }
      if (s.a) birdAI(b, p, dt, 360, 1.4);
    },
  },
  { // 2-2 — le mur qui pousse, puis le mur-fusée
    world:2, name:'Le mur qui pousse', width:2000, intro:'Niveau 2 : prends ton temps.',
    build: () => [
      floor(0, 600), floor(720, 500), floor(1340, 660), goal(1900),
      solid(-160, 0, 120, H, { id:'wl', face:1 }), solid(2000, GY - 70, 70, 70, { id:'wr', face:1 }),
    ],
    tick(p, s) {
      if (!s.a && p.x > 140) { s.a = 1; moveTo(get('wl'), 1240, 0, 235); say('Pardon, je passe.', 1.5); SFX.rumble(); }
      // arrive de hors écran à 1400 px/s : il faut avoir DÉJÀ sauté
      if (!s.b && p.x > 1480) { s.b = 1; const r = get('wr'); r.x = p.x + 22 + 360; moveTo(r, -300, r.y, 1600); SFX.troll(); }
    },
  },
  { // 2-3 — le sable écoute
    world:2, name:'Zone sûre', width:1900, intro:'Niveau 3 : fais une pause si tu veux.',
    build: () => [
      floor(0, 700, { sand:1 }), floor(820, 600, { sand:1 }), solid(1120, GY - 36, 80, 36, { id:'rock', rock:1 }),
      { ...sign(1160, GY - 66, 'ZONE SÛRE'), id:'sg' }, floor(1540, 360), goal(1820),
    ],
    tick(p, s, dt) {
      const still = p.ground && p.ground.sand && Math.abs(p.vx) < 20 && p.x > 150;
      s.still = still ? (s.still || 0) + dt : 0;
      if (s.still > .35 && !s.w) {
        s.w = 1; L.shake = .5; SFX.rumble();
        const x = p.x + 11; after(.45, () => { eruptWorm(x); s.w = 0; s.still = 0; });
      }
      // le ver sort pile là où tu atterris sur le 2e banc de sable : ne ralentis surtout pas
      if (!s.land && p.ground && p.ground.sand && p.x > 820) {
        s.land = 1; L.shake = .4; SFX.rumble();
        const x = p.x + 11; after(.22, () => eruptWorm(x, 100));
      }
      // la "zone sûre" : le ver est dessous, il sort tout de suite. Il fallait sauter par-dessus.
      const r = get('rock');
      if (!s.r && p.ground === r) {
        s.r = 1; get('sg').on = false; say('Zone sûre 🙃', 1);
        moveTo(r, r.x, GY + 40, 300);
        after(.1, () => eruptWorm(r.x + 40, 150));
      }
    },
  },
  { // 2-4 — fausse pause, faux crash, à l'aveugle
    world:2, name:'Pause café', width:1800, intro:'Niveau 4 : un niveau tout calme.',
    build: () => [floor(0, 800), floor(920, 880), cactus(1180), goal(1700)],
    tick(p, s) {
      if (!s.a && p.x > 380) {
        s.a = 1; L.overlay = 'pause'; L.ovT = 2.5;
        const t = tumble(L.camX + W + 30); t.vel = [-330, 0]; L.objs.push(t);
      }
      if (!s.b && p.x > 1300) { // écran bleu : le buisson arrive pendant que tu ne vois rien
        s.b = 1; L.overlay = 'crash'; L.ovT = 1.4; SFX.troll();
        const t = tumble(L.camX + W + 30); t.vel = [-300, 0]; L.objs.push(t);
      }
    },
  },
  { // 2-5 — tempête au rythme fixe (apprends-le), alerte trop courte pour réagir
    world:2, name:'Tempête de sable', width:2000, intro:'Niveau 5 : petite brise.',
    build: () => [floor(0, 500), floor(570, 420), floor(1060, 320), floor(1450, 550), cactus(1250), goal(1900, { id:'g' })],
    tick(p, s, dt) {
      if (s.base === undefined) s.base = -70;
      const ph = (L.t - 2) % 3;                 // une rafale toutes les 3 s, la 1re à 2 s
      const gust = L.t > 2 && ph < .5;
      if (L.t > 1.75 && ph > 2.75 && !s.warned) { s.warned = 1; say('⚠', .25); }
      if (gust) s.warned = 0;
      L.wind = s.base * (gust ? 4.5 : 1);
      const g = get('g');
      if (!s.f && p.x > 1750) {
        s.f = 1; s.base = 60; say('Oups, le vent a tourné 🌬️', 1.8); SFX.troll();
        moveTo(g, g.x, 60, 900);
        after(.4, () => moveTo(g, 300, 60, 700));
        after(.4 + 1600 / 700, () => moveTo(g, 300, GY - 64, 400));
      }
    },
  },
  { // 2-6 — le pigeon vole la balise
    world:2, name:'Voleur de balise', width:1900, intro:'Niveau 6 : la balise est juste là. Promis.',
    build: () => [
      floor(0, 1000), floor(1120, 780), cactus(520),
      solid(1400, 380, 110, 20), solid(1570, 300, 110, 20, { id:'pb' }), solid(1740, 220, 140, 20),
      spike(1540, GY - 20, 360),
      goal(1240, { id:'g' }), bird(-200, -100, { id:'t' }), bird(-200, -100, { id:'b2' }),
    ],
    tick(p, s, dt) {
      const g = get('g'), t = get('t');
      if (!s.a && p.x > 760) { s.a = 1; t.x = L.camX + W + 30; t.y = 40; say('Rrrou ?', 1); }
      if (s.a === 1 && flyTo(t, g.x, g.y - 18, 650, dt)) { s.a = 2; say('Merci pour la balise ! 🐦', 1.5); SFX.troll(); }
      if (s.a === 2) { const done = flyTo(t, 1790, 138, 210, dt); g.x = t.x; g.y = t.y + 18; if (done) s.a = 3; }
      if (s.a === 3) flyTo(t, 2400, -150, 300, dt);
      if (s.a >= 1) {
        const b = get('b2');
        if (!s.b) { s.b = 1; b.x = L.camX - 60; b.y = 40; }
        if (p.x < 1330) birdAI(b, p, dt, 360, 1.1); else { b.active = false; flyTo(b, p.x - 900, -150, 300, dt); }
      }
      // la plateforme du milieu lâche presque tout de suite : saute dès que tu touches
      const pb = get('pb');
      if (!s.pb && p.ground === pb) { s.pb = 1; after(.06, () => { pb.fall = true; pb.vy = 300; }); }
    },
  },
  { // 2-7 — les navettes te lâchent à l'arrivée, sans prévenir
    world:2, name:'Le transport', width:2200, intro:'Niveau 7 : prends la navette, c\'est gratuit.',
    build: () => [
      floor(0, 410), solid(410, GY, 160, 18, { id:'v', ship:1 }), sign(330, GY - 70, 'NAVETTE →'),
      solid(1260, GY - 40, 80, H, { rock:1 }), solid(1420, GY - 20, 150, 18, { id:'v2', ship:1 }),
      floor(1900, 300), goal(2120),
    ],
    tick(p, s) {
      const v = get('v'), v2 = get('v2');
      if (!s.a && p.ground === v) { s.a = 1; say('Bon voyage ! ✈', 1.2); moveTo(v, 1000, GY - 60, 230); }
      if (s.a === 1 && v.tx === undefined) { s.a = 2; v.fall = true; v.vy = 400; say('Terminus.', 1.2); SFX.troll(); }
      if (!s.b && p.ground === v2) { s.b = 1; moveTo(v2, 1740, GY - 20, 260); }
      if (s.b === 1 && v2.tx === undefined) { s.b = 2; moveTo(v2, 1740, -400, 1100); say("Direction l'espace 🚀", 1.2); }
    },
  },
  { // 2-8 — éternuements sans préavis
    world:2, name:'Atchoum', width:2000, intro:'Niveau 8 : il y a un peu de poussière.',
    build: () => [
      floor(0, 450), floor(570, 300), cactus(690), floor(990, 400), floor(1510, 490),
      solid(1080, 300, 200, 30, { rock:1 }), spike(1100, 330, 160, 'down'), goal(1920),
    ],
    tick(p, s) {
      const sneeze = (key, back = 0, fake = false) => {
        s[key] = 1; say('A...', .3);
        after(.3, () => {
          if (fake) { say('...non. Fausse alerte.', 1.2); return; }
          say('ATCHOUM !', .9); SFX.sneeze(); forceJump(P, 1.35); P.vx += back;
          burst(P.x + 11 + P.face * 12, P.y + 10, ['#f3d9a8', '#fff'], 12);
        });
      };
      if (!s.a && p.x > 330) sneeze('a');
      if (!s.b && p.x > 1040) sneeze('b');          // sous les pics : il fallait attendre AVANT
      if (!s.c && p.x > 1300) sneeze('c', 0, true);
      if (!s.d && p.x > 1560) sneeze('d', -700);    // te renvoie vers le trou : garde → enfoncé
    },
  },
  { // 2-9 — mirages (et ils changent au retour)
    world:2, name:'Mirage', width:2000, spawn:260, intro:'Niveau 9 : la balise est au bout. Sûr.',
    build: () => [
      floor(0, 700), solid(810, 420, 90, 20),
      solid(980, 350, 90, 20, { on:false, mirage:1, id:'up' }), solid(990, 450, 90, 20, { id:'low' }),
      solid(1170, 400, 90, 20),
      solid(1340, 330, 90, 20, { on:false, mirage:1 }), solid(1350, 410, 90, 20),
      floor(1500, 500), goal(1840, { id:'m', on:false }), goal(30, { id:'g', on:false, vis:false }),
    ],
    tick(p, s, dt) {
      const m = get('m');
      if (!s.a && p.x > 1660) {
        s.a = 1; say('Mirage...', 1.2); SFX.troll();
        after(1.3, () => {
          say('La vraie balise est derrière toi 🙃', 2.5); const g = get('g'); g.vis = g.on = true;
          const up = get('up'), low = get('low'); // les mirages s'inversent pour le retour
          up.on = true; up.mirage = 0; low.on = false; low.mirage = 1;
        });
      }
      if (s.a) { m.alpha = Math.max(0, (m.alpha ?? 1) - dt); if (!m.alpha) m.vis = false; }
    },
  },
  { // 2-10 — le grand ver
    world:2, name:'Le grand ver', width:2700, intro:'Niveau 10 : le dernier. Cours.',
    build: () => [
      floor(0, 500), floor(620, 400), cactus(800), floor(1140, 500), floor(1760, 500), floor(2380, 320),
      sign(2160, GY - 70, 'DERNIER SAUT !'), cactus(2470),
      haz(-430, GY - 300, 300, 360, { id:'w', draw:'bigworm', inset:24, msg:'Le ver géant avait faim.' }),
      bird(-200, -100, { id:'b' }), goal(2600),
    ],
    tick(p, s, dt) {
      const w = get('w');
      if (!s.a && p.x > 130) { s.a = 1; w.vel = [215, 0]; L.shake = .8; SFX.rumble(); say('...', 1); }
      if (s.a && !s.dive && w.x > 2000) { s.dive = 1; w.vel = [120, 500]; }
      if (s.a && !s.dive) L.shake = Math.max(L.shake, .05);
      const b = get('b');
      if (!s.b && p.x > 1150) { s.b = 1; b.x = L.camX + W + 40; b.y = 30; }
      if (s.b) { if (p.x < 2280) birdAI(b, p, dt, 380, 0); else { b.active = false; flyTo(b, p.x + 900, -150, 300, dt); } }
      if (!s.c && p.x > 1820) { s.c = 1; L.overlay = 'pause'; L.ovT = 1.8; }
      if (!s.d && p.x > 2420) { s.d = 1; say('Bon, presque le dernier.', 1.2); }
    },
  },
);

/* --- Monde 3 : objets spatiaux --- */
const meteor = x => haz(x, -90, 44, 44, { draw:'meteor', vel:[0, 1800], splat:true, boom:true, inset:6, msg:'Météorite en pleine tête. ☄️' });
const laser  = (x, y, w, h, o) => haz(x, y, w, h, { draw:'laser', inset:2, msg:'Découpé au laser. ✂️', ...o });
const zone   = (x, w, o) => ({ k:'zone', x, y:0, w, h:GY, vis:true, on:true, draw:'lowg', gOff:() => L.s.nog, ...o });
const portal = (x, o) => ({ k:'portal', x, y:GY - 70, w:40, h:70, vis:true, on:true, ...o });
const astro  = (x, y, w, o) => solid(x, y, w, 26, { astro:1, ...o });
const door   = (x, o) => solid(x, 0, 40, GY, { door:1, id:'door', ...o });
const clone  = () => haz(-200, 0, 22, 30, { id:'clone', draw:'clone', on:false, inset:4, msg:'Rattrapé par ton clone. 👥' });
const bubble = (x, y) => item(x, y, { get:() => { L.o2 = 6; say('O₂ rechargé 🫧', .8); } });
const mine   = (x, y) => item(x, y, { get:o => { L.objs.push(blast(o.x + 13, o.y + 13, 70)); die("C'était une mine. 💥"); } });
const blast  = (cx, cy, r) => haz(cx - r, cy - r, r * 2, r * 2, { draw:'blast', inset:10, msg:'Pulvérisé. 💥' });

function dropMeteor(x) { const m = meteor(x); L.objs.push(m); SFX.troll(); return m; }

// Le clone rejoue ton trajet avec un temps de retard : s'arrêter trop longtemps = se faire rattraper.
function cloneTick(s, p, delay) {
  const c = get('clone');
  if (s.cloneOff) { c.on = false; return; }
  s.hist = s.hist || [];
  s.hist.push([L.t, p.x, p.y]);
  while (s.hist.length > 2 && s.hist[1][0] <= L.t - delay) s.hist.shift();
  const h = s.hist[0];
  if (h[0] <= L.t - delay + 1e-6) { c.on = true; c.x = h[1]; c.y = h[2]; }
}

// La fusée d'arrivée décolle sans toi... et revient se poser. Fort.
function rocketTick(s, p, trigX, dt, back = 2) {
  const g = L.objs.find(o => o.k === 'goal');
  if (!s.rk && p.x > trigX) { s.rk = 1; s.rkT = 0; g.flying = 1; g.on = false; g.vy = -40; L.shake = .5; SFX.rumble(); say('Décollage ! Sans toi. 🚀', 1.3); }
  if (s.rk === 1) {
    s.rkT += dt; g.vy -= 900 * dt; g.y += g.vy * dt;
    if (s.rkT > back) { // elle revient se poser... sur toi si tu l'attends près du pas de tir
      if (p.x > trigX + 50) g.x = Math.min(L.width - 40, Math.max(trigX + 60, p.x - 4));
      s.rk = 2; g.y = -320; g.vy = 0; g.on = true; g.deadly = true; moveTo(g, g.x, GY - 64, 2000); SFX.troll(); }
  }
  if (s.rk === 2 && g.tx === undefined) { s.rk = 3; g.deadly = false; g.flying = 0; L.shake = .4; SFX.bonk(); say('Oups, oublié quelqu\'un.', 1); }
}

// Basse gravité, sauf pour ton premier saut : "économie d'énergie".
function lowGTick(s, p, x0, x1) {
  const cx = p.x + 11;
  L.gmul = cx > x0 && cx < x1 && !s.nog ? .45 : 1;
}
function lowGJump(p, s) {
  if (s.g || p.x < 180) return;
  s.g = 1;
  after(.3, () => { s.nog = 1; SFX.troll(); say("Économie d'énergie : gravité rétablie 🙃", 1.2); });
  after(1.3, () => { s.nog = 0; say('Gravité basse réactivée.', 1); });
}

LEVELS.push(
  { // 3-1 — gravité capricieuse, météorites, fusée
    world:3, name:'Premier pas', width:2000, intro:"Monde 3 — L'espace. Profite de la basse gravité !",
    build: () => [
      zone(250, 510), floor(0, 400), floor(700, 500), floor(1300, 700),
      { ...sign(900, GY - 60, 'CHECKPOINT ✓'), id:'cp' }, goal(1880),
    ],
    onJump: lowGJump,
    tick(p, s, dt) {
      lowGTick(s, p, 250, 760);
      if (!s.cp && p.x > 880) { s.cp = 1; say('Checkpoint enregistré ✓ (non)', 1); }
      if (!s.m1 && p.x > 1050) { s.m1 = 1; dropMeteor(1100); }
      // celui-là tombe sur ceux qui ont appris à s'arrêter
      if (!s.m2 && p.x > 1340 && p.x < 1650 && p.ground && Math.abs(p.vx) < 10) {
        s.still = (s.still || 0) + dt; if (s.still > .12) { s.m2 = 1; dropMeteor(p.x - 11); }
      } else s.still = 0;
      rocketTick(s, p, 1700, dt);
    },
  },
  { // 3-2 — le sas
    world:3, name:'Le sas', width:2000, intro:'Niveau 2 : traverse le sas tranquillement.',
    build: () => [
      floor(0, 1050), spike(980, 0, 440, 'down'), floor(1350, 410), floor(1760, 80, { id:'hatch' }), floor(1840, 160),
      door(1650), goal(1920),
    ],
    onJump(p, s) { // gravité coupée au-dessus du vide : un vrai saut t'envoie dans les pics du plafond
      if (!s.zg && p.x > 900 && p.x < 1080) { s.zg = 1; L.gmul = .15; SFX.troll(); say('⚠ Gravité coupée', 1.2); }
    },
    tick(p, s) {
      const d = get('door');
      if (s.zg === 1 && p.ground) { s.zg = 2; L.gmul = 1; }
      if (!s.o && s.zg === 2 && p.x > 1450 && p.ground) { s.o = 1; moveTo(d, d.x, -380, 600); say('Sas ouvert ✓', .8); }
      if (s.o === 1 && d.tx === undefined) { s.o = 2; s.oT = L.t; }
      // la porte se referme dès que tu passes dessous (ou toute seule au bout de 0,4 s)
      if (s.o && !s.sl && (p.x + 22 > d.x + 8 || (s.o === 2 && L.t - s.oT > .4))) {
        s.sl = 1; moveTo(d, d.x, 0, 2500); SFX.troll();
        after(.7, () => moveTo(d, d.x, -380, 900));
      }
      const h = get('hatch');
      if (!s.h && p.ground === h) { s.h = 1; h.on = false; h.fall = true; SFX.troll(); say('Trappe de largage 🙃', .8); }
    },
  },
  { // 3-3 — champ d'astéroïdes
    world:3, name:'Astéroïdes', width:1900, intro:'Niveau 3 : le gros rocher est le plus sûr.',
    build: () => [
      floor(0, 350), astro(450, 400, 110), astro(600, 310, 70), astro(690, 390, 140, { id:'B' }),
      astro(830, 320, 150, { id:'D' }), astro(1060, 340, 100, { id:'E', osc:{ x0:1060, ax:50, f:1.6 } }),
      floor(1250, 650), goal(1800),
    ],
    tick(p, s) {
      const B = get('B'), D = get('D'), E = get('E');
      if (!s.b && p.ground === B) { // le gros rocher : piégé
        s.b = 1; SFX.troll();
        after(.12, () => { B.on = false; B.vis = false; L.objs.push(blast(B.x + 70, B.y + 13, 110)); L.shake = .6; SFX.rumble(); });
      }
      if (!s.d && p.ground === D) { s.d = 1; const x = p.x + 11 + p.vx * .27 - 22; after(.05, () => dropMeteor(x)); } // vise là où tu seras
      if (!s.e && p.ground === E) { // panne de réacteur
        s.e = 1; say('Panne de réacteur.', .8);
        after(.3, () => { E.osc = null; E.fall = true; SFX.troll(); });
      }
    },
  },
  { // 3-4 — bug d'affichage
    world:3, name:"Bug d'affichage", width:2400, intro:"Niveau 4 : petit souci d'écran, rien de grave.",
    build: () => [
      floor(0, 600), floor(700, 500), spike(900, GY - 20, 40), floor(1300, 450),
      spike(1440, GY + 2, 60, 'up', { id:'pop' }), floor(1850, 550), goal(2300),
    ],
    onJump(p, s) {
      if (!s.inv && p.x > 1620) { s.inv = 1; L.invert = true; SFX.troll(); say('Contrôles inversés 🙃', 1); }
    },
    tick(p, s) {
      if (!s.m && p.x > 450) { s.m = 1; L.mirror = true; SFX.troll(); say('Écran à l’envers ?', 1); }
      if (!s.f && p.x > 1050) { s.f = 1; L.mirror = false; L.flipV = true; SFX.troll(); say('Euh... encore pire.', 1); }
      if (!s.pop && p.x > 1380) { s.pop = 1; const o = get('pop'); moveTo(o, o.x, GY - 20, 1500); }
      if (!s.n && p.x > 1600) { s.n = 1; L.flipV = false; say('Réparé ✓', .8); }
    },
  },
  { // 3-5 — le clone
    world:3, name:'Le clone', width:2200, intro:'Niveau 5 : prends ton temps, observe les lasers.',
    build: () => [
      floor(0, 900), floor(990, 890), floor(1880, 80, { id:'hatch3' }), floor(1960, 240), clone(),
      laser(700, 0, 12, GY, { blink:[2, 0, .6] }), laser(1120, 0, 12, GY, { blink:[2, .385, .6] }),
      laser(1540, 0, 12, GY, { blink:[2, .77, .6] }), spike(1300, GY - 20, 60), goal(2100),
    ],
    tick(p, s) {
      if (!s.a && p.x > 620) { s.a = 1; say('Clone activé 👥', 1); SFX.troll(); }
      if (!s.b && p.x > 1700) { s.b = 1; say('Clone v2 : plus rapide.', 1); SFX.troll(); }
      if (s.a) cloneTick(s, p, s.b ? .4 : .55);
      const h = get('hatch3');
      if (h && !s.h && p.ground === h) { s.h = 1; h.on = false; h.fall = true; SFX.troll(); }
    },
  },
  { // 3-6 — lasers
    world:3, name:'Lasers', width:2200, intro:'Niveau 6 : saute par-dessus les lasers. Facile.',
    build: () => [
      floor(0, 1300), floor(1380, 820),
      laser(450, GY - 36, 12, 36), laser(650, GY - 36, 12, 36), laser(850, GY - 36, 12, 36, { blink:[1.6, 0, .5] }),
      goal(2100),
    ],
    onJump(p, s) {
      if (!s.h && p.x > 560 && p.x < 650) { // laser plafond pendant le saut : petit saut obligatoire
        s.h = 1; SFX.troll(); const o = laser(560, 336, 200, 8); L.objs.push(o); after(.7, () => { o.on = false; });
      }
      if (!s.p && p.x > 1220 && p.x < 1300) { // tu sautes au bord du vide ? trop tard
        s.p = 1; SFX.troll(); const o = laser(1230, 372, 230, 8); L.objs.push(o); after(.8, () => { o.on = false; });
      }
    },
    tick(p, s) {
      if (!s.sw && p.x > 1700) { // balayage au ras du sol, trop rapide pour réagir
        s.sw = 1; SFX.troll(); L.objs.push(laser(p.x + 22 + 340, GY - 14, 60, 10, { vel:[-1400, 0] }));
      }
    },
  },
  { // 3-7 — portails
    world:3, name:'Portails', width:2400, intro:'Niveau 7 : suis les flèches.',
    build: () => [
      floor(0, 780), solid(740, 0, 40, GY), floor(780, 620), floor(1500, 520), solid(1980, 0, 40, GY),
      floor(2020, 380), spike(2040, GY - 20, 160), goal(2330),
      portal(600, { color:'#ff9f3d', label:'→', toR:[60, GY - 30], toL:[820, GY - 30],
        use:left => say(left ? 'Bien vu.' : 'Retour au départ 🙃', 1) }),
      portal(1100, { color:'#5ef2ff', label:'SORTIE', toR:[1440, 560], toL:[1180, GY - 30] }),
      portal(1880, { color:'#7dffb0', label:'→', toR:[2060, GY - 130], toL:[1820, GY - 30] }),
    ],
    tick() {},
  },
  { // 3-8 — oxygène
    world:3, name:'Oxygène', width:2400, intro:'Niveau 8 : les bulles donnent de l\'O₂.',
    build: () => [
      floor(0, 1200), floor(1320, 180), floor(1600, 800),
      solid(840, 350, 160, 16), bubble(910, 316), mine(1030, GY - 34),
      solid(1690, 350, 140, 16), mine(1750, 316), bubble(1860, GY - 34),
      goal(2320),
    ],
    tick(p, s, dt) {
      if (L.o2 === undefined) L.o2 = 6;
      L.o2 -= dt;
      if (!s.leak && p.x > 1950) { s.leak = 1; L.o2 -= 2.5; SFX.troll(); L.shake = .3; say('Fuite de combinaison ! 💨', 1); }
      if (L.o2 <= 0) die("Plus d'oxygène. 🫧");
    },
  },
  { // 3-9 — autodestruction
    world:3, name:'Autodestruction', width:2000, intro:'Niveau 9 : tu as 10 secondes. Large.',
    build: () => [
      floor(0, 700), floor(820, 400), floor(1320, 680),
      portal(1000, { color:'#5ef2ff', label:'SORTIE', toR:[60, GY - 30], toL:[940, GY - 30], use:l => l || say('Raccourci ! Vers le début. 🙃', 1) }),
      goal(1900),
    ],
    tick(p, s, dt) {
      if (!s.c && p.x > 200) { s.c = 1; s.e = 0; SFX.troll(); }
      if (s.c) {
        s.e += dt;
        const e = s.e;
        L.countdown = e < 4 ? 10 - Math.floor(e) : Math.max(1, 8 - Math.floor(e)); // 10 9 8 7 ... 4 3 2 1
        if (e >= 4 && !s.skip) { s.skip = 1; SFX.troll(); say('Euh, on a sauté quelques secondes.', 1); }
        if (e >= 7.8) { L.countdown = 0; L.flash = .5; die('BOUM. La station a explosé. 💥'); }
      }
      if (!s.m && p.x > 1450) { s.m = 1; dropMeteor(1520); }
    },
  },
  { // 3-10 — dernier décollage
    world:3, name:'Dernier décollage', width:3000, intro:'Dernier niveau ! Tu connais tout maintenant.',
    build: () => [
      zone(250, 510), floor(0, 400), floor(700, 600), floor(1400, 700), floor(2220, 780),
      clone(), haz(1050, 90, 90, GY - 90, { id:'beam', draw:'beam', inset:8, blink:[1.6, 0, .55], msg:'Enlevé par des aliens. 🛸' }),
      door(1900, { y:-380 }), goal(2860),
    ],
    onJump: lowGJump,
    tick(p, s, dt) {
      lowGTick(s, p, 250, 760);
      if (!s.a && p.x > 800) { s.a = 1; say('Clone activé 👥', 1); SFX.troll(); }
      if (!s.off && p.x > 1700) { s.off = 1; s.cloneOff = 1; say('Clone : batterie vide.', 1); }
      if (s.a) cloneTick(s, p, .8);
      if (!s.m && p.x > 1490) { s.m = 1; dropMeteor(1560); }
      const d = get('door');
      if (!s.sl && p.x > 1850) { s.sl = 1; moveTo(d, d.x, 0, 2500); SFX.troll(); after(.8, () => moveTo(d, d.x, -380, 900)); }
      rocketTick(s, p, 2650, dt);
    },
  },
);

const DEATH_MSGS3 = ["Dans l'espace, personne ne t'entend ragequit.", 'Houston, on a un problème.', 'Lol.', 'Skill issue.',
  'Petit pas pour l’homme, grosse chute pour toi.', '🚀💥', 'Le jeu est parfaitement équilibré.', 'Gravité : 1, toi : 0.', '👽', '🤡'];

const DEATH_MSGS2 = ['Le désert ne pardonne pas.', 'Du sable partout. Même là.', 'Lol.', 'Skill issue.', "Il fallait boire plus d'eau.",
  '🐪', 'Le jeu est parfaitement équilibré.', 'Respire. Pas trop, il y a du sable.', 'Les pigeons ont gagné.', '🤡'];

const DEATH_MSGS = ['Skill issue.', 'Lol.', "C'était prévisible.", 'Essaie encore 🙂', 'Même ma grand-mère...',
  'Tu y étais presque. Non.', 'Respire.', 'Ragequit ?', 'Le jeu est parfaitement équilibré.', 'Oups.',
  'Tu as vu venir celle-là ?', 'Chute de 200 étages.', 'La gravité gagne toujours.', 'Erreur 404 : talent introuvable.', 'Encore ?', 'Ce niveau est testé et approuvé.', '🤡'];

/* ---------------- État ---------------- */
const store = {
  get: (k, d) => { try { return +(localStorage.getItem('rq_' + k) ?? d); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('rq_' + k, v); } catch (e) {} },
};
const G = { scene:'title', lvl:store.get('lvl', 0), best:store.get('best', 0), deaths:store.get('deaths', 0), time:store.get('time', 0), tt:0 };
const worldOf = i => (LEVELS[i] && LEVELS[i].world) || 1;
let L = null, P = null, parts = [];

function startGame(fresh) {
  if (fresh) { G.lvl = 0; G.deaths = 0; G.time = 0; store.set('deaths', 0); store.set('time', 0); }
  loadLevel(G.lvl);
}

function loadLevel(i) {
  const D = LEVELS[i];
  G.lvl = i; store.set('lvl', i);
  if (i > G.best) { G.best = i; store.set('best', i); }
  L = { i, D, world:D.world || 1, objs:D.build(), s:{}, width:D.width, invert:false, grav:1, speedMul:1, jumpMul:1,
        wind:0, gmul:1, mirror:false, flipV:false, o2:undefined, countdown:undefined, overlay:null, ovT:0, t:0, msg:'', msgT:0, timers:[], camX:0, flash:0, shake:0 };
  P = { x:D.spawn || 60, y:GY - 30, w:22, h:30, vx:0, vy:0, ground:null, coy:0, jbuf:0, jHeld:true, face:1, dead:false, tp:0 };
  parts = [];
  G.scene = 'play';
  if (D.intro) say(D.intro, 2.2);
}

function die(msg) {
  if (P.dead) return;
  P.dead = true; G.deaths++; store.set('deaths', G.deaths); store.set('time', G.time | 0);
  SFX.die(); burst(P.x + 11, P.y + 15, ['#e8ecff', '#ff2e88', '#22e4ff']);
  G.scene = 'dead'; G.deadT = 1.2;
  const pool = L.world === 3 ? DEATH_MSGS3 : L.world === 2 ? DEATH_MSGS2 : DEATH_MSGS;
  G.deadMsg = msg || pool[Math.random() * pool.length | 0];
  L.shake = .3;
}

function nextLevel(o) {
  SFX.win(); burst(o.x + 15, o.y + 10, ['#5ef2ff', '#ff2e88', '#ffd27a', '#fff'], 50);
  G.scene = 'clear'; G.clearT = 1.1;
}

function fakeWin(o) {
  SFX.win(); G.scene = 'fakewin'; G.fwT = 2.8; G.fakeObj = o;
}

// Codes secrets (n'importe quand) :
//   ↑ ↑ ↓ ↓ ← → ← → B A  → monde 2
//   ↑ ↑ ↓ ↓ ← → ← → A B  → monde 3
// Les flèches sont lues par position (e.code), A et B par lettre tapée (e.key) pour marcher en AZERTY comme en QWERTY.
const CHEAT_ARROWS = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight'];
const CHEATS = [
  { keys:[...CHEAT_ARROWS, 'b', 'a'], lvl:10, msg:'Code secret ! Bienvenue dans le désert 🐪' },
  { keys:[...CHEAT_ARROWS, 'a', 'b'], lvl:20, msg:"Code secret ! Bienvenue dans l'espace 🚀" },
];
let cheatBuf = [];
function cheatCode(e) {
  const k = e.code.startsWith('Arrow') ? e.code : (e.key || '').toLowerCase();
  cheatBuf = [...cheatBuf, k].slice(-10);
  const c = CHEATS.find(c => c.keys.every((x, i) => cheatBuf[i] === x));
  if (!c) return false;
  cheatBuf = [];
  if (G.best < c.lvl) { G.best = c.lvl; store.set('best', c.lvl); }
  SFX.win();
  loadLevel(c.lvl);
  say(c.msg, 2.5);
  return true;
}

function onPress(c) {
  const go = c === 'Space' || c === 'Enter' || c === 'ArrowUp' || c === 'KeyW';
  if (G.scene === 'title') {
    if (c === 'KeyN') startGame(true);
    else if (c === 'Digit1' || c === 'Numpad1') loadLevel(0);
    else if ((c === 'Digit2' || c === 'Numpad2') && G.best >= 10) loadLevel(10);
    else if ((c === 'Digit3' || c === 'Numpad3') && G.best >= 20) loadLevel(20);
    else if (go) startGame(false);
    return;
  }
  if (G.scene === 'end') { if (go && G.endT <= 0) startGame(true); return; }
  if (c === 'Escape') { G.scene = 'title'; return; }
  if (G.scene === 'play' && c === 'KeyR') die('Abandon ? 🐔');
  if (G.scene === 'dead' && go && G.deadT < .8) loadLevel(L.i);
}

/* ---------------- Physique ---------------- */
function touchSolid(o) {
  if (!o.vis) { o.vis = true; o.revealed = true; SFX.bonk(); L.shake = .15; }
}

function updObjs(dt) {
  for (const o of L.objs) {
    const ox = o.x, oy = o.y;
    if (o.tx !== undefined) {
      const dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy), st = o.sp * dt;
      if (d <= st) { o.x = o.tx; o.y = o.ty; o.tx = undefined; }
      else { o.x += dx / d * st; o.y += dy / d * st; }
    }
    if (o.fall) { o.vy = (o.vy || 0) + GRAV * dt; o.y += o.vy * dt; if (o.y > H + 300) o.on = false; }
    if (o.k === 'crusher' && o.falling) {
      o.vy += 2600 * dt; o.y += o.vy * dt;
      if (o.y + o.h >= o.stop) {
        o.y = o.stop - o.h; o.falling = false; L.shake = .25; SFX.bonk();
        if (G.scene === 'play' && overlap(P, o, 2)) die();
        o.landed = true;
      }
    }
    if (o.vel) { o.x += o.vel[0] * dt; o.y += o.vel[1] * dt; }
    if (o.splat && o.on && L.objs.some(q => isSolid(q) && overlap(o, q))) {
      o.on = false;
      if (o.boom) { burst(o.x + o.w / 2, o.y + o.h, ['#ffb13d', '#ff5a3d', '#6b4a3a'], 24); L.shake = .3; SFX.bonk(); }
      else burst(o.x + 6, o.y + 6, ['#f4f1e4', '#cfc9b0'], 8);
    }
    if (o.osc) { const q = o.osc; o.x = q.x0 + Math.sin(L.t * q.f + (q.ph || 0)) * (q.ax || 0); o.y = (q.y0 ?? o.y) + Math.sin(L.t * q.f + (q.ph || 0)) * (q.ay || 0); }
    if (o.blink) {
      const [per, phase, duty = .6] = o.blink, ph = (L.t + phase) % per;
      o.on = ph < per * duty; o.warn = o.on && ph > per * duty * .7; o.pre = !o.on && ph > per - .25;
    }
    o.dx = o.x - ox; o.dy = o.y - oy;
  }
}

function updPlayer(dt) {
  const p = P, i = input();
  if (p.tp > 0) p.tp -= dt;
  let dir = (i.r ? 1 : 0) - (i.l ? 1 : 0);
  if (L.invert) dir = -dir;
  if (dir) p.face = dir;

  // une porte de sas qui se referme sur toi ne te pousse pas : elle t'écrase
  for (const o of L.objs) if (o.door && isSolid(o) && overlap(p, o, 2)) return die('Écrasé par la porte du sas. 🚪');

  // porté par la plateforme
  if (p.ground) {
    if (!p.ground.on) p.ground = null;
    else { p.x += p.ground.dx || 0; p.y += p.ground.dy || 0; }
  }

  const ice = p.ground && p.ground.ice;
  const max = SPEED * L.speedMul;
  const acc = (ice ? 700 : p.ground ? 2600 : 1800) * L.speedMul;
  const fr = (ice ? 220 : p.ground ? 2600 : 900) * L.speedMul;
  if (dir) { p.vx += dir * acc * dt; if (Math.abs(p.vx) > max) p.vx = Math.sign(p.vx) * max; }
  else { const d = fr * dt; p.vx = Math.abs(p.vx) <= d ? 0 : p.vx - Math.sign(p.vx) * d; }

  // saut (buffer + coyote time)
  const pressed = i.j && !p.jHeld; p.jHeld = i.j;
  p.jbuf = pressed ? .12 : p.jbuf - dt;
  p.coy = p.ground ? .1 : p.coy - dt;
  if (p.jbuf > 0 && p.coy > 0) {
    p.vy = -JUMP * L.jumpMul * L.grav; p.jbuf = 0; p.coy = 0; p.ground = null;
    SFX.jump();
    if (L.D.onJump) L.D.onJump(p, L.s);
    for (const b of L.objs) if (b.k === 'bird' && b.active) birdSnipe(b, p);
  }
  const rising = p.vy * L.grav < 0;
  p.vy += GRAV * L.grav * L.gmul * dt * (rising && !i.j ? 2.2 : 1);
  if (Math.abs(p.vy) > 1100) p.vy = Math.sign(p.vy) * 1100;

  // axe X
  p.x += (p.vx + L.wind) * dt;
  // On ne coupe la vitesse que si elle va VERS le bord/mur : sinon le vent
  // te recolle au mur à chaque image et tu ne peux plus jamais accélérer.
  if (p.x < 0) { p.x = 0; if (p.vx < 0) p.vx = 0; }
  if (p.x + p.w > L.width) { p.x = L.width - p.w; if (p.vx > 0) p.vx = 0; }
  for (const o of L.objs) if (isSolid(o) && overlap(p, o, .01)) {
    touchSolid(o);
    const pl = p.x + p.w - o.x, pr = o.x + o.w - p.x;
    if (pl < pr) { p.x = o.x - p.w; if (p.vx > 0) p.vx = 0; }
    else { p.x = o.x + o.w; if (p.vx < 0) p.vx = 0; }
  }

  // axe Y
  p.y += p.vy * dt;
  p.ground = null;
  for (const o of L.objs) if (isSolid(o) && overlap(p, o, .01)) {
    touchSolid(o);
    const up = p.y + p.h - o.y, down = o.y + o.h - p.y;
    if (up < down) { p.y = o.y - p.h; if (L.grav > 0) p.ground = o; if (p.vy > 0) p.vy = 0; }
    else { p.y = o.y + o.h; if (L.grav < 0) p.ground = o; if (p.vy < 0) p.vy = 0; }
  }

  // coincé dans un bloc = écrasé
  for (const o of L.objs) if (isSolid(o) && overlap(p, o, 3)) return die('Écrasé comme une crêpe. 🥞');

  // dangers / objectifs
  for (const o of L.objs) {
    if (!o.on) continue;
    if (o.k === 'spike' && overlap(p, { x:o.x + 3, y:o.y + 4, w:o.w - 6, h:o.h - 8 })) return die();
    if (o.k === 'crusher' && !o.landed && overlap(p, o, 2)) return die();
    if (o.k === 'haz' && overlap(p, o, o.inset)) return die(o.msg);
    if (o.k === 'item' && overlap(p, o)) { o.on = false; SFX.item(); o.get(o); }
    if (o.k === 'portal' && p.tp <= 0 && overlap(p, o, 4)) {
      const to = p.vx < 0 ? o.toL : o.toR;
      if (to) { p.x = to[0]; p.y = to[1]; p.tp = .4; SFX.item(); burst(p.x + 11, p.y + 15, ['#5ef2ff', '#ff9f3d', '#fff'], 16); if (o.use) o.use(p.vx < 0); }
    }
    if (o.k === 'goal' && o.deadly && overlap(p, o, 2)) return die('Écrasé par une fusée. 🚀');
    if (o.k === 'goal' && overlap(p, o, 2)) return o.fake ? fakeWin(o) : nextLevel(o);
  }
  if (p.y > H + 60 || p.y < -260) die();
}

/* ---------------- Particules ---------------- */
function burst(x, y, cols, n = 30) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * 6.28, s = 100 + Math.random() * 350;
    parts.push({ x, y, vx:Math.cos(a) * s, vy:Math.sin(a) * s - 150, l:.6 + Math.random() * .6, c:cols[k % cols.length], r:3 + Math.random() * 4 });
  }
}
function updParts(dt) {
  for (const q of parts) { q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.l -= dt; }
  parts = parts.filter(q => q.l > 0);
}

/* ---------------- Boucle ---------------- */
function step(dt) {
  G.tt += dt;
  if (G.scene === 'title') return;
  if (G.scene === 'end') { G.endT -= dt; return updParts(dt); }
  if (G.scene === 'fakewin') {
    G.fwT -= dt;
    if (G.fwT <= 0) {
      const o = G.fakeObj; o.on = false; o.vis = false;
      L.objs.push(spike(o.x - 15, GY - 20, 60));
      G.scene = 'play'; SFX.troll(); die('Haha. Non. 🙃');
    }
    return;
  }
  L.t += dt;
  if (G.scene === 'play') G.time += dt;
  if (L.msgT > 0) L.msgT -= dt;
  if (L.shake > 0) L.shake -= dt;
  if (L.flash > 0) L.flash -= dt;
  if (L.ovT > 0) { L.ovT -= dt; if (L.ovT <= 0) L.overlay = null; }
  for (const tm of L.timers.slice()) {
    tm.t -= dt;
    if (tm.t <= 0) { L.timers.splice(L.timers.indexOf(tm), 1); tm.fn(); }
  }
  updObjs(dt);
  if (G.scene === 'play') {
    updPlayer(dt);
    if (G.scene === 'play' && L.D.tick) L.D.tick(P, L.s, dt);
  } else if (G.scene === 'dead') {
    G.deadT -= dt; if (G.deadT <= 0) loadLevel(L.i);
  } else if (G.scene === 'clear') {
    G.clearT -= dt;
    if (G.clearT <= 0) {
      if (L.i + 1 < LEVELS.length) loadLevel(L.i + 1);
      else { G.scene = 'end'; G.endT = 1.5; store.set('lvl', 0); store.set('time', G.time | 0); SFX.win(); }
    }
  }
  updParts(dt);
  const target = Math.max(0, Math.min(L.width - W, P.x + 11 - W / 2));
  L.camX += (target - L.camX) * Math.min(1, dt * 8);
}

let last = performance.now(), accT = 0;
const DT = 1 / 120;
function frame(now) {
  accT += Math.min(.05, (now - last) / 1000); last = now;
  while (accT >= DT) { step(DT); accT -= DT; }
  draw();
  requestAnimationFrame(frame);
}

/* ---------------- Rendu ---------------- */
const FONT = '"Orbitron", system-ui, sans-serif';
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// Skyline en 3 plans (parallaxe), généré une fois
const PERIOD = 1400;
const SKY = [
  { z:.12, col:'#1a1240', win:'#ff5fa8', min:120, max:260 },
  { z:.3,  col:'#211a55', win:'#5ef2ff', min:80,  max:220 },
  { z:.55, col:'#2c1f66', win:'#ffd27a', min:40,  max:170 },
].map((ly, li) => {
  const b = [];
  for (let x = 0; x < PERIOD;) {
    const w = 40 + hash(x, li) * 80, h = ly.min + hash(li, x) * (ly.max - ly.min);
    const wins = [];
    for (let wy = 12; wy < h - 6; wy += 14) for (let wx = 6; wx < w - 6; wx += 10)
      if (hash(x + wx, wy + li) > .78) wins.push(wx, wy);
    b.push({ x, w, h, wins, sign:hash(x * 3, li) > .82, spire:hash(x, li * 7) > .75 });
    x += w + 4 + hash(x * 2, li) * 20;
  }
  return { ...ly, b };
});
const CARS = Array.from({ length:7 }, (_, i) => ({ y:90 + hash(i, 1) * 170, sp:(80 + hash(i, 2) * 160) * (i % 2 ? 1 : -1), o:hash(i, 3) * 2000, c:i % 2 ? '#ff5fa8' : '#5ef2ff' }));

function txt(s, x, y, size, col, al = 'center') {
  ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = al; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size / 5); ctx.strokeStyle = '#05060f';
  ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
}

function glowLine(x, y, w, h, col, blur = 12) {
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.fillStyle = col; ctx.fillRect(x, y, w, h); ctx.restore();
}

function drawBG(cam) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#05041a'); g.addColorStop(.55, '#1d0b3d'); g.addColorStop(1, '#4a1252');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // soleil néon rayé
  const sx = W * .7 - cam * .04, sy = 250;
  const sg = ctx.createLinearGradient(0, sy - 110, 0, sy + 110);
  sg.addColorStop(0, '#ffd27a'); sg.addColorStop(1, '#ff2e88');
  ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, 110, 0, 7); ctx.clip();
  ctx.fillStyle = sg; ctx.fillRect(sx - 110, sy - 110, 220, 220);
  ctx.fillStyle = '#1d0b3d';
  for (let k = 0; k < 7; k++) ctx.fillRect(sx - 110, sy + 10 + k * 15, 220, 2 + k * 1.3);
  ctx.restore();
  // voitures volantes
  for (const c of CARS) {
    const x = (((c.o + G.tt * c.sp - cam * .25) % (W + 200)) + W + 200) % (W + 200) - 100;
    glowLine(x, c.y, 14, 2, c.c, 8);
  }
  // immeubles
  for (const ly of SKY) {
    const off = ((cam * ly.z) % PERIOD + PERIOD) % PERIOD;
    for (const rep of [0, PERIOD]) for (const b of ly.b) {
      const x = b.x - off + rep;
      if (x > W || x + b.w < 0) continue;
      const top = H - 40 - b.h;
      ctx.fillStyle = ly.col; ctx.fillRect(x, top, b.w, b.h + 40);
      if (b.spire) ctx.fillRect(x + b.w / 2 - 1, top - 24, 2, 24);
      ctx.fillStyle = ly.win; ctx.globalAlpha = .55;
      for (let k = 0; k < b.wins.length; k += 2) ctx.fillRect(x + b.wins[k], top + b.wins[k + 1], 4, 6);
      ctx.globalAlpha = 1;
      if (b.sign) glowLine(x + 4, top + 16, 3, Math.min(60, b.h - 30), ly.win, 10);
    }
  }
}

function drawSpike(o) {
  if (L && L.world === 3) return drawSpikeSpace(o);
  if (L && L.world === 2) return drawSpikeDesert(o);
  if (!o.vis) return;
  const n = Math.max(1, Math.round(o.w / 20)), sw = o.w / n;
  ctx.save();
  ctx.fillStyle = '#3a4466'; ctx.strokeStyle = '#ff2e88'; ctx.lineWidth = 2;
  ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 6 + Math.sin(L.t * 20 + o.x) * 4;
  for (let k = 0; k < n; k++) {
    const x = o.x + k * sw; ctx.beginPath();
    if (o.dir === 'up') { ctx.moveTo(x, o.y + o.h); ctx.lineTo(x + sw / 2, o.y); ctx.lineTo(x + sw, o.y + o.h); }
    else { ctx.moveTo(x, o.y); ctx.lineTo(x + sw / 2, o.y + o.h); ctx.lineTo(x + sw, o.y); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawBuilding(o) {
  const dark = L.D.dark;
  ctx.fillStyle = o.ice ? '#17324a' : '#121829'; ctx.fillRect(o.x, o.y, o.w, o.h);
  // fenêtres
  for (let wy = o.y + 22, r = 0; wy < o.y + o.h - 6; wy += 22, r++)
    for (let wx = o.x + 10; wx < o.x + o.w - 14; wx += 18) {
      const h = hash(wx, wy);
      ctx.fillStyle = o.ice ? (h > .3 ? '#9feaff' : '#2a5470')
        : dark ? '#1a2036'
        : h > .62 ? (h > .85 ? '#5ef2ff' : '#ffd27a') : '#1f2742';
      ctx.fillRect(wx, wy, 9, 11);
    }
  // piliers
  ctx.fillStyle = '#0a0e1c';
  for (let px = o.x + 170; px < o.x + o.w - 20; px += 170) ctx.fillRect(px, o.y + 10, 4, o.h);
  // rebord du toit
  ctx.fillStyle = o.ice ? '#cfefff' : '#2a3352'; ctx.fillRect(o.x, o.y, o.w, 9);
  glowLine(o.x, o.y, o.w, 2, o.ice ? '#ffffff' : '#22e4ff');
}

function drawSolid(o) {
  if (L && L.world === 3) return drawSolidSpace(o);
  if (L && L.world === 2) return drawSolidDesert(o);
  if (!o.vis) return;
  ctx.save();
  if (o.blink) { if (!o.on) ctx.globalAlpha = .15; else if (o.warn) ctx.globalAlpha = (L.t * 14 | 0) % 2 ? .4 : 1; }
  if (o.revealed) { // caisse holographique
    ctx.fillStyle = 'rgba(94,242,255,.25)'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#5ef2ff'; ctx.lineWidth = 2; ctx.strokeRect(o.x + 1, o.y + 1, o.w - 2, o.h - 2);
    txt('?', o.x + o.w / 2, o.y + o.h / 2 + 1, 16, '#5ef2ff');
  } else if (o.ceil) { // poutres
    ctx.fillStyle = '#1c2340'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#2f3a63'; ctx.lineWidth = 3; ctx.beginPath();
    for (let x = o.x; x < o.x + o.w; x += 30) { ctx.moveTo(x, o.y); ctx.lineTo(x + 15, o.y + o.h - 6); ctx.lineTo(x + 30, o.y); }
    ctx.stroke();
    glowLine(o.x, o.y + o.h - 3, o.w, 3, '#ff2e88');
  } else if (o.h > 30) {
    drawBuilding(o);
  } else { // plateforme volante
    ctx.fillStyle = '#2b3558'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#3c4a78'; ctx.fillRect(o.x, o.y, o.w, 6);
    glowLine(o.x, o.y, o.w, 2, '#5ef2ff');
    const f = 6 + Math.sin(L.t * 30 + o.x) * 3;
    ctx.fillStyle = '#ff5fa8';
    for (const tx of [o.x + 14, o.x + o.w - 24]) {
      ctx.beginPath(); ctx.moveTo(tx, o.y + o.h); ctx.lineTo(tx + 5, o.y + o.h + f); ctx.lineTo(tx + 10, o.y + o.h); ctx.fill();
    }
  }
  ctx.restore();
}

function drawCrusher(o) {
  const bh = o.h - 12;
  ctx.fillStyle = '#3a4466'; ctx.fillRect(o.x + o.w / 2 - 5, 0, 10, o.y);
  ctx.fillStyle = '#2b3558'; ctx.fillRect(o.x, o.y, o.w, bh);
  ctx.save(); ctx.beginPath(); ctx.rect(o.x, o.y, o.w, 8); ctx.clip();
  for (let x = o.x - 10; x < o.x + o.w; x += 14) {
    ctx.fillStyle = '#ffd23f'; ctx.beginPath();
    ctx.moveTo(x, o.y + 8); ctx.lineTo(x + 7, o.y); ctx.lineTo(x + 14, o.y); ctx.lineTo(x + 7, o.y + 8); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#05060f'; ctx.lineWidth = 3; ctx.strokeRect(o.x, o.y, o.w, bh);
  glowLine(o.x + 12, o.y + 20, o.w - 24, 7, '#ff2e88', 14); // visière rouge
  ctx.fillStyle = '#fff'; ctx.fillRect(o.x + 18 + (P.x > o.x ? 20 : 0), o.y + 21, 8, 5);
  ctx.fillStyle = '#c8d0e8';
  for (let k = 0; k < 5; k++) {
    const x = o.x + k * o.w / 5; ctx.beginPath();
    ctx.moveTo(x, o.y + bh); ctx.lineTo(x + o.w / 10, o.y + o.h); ctx.lineTo(x + o.w / 5, o.y + bh); ctx.fill();
  }
}

function drawGoal(o) {
  if (L && L.world === 3) return drawGoalSpace(o);
  if (L && L.world === 2) return drawGoalDesert(o);
  if (!o.vis) return;
  ctx.save();
  ctx.fillStyle = '#3a4466'; ctx.fillRect(o.x - 4, o.y + o.h - 6, 30, 6);
  glowLine(o.x - 4, o.y + o.h - 7, 30, 2, '#5ef2ff');
  ctx.fillStyle = '#c8d0e8'; ctx.fillRect(o.x + 3, o.y, 4, o.h);
  const w = Math.sin(L.t * 6) * 4;
  ctx.globalAlpha = .75 + Math.sin(L.t * 25) * .15;
  ctx.shadowColor = '#5ef2ff'; ctx.shadowBlur = 16; ctx.fillStyle = '#5ef2ff';
  ctx.beginPath(); ctx.moveTo(o.x + 7, o.y + 2); ctx.lineTo(o.x + 36 + w, o.y + 13); ctx.lineTo(o.x + 7, o.y + 26); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#ff2e88'; ctx.shadowColor = '#ff2e88';
  ctx.beginPath(); ctx.arc(o.x + 5, o.y, 4, 0, 7); ctx.fill();
  ctx.restore();
}

function drawItem(o) {
  if (!o.on) return;
  if (L.world === 3) return drawBubble(o);
  const b = Math.sin(L.t * 4) * 3, cx = o.x + 13, cy = o.y + 13 + b;
  ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 14);
  g.addColorStop(0, '#fff6c2'); g.addColorStop(1, '#ffb02e');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.fill();
  ctx.restore();
  ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(o.icon, cx, cy + 1);
}

function drawPlayer() {
  if (L && L.world === 3) return drawPlayerSpace();
  if (L && L.world === 2) return drawPlayerDesert();
  const p = P; if (p.dead) return;
  ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
  if (L.grav < 0) ctx.scale(1, -1);
  // écharpe
  const wave = Math.sin(L.t * 18) * 3;
  ctx.fillStyle = '#ff2e88';
  ctx.fillRect(-p.face * 11 - (p.face > 0 ? 12 : 0), -4 + wave, 12, 4);
  // corps
  ctx.fillStyle = '#e8ecff'; ctx.fillRect(-11, -15, 22, 30);
  ctx.fillStyle = '#2b3558'; ctx.fillRect(-11, 6, 22, 9);
  ctx.strokeStyle = '#05060f'; ctx.lineWidth = 2; ctx.strokeRect(-11, -15, 22, 30);
  // visière
  ctx.shadowColor = '#22e4ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#22e4ff';
  ctx.fillRect(p.face > 0 ? -4 : -10, -9, 14, 6);
  ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.fillRect(p.face > 0 ? 5 : -9, -8, 3, 2);
  ctx.restore();
}

/* ---------------- Rendu : monde 2 (désert) ---------------- */
const MESAS = Array.from({ length:9 }, (_, i) => ({ x:i * 230 + hash(i, 9) * 80, w:90 + hash(i, 4) * 120, h:50 + hash(i, 5) * 90 }));
const DUST = Array.from({ length:50 }, (_, i) => ({ x:hash(i, 11) * W, y:hash(i, 12) * H, s:.5 + hash(i, 13) }));

function drawBGDesert(cam) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d9a066'); g.addColorStop(.5, '#f0c890'); g.addColorStop(1, '#f6dcae');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // soleil voilé
  const sg = ctx.createRadialGradient(W * .78, 70, 10, W * .78, 70, 260);
  sg.addColorStop(0, 'rgba(255,250,235,.9)'); sg.addColorStop(1, 'rgba(255,250,235,0)');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
  // deux lunes pâles
  ctx.fillStyle = 'rgba(255,248,235,.75)';
  ctx.beginPath(); ctx.arc(W * .22 - cam * .02, 95, 30, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(W * .22 - cam * .02 + 52, 70, 11, 0, 7); ctx.fill();
  // vaisseau monolithe au loin
  const mx = W * .55 - cam * .05;
  ctx.fillStyle = 'rgba(70,52,40,.55)';
  ctx.beginPath(); ctx.moveTo(mx, 150); ctx.lineTo(mx + 220, 150); ctx.lineTo(mx + 200, 176); ctx.lineTo(mx + 20, 176); ctx.fill();
  // mesas
  const off = ((cam * .1) % 2070 + 2070) % 2070;
  ctx.fillStyle = '#c98f5e';
  for (const rep of [0, 2070]) for (const m of MESAS) {
    const x = m.x - off + rep; if (x > W || x + m.w < -40) continue;
    ctx.beginPath(); ctx.moveTo(x - 30, 330); ctx.lineTo(x, 330 - m.h); ctx.lineTo(x + m.w, 330 - m.h); ctx.lineTo(x + m.w + 30, 330); ctx.fill();
  }
  // dunes
  const dune = (z, base, amp, col) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) { const u = x + cam * z; ctx.lineTo(x, base + Math.sin(u * .006) * amp + Math.sin(u * .017) * amp * .35); }
    ctx.lineTo(W, H); ctx.fill();
  };
  dune(.2, 340, 22, '#e3aa6c'); dune(.4, 385, 28, '#d69455');
  // poussière
  ctx.fillStyle = 'rgba(255,240,210,.5)';
  for (const d of DUST) ctx.fillRect(((d.x - G.tt * 30 * d.s - cam * .3 * d.s) % W + W) % W, (d.y + Math.sin(G.tt + d.x) * 6), 2, 2);
}

function drawSolidDesert(o) {
  if (!o.vis) return;
  ctx.save();
  if (o.mirage) { ctx.globalAlpha = .85 + Math.sin(L.t * 4 + o.x) * .1; ctx.translate(Math.sin(L.t * 3 + o.y) * 2, 0); }
  if (o.revealed) {
    ctx.fillStyle = '#d9a521'; ctx.fillRect(o.x, o.y, o.w, o.h);
    txt('?', o.x + o.w / 2, o.y + o.h / 2 + 1, 16, '#fff');
  } else if (o.ship) { // navette à ailes battantes
    ctx.fillStyle = '#5b5148'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#7d7062'; ctx.fillRect(o.x, o.y, o.w, 5);
    ctx.fillStyle = '#9fd7ff'; ctx.fillRect(o.x + o.w - 30, o.y + 6, 22, 8);
    const f = Math.sin(L.t * 40) * 10;
    ctx.strokeStyle = 'rgba(90,80,70,.8)'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(o.x + 10, o.y + 6); ctx.lineTo(o.x - 40, o.y + 2 + f);
    ctx.moveTo(o.x + o.w - 10, o.y + 6); ctx.lineTo(o.x + o.w + 40, o.y + 2 - f); ctx.stroke();
  } else if (o.face) { // mur méchant
    ctx.fillStyle = '#a8693a'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#8d5529'; for (let y = o.y + 20; y < o.y + o.h; y += 26) ctx.fillRect(o.x, y, o.w, 3);
    const cy = Math.max(o.y + 18, Math.min(o.y + o.h - 30, GY - 90)), cx = o.x + o.w / 2;
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 22, cy, 14, 12); ctx.fillRect(cx + 8, cy, 14, 12);
    ctx.fillStyle = '#000'; ctx.fillRect(cx - 16, cy + 4, 6, 7); ctx.fillRect(cx + 14, cy + 4, 6, 7);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(cx - 24, cy - 6); ctx.lineTo(cx - 6, cy); ctx.moveTo(cx + 24, cy - 6); ctx.lineTo(cx + 6, cy);
    ctx.moveTo(cx - 12, cy + 24); ctx.lineTo(cx + 12, cy + 24); ctx.stroke();
  } else if (o.rock) {
    ctx.fillStyle = '#8c6a4f'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#a37f60'; ctx.fillRect(o.x, o.y, o.w, 6);
    ctx.strokeStyle = '#6e523c'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(o.x + o.w * .3, o.y + 6); ctx.lineTo(o.x + o.w * .4, o.y + 22); ctx.lineTo(o.x + o.w * .32, o.y + 34); ctx.stroke();
  } else if (o.h > 30) { // falaise de grès + sable
    ctx.fillStyle = '#b9763f'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#a3652f';
    for (let y = o.y + 26, r = 0; y < o.y + o.h; y += 18, r++) ctx.fillRect(o.x, y + Math.sin(r) * 2, o.w, 4);
    ctx.fillStyle = o.sand ? '#f2c98a' : '#e8b46e'; ctx.fillRect(o.x, o.y, o.w, 12);
    ctx.strokeStyle = 'rgba(150,100,50,.35)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let x = o.x + 8; x < o.x + o.w - 10; x += 26) { ctx.moveTo(x, o.y + 7); ctx.quadraticCurveTo(x + 6, o.y + 3, x + 14, o.y + 7); }
    ctx.stroke();
  } else { // dalle de pierre
    ctx.fillStyle = '#c2814a'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#e8b46e'; ctx.fillRect(o.x, o.y, o.w, 6);
  }
  ctx.restore();
}

function drawSpikeDesert(o) {
  if (!o.vis) return;
  const n = Math.max(1, Math.round(o.w / 20)), sw = o.w / n;
  ctx.fillStyle = '#efe2c4'; ctx.strokeStyle = '#7a4f2a'; ctx.lineWidth = 2;
  for (let k = 0; k < n; k++) {
    const x = o.x + k * sw; ctx.beginPath();
    if (o.dir === 'up') { ctx.moveTo(x, o.y + o.h); ctx.lineTo(x + sw / 2, o.y); ctx.lineTo(x + sw, o.y + o.h); }
    else { ctx.moveTo(x, o.y); ctx.lineTo(x + sw / 2, o.y + o.h); ctx.lineTo(x + sw, o.y); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function drawGoalDesert(o) {
  if (!o.vis) return;
  ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
  ctx.fillStyle = '#5a4030'; ctx.fillRect(o.x + 3, o.y, 4, o.h);
  ctx.fillStyle = '#3d2b1f'; ctx.beginPath(); ctx.moveTo(o.x + 1, o.y); ctx.lineTo(o.x + 5, o.y - 10); ctx.lineTo(o.x + 9, o.y); ctx.fill();
  const w = Math.sin(L.t * 6) * 5;
  ctx.fillStyle = '#d9682b'; ctx.beginPath();
  ctx.moveTo(o.x + 7, o.y + 2); ctx.quadraticCurveTo(o.x + 22, o.y + 6 + w, o.x + 38, o.y + 4);
  ctx.lineTo(o.x + 38, o.y + 26); ctx.quadraticCurveTo(o.x + 22, o.y + 28 + w, o.x + 7, o.y + 24); ctx.fill();
  ctx.restore();
}

function drawPlayerDesert() {
  const p = P; if (p.dead) return;
  ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
  if (L.grav < 0) ctx.scale(1, -1);
  const wave = Math.sin(L.t * 14) * 3;
  ctx.fillStyle = '#c9a77a'; // pan de cape
  ctx.beginPath(); ctx.moveTo(-p.face * 9, -6); ctx.lineTo(-p.face * 24, 8 + wave); ctx.lineTo(-p.face * 9, 12); ctx.fill();
  ctx.fillStyle = '#7b6650'; ctx.fillRect(-11, -15, 22, 30);
  ctx.fillStyle = '#5e4d3c'; ctx.fillRect(-11, -15, 22, 8);
  ctx.fillStyle = '#3d3128'; ctx.fillRect(-11, -2, 22, 5);
  ctx.strokeStyle = '#2a2018'; ctx.lineWidth = 2; ctx.strokeRect(-11, -15, 22, 30);
  ctx.shadowColor = '#4fb8ff'; ctx.shadowBlur = 8; ctx.fillStyle = '#4fb8ff';
  const ex = p.face * 2; ctx.fillRect(-6 + ex, -9, 4, 4); ctx.fillRect(3 + ex, -9, 4, 4);
  ctx.restore();
}

function drawHaz(o) {
  if (L.world === 3 && drawHazSpace(o)) return;
  if (!o.on || !o.vis) return;
  const { x, y, w, h } = o;
  if (o.draw === 'cactus') {
    ctx.fillStyle = '#5d8a3a'; ctx.strokeStyle = '#3d5e24'; ctx.lineWidth = 2;
    ctx.fillRect(x + 7, y, 10, h); ctx.strokeRect(x + 7, y, 10, h);
    ctx.fillRect(x, y + 14, 7, 6); ctx.fillRect(x, y + 6, 5, 12);
    ctx.fillRect(x + 17, y + 22, 7, 6); ctx.fillRect(x + 19, y + 12, 5, 14);
    ctx.fillStyle = '#f4f0d0'; for (let k = 4; k < h; k += 8) { ctx.fillRect(x + 5, y + k, 2, 1); ctx.fillRect(x + 17, y + k + 4, 2, 1); }
  } else if (o.draw === 'poop') {
    ctx.fillStyle = '#f4f1e4'; ctx.beginPath(); ctx.ellipse(x + 6, y + 7, 6, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#6b6a5a'; ctx.beginPath(); ctx.arc(x + 6, y + 6, 2.5, 0, 7); ctx.fill();
  } else if (o.draw === 'tumble') {
    ctx.save(); ctx.translate(x + 15, y + 15 - Math.abs(Math.sin(L.t * 8)) * 6); ctx.rotate(-L.t * 8);
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.ellipse(0, 0, 15, 6 + k, k, 0, 7); ctx.stroke(); }
    ctx.restore();
  } else if (o.draw === 'worm') {
    ctx.fillStyle = '#a07a55'; ctx.fillRect(x, y + 20, w, h);
    ctx.fillStyle = '#8a6646'; for (let k = y + 40; k < y + h; k += 22) ctx.fillRect(x, k, w, 6);
    ctx.fillStyle = '#3a1f14'; ctx.beginPath(); ctx.ellipse(x + w / 2, y + 22, w / 2, 18, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f0e6cf';
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; ctx.fillRect(x + w / 2 + Math.cos(a) * (w / 2 - 8) - 2, y + 22 + Math.sin(a) * 12 - 3, 4, 7); }
  } else if (o.draw === 'bigworm') {
    ctx.fillStyle = '#a07a55'; ctx.fillRect(x - 900, y + 40, 900 + w / 2, h - 80);
    ctx.fillStyle = '#8a6646'; for (let k = x - 900; k < x + w / 2; k += 46) ctx.fillRect(k, y + 40, 10, h - 80);
    ctx.fillStyle = '#a07a55'; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a1f14'; ctx.beginPath(); ctx.ellipse(x + w / 2 + 30, y + h / 2, w / 2 - 40, h / 2 - 30, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f0e6cf';
    for (let r = 0; r < 2; r++) for (let k = 0; k < 18; k++) {
      const a = k / 18 * 6.28 + r * .17, rx = w / 2 - 50 - r * 30, ry = h / 2 - 40 - r * 30;
      const tx = x + w / 2 + 30 + Math.cos(a) * rx, ty = y + h / 2 + Math.sin(a) * ry;
      ctx.beginPath(); ctx.moveTo(tx - 5, ty); ctx.lineTo(tx - Math.cos(a) * 18, ty - Math.sin(a) * 18); ctx.lineTo(tx + 5, ty); ctx.fill();
    }
  }
}

function drawBird(o) {
  if (!o.on) return;
  ctx.save(); ctx.translate(o.x + 17, o.y + 10); ctx.scale(o.face, 1);
  const f = Math.sin(L.t * 25) * 8;
  ctx.fillStyle = '#7d848c'; ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(-14, -8 - f); ctx.lineTo(4, -2); ctx.fill();
  ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#6b7178'; ctx.beginPath(); ctx.arc(12, -5, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#5bbf8a'; ctx.fillRect(7, -2, 6, 3);
  ctx.fillStyle = '#f0a030'; ctx.beginPath(); ctx.moveTo(17, -6); ctx.lineTo(22, -4); ctx.lineTo(17, -3); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillRect(13, -8, 3, 3); ctx.fillStyle = '#000'; ctx.fillRect(14, -7, 2, 2);
  ctx.restore();
}

function drawSign(o) {
  if (!o.on) return;
  ctx.font = `900 11px ${FONT}`;
  const tw = ctx.measureText(o.text).width + 14;
  if (L.world === 3) { // panneau holographique
    ctx.fillStyle = '#3a425c'; ctx.fillRect(o.x - 2, o.y + 10, 4, GY - o.y - 10);
    ctx.fillStyle = 'rgba(20,40,70,.85)'; ctx.fillRect(o.x - tw / 2, o.y - 10, tw, 22);
    ctx.strokeStyle = '#5ef2ff'; ctx.lineWidth = 2; ctx.strokeRect(o.x - tw / 2, o.y - 10, tw, 22);
    ctx.fillStyle = '#7dffb0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.text, o.x, o.y + 1);
    return;
  }
  ctx.fillStyle = '#5a4030'; ctx.fillRect(o.x - 2, o.y + 10, 4, GY - o.y - 10);
  ctx.fillStyle = '#e2c28c'; ctx.fillRect(o.x - tw / 2, o.y - 10, tw, 22);
  ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 2; ctx.strokeRect(o.x - tw / 2, o.y - 10, tw, 22);
  ctx.fillStyle = '#3d2b1f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.text, o.x, o.y + 1);
}

function drawWind() {
  if (!L.wind) return;
  ctx.strokeStyle = 'rgba(255,235,200,.55)'; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let i = 0; i < 45; i++) {
    const x = ((hash(i, 21) * W + L.t * L.wind * 5) % W + W) % W, y = hash(i, 22) * H;
    ctx.moveTo(x, y); ctx.lineTo(x - Math.sign(L.wind) * (14 + Math.abs(L.wind) / 10), y);
  }
  ctx.stroke();
}

function drawOverlay() {
  if (L.overlay === 'pause') {
    ctx.fillStyle = 'rgba(10,8,20,.9)'; ctx.fillRect(0, 0, W, H);
    txt('⏸ PAUSE', W / 2, H / 2 - 30, 60, '#fff');
    txt('Appuie sur ÉCHAP pour reprendre', W / 2, H / 2 + 30, 18, '#ffd27a');
  } else if (L.overlay === 'crash') {
    ctx.fillStyle = '#1d4fb8'; ctx.fillRect(0, 0, W, H);
    ctx.font = `200 110px system-ui`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
    ctx.fillText(':(', 90, 200);
    ctx.font = `400 24px system-ui`;
    ctx.fillText('RAGEQUIT a rencontré un problème et doit redémarrer.', 90, 270);
    ctx.fillText(`Collecte des informations d'erreur : ${Math.min(100, (1.4 - L.ovT) / 1.4 * 100 | 0)} %`, 90, 320);
  }
}

const STARS = Array.from({ length:150 }, (_, i) => ({ x:hash(i, 31) * W * 4, y:hash(i, 32) * 300, z:.02 + hash(i, 33) * .1, r:hash(i, 34) > .85 ? 2 : 1, a:.35 + hash(i, 35) * .65 }));
/* ---------------- Rendu : monde 3 (espace) ---------------- */
function drawBGSpace(cam) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#02030a'); g.addColorStop(.6, '#0a0f2a'); g.addColorStop(1, '#170b30');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // nébuleuses
  for (const [nx, ny, r, c] of [[300, 160, 260, '120,60,200'], [760, 330, 300, '20,140,170'], [1300, 120, 240, '200,60,140']]) {
    const x = ((nx - cam * .06) % 1600 + 1600) % 1600 - 300;
    const ng = ctx.createRadialGradient(x, ny, 0, x, ny, r);
    ng.addColorStop(0, `rgba(${c},.28)`); ng.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = ng; ctx.fillRect(x - r, ny - r, r * 2, r * 2);
  }
  // étoiles qui scintillent
  ctx.fillStyle = '#fff';
  for (const s of STARS) {
    ctx.globalAlpha = s.a * (.6 + .4 * Math.sin(G.tt * 3 + s.x));
    ctx.fillRect(((s.x - cam * s.z) % W + W) % W, s.y * 1.6, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  // planète à anneaux
  const px = W * .74 - cam * .03, py = 150;
  const pg = ctx.createRadialGradient(px - 30, py - 30, 10, px, py, 90);
  pg.addColorStop(0, '#ffb38a'); pg.addColorStop(1, '#b2456e');
  ctx.strokeStyle = 'rgba(255,220,190,.55)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(px, py, 150, 30, -.25, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 88, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(px, py, 150, 30, -.25, 0, Math.PI); ctx.stroke();
  // petite lune
  ctx.fillStyle = '#9aa3c0'; ctx.beginPath(); ctx.arc(W * .2 - cam * .05, 90, 22, 0, 7); ctx.fill();
  ctx.fillStyle = '#7d86a3'; ctx.beginPath(); ctx.arc(W * .2 - cam * .05 + 6, 84, 6, 0, 7); ctx.fill();
}

function drawSolidSpace(o) {
  if (!o.vis) return;
  ctx.save();
  if (o.blink) { if (!o.on) ctx.globalAlpha = .15; else if (o.warn) ctx.globalAlpha = (L.t * 14 | 0) % 2 ? .4 : 1; }
  if (o.revealed) {
    ctx.fillStyle = '#5ef2ff'; ctx.globalAlpha = .4; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.globalAlpha = 1; txt('?', o.x + o.w / 2, o.y + o.h / 2 + 1, 16, '#5ef2ff');
  } else if (o.door) { // porte de sas
    ctx.fillStyle = '#4a2a35'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.save(); ctx.beginPath(); ctx.rect(o.x, o.y, o.w, o.h); ctx.clip();
    for (let y = o.y - 40; y < o.y + o.h; y += 28) {
      ctx.fillStyle = '#ffd23f'; ctx.beginPath();
      ctx.moveTo(o.x, y + 14); ctx.lineTo(o.x + o.w, y); ctx.lineTo(o.x + o.w, y + 10); ctx.lineTo(o.x, y + 24); ctx.fill();
    }
    ctx.restore();
    glowLine(o.x, o.y + o.h - 4, o.w, 4, '#ff3355', 12);
  } else if (o.astro) { // astéroïde
    const n = 9, cx = o.x + o.w / 2, cy = o.y + o.h / 2 + 4;
    ctx.fillStyle = '#6b5b52'; ctx.beginPath();
    for (let k = 0; k <= n; k++) {
      const a = k / n * 6.28, r = .85 + hash(o.x | 0, k) * .25;
      const x = cx + Math.cos(a) * o.w / 2 * r, y = cy + Math.sin(a) * (o.h / 2 + 8) * r;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.fill();
    ctx.fillStyle = '#8a7a6e'; ctx.fillRect(o.x + 4, o.y, o.w - 8, 5);
    ctx.fillStyle = '#54463f';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x + 12 + hash(o.w, k) * (o.w - 24), o.y + 12, 4, 0, 7); ctx.fill(); }
  } else if (o.h > 30) { // coque de station
    ctx.fillStyle = '#262c42'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#1a1f31'; ctx.lineWidth = 2;
    for (let x = o.x + 60; x < o.x + o.w; x += 60) { ctx.beginPath(); ctx.moveTo(x, o.y + 8); ctx.lineTo(x, o.y + o.h); ctx.stroke(); }
    ctx.fillStyle = '#3a4260';
    for (let x = o.x + 8; x < o.x + o.w - 4; x += 30) ctx.fillRect(x, o.y + 20, 3, 3);
    ctx.fillStyle = '#56607e'; ctx.fillRect(o.x, o.y, o.w, 8);
    for (let x = o.x + 20; x < o.x + o.w - 10; x += 60) glowLine(x, o.y + 2, 10, 3, (x / 60 | 0) % 2 ? '#5ef2ff' : '#ff9f3d', 8);
  } else { // panneau flottant
    ctx.fillStyle = '#3a425c'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#8b96b8'; ctx.fillRect(o.x, o.y, o.w, 5);
    ctx.globalAlpha *= .6 + Math.sin(L.t * 20 + o.x) * .2;
    ctx.fillStyle = '#5ef2ff'; ctx.fillRect(o.x + 8, o.y + o.h, o.w - 16, 3);
  }
  ctx.restore();
}

function drawSpikeSpace(o) {
  if (!o.vis) return;
  const n = Math.max(1, Math.round(o.w / 20)), sw = o.w / n;
  ctx.save(); ctx.fillStyle = '#c8ccd8'; ctx.strokeStyle = '#ff3355'; ctx.lineWidth = 2;
  ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 8;
  for (let k = 0; k < n; k++) {
    const x = o.x + k * sw; ctx.beginPath();
    if (o.dir === 'up') { ctx.moveTo(x, o.y + o.h); ctx.lineTo(x + sw / 2, o.y); ctx.lineTo(x + sw, o.y + o.h); }
    else { ctx.moveTo(x, o.y); ctx.lineTo(x + sw / 2, o.y + o.h); ctx.lineTo(x + sw, o.y); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawGoalSpace(o) { // la fusée
  if (!o.vis) return;
  const cx = o.x + 15, y = o.y;
  ctx.save();
  if (o.flying || o.deadly) {
    const f = 18 + Math.random() * 14;
    ctx.fillStyle = '#ffb13d'; ctx.beginPath(); ctx.moveTo(cx - 8, y + 60); ctx.lineTo(cx, y + 60 + f); ctx.lineTo(cx + 8, y + 60); ctx.fill();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.moveTo(cx - 4, y + 60); ctx.lineTo(cx, y + 60 + f * .6); ctx.lineTo(cx + 4, y + 60); ctx.fill();
  }
  ctx.fillStyle = '#d8364a';
  ctx.beginPath(); ctx.moveTo(cx - 11, y + 46); ctx.lineTo(cx - 18, y + 62); ctx.lineTo(cx - 9, y + 58); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + 11, y + 46); ctx.lineTo(cx + 18, y + 62); ctx.lineTo(cx + 9, y + 58); ctx.fill();
  ctx.fillStyle = '#eef1f8'; ctx.fillRect(cx - 10, y + 14, 20, 46);
  ctx.fillStyle = '#d8364a'; ctx.beginPath(); ctx.moveTo(cx - 10, y + 15); ctx.quadraticCurveTo(cx, y - 8, cx + 10, y + 15); ctx.fill();
  ctx.fillStyle = '#5ef2ff'; ctx.strokeStyle = '#3a425c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, y + 28, 5, 0, 7); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawPlayerSpace() {
  const p = P; if (p.dead) return;
  ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
  if (L.grav < 0) ctx.scale(1, -1);
  ctx.fillStyle = '#9aa3c0'; ctx.fillRect(-p.face * 11 - (p.face > 0 ? 6 : 0), -9, 6, 16);  // sac à dos
  ctx.fillStyle = '#eef1f8'; ctx.fillRect(-11, -15, 22, 30);
  ctx.strokeStyle = '#3a425c'; ctx.lineWidth = 2; ctx.strokeRect(-11, -15, 22, 30);
  ctx.fillStyle = '#ff9f3d'; ctx.fillRect(-11, 4, 22, 3);
  const vx = p.face > 0 ? -3 : -11;
  ctx.fillStyle = '#d9a521'; ctx.fillRect(vx, -11, 14, 9);                                   // visière dorée
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(vx + (p.face > 0 ? 9 : 2), -10, 3, 3);
  ctx.restore();
}

function drawBubble(o) {
  const b = Math.sin(L.t * 3 + o.x) * 4, cx = o.x + 13, cy = o.y + 13 + b;
  ctx.save();
  ctx.strokeStyle = 'rgba(160,230,255,.9)'; ctx.fillStyle = 'rgba(120,200,255,.25)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 13, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(cx - 4, cy - 5, 3, 0, 7); ctx.fill();
  ctx.font = `900 9px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#dff6ff';
  ctx.fillText('O₂', cx, cy + 3);
  ctx.restore();
}

function drawZone(o) {
  if (o.draw !== 'lowg') return;
  const off = o.gOff && o.gOff(); // zone éteinte = plus de particules
  ctx.save();
  ctx.fillStyle = off ? 'rgba(150,110,255,.04)' : 'rgba(150,110,255,.13)'; ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.strokeStyle = 'rgba(190,160,255,.6)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.moveTo(o.x, 0); ctx.lineTo(o.x, o.h); ctx.moveTo(o.x + o.w, 0); ctx.lineTo(o.x + o.w, o.h); ctx.stroke();
  ctx.setLineDash([]);
  if (!off) {
    ctx.fillStyle = 'rgba(200,175,255,.75)';
    for (let k = 0; k < 40; k++) {
      const x = o.x + hash(k, 3) * o.w, y = o.y + o.h - ((L.t * 40 * (.5 + hash(k, 4)) + hash(k, 5) * o.h) % o.h);
      ctx.fillRect(x, y, 3, 3);
    }
  }
  ctx.restore();
  txt(off ? 'GRAVITÉ NORMALE' : '⇡ BASSE GRAVITÉ ⇡', o.x + o.w / 2, 170, 14, off ? '#ff8aa8' : '#c8b0ff');
}

function drawPortal(o) {
  const col = o.color || '#5ef2ff', cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 18;
  ctx.strokeStyle = col; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(cx, cy, o.w / 2, o.h / 2, 0, 0, 7); ctx.stroke();
  ctx.globalAlpha = .25 + Math.sin(L.t * 6) * .1; ctx.fillStyle = col; ctx.fill();
  ctx.restore();
  if (o.label) txt(o.label, cx, o.y - 16, 16, col);
}

// Renvoie true si l'objet a été dessiné ici (types propres au monde 3).
function drawHazSpace(o) {
  const { x, y, w, h } = o;
  if (o.draw === 'laser') {
    ctx.save();
    const vert = h > w;
    if (o.on) {
      ctx.shadowColor = '#ff2e4d'; ctx.shadowBlur = 16; ctx.fillStyle = '#ff2e4d'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#ffd6dc'; vert ? ctx.fillRect(x + w / 2 - 1, y, 2, h) : ctx.fillRect(x, y + h / 2 - 1, w, 2);
    } else {
      ctx.fillStyle = o.pre && (L.t * 30 | 0) % 2 ? 'rgba(255,46,77,.45)' : 'rgba(255,46,77,.1)';
      vert ? ctx.fillRect(x + w / 2 - 1, y, 2, h) : ctx.fillRect(x, y + h / 2 - 1, w, 2);
    }
    ctx.fillStyle = '#3a425c';
    if (vert) { ctx.fillRect(x - 6, y, w + 12, 10); ctx.fillRect(x - 6, y + h - 10, w + 12, 10); }
    else { ctx.fillRect(x - 10, y - 6, 10, h + 12); ctx.fillRect(x + w, y - 6, 10, h + 12); }
    ctx.restore();
    return true;
  }
  if (o.draw === 'beam') return drawUFO(o), true;
  if (!o.on) return o.draw === 'clone' || o.draw === 'meteor' || o.draw === 'blast';
  if (o.draw === 'meteor') {
    ctx.save();
    const tg = ctx.createLinearGradient(0, y - 120, 0, y + h / 2);
    tg.addColorStop(0, 'rgba(255,140,40,0)'); tg.addColorStop(1, 'rgba(255,160,60,.8)');
    ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(x + 8, y + h / 2); ctx.lineTo(x + w / 2, y - 120); ctx.lineTo(x + w - 8, y + h / 2); ctx.fill();
    ctx.fillStyle = '#6b4a3a'; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 + 6, w / 2 - 8, 0, 3.14); ctx.fill();
    ctx.restore();
  } else if (o.draw === 'blast') {
    ctx.save(); const r = w / 2 * (1 + Math.sin(L.t * 40) * .08);
    const bg = ctx.createRadialGradient(x + w / 2, y + h / 2, 4, x + w / 2, y + h / 2, r);
    bg.addColorStop(0, '#fff6c2'); bg.addColorStop(.5, '#ffb13d'); bg.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, r, 0, 7); ctx.fill(); ctx.restore();
  } else if (o.draw === 'clone') {
    ctx.save(); ctx.globalAlpha = .75; ctx.shadowColor = '#b36bff'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#2a1840'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#b36bff'; ctx.fillRect(x + 5, y + 6, 14, 6);
    ctx.restore();
  } else return false;
  return true;
}

function drawUFO(o) {
  const { x, y, w, h } = o;
  ctx.save();
  if (o.on || o.pre) {
    const bg = ctx.createLinearGradient(0, y, 0, y + h), a = o.on ? 1 : .35;
    bg.addColorStop(0, `rgba(120,255,170,${.55 * a})`); bg.addColorStop(1, `rgba(120,255,170,${.12 * a})`);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(x + w / 2 - 10, y); ctx.lineTo(x + w / 2 + 10, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
  }
  const uy = y + Math.sin(L.t * 3) * 4;
  ctx.fillStyle = '#9aa3c0'; ctx.beginPath(); ctx.ellipse(x + w / 2, uy - 6, 50, 13, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7dffb0'; ctx.beginPath(); ctx.ellipse(x + w / 2, uy - 14, 22, 13, 0, Math.PI, 0); ctx.fill();
  for (let k = -2; k <= 2; k++) glowLine(x + w / 2 + k * 17 - 2, uy - 4, 4, 3, (L.t * 6 + k | 0) % 2 ? '#ffd23f' : '#ff3355', 6);
  ctx.restore();
}

function drawSpaceHUD() {
  if (L.o2 !== undefined) {
    const w = 220, v = Math.max(0, L.o2 / 6);
    ctx.fillStyle = 'rgba(10,15,42,.8)'; ctx.fillRect(W / 2 - w / 2 - 4, 46, w + 8, 18);
    ctx.fillStyle = v < .3 ? ((L.t * 8 | 0) % 2 ? '#ff3355' : '#7a1020') : '#5ec8ff';
    ctx.fillRect(W / 2 - w / 2, 50, w * v, 10);
    txt('O₂', W / 2 - w / 2 - 22, 56, 13, '#dff6ff');
  }
  if (L.countdown !== undefined) {
    txt('AUTODESTRUCTION', W / 2, 52, 14, '#ff3355');
    txt(String(L.countdown), W / 2, 86, 40, (L.t * 4 | 0) % 2 ? '#ff3355' : '#fff');
  }
}

const dk = document.createElement('canvas'); dk.width = W; dk.height = H;
const dctx = dk.getContext('2d');
function drawDark() {
  const a = L.flash > 0 ? .2 : .96;
  dctx.globalCompositeOperation = 'source-over'; dctx.clearRect(0, 0, W, H);
  dctx.fillStyle = `rgba(3,4,14,${a})`; dctx.fillRect(0, 0, W, H);
  if (!P.dead) {
    dctx.globalCompositeOperation = 'destination-out';
    const px = P.x + 11 - L.camX, py = P.y + 15;
    const g = dctx.createRadialGradient(px, py, 25, px, py, 135);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = g; dctx.beginPath(); dctx.arc(px, py, 135, 0, 7); dctx.fill();
  }
  ctx.drawImage(dk, 0, 0);
}

function fmtTime(t) { t = t | 0; return `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`; }

function drawEndScreen() {
  ctx.fillStyle = 'rgba(5,4,20,.88)'; ctx.fillRect(0, 0, W, H);
  txt('FÉLICITATIONS !', W / 2, 150, 54, '#5ef2ff');
  txt('Tu as terminé RAGEQUIT', W / 2, 225, 30, '#fff');
  txt(`Morts : ${G.deaths}   —   Temps : ${fmtTime(G.time)}`, W / 2, 290, 24, '#ff5fa8');
  txt("Merci d'avoir joué ❤", W / 2, 350, 22, '#fff');
}

function draw() {
  if (G.scene === 'title') {
    drawBG(G.tt * 40);
    ctx.fillStyle = 'rgba(5,4,20,.45)'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 30; txt('RAGEQUIT', W / 2, 150, 92, '#ff2e88'); ctx.restore();
    txt('3 mondes. 30 niveaux. 0 pitié.', W / 2, 225, 26, '#5ef2ff');
    txt('← → / Q D : bouger     ↑ / Z / Espace : sauter     R : recommencer     Échap : menu', W / 2, 300, 14, '#e8ecff');
    if ((G.tt * 2 | 0) % 2 === 0)
      txt(G.lvl > 0 ? `ESPACE : continuer (monde ${worldOf(G.lvl)}, niveau ${G.lvl % 10 + 1})` : 'ESPACE pour jouer', W / 2, 380, 26, '#ffd27a');
    if (G.lvl > 0 || G.deaths > 0) txt(`N : nouvelle partie     💀 ${G.deaths}`, W / 2, 430, 18, '#fff');
    txt(G.best >= 20 ? '1 : ville     2 : désert     3 : espace' : G.best >= 10 ? '1 : ville     2 : désert     (finis le désert pour l\'espace)' : 'Finis le monde 1 pour débloquer le désert', W / 2, 470, 15, '#ffd27a');
    return;
  }

  ctx.save();
  if (L.mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }   // "bug d'affichage" : écran miroir
  if (L.flipV) { ctx.translate(0, H); ctx.scale(1, -1); }    // écran à l'envers
  if (L.world === 3) drawBGSpace(L.camX); else if (L.world === 2) drawBGDesert(L.camX); else drawBG(L.camX);
  let sx = 0, sy = 0;
  if (L.shake > 0) { sx = (Math.random() - .5) * 10; sy = (Math.random() - .5) * 10; }
  ctx.translate(-Math.round(L.camX) + sx, sy);
  for (const o of L.objs) if (o.k === 'zone') drawZone(o);
  for (const o of L.objs) if (o.k === 'portal') drawPortal(o);
  for (const o of L.objs) if (o.k === 'spike') drawSpike(o);
  for (const o of L.objs) if (o.k === 'crusher') drawCrusher(o);
  for (const o of L.objs) if (o.k === 'sign') drawSign(o);
  for (const o of L.objs) if (o.k === 'haz' && o.draw === 'worm') drawHaz(o);
  for (const o of L.objs) if (o.k === 'solid') drawSolid(o);
  for (const o of L.objs) if (o.k === 'haz' && o.draw !== 'worm') drawHaz(o);
  for (const o of L.objs) if (o.k === 'item') drawItem(o);
  for (const o of L.objs) if (o.k === 'goal') drawGoal(o);
  drawPlayer();
  for (const o of L.objs) if (o.k === 'bird') drawBird(o);
  for (const q of parts) { ctx.globalAlpha = Math.min(1, q.l * 2); ctx.fillStyle = q.c; ctx.fillRect(q.x - q.r / 2, q.y - q.r / 2, q.r, q.r); }
  ctx.globalAlpha = 1;
  ctx.restore();
  // brume sous les toits : donne de la profondeur au vide
  const fog = ctx.createLinearGradient(0, 470, 0, H);
  const fc = L.world === 3 ? '8,6,24' : L.world === 2 ? '214,148,85' : '74,18,82';
  fog.addColorStop(0, `rgba(${fc},0)`); fog.addColorStop(1, `rgba(${fc},.75)`);
  ctx.fillStyle = fog; ctx.fillRect(0, 470, W, H - 470);

  if (L.D.dark) {
    drawDark();
    ctx.save(); ctx.translate(-Math.round(L.camX), 0);
    for (const o of L.objs) if (o.k === 'goal') drawGoal(o);
    ctx.restore();
  }

  drawWind();
  drawOverlay();
  drawSpaceHUD();
  txt(`Monde ${L.world} · ${L.i % 10 + 1}/10 — ${L.D.name}`, 16, 28, 16, '#e8ecff', 'left');
  txt(`💀 ${G.deaths}`, W - 16, 28, 16, '#e8ecff', 'right');
  if (L.msgT > 0) txt(L.msg, W / 2, 110, 30, '#ffd27a');

  if (G.scene === 'dead') {
    ctx.fillStyle = 'rgba(255,46,136,.18)'; ctx.fillRect(0, 0, W, H);
    txt(G.deadMsg, W / 2, H / 2 - 20, 40, '#ff2e88');
    txt(`Morts : ${G.deaths}`, W / 2, H / 2 + 30, 20, '#fff');
  } else if (G.scene === 'clear') {
    const endW = L.i === 9 || L.i === 19;
    txt(endW ? `✔ Monde ${L.world} terminé !` : L.world === 3 ? '✔ Secteur suivant !' : L.world === 2 ? '✔ Dune suivante !' : '✔ Toit suivant !',
      W / 2, H / 2 - 20, 46, L.world === 2 ? '#ffd27a' : '#5ef2ff');
    if (L.i === 9) txt('Direction le désert...', W / 2, H / 2 + 30, 22, '#fff');
    if (L.i === 19) txt("Direction l'espace...", W / 2, H / 2 + 30, 22, '#fff');
  } else if (G.scene === 'fakewin') {
    drawEndScreen();
  } else if (G.scene === 'end') {
    drawEndScreen();
    txt('(Pour de vrai cette fois. Respect.)', W / 2, 400, 18, '#5ef2ff');
    if (G.endT <= 0 && (G.tt * 2 | 0) % 2 === 0) txt('ESPACE : rejouer', W / 2, 460, 24, '#ffd27a');
  }
}

requestAnimationFrame(frame);
