/* Phase 2 — The Tango.
 * One object per set piece in `pieces`. To change an attack, edit only that object.
 * Reusable attacks live in viz/moves.js (Dance.moves). Commands always go through S.cue (called on 1, happen on the next 1).
 * The role rule is on for this whole phase: `by: dancer` attacks only hurt that dancer's role.
 * API reference: CLAUDE.md. Arena is 1000×1000 (playable 40–960); durations are in beats. */
(function () {
const { U, CX, CY, TAU, HOLD, moves: M } = Dance;
const CRIMSON = '#ff2e4d', WHITE = '#fff4ec', ROSE = '#e0305a', GOLD = '#ffd27a';
const clampA = v => U.clamp(v, 90, 910);

Dance.phase({
  number: 2,
  title: 'The Tango',
  dance: 'Argentine tango',
  timeSig: 4, bpm: 132,
  music: 'tango',
  roleRule: true,
  hp: [0.67, 0.34],
  blurb: 'Sharp walks, dead stops, sudden pulls. The dancers fight each other as much as they dance. As all fight: each dancer\'s own attacks only hit their role; what they do together hits everyone.',
  screen: { tint: '#d01030', tintAlpha: 0.14 },

  pieces: [
    // ------------------------------------------------------------------ 2.1
    {
      id: '2.1', name: 'Caminata', bars: 16, intensity: 2,
      boss: 'The dancers stand at opposite walls and stalk toward each other, one sharp step per beat; every stomp throws out a ring in that dancer\'s colour. They lock together in the middle on "ONE" with a dramatic "CORTE!" — everything freezes for a beat — then a cross of beams blasts across the whole ballroom from where they met. They split to new walls and do it again from a different angle.',
      hazard: 'The beams are only revealed half a beat before the dancers meet, so you have about a beat and a half to get out of the cross. From bar 9 there are three beams (six rays). The beams are a together-attack: they hurt everyone.',
      screen: 'On the corte the music stops dead, bullets freeze and the camera punches in.',
      cues: 'Lead: "CORTE!" on the 1 where they meet.',
      setup(S) { S.release(); this.place(S, true); },
      place(S, instant) {
        const v = S.vars;
        v.M = { x: U.rand(340, 660), y: U.rand(330, 670) };
        v.ax = U.pick([0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4]) + U.rand(-0.2, 0.2);
        const ux = Math.cos(v.ax), uy = Math.sin(v.ax);
        v.from = { lead: { x: clampA(v.M.x - ux * 400), y: clampA(v.M.y - uy * 400) }, follow: { x: clampA(v.M.x + ux * 400), y: clampA(v.M.y + uy * 400) } };
        v.to = { lead: { x: v.M.x - ux * HOLD / 2, y: v.M.y - uy * HOLD / 2 }, follow: { x: v.M.x + ux * HOLD / 2, y: v.M.y + uy * HOLD / 2 } };
        for (const k of ['lead', 'follow']) {
          if (instant) { S[k].x = v.from[k].x; S[k].y = v.from[k].y; } else S.move(S[k], v.from[k].x, v.from[k].y, 1.6, 'inOut');
          S[k].faceTo = v.M;
        }
      },
      onBeat(S, b) {
        const v = S.vars, c = b.i % 8, cyc = Math.floor(b.i / 8);
        if (c <= 3) {
          for (const k of ['lead', 'follow']) {
            const d = S[k], t = (c + 1) / 5, x = U.lerp(v.from[k].x, v.to[k].x, t), y = U.lerp(v.from[k].y, v.to[k].y, t);
            S.move(d, x, y, 0.2, 'snap');
            S.after(0.2, () => { S.ring(x, y, 10, 230, { r: 8, by: d, offset: U.rand(0, TAU) }); S.shake(4); });
          }
          if (c === 3) {
            S.before(S.beat + 2, w => {  // the reveal: just before they meet (this is the reference telegraph timing)
              const angles = cyc < 4 ? [v.ax, v.ax + Math.PI / 2] : [v.ax, v.ax + Math.PI / 3, v.ax + 2 * Math.PI / 3];
              M.cross(S, v.M.x, v.M.y, angles, { warn: w, active: 0.75 });
            });
            S.after(0.9, () => { S.silence = true; });
          }
        }
        if (c === 4) {
          for (const k of ['lead', 'follow']) { S[k].x = v.to[k].x; S[k].y = v.to[k].y; S[k].faceTo = null; }
          S.closeHold(HOLD, 0.1);
          S.shout(S.lead, 'CORTE!', 1.4); S.freeze = true;
          S.tween(S.screen, { zoom: 1.08 }, 0.15, 'out');
          S.after(0.9, () => { S.silence = false; });
        }
        if (c === 5) {
          S.freeze = false; S.tween(S.screen, { zoom: 1 }, 0.4);
          S.ring(v.M.x, v.M.y, 28, 270, { r: 9, color: WHITE, offset: U.rand(0, TAU) });
          S.flash('#ff2040', 0.3); S.shake(14);
        }
        if (c === 6) { S.release(); this.place(S, false); }
      },
    },

    // ------------------------------------------------------------------ 2.2
    {
      id: '2.2', name: 'Leg Whips', bars: 20, intensity: 3,
      boss: 'Two routines, alternating. WHIP: the Lead calls "COME!" and yanks the Follow across the floor to him along a telegraphed lane; he spins her a full turn and she kicks — a huge 200° arc (both ways on every second whip) plus a crescent of blades — then he flings her back out. SPIN: first he calls "SPIN!" and swings her around him on the taut ribbon for one full turn, petals spraying off her; then he reels her in with "COME!" straight into the whip.',
      hazard: 'Roses thrown from the "audience" bloom into rings of thorns one bar after landing (they hurt everyone).',
      screen: 'The camera snaps about 10° with each kick, like a tango head turn.',
      cues: 'Lead: "COME!" and "SPIN!" — each called on 1, happening on the next 1. Every lane and the kick arc appear 1.5 beats before they fire; the kick always lands on a 1.',
      feel: 'Under the role rule the kick and her lanes only hurt Followers; the Lead\'s half of the ribbon only hurts Leaders.',
      setup(S) {
        const v = S.vars;
        S.release(); S.lead.x = CX - 100; S.lead.y = CY + 40; S.follow.x = CX + 330; S.follow.y = CY - 180;
        v.seq = ['COME', 'PULL', 'KICK', 'FLING', 'SPIN', 'ORBIT', 'COME', 'PULL', 'KICK', 'FLING'];
        v.roses = []; v.whips = 0;
      },
      onBeat(S, b) {
        const v = S.vars;
        if (b.beat === 2 && b.bar % 3 === 1) { this.throwRose(S); this.throwRose(S); }
        if (b.down) this[v.seq[b.bar % v.seq.length]](S, b);
      },
      COME(S) {
        const v = S.vars, L = S.lead, F = S.follow;
        S.cue(L, 'COME!');
        S.before(S.beat + 4, w => {
          const a = U.angle(L, F);
          v.meet = { x: L.x + Math.cos(a) * HOLD, y: L.y + Math.sin(a) * HOLD };
          S.dash(F, v.meet.x, v.meet.y, { warn: w, dur: 0.35, w: 100, color: CRIMSON, by: F });
        });
      },
      PULL(S) {
        const v = S.vars;
        S.after(0.4, () => { S.closeHold(HOLD, 0.1); S.tween(S.pair, { rot: S.pair.rot + TAU }, 1.5, 'inOut'); });
        S.before(S.beat + 4, w => {
          v.whips++;
          M.kick(S, { x: S.pair.x, y: S.pair.y }, S.aimAt(S.pair, S.targetFor(S.follow)), { warn: w, both: v.whips % 2 === 0, by: S.follow });
        });
      },
      KICK(S) {
        S.before(S.beat + 4, w => {
          const P = S.pair, a = U.rand(0, TAU), tx = clampA(P.x + Math.cos(a) * 420), ty = clampA(P.y + Math.sin(a) * 420), F = S.follow;
          S.after(w, () => S.release());
          S.dash(F, tx, ty, { from: { x: F.x, y: F.y }, warn: w, dur: 0.35, w: 100, color: CRIMSON, ease: 'out', by: F });
        });
      },
      FLING(S) { S.after(1, () => S.move(S.lead, U.rand(330, 670), U.rand(330, 670), 2)); },
      SPIN(S) {
        const v = S.vars, L = S.lead, F = S.follow;
        S.cue(L, 'SPIN!');
        const wall = Math.min(L.x - 60, 940 - L.x, L.y - 60, 940 - L.y);
        v.orbitR = Math.min(U.dist(L, F), wall - 30, 420);
        const a = U.angle(L, F);
        S.move(F, L.x + Math.cos(a) * v.orbitR, L.y + Math.sin(a) * v.orbitR, 1);
        S.before(S.beat + 4, w => { S.ribbonOn(w); v.orbitTele = true; });
      },
      ORBIT(S) {
        const v = S.vars, L = S.lead, F = S.follow;
        v.orbitTele = false;
        v.orbit = { start: S.beat, a0: U.angle(L, F), dir: U.pick([-1, 1]) };
        for (let k = 0; k < 8; k++) S.after(k * 0.5, () => S.fan(F.x, F.y, U.angle(L, F), 0.6, 3, 230, { shape: 'petal', r: 8, by: F }));
        S.after(4, () => { v.orbit = null; S.ribbonOff(); });
      },
      update(S) {
        const v = S.vars, o = v.orbit;
        if (!o) return;
        const a = o.a0 + o.dir * TAU * U.clamp((S.beat - o.start) / 4, 0, 1);
        S.follow.x = S.lead.x + Math.cos(a) * v.orbitR; S.follow.y = S.lead.y + Math.sin(a) * v.orbitR;
      },
      throwRose(S) {
        const t = S.randomPlayer();
        const tx = clampA(t.x + U.rand(-160, 160)), ty = clampA(t.y + U.rand(-160, 160));
        const edge = U.pick([[U.rand(60, 940), 10], [U.rand(60, 940), 990], [10, U.rand(60, 940)], [990, U.rand(60, 940)]]);
        const r = { sx: edge[0], sy: edge[1], tx, ty, born: S.beat, landed: false };
        S.vars.roses.push(r);
        S.after(1, () => {
          r.landed = true;
          S.zone({ shape: 'ring', x: tx, y: ty, r0: 26, r1: 85, warn: 4, active: 0.6, color: ROSE });
          S.after(4, () => { r.done = true; S.ring(tx, ty, 10, 190, { shape: 'thorn', r: 7, color: '#7fe08a', offset: U.rand(0, TAU) }); S.burst(tx, ty, ROSE, 14); });
        });
      },
      drawUnder(g, S) {
        if (!S.vars.orbitTele) return;
        g.save(); g.strokeStyle = '#ff8aa6'; g.lineWidth = 3; g.setLineDash([12, 10]);
        g.globalAlpha = 0.5 + 0.5 * Math.sin(S.time * 30);
        g.beginPath(); g.arc(S.lead.x, S.lead.y, S.vars.orbitR, 0, TAU); g.stroke(); g.restore();
      },
      drawOver(g, S) {
        for (const r of S.vars.roses) {
          if (r.done) continue;
          const p = r.landed ? 1 : U.clamp(S.beat - r.born, 0, 1);
          const x = U.lerp(r.sx, r.tx, p), y = U.lerp(r.sy, r.ty, p), h = Math.sin(Math.PI * p) * 120;
          g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(x, y, 10, 6, 0, 0, TAU); g.fill();
          Dance.drawRose(g, x, y - h, 1.3, r.landed ? 0.4 : S.time * 8);
        }
      },
    },

    // ------------------------------------------------------------------ 2.3
    {
      id: '2.3', name: 'Figure Eights in the Dark', bars: 16, intensity: 2,
      boss: 'In the dark, both dancers trace the same figure eight as mirror images. Every 2 bars their paths cross in the centre and the meeting point erupts in a double ring (a together-attack, hurts everyone). The Follow leaves a trail of crimson bullets; the Lead is a shadow you can only see in light and fires fans at Leaders.',
      hazard: 'BLACKOUT SWITCH: for the beat before every meeting the lights cut out completely — only the eruption telegraph glows in the centre. On the meeting beat the dancers hit the centre in an IMPACT FRAME and light floods the floor — and the figure eight has turned 90° or reversed direction. CHANDELIER FLICKER: the broken chandeliers overhead sputter back to life for a beat at a time, lighting up random patches of floor.',
      screen: 'Darkness outside the spotlights; total black before each meeting; on the meeting a white impact frame, screen shake, camera punch-in and a burst of light.',
      feel: 'Learn where the centre is in the dark, then re-read the pattern after every blackout. Tick "Labels" to see where the Lead is.',
      setup(S) {
        const v = S.vars;
        S.release(); S.lead.shadow = true;
        v.th = 0; v.dir = 1; v.rot = 0; v.black = -99; v.flashAt = -99; v.flick = [];
        this.place(S);
        S.tween(S.screen, { darkness: 0.94 }, 3);
      },
      place(S) {
        const v = S.vars, dx = 360 * Math.sin(v.th), dy = 200 * Math.sin(2 * v.th), close = Math.max(0, 1 - Math.abs(dx) / 70);
        const c = Math.cos(v.rot), s = Math.sin(v.rot);
        const put = (d, lx, ly) => { d.x = CX + lx * c - ly * s; d.y = CY + lx * s + ly * c; };
        put(S.lead, -dx, dy - 42 * close); put(S.follow, dx, dy + 42 * close);
      },
      update(S, dt) {
        const v = S.vars;
        if (S.beat >= 0) v.th += v.dir * TAU / 16 * dt / S.beatLen;
        this.place(S);
        if (S.beat > 0) S.screen.darkness = S.beat - v.black < 1 ? 1 : 0.94;
      },
      onBeat(S, b) {
        const v = S.vars;
        for (const off of [0, 0.5]) S.after(off, () => S.shoot(S.follow.x, S.follow.y, U.rand(0, TAU), 25, { r: 8, by: S.follow, life: 3.5 }));
        if (b.i % 8 === 4) S.fan(S.lead.x, S.lead.y, S.aimAt(S.lead, S.targetFor(S.lead)), 0.7, 5, 250, { shape: 'lance', r: 7, by: S.lead });
        if (b.i % 8 === 6) S.before(S.beat + 2, w => S.zone({ x: CX, y: CY, r: 150, warn: w, active: 0.35, color: CRIMSON }));
        if (b.i % 8 === 7) v.black = S.beat;                // blackout: the beat before they meet
        if (b.i % 8 === 0 && b.i > 0) {                     // impact frame: they hit the centre and the light comes back
          v.flashAt = S.beat;
          S.flash('#fff', 0.75); S.shake(16);
          S.screen.zoom = 1.07; S.tween(S.screen, { zoom: 1 }, 0.6, 'out');
          S.ring(CX, CY, 32, 260, { r: 9, color: GOLD, offset: U.rand(0, TAU) });
          S.after(0.5, () => S.ring(CX, CY, 32, 200, { shape: 'petal', r: 8, color: CRIMSON, offset: U.rand(0, TAU) }));
          // switch the pattern while both are in the centre (the turn eases over half a beat under the flash)
          if (Math.random() < 0.5) S.tween(v, { rot: v.rot + U.pick([-1, 1]) * Math.PI / 2 }, 0.5, 'inOut'); else v.dir *= -1;
        }
        if (b.beat === 2) v.flick.push({ x: U.rand(140, 860), y: U.rand(140, 860), at: S.beat });
        v.flick = v.flick.filter(f => S.beat - f.at < 1.2);
      },
      lights(S) {
        const v = S.vars;
        if (S.beat - v.black < 1) return S.zones.length ? [{ x: CX, y: CY, r: 170 }] : [];   // only the telegraph glows
        const L = S.players.map(p => ({ x: p.x, y: p.y, r: 120 }));
        const k = 1 - (S.beat - v.flashAt);
        if (k > 0) L.push({ x: CX, y: CY, r: 300 + 600 * k });                                 // the impact's burst of light
        L.push({ x: S.follow.x, y: S.follow.y, r: 125 });
        if (S.zones.length) L.push({ x: CX, y: CY, r: 200 });
        for (const f of v.flick) if (Math.sin(S.time * 40 + f.x) > -0.3) L.push({ x: f.x, y: f.y, r: 190 });
        if (S.debug) L.push({ x: S.lead.x, y: S.lead.y, r: 90 });
        return L;
      },
      drawOver(g, S) {
        for (const f of S.vars.flick) { g.save(); g.globalAlpha = 0.6 + 0.4 * Math.sin(S.time * 40 + f.x); Dance.drawChandelier(g, f.x, f.y - 30, 0.7); g.restore(); }
      },
    },

    // ------------------------------------------------------------------ 2.4
    {
      id: '2.4', name: 'Musical Statues', bars: 24, intensity: 4,
      boss: 'The dancers circle each other at arm\'s length, firing in unison (each in their own colour). The Lead calls "STOP!" on 1, and on the next 1 the music cuts, every bullet freezes and the dancers snap together into a frozen dip. If nobody moves, the Lead calls "AND…" and on the next 1 the music returns: "TANGO!".',
      hazard: 'If ANY player moves while the music is silent, nobody gets hit — instead the dancers get ANGRY: the music crashes back in a key higher and they go into a two-bar FRENZY (dense rings every beat, charges at whoever moved). Then they calm down for a bar. No statues during a frenzy.',
      screen: 'Silence; a red pulse during the frenzy.',
      cues: 'Lead: "STOP!" (on 1, freeze on the next 1) · "AND…" (on 1, music back on the next 1). Freezes last 1 or 2 bars.',
      feel: 'Hold WASD during a freeze to trigger the frenzy yourself.',
      setup(S) { const v = S.vars; S.pair.x = CX; S.pair.y = CY - 40; S.pair.sep = 340; S.pair.spin = 1.4; v.state = 'attack'; v.n = 0; v.k = 0; v.lens = [1, 2, 1, 2]; v.moved = new Set(); },
      onBeat(S, b) {
        const v = S.vars;
        if (b.down) this.bar(S);
        if (v.state === 'attack' || v.state === 'stopcue') this.attack(S, b);
        if (v.state === 'frenzy') this.frenzy(S, b);
      },
      bar(S) {
        const v = S.vars, P = S.pair;
        if (v.state === 'attack' && ++v.n >= 3) { v.state = 'stopcue'; v.freezeAt = S.cue(S.lead, 'STOP!'); }
        else if (v.state === 'stopcue' && S.beat >= v.freezeAt) this.freeze(S);
        else if (v.state === 'frozen') {
          v.fb++;
          if (v.fb >= v.len) { if (v.moved.size) this.frenzyStart(S); else this.resume(S); }
          else if (v.fb === v.len - 1 && !v.moved.size) S.shout(S.lead, 'AND…', 3.5);
        } else if (v.state === 'frenzy' && ++v.fz >= 2) {
          v.state = 'calm'; S.setBpm(132); S.keyShift = 0; S.tween(S.screen, { tintAlpha: 0.14 }, 2);
          S.closeHold(HOLD, 2); P.spin = 0.6;
        } else if (v.state === 'calm') { v.state = 'attack'; v.n = 0; S.tween(P, { sep: 340 }, 1, 'out'); P.spin = 1.4; }
      },
      attack(S, b) {
        const P = S.pair;
        S.both((d, mir) => {
          if (b.beat === 0) S.ring(d.x, d.y, 18, 240, { r: 8, by: d, offset: mir(0.3) });
          if (b.beat === 1) S.fan(d.x, d.y, S.aimAt(d, S.targetFor(d)), 0.8, 5, 260, { shape: 'lance', r: 7, by: d });
          if (b.beat === 2) S.ring(d.x, d.y, 18, 200, { shape: 'petal', r: 8, by: d, offset: mir(0.6) });
          if (b.beat === 3) for (let k = 0; k < 3; k++) S.line(d.x, d.y, mir(P.rot + Math.PI) + k * TAU / 3, 4, 150, 300, { r: 8, by: d });
        });
      },
      freeze(S) {
        const v = S.vars, P = S.pair;
        v.state = 'frozen'; v.fb = 0; v.len = v.lens[v.k++ % v.lens.length]; v.start = S.beat; v.moved = new Set();
        v.fidget = Math.random() < 0.4 ? S.randomPlayer() : null;
        S.banner('STOP!', 1.5, { size: 130, bold: true, color: '#ff3b5c', y: 470 });
        S.silence = true; S.freeze = true; v.spin = P.spin; P.spin = 0;
        S.tween(P, { sep: HOLD }, 0.25, 'snap'); S.tween(S.follow, { dip: 1 }, 0.25, 'snap');
        if (v.len === 1) S.shout(S.lead, 'AND…', 3.5);
      },
      resume(S) {
        const v = S.vars, P = S.pair;
        v.state = 'attack'; v.n = 0;
        S.silence = false; S.freeze = false; P.spin = v.spin;
        S.shout(S.lead, 'TANGO!', 2); S.flash('#fff', 0.15);
        S.tween(P, { sep: 340 }, 0.5, 'out'); S.tween(S.follow, { dip: 0 }, 0.3);
      },
      frenzyStart(S) {
        const v = S.vars;
        v.state = 'frenzy'; v.fz = 0;
        S.silence = false; S.freeze = false; S.keyShift = 1; S.setBpm(148);
        S.tween(S.follow, { dip: 0 }, 0.2); S.release();
        S.shout(S.lead, 'HOW DARE YOU!', 3); S.flash('#ff1030', 0.6); S.shake(18);
        S.tween(S.screen, { tintAlpha: 0.32 }, 0.5);
      },
      frenzy(S, b) {
        const v = S.vars, movers = [...v.moved];
        S.both((d, mir) => S.ring(d.x, d.y, 20, 280, { r: 8, by: d, offset: mir(b.i * 0.4) }));
        if (b.beat === 0 || b.beat === 2) S.before(S.beat + 2, w => S.both(d => {
          const t = movers.length ? U.pick(movers) : S.targetFor(d);
          S.dash(d, clampA(t.x), clampA(t.y), { warn: w, dur: 0.35, w: 100, color: d === S.lead ? GOLD : CRIMSON, by: d });
        }));
        S.flash('#ff1030', 0.12);
      },
      update(S) {
        const v = S.vars;
        if (v.state !== 'frozen' || S.beat < v.start + 0.15) return;
        for (const p of S.players) if (p.speedNow > 30 && !v.moved.has(p)) { v.moved.add(p); S.float(p.x, p.y - 30, 'MOVED!', '#ff5070'); }
      },
      playerAI(S, p, dt) {
        const v = S.vars;
        if (v.state !== 'frozen') return false;
        if (p === v.fidget && S.beat > v.start + 0.6) { p.x += Math.cos(S.time * 9) * 80 * dt; p.y += Math.sin(S.time * 7) * 80 * dt; }
        p.vx = p.vy = 0;
        return true;
      },
    },

    // ------------------------------------------------------------------ transition
    {
      id: '→3', name: 'Midnight', kind: 'transition', bars: 4, countIn: 0, intensity: 3,
      desc: 'The dancers spin together faster and faster until the ballroom shakes apart: the chandeliers crash down, the lights die, and the room is left in cold midnight violet. They fling apart, and the waltz returns — faster.',
      setup(S) { S.pair.x = CX; S.pair.y = CY; S.pair.spin = 2; S.tween(S.pair, { spin: 7 }, 5, 'in'); },
      onBeat(S, b) {
        if (b.i === 4) { M.chandeliers(S, 5, { warn: 2, harmless: true }); Dance.sfx.crash(); S.shake(18); }
        if (b.i === 8) {
          S.silence = true; S.screen.tint = '#3a1d8a';
          S.tween(S.screen, { tintAlpha: 0.22, vignette: 0.65 }, 2);
          S.screen.darkness = 0.9; S.tween(S.screen, { darkness: 0 }, 3, 'in');
        }
        if (b.i === 10) { S.banner('PHASE 3 — THE ETERNAL WALTZ', 4, { size: 48 }); S.tween(S.pair, { sep: 320, spin: 1 }, 1.5, 'out'); }
      },
      lights(S) { return [{ x: S.pair.x, y: S.pair.y, r: 260 }]; },
    },
  ],
});
})();
