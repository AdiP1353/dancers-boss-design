# The Dancers — boss visualiser

Design visualiser for "The Dancers", a duo ballroom boss in a friend's top-down, 2–4 player, Terraria-like bullet hell.
Two separate bosses — the **Lead** (gold) and the **Follow** (crimson) — dance together: they start each set piece in a
close hold, open out to attack, and come back together. 3 phases × 4 set pieces; each set piece = up to three parts:
**boss** attack, arena **hazard**, **screen** effect. Some are "meta".

Design rules the user has set (keep to these):
* **The cue rule:** every command ("TURN!", "OUT!", "COME!", "SPIN!", "STOP!", "AND…", "CHANGE!", "REVERSE!", "ALL CHANGE!",
  "TOGETHER!") is shouted on beat 1 of a bar and happens on beat 1 of the NEXT bar — always `S.cue(...)`. Difficulty comes from
  the music, never from unpredictable call timing. Flavour shouts ("CORTE!", "HOW RUDE!") also land on a 1.
* **Roles:** players are NOT tied together. At fight start each player is randomly dealt **Leader** or **Follower**, kept all
  fight unless an attack swaps them ("CHANGE!" swaps roles, never positions).
* **The role rule** (on for the WHOLE fight — `roleRule: true` on every phase): a dancer's own attacks only hurt
  their role (Lead → gold → Leaders, Follow → crimson → Followers; pass `by: dancer`). Things they do TOGETHER in a hold
  (pair charges, corte beams, centre eruptions) and arena hazards (chandeliers, ghosts, roses) hurt everyone. The ribbon is
  split: the Lead's half hurts Leaders, the Follow's half hurts Followers. Clarity aid: a soft chime + sparkle when something
  passes through you harmlessly (the user chose this over fading).
* Zoning by role should often be subtle (made by the dancers' attacks, e.g. `M.curtain`), sometimes explicit (painted
  `S.rolePattern`), sometimes moving (`S.safeCircle`).
* **The telegraph rule:** big attacks are telegraphed Terraria-style (thin flickering line / filling area) for ≈0.7 s —
  the Caminata's 1.5 beats at 132 BPM is the reference. Use `S.before(landBeat, warn => …)` so the telegraph length comes from
  `S.tele()` and the attack still lands on its beat. Exceptions: role-zone patterns (they wait for CHANGE calls) and hazards
  timed to the music (petal wakes on "two, three", roses).
* **Attack order: the routine, then a shuffle.** Each phase first performs its set pieces in their choreographed order; while
  the phase still has health it repeats them shuffled (never the same twice in a row); `finale: true` (3.4) always comes last,
  then the transition. The full fight models "health left" as `encores` (default 2) shuffled repeats per phase.
* The dancers come together and separate throughout — it should read as a dance.
* One escalating track for the whole fight, built on two motifs (see "Music"). Same ballroom arena throughout; only lighting changes.
* The fight ends with the dancers dying (shatter into petals), not bowing. They must die on the same beat (kill rule), and the
  first time one falls alone the screen makes that impossible to miss. No fake ending.

## Files

| File | What lives there |
|---|---|
| `index.html` | Overview page (links, design rules, controls). Lists set piece names by hand — keep in sync. |
| `fight.html` | The whole fight in order, music continuous, auto-advance on (loads all three phase files) |
| `phase1.html` / `phase2.html` / `phase3.html` | One phase each (load `viz/engine.js` + `viz/phaseN.js`) |
| `viz/phase1.js` | The Waltz (3/4, 116): 1.1 Promenade, 1.2 Rise and Fall, 1.3 Ribbon Waltz, 1.4 Lead & Follow (role zoning), →2 Into the Tango |
| `viz/phase2.js` | The Tango (4/4, 132): 2.1 Caminata, 2.2 Leg Whips, 2.3 Figure Eights in the Dark, 2.4 Musical Statues (+frenzy), →3 Midnight |
| `viz/phase3.js` | The Eternal Waltz (3/4, 176+): 3.1 The Spin (+hammer throw), 3.2 Masquerade, 3.3 Change! Change! Change!, 3.4 Grand Frenzy (`finale: true`, kill rule), ✦ The Last Note (death) |
| `viz/moves.js` | `Dance.moves` (M): reusable attacks — `chargeNear`, `wake`, `chandeliers`, `kick`, `cross`, `spinArms`, `curtain`, `ghostRing`, `thrower` (ribbon throw: `throwOut`, `hop`, `reelIn`, `update`). The finale stacks these. |
| `viz/engine.js` | Engine: beat clock, music, entities, roles, player AI, rendering, panel UI. Edit only for reusable capabilities. |
| `viz/style.css` | Styles |
| `.claude/serve.py` | No-cache static server on :8765 (`.claude/launch.json` → `dancers-viz`) |

