/* Phase 1 — The Waltz.
 * One object per set piece in `pieces`. To change an attack, edit only that object.
 * Reusable attacks live in viz/moves.js (Dance.moves). Commands always go through S.cue (called on 1, happen on the next 1).
 * API reference: CLAUDE.md. Arena is 1000×1000 (playable 40–960); durations are in beats. */
(function () {
const { U, CX, CY, TAU, HOLD, moves: M } = Dance;
const PETAL = '#ffb3c8', IVORY = '#fff1da', GOLD = '#ffd27a', CRIMSON = '#ff3b5c';

Dance.phase({
  number: 1,
  title: 'The Waltz',
  dance: 'Waltz',
  timeSig: 3, bpm: 116,
  music: 'waltz',
  roleRule: true,
  hp: [1, 0.67],
  blurb: 'Elegant but already dangerous. The dancers open out of their hold, attack, and come back together, over and over. From the first beat, each dancer\'s own attacks only hit their own role; what they do together hits everyone.',
  screen: { tint: '#ffcf8a', tintAlpha: 0.04 },

  pieces: [
    // ------------------------------------------------------------------ 1.1
    {
      id: '1.1', name: 'Promenade', bars: 15, intensity: 2,
      boss: 'Locked in hold, the pair charges across the ballroom on "ONE" — every time toward a spot near one of the players, overshooting past them, so no two charges are alike. Three charges, then the Lead calls "TURN!" and on the next "ONE" they whirl apart, fire a ring of petals from both, and snap back together.',
      hazard: 'Each charge scatters petals along its lane that erupt on "two" and "three".',
      screen: 'A shake on every charge.',
      cues: 'Lead: "TURN!" (called on 1, happens on the next 1). Each charge lane is telegraphed 1.5 beats before its "ONE".',
      setup(S) { S.pair.x = CX; S.pair.y = CY - 60; S.before(0, w => M.chargeNear(S, { warn: w })); },
      onBeat(S, b) {
        const c = b.bar % 5, P = S.pair;
        if (b.down && (c === 0 || c === 1 || c === 4) && b.bar < 14) S.before(S.beat + 3, w => M.chargeNear(S, { warn: w, dur: b.bar >= 5 ? 0.35 : 0.4 }));
        if (b.down && c === 3) S.cue(S.lead, 'TURN!', () => {
          P.spin = 4; S.tween(P, { sep: 300 }, 0.6, 'out');
          S.after(1, () => S.both((d, mir) => S.ring(d.x, d.y, 18, 240, { shape: 'petal', r: 8, by: d, offset: mir(0.2) })));
          S.after(2, () => S.tween(P, { sep: HOLD }, 0.8, 'inOut'));
          S.after(2.8, () => { P.spin = 0; });
        });
      },
    },

    // ------------------------------------------------------------------ 1.2
    {
      id: '1.2', name: 'Rise and Fall', bars: 12, intensity: 2,
      boss: 'Every bar the dancers leap together on "two", meet in mid-air, split apart again and crash down on "ONE" at two telegraphed spots, each sending out a shockwave ring with gaps. From bar 7 a second ring follows half a beat later.',
      hazard: 'Every landing shakes chandeliers loose: a growing shadow appears half a beat later, and the chandelier shatters into crystal shards exactly on "three" — ONE land, two rise, THREE crash. Two per landing, three from bar 7, aimed near players. Chandeliers hurt everyone.',
      screen: 'The camera zooms out as they rise and snaps back in on the landing, so the whole screen breathes in 3/4.',
      feel: 'Step through a gap on the downbeat, then get out from under the chandelier before "three".',
      setup(S) { S.pair.x = CX; S.pair.y = CY; S.pair.sep = 340; S.vars.gap = U.rand(0, TAU); },
      onBeat(S, b) {
        const v = S.vars, P = S.pair;
        if (b.beat === 1) {
          const tx = U.clamp(P.x + U.rand(-180, 180), 330, 670), ty = U.clamp(P.y + U.rand(-220, 220), 220, 780);
          const tr = P.rot + Math.PI / 2 * U.pick([-1, 1]);
          S.tween(P, { lift: 1 }, 1.0, 'out');
          S.after(1.2, () => S.tween(P, { lift: 0 }, 0.8, 'in'));
          S.tween(P, { sep: HOLD }, 0.9, 'out');
          S.after(0.9, () => S.tween(P, { sep: 340 }, 1.1, 'in'));
          S.tween(P, { x: tx, y: ty, rot: tr }, 2, 'inOut');
          const land = S.slots(tx, ty, tr, 340);
          S.before(S.beat + 2, w => { for (const k of ['lead', 'follow']) S.zone({ x: land[k].x, y: land[k].y, r: 80, warn: w, active: 0.3, by: S[k] }); });
          S.tween(S.screen, { zoom: 0.86 }, 1.6, 'inOut');
        }
        if (b.down && b.i > 0) {
          S.tween(S.screen, { zoom: 1 }, 0.12, 'out'); S.shake(14); S.flash(IVORY, 0.12);
          v.gap += 0.9;
          const n = b.bar < 6 ? 22 : 28;
          S.both((d, mir) => {
            const gaps = [{ angle: mir(v.gap), width: 0.6 }, { angle: mir(v.gap) + Math.PI, width: 0.6 }];
            S.ring(d.x, d.y, n, 230, { r: 9, by: d, gaps });
            if (b.bar >= 6) S.after(0.5, () => S.ring(d.x, d.y, n, 170, { shape: 'petal', r: 8, by: d, gaps: gaps.map(gp => ({ angle: gp.angle + Math.PI / 2, width: gp.width })) }));
          });
          const count = b.bar < 6 ? 2 : 3;
          S.before(S.beat + 2, w => M.chandeliers(S, count, { warn: w }));
        }
      },
    },

    // ------------------------------------------------------------------ 1.3
    {
      id: '1.3', name: 'Ribbon Waltz', bars: 18, intensity: 3,
      boss: 'Ghost couples waltz around the outer ring — and their places are positions the Follow can take. The Lead calls "OUT!" and throws her across the floor to one of them on the silk ribbon: she takes that couple\'s spot and spins, scattering petals. Then she swings from place to place around the ring twice more, the ribbon sweeping everything between. On the fourth bar he reels her back in, and for one very brief bar they stand dizzy in the centre — the window to attack.',
      hazard: 'The ghost ring itself: solid couples circling counter-clockwise (the "line of dance"). The ribbon hurts on contact the whole time she is out.',
      screen: null,
      cues: 'Lead: "OUT!" (called on 1, she flies on the next 1). Her lane and each swing (a pie-slice of the floor) are telegraphed 1.5 beats ahead.',
      feel: 'The window is short on purpose — the dancers glow while they are open.',
      setup(S) { const v = S.vars; v.ring = M.ghostRing(S, 10, 420, 0.4); v.T = M.thrower(S, v.ring); S.pair.x = CX; S.pair.y = CY; S.pair.spin = -0.7; v.open = -99; },
      update(S) { S.vars.T.update(); },
      onBeat(S, b) {
        const v = S.vars, T = v.T, c = b.bar % 6, P = S.pair;
        if (b.down && (c === 1 || c === 2)) S.before(S.beat + 3, w => T.hop(U.pick([-1, 1]) * U.randInt(2, 4), w));
        if (b.beat === 2 && T.active && c >= 1 && c <= 3) S.fan(S.follow.x, S.follow.y, S.aimAt(S.follow, S.targetFor(S.follow)), 0.5, 3, 230, { shape: 'petal', r: 8, by: S.follow });
        if (!b.down) return;
        if (c === 0) {
          S.cue(S.lead, 'OUT!'); const slot = U.randInt(0, 9); S.before(S.beat + 3, w => T.throwOut(slot, w));
          S.ring(P.x, P.y, 20, 210, { shape: 'petal', r: 8, color: PETAL, offset: U.rand(0, TAU) });
        }
        if (c === 4) T.reelIn(0.6);
        if (c === 5) { v.open = S.beat; S.pair.spin = -0.7; }
      },
      drawOver(g, S) {
        const k = S.beat - S.vars.open;
        if (k < 0 || k > 3) return;
        g.save(); g.globalAlpha = 0.5 + 0.5 * Math.sin(S.time * 18);
        g.strokeStyle = '#fff'; g.lineWidth = 4;
        for (const d of [S.lead, S.follow]) { g.beginPath(); g.arc(d.x, d.y, 48 + 6 * Math.sin(S.time * 9), 0, TAU); g.stroke(); }
        g.restore();
      },
    },

    // ------------------------------------------------------------------ 1.4
    {
      id: '1.4', name: 'Lead & Follow', bars: 16, intensity: 4,
      boss: 'Zoning built on the role rule (on all fight: the Lead\'s own attacks only hurt LEADERS, the Follow\'s only FOLLOWERS). The dancers part to opposite sides and zone the floor four ways: painted zones, curtains of bullets, moving safe circles, and stripes — each role has to find its own safe spot.',
      hazard: 'Cycle 1 — painted quadrants. Cycle 2 — subtle: no painting, each dancer simply rains a curtain of their own bullets down one half of the floor. Cycle 3 — a moving safe circle for each role; everything outside your circle hurts you. Cycle 4 — painted stripes.',
      screen: null,
      cues: 'Every cycle the Lead calls "CHANGE!" on 1 of the 2nd bar; on the next 1 every player\'s ROLE swaps (positions stay). A chime and sparkle tell you when something passes through you harmlessly.',
      feel: 'Each player is really only dodging one dancer — which is what lets the bosses be this busy.',
      modes: ['quadrants', 'curtain', 'circles', 'stripes'],
      setup(S) { S.pair.x = CX; S.pair.y = CY - 40; },
      onBeat(S, b) {
        const v = S.vars, c = b.bar % 4, mode = this.modes[Math.floor(b.bar / 4) % 4];
        if (b.beat === 1 && c !== 0) S.both(d => S.fan(d.x, d.y, S.aimAt(d, S.targetFor(d)), 0.6, 5, 260, { r: 8, by: d }));
        if (!b.down) return;
        if (c === 0) {
          S.release();
          if (mode === 'curtain') {
            const flip = Math.random() < 0.5;
            S.move(S.lead, flip ? 730 : 270, 110, 1.5); S.move(S.follow, flip ? 270 : 730, 110, 1.5);
            M.curtain(S, S.lead, flip ? 500 : 40, flip ? 960 : 500, 8, { hint: S.tele() });
            M.curtain(S, S.follow, flip ? 40 : 500, flip ? 500 : 960, 8, { hint: S.tele() });
          } else {
            S.move(S.lead, 130, CY, 1.5); S.move(S.follow, 870, CY, 1.5);
            if (mode === 'circles') {
              const path = ph => () => { const t = S.beat * S.beatLen * 0.9 + ph; return { x: CX + 200 * Math.cos(t), y: CY + 170 * Math.sin(2 * t) }; };
              S.safeCircle('lead', path(0), { r: 150, warn: 9, active: 3 });
              S.safeCircle('follow', path(Math.PI / 2), { r: 150, warn: 9, active: 3 });
            } else S.rolePattern(mode, 9, 1.5);
          }
        }
        if (c === 1) S.cue(S.lead, 'CHANGE!', () => { S.swapRoles(); S.flash('#fff', 0.2); S.banner('ROLES SWAPPED', 1.5, { size: 30, y: 860, color: '#ffe7b0' }); });
        if (c === 3) S.both((d, mir) => S.ring(d.x, d.y, 16, 220, { r: 8, by: d, offset: mir(0.2) }));
      },
    },

    // ------------------------------------------------------------------ transition
    {
      id: '→2', name: 'Into the Tango', kind: 'transition', bars: 4, countIn: 0, intensity: 1,
      desc: 'The dancers waltz in together. A record scratch — the music cuts, the Lead dips the Follow, she has a rose in her teeth, and the ballroom lights turn red.',
      setup(S) { S.pair.x = CX; S.pair.y = CY; S.pair.sep = 200; S.pair.spin = 1.6; S.tween(S.pair, { sep: HOLD }, 3); },
      onBeat(S, b) {
        if (b.i === 3) {
          Dance.sfx.scratch(); S.flash('#fff', 0.7); S.shake(16); S.silence = true;
          S.banner('— record scratch —', 2.5, { size: 34, y: 260 });
          S.pair.spin = 0; S.tween(S.follow, { dip: 1 }, 0.5, 'out'); S.vars.rose = true;
        }
        if (b.i === 6) { S.screen.tint = '#d01030'; S.tween(S.screen, { tintAlpha: 0.14 }, 2); }
        if (b.i === 9) S.banner('PHASE 2 — THE TANGO', 3, { size: 50 });
      },
      drawOver(g, S) {
        if (!S.vars.rose) return;
        const f = S.follow, B = Dance.BOSS_SCALE, back = f.dip * 12 * B, fwd = 10 * B;
        Dance.drawRose(g, f.x + Math.cos(f.facing) * (fwd - back), f.y + Math.sin(f.facing) * (fwd - back), 0.8 * B, f.facing);
      },
    },
  ],
});
})();
