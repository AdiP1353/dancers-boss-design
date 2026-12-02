/* Phase 3 — The Eternal Waltz.
 * One object per set piece in `pieces`. To change an attack, edit only that object.
 * Reusable attacks live in viz/moves.js (Dance.moves). Commands always go through S.cue (called on 1, happen on the next 1).
 * The role rule is on for this whole phase: `by: dancer` attacks only hurt that dancer's role.
 * API reference: CLAUDE.md. Arena is 1000×1000 (playable 40–960); durations are in beats. */
(function () {
const { U, CX, CY, TAU, HOLD, BOSS_SCALE, moves: M } = Dance;
const GOLD = '#ffd27a', IVORY = '#fff1da', ICE = '#bfe6ff', PETAL = '#ffb3c8', CRIMSON = '#ff3b5c', GHOST = '#c8c0ff';
const clampA = v => U.clamp(v, 90, 910);

// A moving safe-circle path (used by 3.3 and the finale); phase offset separates the two roles
const circlePath = (S, ph) => () => { const t = S.beat * S.beatLen * 1.1 + ph; return { x: CX + 190 * Math.cos(t), y: CY + 160 * Math.sin(2 * t) }; };

Dance.phase({
  number: 3,
  title: 'The Eternal Waltz',
  dance: 'Viennese waltz, then frantic',
  timeSig: 3, bpm: 176,
  music: 'finale',
  roleRule: true,
  hp: [0.34, 0.12],
  blurb: 'Midnight. The waltz comes back at double speed with both themes playing at once, climbing in key. Every trick from the first two phases returns, faster, and the Grand Frenzy stacks them all — it always comes last.',
  screen: { tint: '#3a1d8a', tintAlpha: 0.2, vignette: 0.6 },

  pieces: [
    // ------------------------------------------------------------------ 3.1
    {
      id: '3.1', name: 'The Spin', bars: 18, bpmRamp: [176, 196], intensity: 2,
      boss: 'The dancers whirl around each other in the centre and open to arm\'s length with the silk ribbon pulled taut: a spinning blade (the Lead\'s half hurts Leaders, the Follow\'s half hurts Followers), while both spray spiral arms in their own colours. Then the HAMMER THROW: the Lead calls "OUT!" and on the next 1 he plants himself in the centre and flings her all the way out to the ghost ring — for one bar the blade reaches the walls and sweeps at full speed — before reeling her back in. They close together, the Follow calls "REVERSE!", and the spin changes direction.',
      hazard: 'Ghost couples circle the outer ring and reverse direction with the dancers.',
      screen: 'The camera slowly rotates with the dancers and reverses when they do.',
      cues: 'Lead: "OUT!" · Follow: "REVERSE!" — both called on 1, happening on the next 1. The blade\'s reach flickers as a circle about 0.7 s before it opens or the hammer flies.',
      setup(S) {
        const v = S.vars; v.dir = 1; v.cam = 0; v.base = 0; v.tele = 0;
        S.pair.x = CX; S.pair.y = CY; S.pair.sep = 90; S.pair.spin = 2.2;
        v.ring = M.ghostRing(S, 8, 455, 0.55);
      },
      onBeat(S, b) {
        const v = S.vars, P = S.pair, c = b.bar % 6;
        v.base += 0.38 * v.dir;
        M.spinArms(S, v.base);
        if (!b.down) return;
        if (c === 0) { S.before(S.beat + 3, w => { v.tele = 285; S.ribbonOn(w); }); S.ring(P.x, P.y, 24, 230, { shape: 'star', r: 8, color: ICE, offset: v.base }); }
        if (c === 1) { v.tele = 0; S.tween(P, { sep: 560 }, 1, 'out'); }
        if (c === 2) { S.before(S.beat + 3, () => { v.tele = 455; }); S.cue(S.lead, 'OUT!', () => { v.tele = 0; S.tween(P, { pivot: 1, sep: 455, spin: 3.2 * v.dir }, 0.3, 'out'); }); }
        if (c === 4) S.tween(P, { pivot: 0, sep: 560, spin: 2.2 * v.dir }, 0.6, 'inOut');
        if (c === 5) {
          S.tween(P, { sep: 90 }, 1, 'in'); S.after(2, () => S.ribbonOff());
          S.cue(S.follow, 'REVERSE!', () => { v.dir *= -1; v.ring.speed = 0.55 * v.dir; S.tween(P, { spin: 2.2 * v.dir }, 1.5); S.flash(GOLD, 0.2); });
        }
      },
      update(S, dt) { const v = S.vars; v.cam += (0.2 * v.dir - v.cam) * Math.min(1, dt * 1.2); S.screen.rot += v.cam * dt; },
      danger(S, x, y) { return S.vars.tele && Math.hypot(x - CX, y - CY) < S.vars.tele + 15 ? 1 : 0; },
      drawUnder(g, S) {
        const r = S.vars.tele || (S.ribbon.on ? S.pair.sep / 2 * (1 + S.pair.pivot) : 0);
        if (!r) return;
        g.save(); g.strokeStyle = '#ff8aa6'; g.lineWidth = 3; g.setLineDash([12, 10]);
        g.globalAlpha = S.vars.tele ? 0.5 + 0.5 * Math.sin(S.time * 30) : 0.3;
        g.beginPath(); g.arc(CX, CY, r, 0, TAU); g.stroke(); g.restore();
      },
    },

    // ------------------------------------------------------------------ 3.2
    {
      id: '3.2', name: 'Masquerade', meta: true, bars: 24, intensity: 3,
      boss: 'The dancers split up and hide, each one masked and paired with a ghost partner, among seven identical masked ghost couples — and every player is masked too. Shoot a couple enough and its masks come off: a ghost couple explodes into a ring of bullets; a real dancer is REVEALED and stays revealed, breaking away to attack (in their colour) while their ghost partner explodes. Reveal BOTH and every ghost on the floor explodes at once; the dancers rejoin and fight together for two bars, then the Follow calls "ALL CHANGE!".',
      hazard: 'The crowd is solid. ALL CHANGE resummons a fresh masked crowd, re-masks and splits the dancers, and swaps every couple and every player to someone else\'s place.',
      screen: 'Everyone wears the same masked silhouette: no name tags, no health bars, no role rings.',
      cues: 'Revealed dancers shout on the next 1. Follow: "ALL CHANGE!" (called on 1, happens on the next 1).',
      feel: 'Hidden dancers never attack, so the danger while hidden is the crowd and the explosions you cause. The simulated players shoot at random couples. Tick "Labels" to see who is who.',
      setup(S) { S.screen.masquerade = true; S.release(); this.summon(S, false); },
      newCouple(S, real) {
        const c = { x: U.rand(120, 880), y: U.rand(120, 620), rot: U.rand(0, TAU), spin: U.pick([-3, 3]), spd: U.rand(55, 85), hits: 0, real, t: null };
        c.gh = real
          ? S.ghost({ x: c.x, y: c.y, only: real === 'lead' ? 'follow' : 'lead', scale: BOSS_SCALE, r: 28, spin: 0, targetAlpha: 1 })
          : S.ghost({ x: c.x, y: c.y, scale: BOSS_SCALE, sep: HOLD, r: 50, spin: 0, targetAlpha: 1 });
        return c;
      },
      summon(S, shuffle) {
        const v = S.vars;
        S.ghosts.forEach(gh => { gh.remove = true; gh.solid = false; });
        S.lead.unmasked = S.follow.unmasked = false; S.release();
        v.free = {}; v.state = 'hidden'; v.tb = 0;
        v.couples = [];
        for (let k = 0; k < 7; k++) v.couples.push(this.newCouple(S, null));
        v.couples.push(this.newCouple(S, 'lead'), this.newCouple(S, 'follow'));
        if (shuffle) {                                    // everyone ends up somewhere else
          const spots = U.shuffle([...v.couples, ...S.players].map(o => ({ x: o.x, y: o.y })));
          v.couples.forEach((c, k) => { c.x = spots[k].x; c.y = spots[k].y; });
          S.players.forEach((p, k) => { const s = spots[v.couples.length + k]; p.lockUntil = S.beat + 0.45; p.mq = null; S.move(p, s.x, s.y, 0.45); });
          S.flash('#fff', 0.35); S.shake(12); Dance.sfx.swap();
        }
      },
      explodeGhost(S, gh) {
        gh.solid = false;
        S.particle({ x: gh.x, y: gh.y, vx: U.rand(-80, 80), vy: -160, gravity: 400, life: 1, shape: 'mask', size: 9, spin: 8 });
        S.after(0.3, () => { S.ring(gh.x, gh.y, 12, 240, { r: 8, color: GHOST, offset: U.rand(0, TAU) }); S.burst(gh.x, gh.y, GHOST, 16, 200); gh.remove = true; Dance.sfx.shatter(); });
      },
      hitCouple(S, c) {
        const v = S.vars;
        c.hits++;
        if (!c.real && c.hits >= 6) { this.explodeGhost(S, c.gh); c.dead = true; }
        if (c.real && c.hits >= 12) {
          const d = S[c.real];
          d.unmasked = true; d.faceTo = null; v.free[c.real] = true; c.dead = true;
          S.particle({ x: d.x, y: d.y, vx: U.rand(-90, 90), vy: -200, gravity: 400, life: 1.2, shape: 'mask', size: 12, spin: 9 });
          this.explodeGhost(S, c.gh);
          S.at(S.nextDown(), () => S.shout(d, d === S.lead ? 'HOW RUDE!' : 'UNMASKED?!', 2));
          if (v.free.lead && v.free.follow) {
            v.state = 'shatter';
            S.at(S.nextDown(), () => {
              for (const cc of v.couples) if (!cc.dead) { this.explodeGhost(S, cc.gh); cc.dead = true; }
              S.banner('THE CROWD SHATTERS', 2, { size: 44, y: 860, color: GOLD });
              S.closeHold(HOLD, 2); S.pair.spin = 1.5; v.state = 'together'; v.tb = 0;
            });
          }
        }
      },
      update(S, dt) {
        const v = S.vars;
        v.couples = v.couples.filter(c => !c.dead);
        for (const c of v.couples) {
          if (!c.t || U.dist(c, c.t) < 30) c.t = { x: U.rand(120, 880), y: U.rand(120, 880) };
          const a = U.angle(c, c.t); c.x += Math.cos(a) * c.spd * dt; c.y += Math.sin(a) * c.spd * dt; c.rot += c.spin * dt;
          const ox = Math.cos(c.rot) * HOLD / 2, oy = Math.sin(c.rot) * HOLD / 2;
          if (!c.real) { c.gh.x = c.x; c.gh.y = c.y; c.gh.rot = c.rot; continue; }
          const d = S[c.real], sgn = c.real === 'lead' ? -1 : 1;
          d.x = c.x + sgn * ox; d.y = c.y + sgn * oy;
          c.gh.x = c.x - sgn * ox; c.gh.y = c.y - sgn * oy; c.gh.rot = Math.atan2(d.y - c.gh.y, d.x - c.gh.x);
          d.faceTo = c.gh;
        }
        if (v.state !== 'together') for (const k of ['lead', 'follow']) {      // revealed dancers roam toward their prey
          if (!v.free[k] || S.beat < (v.still || 0)) continue;
          const d = S[k], t = S.targetFor(d), a = U.angle(d, t);
          if (U.dist(d, t) > 260) { d.x += Math.cos(a) * 110 * dt; d.y += Math.sin(a) * 110 * dt; }
        }
        // simulated players shoot at a couple they suspect (or at a revealed dancer)
        for (const p of S.players) {
          p.shotT -= dt; if (p.shotT > 0 || S.beat < 0) continue;
          p.shotT = S.beatLen;
          let tgt = v.free.lead ? S.lead : v.free.follow ? S.follow : null;
          if (!tgt) { if (!p.mq || p.mq.dead || S.beat > p.mqUntil) { p.mq = U.pick(v.couples); p.mqUntil = S.beat + 4; } tgt = p.mq; }
          if (tgt) S.shoot(p.x, p.y, U.angle(p, tgt), 700, { friendly: true, shape: 'shot', r: 5, color: '#e8e0ff', life: 1.2 });
        }
        for (const bl of S.bullets) {
          if (!bl.friendly || bl.dead) continue;
          for (const c of v.couples) if (!c.dead && Math.hypot(bl.x - c.x, bl.y - c.y) < 50) { bl.dead = true; this.hitCouple(S, c); break; }
        }
      },
      onBeat(S, b) {
        const v = S.vars;
        if (v.state === 'together') {
          M.spinArms(S, b.i * 0.45, { speeds: [220] });
          if (b.down && ++v.tb === 2) S.cue(S.follow, 'ALL CHANGE!', () => this.summon(S, true));
          return;
        }
        if (v.free.lead && b.beat === 0) S.fan(S.lead.x, S.lead.y, S.aimAt(S.lead, S.targetFor(S.lead)), 0.7, 5, 250, { r: 8, by: S.lead });
        if (v.free.lead && b.down && b.bar % 2 === 1) { v.still = S.beat + 3.4; S.before(S.beat + 3, w => { const t = S.targetFor(S.lead); S.dash(S.lead, clampA(t.x), clampA(t.y), { warn: w, dur: 0.35, w: 100, color: GOLD, by: S.lead }); }); }
        if (v.free.follow && b.beat === 0) S.ring(S.follow.x, S.follow.y, 14, 220, { shape: 'petal', r: 8, by: S.follow, offset: U.rand(0, TAU) });
        if (v.free.follow && b.down && b.bar % 2 === 0) { v.still = S.beat + 3.4; S.before(S.beat + 3, w => { const F = S.follow; M.kick(S, { x: F.x, y: F.y }, S.aimAt(F, S.targetFor(F)), { warn: w, r1: 300, span: 1.4, blades: 11, by: F }); }); }
      },
    },

    // ------------------------------------------------------------------ 3.3
    {
      id: '3.3', name: 'Change! Change! Change!', bars: 20, bpm: 186, intensity: 3,
      boss: 'The role swap at full speed. Every 5 bars the floor is zoned — sometimes painted (a checkerboard of gold and crimson cells, so safety is always one hop away), sometimes subtle (each dancer rains a curtain of their own bullets down half the floor), sometimes with a moving safe circle per role. Then "CHANGE!" calls come one per bar, up to three in a row, each swapping every player\'s role. Count the calls.',
      hazard: 'Gold and crimson role bullets the whole time: the Lead fires at Leaders, the Follow at Followers.',
      screen: null,
      cues: '"CHANGE!" is always called on 1 and the swap always happens on the next 1 — the rhythm is fixed, the number of calls is not. The zones fire one full bar after the last swap.',
      feel: 'The difficulty is in keeping count with the music, not in guessing when the call comes.',
      modes: ['checker', 'curtain', 'circles', 'checker'],
      setup(S) { S.pair.x = CX; S.pair.y = CY; S.pair.sep = 260; S.pair.spin = 1.6; },
      onBeat(S, b) {
        const v = S.vars, P = S.pair, c = b.bar % 5, cyc = Math.floor(b.bar / 5), mode = this.modes[cyc % 4];
        S.both(d => S.fan(d.x, d.y, S.aimAt(d, S.targetFor(d)), 0.4, mode === 'curtain' ? 2 : 3, 280, { r: 8, by: d }));
        if (!b.down) return;
        if (c === 0) {
          S.tween(P, { sep: 260 }, 0.5, 'out');
          if (mode === 'checker') S.rolePattern('checker', 12, 0.8);
          if (mode === 'curtain') { const f = Math.random() < 0.5; M.curtain(S, S.lead, f ? 500 : 40, f ? 960 : 500, 6, { hint: 6 }); M.curtain(S, S.follow, f ? 40 : 500, f ? 500 : 960, 6, { hint: 6 }); }
          if (mode === 'circles') { S.safeCircle('lead', circlePath(S, 0), { r: 150, warn: 9, active: 5 }); S.safeCircle('follow', circlePath(S, Math.PI / 2), { r: 150, warn: 9, active: 5 }); }
          v.calls = cyc === 0 ? 1 : U.randInt(cyc >= 2 ? 2 : 1, mode === 'circles' ? 2 : 3);
        }
        if (c < v.calls) S.cue(c % 2 ? S.follow : S.lead, 'CHANGE!', () => { S.swapRoles(); S.flash('#fff', 0.12); S.tween(P, { rot: P.rot + Math.PI }, 0.3, 'inOut'); });
        if (c === 4) S.tween(P, { sep: 90 }, 0.5, 'in');
      },
    },

    // ------------------------------------------------------------------ 3.4
    {
      id: '3.4', name: 'Grand Frenzy', meta: true, finale: true, bars: 30, bpm: 196, intensity: 4,
      boss: 'The finale: every routine from the fight, back to back at maximum tempo (196 → ~214 BPM). Promenade charges with chandeliers crashing on "three" → the Ribbon Waltz throw (three swings around the ghost ring) → a COME! / both-ways kick with a corte cross straight after → Change! Change! Change! on a checkerboard → the Spin with a hammer throw. Every telegraph is still there, just shorter — hard, but readable.',
      hazard: 'Chandeliers, the ghost ring, the checkerboard — each returns for its own section.',
      screen: 'At the end the Lead falls alone: the screen freezes, flashes red and shouts THEY MUST FALL TOGETHER while the Follow lifts him back up. Then "TOGETHER!" — count 4, 5, 6 — and both must fall on the same 1.',
      cues: 'All the old cues — "OUT!", "COME!", "CHANGE!", "TOGETHER!" — still called on 1 and happening on the next 1.',
      feel: 'Kill rule: the two dancers must die on the same beat. Leads straight into their death.',
      setup(S) {
        const v = S.vars;
        S.hpOverride = true; S.hp.lead = S.hp.follow = 0.12;
        S.pair.x = CX; S.pair.y = CY - 60;
        S.before(0, w => M.chargeNear(S, { warn: w, dur: 0.35 }));
      },
      onBeat(S, b) {
        const v = S.vars, P = S.pair, bar = b.bar;
        if (bar < 23) { S.setBpm(196 + bar * 0.8); S.hp.lead = S.hp.follow = 0.12 * (1 - bar / 25); }
        // ---- bars 0–3: Promenade + chandeliers
        if (bar <= 3) {
          if (b.down) S.before(S.beat + 2, w => M.chandeliers(S, 2, { warn: w }));
          if (b.down && bar < 3) S.before(S.beat + 3, w => M.chargeNear(S, { warn: w, dur: 0.35 }));
          if (b.down && bar === 3) S.after(0.5, () => S.movePair(CX, CY, 2));
        }
        // ---- bars 4–9: Ribbon Waltz throw
        if (b.down && bar === 4) { v.ring = M.ghostRing(S, 10, 420, 0.45); v.T = M.thrower(S, v.ring); S.cue(S.lead, 'OUT!'); const slot = U.randInt(0, 9); S.before(S.beat + 3, w => v.T.throwOut(slot, w)); }
        if (b.down && (bar === 5 || bar === 6)) S.before(S.beat + 3, w => v.T.hop(U.pick([-1, 1]) * U.randInt(2, 4), w));
        if (b.down && bar === 8) v.T.reelIn(0.5);
        if (b.down && bar === 9) { v.ring.ghosts.forEach(gh => { gh.remove = true; }); }
        // ---- bars 10–13: COME → both-ways kick → corte cross
        if (b.down && bar === 10) {
          S.release(); const F = S.follow, a = U.rand(0, TAU), tx = clampA(CX + Math.cos(a) * 380), ty = clampA(CY + Math.sin(a) * 380);
          S.move(F, tx, ty, 0.35, 'out');
          S.cue(S.lead, 'COME!');
          const land = S.beat + 3;
          S.after(0.5, () => S.before(land, w => S.dash(F, S.lead.x + Math.cos(a) * HOLD, S.lead.y + Math.sin(a) * HOLD, { warn: w, dur: 0.3, w: 100, color: CRIMSON, by: F })));
        }
        if (b.down && bar === 11) {
          S.after(0.35, () => { S.closeHold(HOLD, 0.1); S.tween(P, { rot: P.rot + TAU }, 1.2, 'inOut'); });
          const land = S.beat + 3;
          S.after(0.5, () => S.before(land, w => M.kick(S, { x: P.x, y: P.y }, S.aimAt(P, S.targetFor(S.follow)), { warn: w, both: true, by: S.follow })));
        }
        if (b.down && bar === 12) { const land = S.beat + 3; S.after(0.5, () => S.before(land, w => { const ax = U.rand(0, Math.PI); M.cross(S, P.x, P.y, [ax, ax + Math.PI / 3, ax + 2 * Math.PI / 3], { warn: w, active: 0.6 }); })); }
        if (b.down && bar === 13) { S.shout(S.lead, 'CORTE!', 1.5); S.movePair(CX, CY, 2); S.tween(P, { sep: 260 }, 1); P.spin = 1.8; }
        // ---- bars 14–18: Change! Change! Change! on a checkerboard
        if (bar >= 14 && bar <= 18) S.both(d => S.fan(d.x, d.y, S.aimAt(d, S.targetFor(d)), 0.4, 3, 290, { r: 8, by: d }));
        if (b.down && bar === 14) S.rolePattern('checker', 12, 0.8);
        if (b.down && bar >= 14 && bar <= 16) S.cue(bar % 2 ? S.follow : S.lead, 'CHANGE!', () => { S.swapRoles(); S.flash('#fff', 0.12); S.tween(P, { rot: P.rot + Math.PI }, 0.3); });
        // ---- bars 19–22: the Spin + hammer throw
        if (bar >= 19 && bar <= 22) { v.base = (v.base || 0) + 0.4; M.spinArms(S, v.base); }
        if (b.down && bar === 19) { S.tween(P, { sep: 90 }, 0.5); P.spin = 2.4; S.before(S.beat + 3, w => { S.ribbonOn(w); v.tele = 285; }); }
        if (b.down && bar === 20) { v.tele = 0; S.tween(P, { sep: 560 }, 1, 'out'); S.before(S.beat + 3, () => { v.tele = 455; }); S.cue(S.lead, 'OUT!', () => { v.tele = 0; S.tween(P, { pivot: 1, sep: 455, spin: 3.4 }, 0.3, 'out'); }); }
        if (b.down && bar === 22) { S.tween(P, { pivot: 0, sep: HOLD, spin: 0.8 }, 0.8, 'inOut'); S.after(0.8, () => S.ribbonOff()); }
        // ---- bars 23–27: the kill rule
        if (b.down && bar === 23) {
          S.release(); S.move(S.lead, 330, 470, 0.5); S.move(S.follow, 670, 470, 0.5);
          S.hp.lead = 0; S.lead.down = true; S.freeze = true;
          S.flash(CRIMSON, 0.5); S.shake(16); S.tween(S.screen, { zoom: 1.08 }, 0.2, 'out');
          S.banner('THEY MUST FALL TOGETHER', 5, { size: 62, bold: true, color: CRIMSON, y: 420 });
          S.banner('Strike both dancers down on the same beat — or the survivor revives their partner', 5, { size: 22, y: 478, color: '#ffe7b0' });
          S.shout(S.follow, 'NOT WITHOUT YOU!', 3);
        }
        if (b.down && bar === 24) { S.freeze = false; S.tween(S.screen, { zoom: 1 }, 0.5); S.move(S.follow, S.lead.x + 75, S.lead.y, 1.5, 'inOut'); }
        if (b.down && bar === 25) {
          S.lead.down = false; S.tween(S.hp, { lead: 0.08 }, 1); S.hp.follow = 0.08;
          S.burst(S.lead.x, S.lead.y, GOLD, 24); S.float(S.lead.x, S.lead.y - 60, 'Lifted back up!', GOLD);
          S.move(S.follow, 670, 470, 1);
        }
        if (b.down && bar === 26) S.cue(S.lead, 'TOGETHER!');
        if (bar === 26) S.banner(String(4 + b.beat), 0.9, { size: 120, y: 500, color: GOLD });
        if (bar >= 25 && bar <= 26 && !S.lead.down) S.both(d => { if (b.beat === 1) S.fan(d.x, d.y, S.aimAt(d, S.targetFor(d)), 0.5, 3, 260, { r: 8, by: d }); });
        if (b.down && bar === 27) {
          S.hp.lead = S.hp.follow = 0; S.lead.down = S.follow.down = true;
          S.bullets.forEach(bl => S.burst(bl.x, bl.y, GOLD, 1, 60)); S.bullets.length = 0; S.zones.length = 0;
          S.flash('#fff', 0.6); S.banner('IN STEP!', 4, { size: 72, color: GOLD }); Dance.sfx.chord(); S.silence = true;
        }
      },
      update(S) { if (S.vars.T) S.vars.T.update(); },
      danger(S, x, y) { return S.vars.tele && Math.hypot(x - S.pair.x, y - S.pair.y) < S.vars.tele + 15 ? 1 : 0; },
      drawUnder(g, S) {
        if (!S.vars.tele) return;
        g.save(); g.strokeStyle = '#ff8aa6'; g.lineWidth = 3; g.setLineDash([12, 10]); g.globalAlpha = 0.5 + 0.5 * Math.sin(S.time * 30);
        g.beginPath(); g.arc(S.pair.x, S.pair.y, S.vars.tele, 0, TAU); g.stroke(); g.restore();
      },
    },

    // ------------------------------------------------------------------ death
    {
      id: '✦', name: 'The Last Note', kind: 'transition', bars: 6, countIn: 0, bpmRamp: [100, 48], music: 'dirge', intensity: 1,
      desc: 'Death. Both dancers lie where they fell. The Invitation theme plays one last time, slowing and drifting out of tune, as they drag themselves toward each other and meet in one final hold — then the music cuts, and they shatter into a storm of rose petals. Nothing is left on the floor.',
      setup(S) {
        S.hpOverride = true; S.hp.lead = S.hp.follow = 0; S.screen.hpMode = 'hidden';
        S.release(); S.lead.x = 330; S.lead.y = 470; S.follow.x = 670; S.follow.y = 470;
        S.lead.down = S.follow.down = true;
      },
      update(S) { const k = U.clamp(S.beat / 18, 0, 1); S.detune = 1 - 0.1 * k; },
      onBeat(S, b) {
        if (b.i === 1) {
          S.lead.down = S.follow.down = false; S.lead.alpha = S.follow.alpha = 0.85;
          S.lead.faceTo = S.follow; S.follow.faceTo = S.lead;
          S.move(S.lead, CX - HOLD / 2, CY - 20, 7, 'inOut'); S.move(S.follow, CX + HOLD / 2, CY - 20, 7, 'inOut');
        }
        if (b.i === 8) { S.closeHold(HOLD, 0.5); S.pair.spin = 0.5; S.tween(S.follow, { dip: 1 }, 1.5); }
        if (b.i === 10) {
          S.silence = true; S.flash('#fff', 0.9); S.shake(20); Dance.sfx.crash(0.5); Dance.sfx.shatter();
          S.pair.spin = 0;
          for (const d of [S.lead, S.follow]) {
            S.burst(d.x, d.y, d === S.lead ? GOLD : CRIMSON, 70, 420, 'petal');
            S.burst(d.x, d.y, PETAL, 40, 260, 'petal');
            S.tween(d, { alpha: 0 }, 1.2, 'out');
          }
        }
        if (b.i === 12) S.banner('THE DANCERS HAVE FALLEN', 6, { size: 54, color: GOLD, y: 460 });
        if (b.i === 13) S.banner('The music stops.', 5, { size: 24, y: 520, color: IVORY });
      },
    },
  ],
});
})();