No build step. Pages also work from `file://`. `phase2.html#2.3` opens a set piece directly.

## How to edit (efficient path)

* **Change an attack** → edit only that set-piece object in `viz/phaseN.js`, and update its `boss` / `hazard` / `screen` /
  `cues` / `feel` text — the side panel shows that text, so it is the design doc.
* Add / remove / reorder → the `pieces` array (+ `index.html` names). Phase-wide tempo/lighting/music → the `Dance.phase({...})` header.
* Test: in the browser console, `Dance._debug` exposes `{ S, loadPiece, step, render }`; step `1/60` repeatedly to fast-forward.

## Conventions

* World 1000×1000, centre `CX,CY = 500,500`, playable floor 40–960. Player speed 300 u/s; bosses drawn at `BOSS_SCALE` 2.
* **Durations are in beats** (`warn`, `active`, `S.after`, `S.tween`, `S.move`). Bullet `life` is seconds; speeds units/second.
* Inside `onBeat` and timer callbacks `S.beat` is pinned to the exact beat, so whole-number `warn`s land exactly on beats.
  Schedule things that must sound "on the music" (crashes, kicks, landings) with whole-beat offsets from a beat.
* `onBeat(S, b)`: `b = { i, bar, beat, down }` (0-based). Count-in beats ("5, 6, 7, 8") never reach `onBeat`.
* Hooks are called as methods (`this` = the set piece) → helpers can live on the object (`this.charge(...)`).
* `S.vars` = per-run scratch state. Bar counts: keep the cycle logic in sync with `bars`.

## Set piece schema

```js
{
  id: '2.2', name: 'Leg Whips', bars: 16, intensity: 3,        // intensity 0–4 = music layers
  meta: true, kind: 'transition', desc: '…',                    // transitions use desc
  boss: '…', hazard: '…' | null, screen: '…' | null, cues: '…', feel: '…',
  bpm, bpmRamp: [from, to], timeSig, music, transpose, countIn: 4,
  setup(S) {}, onBeat(S, b) {}, update(S, dt) {},
  drawUnder(g, S) {}, drawOver(g, S) {}, drawScreen(g, S) {},   // world / world / screen (0–1000)
  lights(S) { return [{x, y, r}] },                               // when S.screen.darkness > 0
  hurts(S, p) {}, danger(S, x, y, p) {},                          // custom damage / AI avoidance (0..1)
  aiTarget(S, p) {}, playerAI(S, p, dt) {}, zoneDangerFor(S, p, z) {},
}
```

## Engine API (`S` inside hooks)

* **Dancers** `S.lead`, `S.follow` (pose props: `kick, kickAngle, dip, bow, down, shadow, alpha, faceTo, unmasked, pulse`).
  * Hold mode (default): `S.pair {x,y,rot,sep,spin,hold,mirror,lift}` — dancers at the ends of a bar; `sep` = `HOLD` (70) is a close hold.
  * `S.closeHold(sep, beats)` come together from wherever they are · `S.release(mirror)` let go (mirror=true: Follow mirrors Lead left↔right).
  * `S.both((d, mir) => …)` run for both dancers in sync; `mir(angle)` = the Follow's matching angle. `S.slots(x,y,rot,sep)` future positions.
  * `S.ribbonOn(warn)` / `S.ribbonOff()` — silk ribbon between them, telegraphed, deadly when they are > 110 apart.
  * Contact damage `BOSS_R` (off during transitions). `S.hp.lead/follow` (+ `S.hpOverride = true` to control).
