/* ==========================================================================
 * Dance.moves — reusable attacks shared by the set pieces (and stacked in the finale).
 * Call them from onBeat on a downbeat with whole-beat `warn` values so everything lands on the beat.
 * `by: dancer` = that dancer's own attack (role rule applies). No `by` = the pair together / a hazard (hurts everyone).
 * ======================================================================== */
(function () {
'use strict';
const { U, CX, CY, TAU, HOLD } = Dance;
const PETAL = '#ffb3c8', GOLD = '#ffd27a', CRIMSON = '#ff3b5c';
const clampA = (v, m = 100) => U.clamp(v, m, 1000 - m);
const M = Dance.moves = { clampA };

// The pair, in hold, charges at a point near a random player (never the same lane twice). Lane telegraphed `warn` beats.
// Petals scattered along the lane erupt 1 and 2 beats after the charge. Returns the end point.
M.chargeNear = (S, o = {}) => {
  const { warn = 2, dur = 0.4, w = 120, spread = 110, overshoot = 170, wake = true, target = S.randomPlayer(), from = { x: S.pair.x, y: S.pair.y } } = o;
  let tx = target.x + U.rand(-spread, spread), ty = target.y + U.rand(-spread, spread);
  let a = Math.atan2(ty - from.y, tx - from.x);
  if (Math.hypot(tx - from.x, ty - from.y) < 150) a += U.pick([-1, 1]) * 0.6;
  tx = clampA(tx + Math.cos(a) * overshoot, 110); ty = clampA(ty + Math.sin(a) * overshoot, 110);
  if (Math.hypot(tx - from.x, ty - from.y) < 220) { tx = clampA(from.x + Math.cos(a) * 340, 110); ty = clampA(from.y + Math.sin(a) * 340, 110); }
  const to = { x: tx, y: ty };
  S.dash(S.pair, tx, ty, { from, warn, dur, w, color: GOLD });
  if (wake) S.after(warn, () => M.wake(S, from, to));
  return to;
};
M.wake = (S, from, to, o = {}) => {
  const n = Math.floor(U.dist(from, to) / 80);
  for (let k = 1; k < n; k++) {
    const x = U.lerp(from.x, to.x, k / n), y = U.lerp(from.y, to.y, k / n), at = 1 + (k % 2);
    S.zone({ x, y, r: 46, warn: at, active: 0.3, color: PETAL });
    S.after(at, () => S.ring(x, y, 5, o.speed || 230, { shape: 'petal', r: 7, color: PETAL, offset: U.rand(0, TAU) }));
  }
};

// Chandeliers fall near random players. Use a whole-beat warn so the crash lands on a beat.
M.chandeliers = (S, n, o = {}) => {
  for (let k = 0; k < n; k++) {
    const t = S.randomPlayer();
    S.chandelier(clampA(t.x + U.rand(-140, 140), 90), clampA(t.y + U.rand(-140, 140), 90), { warn: o.warn ?? 2, harmless: o.harmless });
  }
};

// The Follow's kick: a telegraphed arc around centre c, then her leg sweeps it and blades fly outward.
M.kick = (S, c, angle, o = {}) => {
  const { warn = 2, span = 1.75, r1 = 400, blades = 15, speed = 330, both = false, by = S.follow } = o;
  const dirs = both ? [angle, angle + Math.PI] : [angle];
  dirs.forEach(k => S.zone({ shape: 'sector', x: c.x, y: c.y, r0: 45, r1, a0: k - span, a1: k + span, warn, active: 0.35, color: CRIMSON, by }));
  S.after(warn, () => {
    if (S.pair.hold && by === S.follow) S.pair.rot = angle;
    by.kickAngle = angle - span; by.kick = 1;
    S.tween(by, { kickAngle: angle + span }, 0.35, 'linear');
    S.after(0.45, () => S.tween(by, { kick: 0 }, 0.3));
    dirs.forEach(k => { for (let j = 0; j < blades; j++) { const a = k - span + 2 * span * j / (blades - 1); S.shoot(c.x + Math.cos(a) * 60, c.y + Math.sin(a) * 60, a, speed, { shape: 'lance', r: 7, color: CRIMSON, by }); } });
    S.shake(10);
    S.tween(S.screen, { rot: U.pick([-1, 1]) * 0.15 }, 0.1, 'out');
    S.after(0.3, () => S.tween(S.screen, { rot: 0 }, 0.6, 'inOut'));
  });
};

// Full-length beams crossing at (x, y) — something the pair does together, so they hurt everyone
M.cross = (S, x, y, angles, o = {}) => angles.forEach(a => S.beam(x, y, a, Object.assign({ w: 80, warn: 1.5, active: 0.75, color: '#ff4060' }, o)));

// Spiral arms from both dancers (each its own colour / role)
M.spinArms = (S, base, o = {}) => {
  const { arms = [0, Math.PI], speeds = [240, 180], shape = 'petal' } = o;
  S.both((d, mir) => { for (const arm of arms) for (const sp of speeds) S.shoot(d.x, d.y, mir(base) + arm, sp, { shape, r: 8, color: d === S.lead ? GOLD : '#ff5fb0', by: d }); });
};

// A dancer sweeps a curtain of its own bullets down one vertical band of the floor (rows every half beat).
// Under the role rule only that dancer's role must leave the band — subtle zoning made by the attack itself.
M.curtain = (S, d, x0, x1, beats, o = {}) => {
  const { gap = 46, speed = 300, hint = 0 } = o;
  if (hint) S.zone({ shape: 'rect', x: (x0 + x1) / 2, y: 58, w: x1 - x0, h: 34, warn: hint, active: beats, harmless: true, label: false, color: d === S.lead ? GOLD : CRIMSON, by: d });
  for (let k = 0; k < beats * 2; k++) S.after(hint + k * 0.5, () => {
    const shift = (k % 2) * gap / 2;
    for (let x = x0 + gap / 2 + shift; x < x1; x += gap) S.shoot(x, 45, Math.PI / 2, speed, { r: 9, color: d === S.lead ? GOLD : CRIMSON, by: d });
  });
};

// ---- The ghost ring ("line of dance") and the ribbon throw ------------------------------------------
// Ghost couples circle counter-clockwise. ring.angleAt(slot, beats) predicts where a slot will be.
M.ghostRing = (S, n, rad, speed) => {
  const ring = { n, rad, speed, a0: 0, ghosts: [] };
  ring.angleOf = k => ring.a0 + k / n * TAU;
  ring.angleAt = (k, beats) => ring.a0 - ring.speed * beats * S.beatLen + k / n * TAU;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    ring.ghosts.push(S.ghost({ slot: i, x: CX + Math.cos(a) * rad, y: CY + Math.sin(a) * rad, spin: -2.5,
      update(gh, dt) { if (gh.slot === 0) ring.a0 -= ring.speed * dt; const b = ring.angleOf(gh.slot); gh.x = CX + Math.cos(b) * rad; gh.y = CY + Math.sin(b) * rad; } }));
  }
  return ring;
};
// The Lead stands in the centre and throws the Follow out on the ribbon to a ghost couple's place in the ring.
// She takes that couple's spot (it steps aside), then hops slot to slot — the ribbon sweeps everything in between.
M.thrower = (S, ring) => {
  const T = { active: false, s: 0, reach: 0 };
  const slotPos = (a, reach) => { const d = HOLD / 2 + (ring.rad - 25 - HOLD / 2) * reach; return { x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d }; };
  T.update = () => {
    for (const gh of ring.ghosts) gh.targetAlpha = T.active && T.reach > 0.5 && ((Math.round(T.s) % ring.n) + ring.n) % ring.n === gh.slot ? 0 : 0.6;
    if (!T.active) return;
    const p = slotPos(ring.angleOf(T.s), T.reach);
    S.lead.x = CX; S.lead.y = CY; S.follow.x = p.x; S.follow.y = p.y;
    S.lead.faceTo = S.follow; S.follow.faceTo = S.lead; S.follow.spinVis = 6;
  };
  T.landing = () => S.ring(S.follow.x, S.follow.y, 14, 220, { shape: 'petal', r: 8, color: CRIMSON, by: S.follow, offset: U.rand(0, TAU) });
  T.throwOut = (slot, warn) => {
    const p = slotPos(ring.angleAt(slot, warn), 1);
    S.zone({ shape: 'line', x1: CX, y1: CY, x2: p.x, y2: p.y, w: 50, warn, active: 0.35, color: CRIMSON, by: S.follow });
    S.after(warn, () => {
      S.release(); S.pair.spin = 0; T.active = true; T.s = slot; T.reach = 0;
      S.tween(T, { reach: 1 }, 0.35, 'out'); S.ribbonOn(0); S.after(0.35, T.landing);
    });
  };
  T.hop = (delta, warn) => {                     // swing `delta` slots around the ring (sign = direction)
    const from = ring.angleAt(T.s, warn), to = ring.angleAt(T.s + delta, warn);
    const a0 = Math.min(from, to), a1 = Math.max(from, to), half = (ring.rad - 25) / 2;
    S.zone({ shape: 'sector', x: CX, y: CY, r0: 40, r1: half, a0, a1, warn, active: 0.4, color: GOLD, by: S.lead });
    S.zone({ shape: 'sector', x: CX, y: CY, r0: half, r1: ring.rad - 10, a0, a1, warn, active: 0.4, color: CRIMSON, by: S.follow });
    S.after(warn, () => { S.tween(T, { s: T.s + delta }, 0.4, 'inOut'); S.after(0.4, T.landing); });
  };
  T.reelIn = (beats = 0.6) => {
    S.tween(T, { reach: 0 }, beats, 'in');
    S.after(beats, () => { T.active = false; S.ribbonOff(); S.lead.faceTo = S.follow.faceTo = null; S.closeHold(HOLD, 0.2); });
  };
  return T;
};
})();