* **Telegraphed attacks**: `S.zone({shape:'circle'|'ring'|'rect'|'sector'|'line'|'custom', …, warn, active, color, role, harmless, draw})`,
  `S.beam(x,y,ang,{w,warn,active,half})`, `S.dash(obj,x,y,{from,warn,dur,w,color})` (charge along a lane; obj = `S.pair` or a dancer),
  `S.chandelier(x,y,{warn,r,harmless})`, `S.rolePattern(kind, warn, active)` (`quadrants|rings|stripes|halves|checker`).
* **Bullets**: `S.shoot`, `S.ring(…,{offset,gaps})`, `S.fan`, `S.line`, `S.bullet`, `S.tagged`. Options `r, color, shape
  ('dot'|'petal'|'lance'|'thorn'|'crystal'|'star'|'shot'), drag, life, tag, role, friendly, harmless, update`.
* **Roles**: `p.role` ('lead'|'follow'), `S.swapRoles()`, `S.withRole(r)`, `S.targetFor(dancer)` (Lead hunts Leaders, Follow hunts Followers),
  `S.safeSpot(p)`. Anything with `role` only hurts that role.
* **Cues & text**: `S.cue(dancer, 'STOP!', fn)` — THE way to issue a command: shouts on the next 1, runs `fn` on the 1 after;
  returns that beat. `S.nextDown()`, `S.at(beat, fn)`. `S.shout` (raw callout), `S.say`, `S.banner(text, beats, {size,y,color,bold})`, `S.float`.
* **Role rule**: `S.roleRule`; pass `by: S.lead | S.follow` to any bullet/zone/dash to make it that dancer's (role + colour).
  `S.safeCircle(role, centreFn, {r, warn, active})` moving safe area. `S.pair.pivot` 0–1 (1 = Lead plants, Follow swings at full `sep`).
  `S.keyShift` transposes the music temporarily (frenzy).
* **Other**: `S.ghost({...})` couples (`scale, sep, solid, update, remove`), `S.players`, `S.randomPlayer()`, `S.nearestPlayer`, `S.aimAt`,
  `S.hit(p, force)`, `S.after`, `S.tween`, `S.move`, `S.movePair`, `S.setBpm`, `S.flash`, `S.shake`, `S.burst(x,y,color,n,spd,shape)`, `S.particle`.
* **Screen** `S.screen`: `zoom, rot, darkness, tint, tintAlpha, vignette, curtain, masquerade, hpMode ('bars'|'hidden')`.
  Flags: `S.freeze` (bullets/spin stop), `S.silence` (music stops), `S.detune`.

## Music

One track (`MUSIC` in engine.js), built on two motifs. Motif **A "The Invitation"** (Lead): 1 3 5 | 6–5 | 4 3 2 | 1.
Motif **B "The Reply"** (Follow): 5 ♯4 5 | 3–2 | 1 7 1 | 5. Written from D and transposed by `KEY` per style.
Style inspiration (the user's reference): Evan Call's "Waltz for Stark and Fern" (Frieren) — warm A♭-major waltz, lush strings,
harp, woodwinds. We borrow the style only, never its melody.
* `waltz` (Phase 1, **A♭ major**): bass on 1, pizzicato "pah-pah", strings pad, flute melody · int 2 + harp arpeggios ·
  int 3 violin takes the melody, cello sings the other motif underneath, timpani on phrase starts · int 4 + flute octave, cymbal swells.
* `tango` (Phase 2, **F minor**, the relative minor): habanera bass, marcato strings, bandoneon motif, violin answer, snare drag into each bar.
* `finale` (Phase 3, F minor climbing a semitone every 2 phrases): both motifs at once (A cello, B violin), harp, strings, timpani, brass at int 3+.
* `dirge` (death, back to A♭ major): the Invitation alone on violin over harp.
Per piece: `intensity` 0–4, `transpose`; `S.keyShift` for temporary lifts (the frenzy). Master bus has a compressor.
To check the mix: make an `OfflineAudioContext`, call `Dance._debug.Audio.graph(ctx)`, set `Audio.ac` to a Proxy of it whose
`currentTime` returns the simulated seconds and `state` returns 'running', step the sim with `Dance._debug.step(1/60)`, then
`startRendering()` and measure RMS / peak / NaN (use whole-number sample windows).
