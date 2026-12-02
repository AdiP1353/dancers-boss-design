/* ==========================================================================
 * The Dancers — boss visualiser engine (shared by every page).
 * Phase files call Dance.phase({...}); a page that loads several phase files
 * becomes the continuous full fight. Full API reference: CLAUDE.md.
 * World: 1000×1000 units, playable floor 40–960. Time is measured in beats.
 * ======================================================================== */
(function () {
'use strict';

const W = 1000, H = 1000, CX = 500, CY = 500, TAU = Math.PI * 2, PI = Math.PI;
const ARENA = { x0: 40, y0: 40, x1: 960, y1: 960 };
const PLAYER_COLORS = ['#4fc3f7', '#8be36a', '#c79bff', '#f2f2f2'];
const ROLE_COLOR = { lead: '#ffcf5a', follow: '#ff3b5c' };
const ROLE_NAME = { lead: 'LEADER', follow: 'FOLLOWER' };
const FONT = "Georgia, 'Times New Roman', serif";
const SPEED = 300;          // player move speed, units / second
const BOSS_SCALE = 2;       // dancers are drawn at this size (players are ~13 units)
const BOSS_R = 30;          // dancer contact-damage radius
const HOLD = 70;            // dancer separation in a close dance hold
const SETTINGS_KEY = 'dancers-viz-settings-v2';

// ------------------------------------------------------------------ utils
const U = {
  TAU, PI,
  lerp: (a, b, t) => a + (b - a) * t,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  rand: (a, b) => a + Math.random() * (b - a),
  randInt: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  pick: arr => arr[Math.floor(Math.random() * arr.length)],
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  angle: (a, b) => Math.atan2(b.y - a.y, b.x - a.x),
  angDiff(a, b) { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; },
  segDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
    const t = U.clamp(((px - x1) * dx + (py - y1) * dy) / L2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  },
  rgba(hex, a) {
    if (hex[0] !== '#') return hex;
    let h = hex.slice(1);
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  },
  ease: {
    linear: t => t,
    in: t => t * t,
    in3: t => t * t * t,
    out: t => 1 - (1 - t) * (1 - t),
    inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    snap: t => 1 - Math.pow(1 - t, 4),
    back: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  },
};
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// ------------------------------------------------------------------ audio
// A tiny orchestra on WebAudio: every voice is oscillators → (lowpass) → envelope → (pan) → dry + hall reverb.
const Audio = {
  ac: null, on: true, master: null, verb: null, noiseBuf: null,
  init() {
    if (!this.ac) { this.ac = new (window.AudioContext || window.webkitAudioContext)(); this.graph(this.ac); }
    if (this.ac.state === 'suspended') this.ac.resume();
  },
  // master bus: voices → master gain → gentle compressor (keeps peaks safe) → speakers, plus a 2.6 s hall reverb send
  graph(ac) {
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    comp.connect(ac.destination);
    this.master = ac.createGain(); this.master.gain.value = 0.62; this.master.connect(comp);
    const len = Math.floor(ac.sampleRate * 2.6), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const conv = ac.createConvolver(); conv.buffer = ir;
    this.verb = ac.createGain(); this.verb.gain.value = 0.3; this.verb.connect(conv); conv.connect(this.master);
    const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
  },
  get ready() { return this.on && this.ac && this.ac.state === 'running'; },
  out(node, wet, pan = 0) {
    let n = node;
    if (pan && this.ac.createStereoPanner) { const p = this.ac.createStereoPanner(); p.pan.value = U.clamp(pan, -1, 1); node.connect(p); n = p; }
    n.connect(this.master);
    if (wet > 0) { const s = this.ac.createGain(); s.gain.value = wet; n.connect(s); s.connect(this.verb); }
  },
  // o: type, vol, attack, release, cutoff (lowpass Hz), vib (depth as a fraction, fades in), glide (end-freq ratio),
  //    double (cents: a second detuned oscillator for a chorused, ensemble sound), pan (-1..1), wet (reverb send)
  note(freq, delay, dur, o = {}) {
    if (!this.ready || !(freq > 0)) return;
    const ac = this.ac, t = ac.currentTime + Math.max(0, delay);
    const { type = 'sine', vol = 0.15, attack = 0.01, release = 0.12, cutoff = 0, vib = 0, wet = 0.4, glide = 0, double = 0, pan = 0 } = o;
    const g = ac.createGain();
    let into = g;
    if (cutoff) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.7; f.connect(g); into = f; }
    const end = t + dur + release;
    for (const det of double ? [-double, double] : [0]) {
      const osc = ac.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t);
      if (det) osc.detune.value = det;
      if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + dur);
      if (vib) {
        const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.2;
        lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(freq * vib, t + Math.min(0.3, dur * 0.5));
        l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(end + 0.05);
      }
      osc.connect(into); osc.start(t); osc.stop(end + 0.05);
    }
    const peak = double ? vol * 0.7 : vol;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + Math.max(attack, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    this.out(g, wet, pan);
  },
  noise(delay, dur, o = {}) {
    if (!this.ready) return;
    const ac = this.ac, t = ac.currentTime + Math.max(0, delay);
    const { vol = 0.2, type = 'bandpass', freq = 1000, freq2 = 0, q = 1, wet = 0.3, pan = 0 } = o;
    const src = ac.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); this.out(g, wet, pan); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  },
  // a cymbal / snare-roll swell that crescendos into the next downbeat
  swell(delay, dur, vol = 0.06) {
    if (!this.ready) return;
    const ac = this.ac, t = ac.currentTime + Math.max(0, delay), d = Math.min(dur, 1.4);
    const src = ac.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 4500;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + d); g.gain.linearRampToValueAtTime(0.0001, t + d + 0.08);
    src.connect(f); f.connect(g); this.out(g, 0.5); src.start(t, Math.random() * 0.4); src.stop(t + d + 0.1);
  },
  pad(freqs, delay, dur, vol = 0.012) { freqs.forEach((f, j) => this.note(f, delay, dur, { type: 'sawtooth', vol, attack: 0.35, release: 0.9, cutoff: 1500, double: 7, wet: 0.6, pan: j % 2 ? 0.35 : -0.35 })); },
  harp(freq, delay, vol = 0.045, pan = 0) {
    this.note(freq, delay, 0.04, { type: 'triangle', vol, attack: 0.003, release: 1.1, wet: 0.55, pan });
    this.note(freq * 2, delay, 0.03, { type: 'sine', vol: vol * 0.3, attack: 0.002, release: 0.6, wet: 0.5, pan });
  },
  timpani(freq, delay = 0, vol = 0.28) {
    this.note(freq, delay, 0.08, { type: 'sine', vol, attack: 0.004, release: 1.0, glide: 0.94, wet: 0.35 });
    this.noise(delay, 0.12, { vol: vol * 0.35, type: 'lowpass', freq: 300, wet: 0.2 });
  },
  kick(delay = 0, vol = 0.5) {
    if (!this.ready) return;
    const ac = this.ac, t = ac.currentTime + Math.max(0, delay);
    const o = ac.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); this.out(g, 0.1); o.start(t); o.stop(t + 0.32);
  },
  snare(delay = 0, vol = 0.18) { this.noise(delay, 0.14, { vol, type: 'highpass', freq: 1600, wet: 0.35 }); this.note(190, delay, 0.04, { type: 'triangle', vol: vol * 0.6, release: 0.05, wet: 0 }); },
  clave(delay = 0, vol = 0.12) { this.noise(delay, 0.035, { vol, type: 'bandpass', freq: 3200, q: 6, wet: 0.2 }); },
};

// ------------------------------------------------------------------ the score
// One track for the whole fight, built on two motifs that are developed throughout.
//   A "The Invitation" (the Lead's theme):   1 3 5 | 6 – 5 | 4 3 2 | 1 – –
//   B "The Reply"      (the Follow's theme):  5 ♯4 5 | 3 – 2 | 1 7 1 | 5 – –
// Key plan, after the warm A♭-major waltz style of "Waltz for Stark and Fern" (Frieren):
//   Phase 1 waltz in A♭ major → Phase 2 tango in F minor (relative minor) → Phase 3 climbs from F minor →
//   the death returns to A♭ major. Notes are [semitones from the tonic, beats]; null = rest. Phrases are 4 bars.
const D4 = 62;                                                       // motifs are written from D; KEY transposes them
const KEY = { waltz: 6, tango: 3, finale: 3, dirge: 6 };             // D+6 = A♭, D+3 = F
const MOTIF = {
  AM: [[0, 1], [4, 1], [7, 1], [9, 2], [7, 1], [5, 1], [4, 1], [2, 1], [0, 3]],                 // major (waltz, death)
  BM: [[7, 1], [6, 1], [7, 1], [4, 2], [2, 1], [0, 1], [-1, 1], [0, 1], [-5, 3]],
  A3: [[0, 1], [3, 1], [7, 1], [8, 2], [7, 1], [5, 1], [3, 1], [2, 1], [0, 3]],                 // minor (finale)
  B3: [[7, 1], [6, 1], [7, 1], [3, 2], [2, 1], [0, 1], [-1, 1], [0, 1], [-5, 3]],
  A4: [[0, 1.5], [3, 0.5], [7, 1], [8, 1], [7, 0.75], [5, 0.25], [3, 1], [2, 1], [null, 1], [0, 0.5], [2, 0.5], [3, 0.5], [5, 0.5], [7, 2], [0, 2], [null, 2]],   // tango (4/4)
  B4: [[7, 2], [6, 1], [7, 1], [3, 1.5], [2, 0.5], [0, 1], [-1, 1], [0, 1], [null, 1], [7, 0.5], [8, 0.5], [7, 1], [-5, 3], [null, 1]],
};
// Chords as semitones from the tonic (voiced around the tonic) and their bass notes (two octaves down)
const CHORD = { I: [0, 4, 7], IV: [-7, -3, 0], V: [-5, -1, 2], V7: [-5, -1, 2, 5], vi: [-3, 0, 4], i: [0, 3, 7], VI: [-4, 0, 3] };
const ROOT = { I: -24, IV: -19, V: -17, V7: -17, vi: -15, i: -24, VI: -28 };
const PROG = {
  AM: ['I', 'IV', 'V7', 'I'], BM: ['V', 'vi', 'V7', 'I'],          // major: the Invitation, then the Reply
  A: ['i', 'VI', 'V7', 'i'], B: ['V', 'i', 'V7', 'i'],             // minor
};
const VOICE = {
  flute: { type: 'sine', vol: 0.085, attack: 0.06, release: 0.3, vib: 0.004, wet: 0.55, pan: -0.1 },
  violin: { type: 'sawtooth', vol: 0.06, cutoff: 2800, vib: 0.007, attack: 0.09, release: 0.35, wet: 0.55, pan: -0.2, double: 5 },
  cello: { type: 'sawtooth', vol: 0.06, cutoff: 1100, vib: 0.005, attack: 0.08, release: 0.35, wet: 0.45, pan: 0.3, double: 4 },
  bandoneon: { type: 'square', vol: 0.05, cutoff: 1900, vib: 0.003, attack: 0.03, release: 0.12, wet: 0.4, pan: -0.15, double: 9 },
  brass: { type: 'sawtooth', vol: 0.05, cutoff: 2000, attack: 0.05, release: 0.25, wet: 0.45, pan: 0.1 },
};
const beatSec = () => S.beatLen / S.speed;
const tone = (semi, key) => midi(D4 + semi + key) * S.detune;
function playMotif(name, k, key, voice, oct = 0, volMul = 1) {
  const bs = beatSec(), v = volMul === 1 ? voice : Object.assign({}, voice, { vol: voice.vol * volMul });
  let t = 0;
  for (const [n, d] of MOTIF[name]) {
    if (n !== null && t >= k && t < k + 1) Audio.note(tone(n + oct * 12, key), (t - k) * bs, d * bs * 0.92, v);
    t += d;
  }
}
function harpBar(ch, key, bs, vol = 0.045) {           // six rising eighth notes over the bar's chord
  const c = [...CHORD[ch]].sort((a, z) => a - z).slice(0, 3), seq = [c[0], c[1], c[2], c[0] + 12, c[1] + 12, c[2] + 12];
  seq.forEach((s, j) => Audio.harp(tone(s, key), j * bs / 2, vol, -0.4 + j * 0.16));
}
const MUSIC = {
  // Phase 1 — the waltz. intensity: 1 bass, pizzicato "pah-pah", strings pad, flute melody · 2 + harp arpeggios
  //   · 3 violin takes the melody, cello sings the other motif underneath, timpani on phrase starts · 4 + flute an octave up, cymbal swells
  waltz(b, int, key) {
    const bs = beatSec(), phr = Math.floor(b.i / 12), k = b.i % 12, bar = Math.floor(k / 3);
    const motif = phr % 2 ? 'BM' : 'AM', other = motif === 'AM' ? 'BM' : 'AM', ch = PROG[motif][bar];
    const swell = 0.85 + 0.25 * Math.sin(Math.PI * k / 12);
    if (b.beat === 0) {
      Audio.note(tone(ROOT[ch], key), 0, bs * 1.2, { type: 'triangle', vol: 0.24, attack: 0.01, release: 0.45, cutoff: 900, wet: 0.25 });
      Audio.pad(CHORD[ch].map(c => tone(c - 12, key)), 0, bs * 2.8, 0.02 * swell);
      if (int >= 2) harpBar(ch, key, bs);
      if (int >= 3 && bar === 0) Audio.timpani(tone(ROOT[ch], key), 0, 0.22);
      if (int >= 4 && bar === 3) Audio.swell(bs, bs * 2, 0.05);
    } else {
      CHORD[ch].forEach(c => Audio.note(tone(c, key), 0, bs * 0.25, { type: 'triangle', vol: 0.03, attack: 0.004, release: 0.25, wet: 0.4, pan: b.beat === 1 ? -0.25 : 0.25 }));
    }
    playMotif(motif, k, key, int >= 3 ? VOICE.violin : VOICE.flute, 0, swell);
    if (int >= 4) playMotif(motif, k, key, VOICE.flute, 1, swell * 0.7);
    if (int >= 3) playMotif(other, k, key, VOICE.cello, -1, 0.9);
  },
  // Phase 2 — tango. Habanera bass, marcato strings, bandoneon carries the motif, violin answers with the other,
  //   a snare drag (arrastre) into every bar.
  tango(b, int, key) {
    const bs = beatSec(), phr = Math.floor(b.i / 16), k = b.i % 16, bar = Math.floor(k / 4);
    const motif = phr % 2 ? 'B' : 'A', other = motif === 'A' ? 'B' : 'A', ch = PROG[motif][bar], r = tone(ROOT[ch], key);
    const bass = { type: 'triangle', vol: 0.3, release: 0.15, wet: 0.15, cutoff: 1000 };
    if (b.beat % 2 === 0) { Audio.note(r, 0, bs * 0.55, bass); Audio.note(r * 1.5, bs * 0.75, bs * 0.2, Object.assign({}, bass, { vol: 0.2 })); }
    else { Audio.note(r * 2, 0, bs * 0.3, Object.assign({}, bass, { vol: 0.18 })); Audio.note(r * 1.5, bs * 0.5, bs * 0.3, Object.assign({}, bass, { vol: 0.18 })); }
    if (int >= 1) CHORD[ch].forEach(c => Audio.note(tone(c, key), 0, bs * 0.14, { type: 'sawtooth', vol: 0.022, cutoff: 1700, attack: 0.004, release: 0.08, wet: 0.3, pan: 0.2 }));
    if (int >= 3 && b.beat === 0) Audio.pad(CHORD[ch].map(c => tone(c - 12, key)), 0, bs * 3.8, 0.013);
    playMotif(motif + '4', k, key, VOICE.bandoneon);
    if (int >= 2) playMotif(other + '4', k, key, VOICE.violin, 1, 0.8);
    if (int >= 2) { Audio.clave(bs * 0.5, 0.05); if (b.beat === 3) Audio.swell(0, bs, 0.03 + 0.012 * int); }
    if (int >= 3 && b.beat === 0) Audio.timpani(r, 0, 0.22);
    if (int >= 4) Audio.kick(0, 0.3);
  },
  // Phase 3 — the waltz returns at double speed, both motifs at once (Invitation in the cello, Reply in the violin),
  //   harp and strings underneath, brass doubling at intensity 3+, key climbing a semitone every 2 phrases.
  finale(b, int, key) {
    const bs = beatSec(), phr = Math.floor(b.i / 12), k = b.i % 12, bar = Math.floor(k / 3);
    const plan = phr % 2 ? 'B' : 'A', ch = PROG[plan][bar], key2 = key + Math.min(3, Math.floor(phr / 2));
    if (b.beat === 0) {
      Audio.note(tone(ROOT[ch], key2), 0, bs * 1.2, { type: 'triangle', vol: 0.28, release: 0.3, cutoff: 1000, wet: 0.2 });
      Audio.pad(CHORD[ch].map(c => tone(c - 12, key2)), 0, bs * 2.8, 0.018);
      harpBar(ch, key2, bs, 0.04);
      if (int >= 2) Audio.timpani(tone(ROOT[ch], key2), 0, 0.25);
      if (int >= 4 && bar === 3) Audio.swell(bs, bs * 2, 0.06);
    } else {
      CHORD[ch].forEach(c => Audio.note(tone(c, key2), 0, bs * 0.22, { type: 'sawtooth', vol: 0.02, cutoff: 2000, attack: 0.004, release: 0.12, wet: 0.35, pan: b.beat === 1 ? -0.3 : 0.3 }));
      if (int >= 3) Audio.snare(0, 0.04);
    }
    playMotif('A3', k, key2, VOICE.cello, -1);
    playMotif('B3', k, key2, VOICE.violin, 1, 0.9);
    if (int >= 3) playMotif(plan + '3', k, key2, VOICE.brass, 0, 0.85);
  },
  // Death — the Invitation once more, in A♭ major, alone on a violin over a fading harp
  dirge(b, int, key) {
    const bs = beatSec(), k = b.i % 12, bar = Math.floor(k / 3), ch = PROG.AM[bar];
    if (b.beat === 0) { harpBar(ch, key, bs, 0.03); Audio.pad(CHORD[ch].map(c => tone(c - 12, key)), 0, bs * 2.8, 0.012); }
    playMotif('AM', k, key, Object.assign({}, VOICE.violin, { vol: 0.055 }));
  },
};
function playMusic(b) {
  const sp = S.sp, P = sp._phase;
  const style = S.music, key = (KEY[style] || 0) + (sp.transpose ?? P.transpose ?? 0) + (S.keyShift || 0);
  if (MUSIC[style]) MUSIC[style](b, S.intensity, key);
}
function playCountIn(i) {
  const bs = beatSec(), key = KEY[S.music] || 0;
  Audio.clave(0, i === -1 ? 0.2 : 0.14);
  if (i === -4 || i === -2) Audio.note(tone(-24, key), 0, bs * 1.6, { type: 'triangle', vol: 0.22, cutoff: 900, wet: 0.2 });
  if (i === -1) Audio.swell(0, bs, 0.05);
}

const SFX = {
  shout() { Audio.noise(0, 0.18, { vol: 0.12, type: 'bandpass', freq: 900, freq2: 600, q: 2 }); Audio.note(midi(74), 0, 0.12, { type: 'sawtooth', vol: 0.05, cutoff: 1500, glide: 0.8 }); },
  scratch(vol = 0.35) { Audio.noise(0, 0.35, { vol, freq: 3000, freq2: 300 }); },
  crash(vol = 0.4) { Audio.noise(0, 1.4, { vol, type: 'highpass', freq: 4000, wet: 0.6 }); Audio.kick(0, 0.6); },
  shatter() { for (let i = 0; i < 12; i++) Audio.note(midi(84 + U.randInt(0, 12)), Math.random() * 0.25, 0.08, { type: 'triangle', vol: 0.05, wet: 0.7 }); Audio.noise(0, 0.5, { vol: 0.15, type: 'highpass', freq: 5000 }); },
  applause(sec = 3) { for (let i = 0; i < sec * 25; i++) Audio.noise(Math.random() * sec, 0.05, { vol: 0.1, freq: 1500 + Math.random() * 2000 }); },
  chord() { const key = KEY[S.music] || 0; [-24, -12, 0, 3, 7, 12].forEach(n => Audio.note(tone(n, key), 0, 2.4, { type: 'sawtooth', vol: 0.05, cutoff: 1800, wet: 0.6, double: 6 })); Audio.timpani(tone(-24, key), 0, 0.35); },
  swap() { Audio.note(midi(79), 0, 0.08, { type: 'square', vol: 0.05, cutoff: 3000 }); Audio.note(midi(86), 0.07, 0.12, { type: 'square', vol: 0.05, cutoff: 3000 }); },
  hit() { Audio.note(160, 0, 0.1, { type: 'square', vol: 0.08, wet: 0 }); },
};

// ------------------------------------------------------------------ state
const S = {
  U, W, H, CX, CY, TAU, ARENA, HOLD, ROLE_COLOR, midi,
  pieces: [], sp: null, spIndex: 0, seq: [], seqPos: 0, seqBase: new Map(),
  beat: 0, nextBeat: 0, bpm: 120, timeSig: 3, time: 0, totalBeats: 1, loadBeat: 0,
  paused: false, speed: 1, autoAdvance: false, debug: false, playerCount: 2,
  bullets: [], zones: [], ghosts: [], texts: [], timers: [], tweens: [], particles: [],
  players: [], roles: [], lead: null, follow: null, pair: null, ribbon: null,
  screen: null, hp: null, music: null, intensity: 2,
  freeze: false, silence: false, detune: 1, hpOverride: false,
  vars: {},
  get beatLen() { return 60 / this.bpm; },
};

// ---- scheduling & tweens (all durations in beats)
S.after = (beats, fn) => { S.timers.push({ at: S.beat + beats, fn }); };
S.at = (beat, fn) => { S.timers.push({ at: beat, fn }); };
// The next downbeat (beat 1 of a bar) at or after now
S.nextDown = () => Math.ceil((S.beat - 1e-6) / S.timeSig) * S.timeSig;
// THE TELEGRAPH RULE: big attacks are telegraphed for ≈0.7 s (the Caminata's 1.5 beats at 132 BPM), rounded to half beats.
// S.before(landBeat, warn => …) runs the callback that long before `landBeat`, so the attack still lands exactly on its beat.
S.tele = () => Math.max(1, Math.round(0.7 / S.beatLen * 2) / 2);
S.before = (land, fn) => { const start = Math.max(S.beat, land - S.tele()); S.at(start, () => fn(land - start)); };
// THE CUE RULE: every command is shouted on beat 1 of a bar and happens on beat 1 of the NEXT bar
// (an 8-count's "1" and "5" in 4/4, a 6-count's "1" and "4" in 3/4). Returns the beat the action happens on.
S.cue = (who, text, fn, o = {}) => {
  const t = S.nextDown(), ts = S.timeSig;
  S.at(t, () => S.shout(who, text, o.beats ?? ts * 0.95));
  if (fn) S.at(t + ts, fn);
  return t + ts;
};
S.tween = (obj, props, beats, ease = 'inOut') => {
  const fn = typeof ease === 'function' ? ease : (U.ease[ease] || U.ease.inOut);
  for (const k in props) {
    S.tweens = S.tweens.filter(t => !(t.obj === obj && t.k === k));
    S.tweens.push({ obj, k, from: obj[k] ?? 0, to: props[k], start: S.beat, dur: Math.max(beats, 1e-4), ease: fn });
  }
};
S.setBpm = b => { S.bpm = b; };

// ---- THE ROLE RULE (S.roleRule, on all fight): an attack made `by` one dancer only hurts players of that dancer's
// role and is drawn in its colour (Lead → gold → Leaders, Follow → crimson → Followers). Attacks without `by`
// (things the pair does together in a hold, arena hazards) hurt everyone.
const roleOf = d => (d === S.lead ? 'lead' : 'follow');
S.roleOf = roleOf;
function applyBy(obj, o) {
  if (!o.by) return;
  if (S.roleRule) { obj.role = roleOf(o.by); obj.color = ROLE_COLOR[obj.role]; }
  delete obj.by;
}
// ---- bullets. role: only hurts players with that role. friendly: player shots (never hurt players).
S.bullet = o => {
  const b = Object.assign({ x: CX, y: CY, vx: 0, vy: 0, r: 8, color: '#fff', shape: 'dot', age: 0, life: Infinity, drag: 0, tag: null, role: null }, o);
  if (b.role && !o.color) b.color = ROLE_COLOR[b.role];
  applyBy(b, o);
  S.bullets.push(b); return b;
};
S.shoot = (x, y, ang, spd, o = {}) => S.bullet(Object.assign({ x, y, ang, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd }, o));
S.ring = (x, y, n, spd, o = {}) => {
  const out = [], off = o.offset || 0;
  for (let i = 0; i < n; i++) {
    const a = off + i / n * TAU;
    if (o.gaps && o.gaps.some(gp => Math.abs(U.angDiff(a, gp.angle)) < gp.width / 2)) continue;
    out.push(S.shoot(x, y, a, spd, o));
  }
  return out;
};
S.fan = (x, y, ang, spread, n, spd, o = {}) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(S.shoot(x, y, n === 1 ? ang : ang - spread / 2 + spread * i / (n - 1), spd, o));
  return out;
};
S.line = (x, y, ang, n, s0, s1, o = {}) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(S.shoot(x, y, ang, n === 1 ? s0 : U.lerp(s0, s1, i / (n - 1)), o));
  return out;
};
S.tagged = tag => S.bullets.filter(b => b.tag === tag);

// ---- zones: telegraphed hazards. warn = telegraph beats, active = damaging beats.
S.zone = o => {
  const z = Object.assign({ shape: 'circle', x: CX, y: CY, r: 60, warn: 1, active: 0.5, color: '#ff5a5a', owner: null, role: null, born: S.beat }, o);
  if (z.role && !o.color) z.color = ROLE_COLOR[z.role];
  applyBy(z, o);
  S.zones.push(z); return z;
};
// A moving safe circle for one role: everything else on the floor hurts that role. centre(S) → {x, y} is sampled live.
S.safeCircle = (role, centre, o = {}) => S.zone(Object.assign({
  shape: 'custom', role, r: 150, warn: 3, active: 3, centre, label: false,
  contains(x, y, pad) { const c = this.centre(S); return Math.hypot(x - c.x, y - c.y) > this.r - pad; },
  draw: drawSafeCircle,
}, o));
// A beam through (x,y) at angle — both directions to the arena edge unless o.half
S.beam = (x, y, ang, o = {}) => {
  const L = 1500, c = Math.cos(ang), s = Math.sin(ang);
  return S.zone(Object.assign({ shape: 'line', x1: o.half ? x : x - c * L, y1: o.half ? y : y - s * L, x2: x + c * L, y2: y + s * L, w: 70, warn: 1.5, active: 0.5, color: '#ffd27a' }, o));
};
// Telegraphed charge: shows the lane, then moves obj (S.pair or a dancer) along it. The lane damages while it moves.
S.dash = (obj, x, y, o = {}) => {
  const { warn = 1.5, dur = 0.4, w = 110, color = '#ffd27a', ease = 'in', role = null, from = obj, by = null } = o;
  const z = S.zone({ shape: 'line', x1: from.x, y1: from.y, x2: x, y2: y, w, warn, active: dur, color, role, by });
  S.after(warn, () => { S.tween(obj, { x, y }, dur, ease); S.shake(6); });
  return z;
};
function zoneState(z) {
  const k = S.beat - z.born;
  if (k < z.warn) return { state: 'warn', p: z.warn > 0 ? k / z.warn : 1, k };
  if (k < z.warn + z.active) return { state: 'active', p: (k - z.warn) / z.active, k };
  return { state: 'done', p: 1, k };
}
function contains(z, x, y, pad = 0) {
  if (z.shape === 'line') return U.segDist(x, y, z.x1, z.y1, z.x2, z.y2) < z.w / 2 + pad;
  const d = Math.hypot(x - z.x, y - z.y);
  switch (z.shape) {
    case 'circle': return d < z.r + pad;
    case 'ring': return d > z.r0 - pad && d < z.r1 + pad;
    case 'rect': return Math.abs(x - z.x) < z.w / 2 + pad && Math.abs(y - z.y) < z.h / 2 + pad;
    case 'sector': {
      const mid = (z.a0 + z.a1) / 2, half = (z.a1 - z.a0) / 2;
      return d > (z.r0 || 0) - pad && d < z.r1 + pad && Math.abs(U.angDiff(Math.atan2(y - z.y, x - z.x), mid)) <= half;
    }
    case 'custom': return z.contains(x, y, pad, S);
  }
  return false;
}
S.zoneState = zoneState;
S.contains = contains;
const hurtsRole = (o, p) => !o.role || o.role === p.role;
function dangerFor(p, z) { return S.sp.zoneDangerFor ? S.sp.zoneDangerFor(S, p, z) : hurtsRole(z, p); }

// ---- ghost couples
S.ghost = o => {
  const gh = Object.assign({ x: CX, y: CY, rot: U.rand(0, TAU), spin: 2, r: 30, scale: 1.3, sep: 32, alpha: 0, targetAlpha: 0.6, solid: true, update: null, pulse: 0 }, o);
  S.ghosts.push(gh); return gh;
};

// ---- text, particles, screen
S.say = (who, text, beats = 2, o = {}) => { S.texts.push(Object.assign({ kind: 'say', who, text, born: S.beat, until: S.beat + beats }, o)); };
// A shouted verbal cue: big, uppercase, with a vocal sting
S.shout = (who, text, beats = 1.6, o = {}) => { S.texts.push(Object.assign({ kind: 'shout', who, text: text.toUpperCase(), born: S.beat, until: S.beat + beats }, o)); SFX.shout(); };
S.banner = (text, beats = 2, o = {}) => { S.texts.push(Object.assign({ kind: 'banner', text, born: S.beat, until: S.beat + beats, size: 56, color: '#f6ead6', y: 300 }, o)); };
S.float = (x, y, text, color = '#fff') => { S.texts.push({ kind: 'float', x, y, text, color, born: S.beat, until: S.beat + 2 }); };
S.particle = o => { S.particles.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, life: 1, age: 0, size: 3, color: '#fff', gravity: 0, shape: 'dot', spin: 0, rot: 0 }, o)); };
S.burst = (x, y, color, n = 12, spd = 160, shape = 'dot') => {
  for (let i = 0; i < n; i++) { const a = U.rand(0, TAU), s = U.rand(0.3, 1) * spd; S.particle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rand(0.3, 0.8), color, size: U.rand(1.5, 3.5), shape, rot: a, spin: U.rand(-6, 6) }); }
};
S.flash = (color = '#fff', amt = 0.6) => { S.screen.flashColor = color; S.screen.flash = Math.max(S.screen.flash, amt); };
S.shake = amt => { S.screen.shake = Math.max(S.screen.shake, amt); };

// ---- players & roles. Roles are dealt once per fight (random) and only change when an attack swaps them.
S.roleName = r => ROLE_NAME[r];
function dealRoles(n) {
  const order = U.shuffle([...Array(n).keys()]);
  const leads = n === 3 ? U.randInt(1, 2) : n / 2;
  S.roles = [];
  order.forEach((pi, k) => { S.roles[pi] = k < leads ? 'lead' : 'follow'; });
  S.announceRoles = true;
}
S.swapRoles = () => {
  S.roles = S.roles.map(r => (r === 'lead' ? 'follow' : 'lead'));
  for (const p of S.players) { p.role = S.roles[p.idx]; p.roleFlash = 0.8; p.safe = null; }
  SFX.swap();
};
S.withRole = role => S.players.filter(p => p.role === role);
// Role patterns: gold zones hurt only Leaders, crimson zones hurt only Followers, so each role needs a different safe spot.
// kind: 'quadrants' | 'rings' | 'stripes' | 'halves' (random if omitted). Returns the kind used.
S.rolePattern = (kind, warn = 6, active = 1.2) => {
  kind = kind || U.pick(['quadrants', 'rings', 'stripes', 'halves']);
  const add = (o, role) => S.zone(Object.assign({ warn, active, role }, o));
  if (kind === 'quadrants') {
    const Q = [[270, 270], [730, 270], [270, 730], [730, 730]], sl = U.randInt(0, 3);
    let sf; do sf = U.randInt(0, 3); while (sf === sl);
    Q.forEach(([x, y], q) => {
      if (q !== sl) add({ shape: 'rect', x, y, w: 460, h: 460 }, 'lead');
      if (q !== sf) add({ shape: 'rect', x, y, w: 460, h: 460 }, 'follow');
    });
  } else if (kind === 'rings') {
    const [inner, outer] = U.pick([['lead', 'follow'], ['follow', 'lead']]);
    add({ shape: 'circle', x: CX, y: CY, r: 240 }, inner);
    add({ shape: 'ring', x: CX, y: CY, r0: 240, r1: 900, labelAt: { x: CX, y: 110 } }, outer);
  } else if (kind === 'checker') {     // 4×4 cells: each role's safe cells are right next to the other role's
    const flip = Math.random() < 0.5;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
      add({ shape: 'rect', x: 155 + i * 230, y: 155 + j * 230, w: 230, h: 230, label: false }, ((i + j) % 2 === 0) !== flip ? 'lead' : 'follow');
  } else if (kind === 'stripes') {
    const flip = Math.random() < 0.5;
    for (let k = 0; k < 4; k++) add({ shape: 'rect', x: 155 + k * 230, y: CY, w: 230, h: 920, labelAt: { x: 155 + k * 230, y: 120 + k * 80 } }, (k % 2 === 0) !== flip ? 'lead' : 'follow');
  } else {
    const flip = Math.random() < 0.5;
    add({ shape: 'rect', x: 270, y: CY, w: 460, h: 920 }, flip ? 'lead' : 'follow');
    add({ shape: 'rect', x: 730, y: CY, w: 460, h: 920 }, flip ? 'follow' : 'lead');
    add({ shape: 'circle', x: CX, y: CY, r: 150, label: false }, 'lead');
    add({ shape: 'circle', x: CX, y: CY, r: 150, label: false }, 'follow');
  }
  return kind;
};
// The player a dancer goes after: the Lead hunts Leaders, the Follow hunts Followers
S.targetFor = d => { const want = d === S.follow ? 'follow' : 'lead', c = S.withRole(want); return U.pick(c.length ? c : S.players); };
S.randomPlayer = () => U.pick(S.players);
S.nearestPlayer = (x, y) => { let best = null, bd = Infinity; for (const p of S.players) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } } return best; };
S.aimAt = (from, p) => Math.atan2(p.y - from.y, p.x - from.x);
S.hit = (p, force = false) => {
  if (p.inv > 0 && !force) return false;
  p.hits++; p.inv = 0.7; p.flash = 0.5;
  S.burst(p.x, p.y, '#ff4a6a', 10, 180);
  SFX.hit();
  return true;
};
S.inArena = (x, y, m = 0) => x > ARENA.x0 + m && x < ARENA.x1 - m && y > ARENA.y0 + m && y < ARENA.y1 - m;
// Nearest spot that no zone hurting this player covers (extra(x,y) → 0..1 adds custom danger)
S.safeSpot = (p, extra) => {
  if (p.safe && Math.abs(S.time - p.safe.t) < 0.15) return p.safe;
  let best = { x: p.x, y: p.y }, bs = Infinity;
  for (let gx = 0; gx < 12; gx++) for (let gy = 0; gy < 12; gy++) {
    const x = 85 + gx * (830 / 11), y = 85 + gy * (830 / 11);
    let pen = 0;
    for (const z of S.zones) if (!z.harmless && dangerFor(p, z) && contains(z, x, y, p.r + 22)) pen += 1000;
    if (extra) pen += extra(x, y) * 1000;
    const sc = pen + Math.hypot(x - p.x, y - p.y);
    if (sc < bs) { bs = sc; best = { x, y }; }
  }
  p.safe = { x: best.x, y: best.y, t: S.time };
  return p.safe;
};

// ---- the two dancers
S.movePair = (x, y, beats, ease = 'inOut') => S.tween(S.pair, { x, y }, beats, ease);
S.move = (obj, x, y, beats, ease = 'inOut') => S.tween(obj, { x, y }, beats, ease);
// Run fn for each dancer so both act in sync. mir(angle) = the Follow's synced angle
// (point-symmetric in hold mode, left↔right mirrored in mirror mode).
S.both = fn => {
  const mirrorMode = !S.pair.hold && S.pair.mirror;
  if (!S.lead.down && S.lead.visible) fn(S.lead, a => a, 1);
  if (!S.follow.down && S.follow.visible) fn(S.follow, a => (mirrorMode ? PI - a : a + PI), -1);
};
S.mirrorX = x => 2 * CX - x;
S.slots = (x = S.pair.x, y = S.pair.y, rot = S.pair.rot, sep = S.pair.sep, pv = S.pair.pivot || 0) => {
  const c = Math.cos(rot) * sep / 2, s = Math.sin(rot) * sep / 2;
  return { lead: { x: x - c * (1 - pv), y: y - s * (1 - pv) }, follow: { x: x + c * (1 + pv), y: y + s * (1 + pv) } };
};
// Come together: from wherever they are, step into a dance hold (pair centre between them) and close to `sep`
S.closeHold = (sep = HOLD, beats = 0.6, ease = 'inOut') => {
  const L = S.lead, F = S.follow, P = S.pair;
  P.x = (L.x + F.x) / 2; P.y = (L.y + F.y) / 2; P.rot = Math.atan2(F.y - L.y, F.x - L.x);
  P.sep = Math.max(1, U.dist(L, F)); P.hold = true; P.mirror = false;
  S.tween(P, { sep }, beats, ease);
};
// Let go of each other (keep positions); mirror=true makes the Follow mirror the Lead
S.release = (mirror = false) => { S.pair.hold = false; S.pair.mirror = mirror; };
// The silk ribbon held between their hands: deadly whenever they are apart. Telegraphed first.
S.ribbonOn = (warn = 1.5) => { S.ribbon.tele = true; S.after(warn, () => { S.ribbon.tele = false; S.ribbon.on = true; }); };
S.ribbonOff = () => { S.ribbon.on = false; S.ribbon.tele = false; };
const ribbonLive = () => S.ribbon.on && U.dist(S.lead, S.follow) > 110 && !S.lead.down && !S.follow.down;

// ------------------------------------------------------------------ floor
const floorCache = {};
function cached(name, paint) {
  if (!floorCache[name]) {
    const c = document.createElement('canvas'); c.width = c.height = 1600;
    const x = c.getContext('2d'); x.scale(1.6, 1.6); paint(x); floorCache[name] = c;
  }
  return floorCache[name];
}
function arenaClip(c, fn) { c.save(); c.beginPath(); c.rect(ARENA.x0, ARENA.y0, ARENA.x1 - ARENA.x0, ARENA.y1 - ARENA.y0); c.clip(); fn(); c.restore(); }
function drawFloor(g) {
  g.fillStyle = '#120a0c'; g.fillRect(-1500, -1500, 4000, 4000);
  g.drawImage(cached('parquet', c => {
    c.fillStyle = '#120a0c'; c.fillRect(0, 0, 1000, 1000);
    arenaClip(c, () => {
      const cols = ['#5b3a22', '#523420', '#62422a', '#4b301c', '#573823'];
      const ph = 23, pw = 92;
      for (let r = 0; r * ph < 920; r++) {
        const off = (r % 2) * pw / 2;
        for (let x = -pw, j = 0; x < 920; x += pw, j++) { c.fillStyle = cols[(r * 7 + j * 3) % cols.length]; c.fillRect(40 + x + off, 40 + r * ph, pw - 1.5, ph - 1.5); }
      }
      c.fillStyle = 'rgba(12,6,8,0.42)'; c.fillRect(0, 0, 1000, 1000);
      c.strokeStyle = 'rgba(214,178,98,.5)'; c.lineWidth = 3;
      c.beginPath(); c.arc(CX, CY, 160, 0, TAU); c.stroke();
      c.lineWidth = 1.2; c.beginPath(); c.arc(CX, CY, 148, 0, TAU); c.stroke();
      c.beginPath();
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 60 : 145; const x = CX + Math.cos(a) * r, y = CY + Math.sin(a) * r; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.closePath(); c.stroke();
    });
    c.strokeStyle = '#c9a35a'; c.lineWidth = 4; c.strokeRect(52, 52, 896, 896);
    c.lineWidth = 1.5; c.strokeRect(62, 62, 876, 876);
  }), 0, 0, 1000, 1000);
}
function drawChandelier(g, x, y, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = '#e8c46a'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, cx = Math.cos(a) * 48, cy = Math.sin(a) * 48;
    g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(cx, cy); g.stroke();
    g.fillStyle = 'rgba(255,170,60,.35)'; g.beginPath(); g.arc(cx, cy, 9, 0, TAU); g.fill();
    g.fillStyle = '#fff4dc'; g.beginPath(); g.arc(cx, cy, 4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(190,230,255,.85)';
    const dx = Math.cos(a + 0.4) * 26, dy = Math.sin(a + 0.4) * 26;
    g.beginPath(); g.moveTo(dx, dy - 5); g.lineTo(dx + 3, dy); g.lineTo(dx, dy + 5); g.lineTo(dx - 3, dy); g.fill();
  }
  g.fillStyle = '#e8c46a'; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill();
  g.restore();
}
// Falling chandelier: a growing shadow telegraphs the impact, then it shatters into crystal shards
S.chandelier = (x, y, o = {}) => {
  const { warn = 2.5, r = 75, shards = 8, harmless = false } = o;
  const z = S.zone({ x, y, r, warn, active: 0.35, color: '#bfe6ff', draw: drawChandelierZone, harmless });
  S.after(warn, () => {
    S.ring(x, y, shards, 240, { shape: 'crystal', r: 8, color: '#cfeeff', offset: U.rand(0, TAU), harmless });
    S.burst(x, y, '#e8c46a', 14, 200); S.shake(8); SFX.shatter();
  });
  return z;
};
function drawChandelierZone(g, z, st) {
  g.save();
  if (st.state === 'warn') {
    const p = st.p;
    g.fillStyle = `rgba(0,0,0,${0.15 + 0.45 * p})`; ellipse(g, z.x, z.y, z.r * (0.5 + 0.5 * p), z.r * (0.45 + 0.45 * p)); g.fill();
    g.setLineDash([8, 6]); g.strokeStyle = U.rgba('#bfe6ff', 0.5 + 0.5 * p); g.lineWidth = 2.5; circle(g, z.x, z.y, z.r); g.stroke(); g.setLineDash([]);
    g.globalAlpha = Math.min(1, p * 1.5);
    drawChandelier(g, z.x, z.y - (1 - p) * 180, 1.5 - 0.5 * p);
  } else {
    g.fillStyle = `rgba(200,235,255,${0.7 * (1 - st.p)})`; circle(g, z.x, z.y, z.r); g.fill();
    drawChandelier(g, z.x, z.y, 1);
  }
  g.restore();
}
function drawSafeCircle(g, z, st) {
  const c = z.centre(S), warn = st.state === 'warn';
  g.save();
  g.beginPath(); g.rect(ARENA.x0, ARENA.y0, ARENA.x1 - ARENA.x0, ARENA.y1 - ARENA.y0);
  g.moveTo(c.x + z.r, c.y); g.arc(c.x, c.y, z.r, 0, TAU, true);
  g.fillStyle = U.rgba(z.color, warn ? 0.06 + 0.16 * st.p : 0.42); g.fill('evenodd');
  g.setLineDash([10, 7]); g.lineWidth = 3; g.strokeStyle = z.color;
  g.beginPath(); g.arc(c.x, c.y, z.r, 0, TAU); g.stroke(); g.setLineDash([]);
  g.font = `bold 16px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(`${ROLE_NAME[z.role]}S`, c.x, c.y);
  g.fillStyle = z.color; g.fillText(`${ROLE_NAME[z.role]}S`, c.x, c.y);
  g.restore();
}
function drawRose(g, x, y, s = 1, ang = 0) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
  g.strokeStyle = '#2f7a3a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(-17, 11); g.stroke();
  g.fillStyle = '#4a9a4f'; g.beginPath(); g.ellipse(-10, 8, 5, 2.4, 0.6, 0, TAU); g.fill();
  g.fillStyle = '#c4163a'; g.beginPath(); g.arc(0, 0, 7.5, 0, TAU); g.fill();
  g.fillStyle = '#8e0f2a'; g.beginPath(); g.arc(1, -1, 4, 0, TAU); g.fill();
  g.strokeStyle = '#ff6a88'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 5, 0.5, 4); g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ reset / load
function defaultScreen() {
  return { zoom: 1, rot: 0, camX: CX, camY: CY, shake: 0, flash: 0, flashColor: '#fff', darkness: 0,
    tint: '#000', tintAlpha: 0, vignette: 0.45, curtain: 0, masquerade: false, hpMode: 'bars' };
}
function makeActors() {
  // hold: dancers at the two ends of a bar centred on pair.x/y. Default: together, in a close hold.
  S.pair = { x: CX, y: CY - 100, rot: 0, sep: HOLD, spin: 0, hold: true, mirror: false, lift: 0, pivot: 0 };
  const base = { x: 0, y: 0, px: 0, py: 0, facing: 0, alpha: 1, lift: 0, scale: 1, kick: 0, kickAngle: 0, dip: 0, bow: 0, down: false,
    visible: true, shadow: false, spinVis: 0, faceTo: null, unmasked: false, pulse: 0 };
  S.lead = Object.assign({ name: 'Lead' }, base);
  S.follow = Object.assign({ name: 'Follow' }, base);
  S.ribbon = { on: false, tele: false, w: 18 };
  updateActors(0);
}
function makePlayers() {
  const n = S.playerCount;
  if (S.roles.length !== n) dealRoles(n);
  S.players = [];
  for (let i = 0; i < n; i++) {
    const x = CX + (i - (n - 1) / 2) * 120, y = CY + 280;
    S.players.push({ idx: i, x, y, vx: 0, vy: 0, r: 13, face: -PI / 2, color: PLAYER_COLORS[i], name: 'P' + (i + 1),
      role: S.roles[i], roleFlash: 0, hits: 0, inv: 0, flash: 0, lockUntil: -1e9, wander: { x, y }, manual: false, speedNow: 0, safe: null, shotT: 0 });
  }
}
// ---- attack order: the routine, then a shuffle (the user's choice)
// Each phase first performs its set pieces in their choreographed order. In the full fight it then adds `encores`
// (default 2) shuffled repeats — standing in for "the phase still has health left" — then its finale piece
// (`finale: true`, e.g. 3.4) and its transition. A single-phase page keeps shuffling forever after its routine.
// Shuffles never repeat the previous set piece; transitions and finales never shuffle.
const routineOf = P => P.pieces.filter(sp => sp.kind !== 'transition' && !sp.finale);
function pickShuffled(pool, avoid) { const c = pool.filter(sp => sp !== avoid); return U.pick(c.length ? c : pool); }
function buildSequence() {
  S.seq = []; S.seqBase = new Map();
  for (const P of PHASES) {
    const start = S.seq.length, routine = routineOf(P);
    routine.forEach(sp => S.seq.push({ sp, tag: 'routine' }));
    if (PHASES.length > 1) {
      let prev = routine[routine.length - 1];
      for (let k = 0; k < (P.encores ?? 2); k++) { prev = pickShuffled(routine, prev); S.seq.push({ sp: prev, tag: 'shuffle' }); }
    }
    P.pieces.filter(sp => sp.finale).forEach(sp => S.seq.push({ sp, tag: 'finale' }));
    P.pieces.filter(sp => sp.kind === 'transition').forEach(sp => S.seq.push({ sp, tag: 'transition' }));
    S.seqBase.set(P, S.seq.length - start);
  }
}
function advance() {
  if (!S.autoAdvance) { loadPiece(S.spIndex, S.seqPos); return; }
  let pos = S.seqPos + 1;
  if (pos >= S.seq.length) {
    if (PHASES.length > 1) { buildSequence(); pos = 0; }
    else S.seq.push({ sp: pickShuffled(routineOf(PHASES[0]), S.sp), tag: 'shuffle' });
  }
  loadPiece(S.pieces.indexOf(S.seq[pos].sp), pos);
}
function loadPiece(i, seqPos = null) {
  S.spIndex = (i + S.pieces.length) % S.pieces.length;
  S.sp = S.pieces[S.spIndex];
  if (seqPos === null) { const k = S.seq.findIndex(e => e.sp === S.sp); S.seqPos = k < 0 ? 0 : k; } else S.seqPos = seqPos;
  const sp = S.sp, P = sp._phase;
  S.bullets = []; S.zones = []; S.ghosts = []; S.texts = []; S.timers = []; S.tweens = []; S.particles = [];
  S.vars = {}; S.freeze = false; S.silence = false; S.detune = 1; S.hpOverride = false; S.keyShift = 0;
  S.screen = Object.assign(defaultScreen(), P.screen || {}, sp.screen && typeof sp.screen === 'object' ? sp.screen : {});
  S.music = sp.music || P.music;
  S.intensity = sp.intensity ?? 2;
  S.roleRule = sp.roleRule ?? P.roleRule ?? false;
  S.timeSig = sp.timeSig || P.timeSig || 4;
  S.bpm = sp.bpmRamp ? sp.bpmRamp[0] : (sp.bpm || P.bpm || 120);
  S.hp = { lead: 1, follow: 1 };
  const ci = sp.countIn ?? 4;
  S.beat = -ci; S.nextBeat = -ci; S.time = 0; S.loadBeat = S.beat;
  S.totalBeats = sp.bars * S.timeSig;
  makeActors(); makePlayers(); simulateHp();
  if (P.setup) P.setup(S);
  if (sp.setup) sp.setup(S);
  updateActors(0);
  if (S.announceRoles) {
    S.announceRoles = false;
    const txt = S.players.map(p => `${p.name} ${p.role === 'lead' ? 'leads' : 'follows'}`).join('  ·  ');
    S.banner(txt, 6, { size: 28, y: 850, color: '#ffe7b0' });
    S.banner("Leaders only take the Lead's gold attacks · Followers only the Follow's crimson · together, they hit everyone", 6, { size: 18, y: 888, color: '#ffe7b0' });
  }
  renderPanel();
  history.replaceState(null, '', '#' + encodeURIComponent(sp.id));
}
function simulateHp() {
  if (S.hpOverride) return;
  // health falls across the phase's place in the running order (routine + shuffles + finale + transition)
  const P = S.sp._phase, [a, b] = P.hp || [1, 0];
  let idx = 0;
  for (let k = 0; k < S.seqPos && k < S.seq.length; k++) if (S.seq[k].sp._phase === P) idx++;
  const prog = U.clamp((idx + U.clamp(S.beat / S.totalBeats, 0, 1)) / (S.seqBase.get(P) || 1), 0, 1);
  S.hp.lead = S.hp.follow = U.lerp(a, b, prog);
}

// ------------------------------------------------------------------ simulation
// While a beat or timer fires, S.beat is pinned to its exact time so everything it schedules lands exactly on the beat.
function fireBeat(i) {
  if (i < 0) { if (!S.silence) playCountIn(i); return; }
  const ts = S.timeSig;
  const b = { i, bar: Math.floor(i / ts), beat: i % ts, down: i % ts === 0 };
  const real = S.beat; S.beat = i;
  if (!S.silence) playMusic(b);
  if (S.sp.onBeat) S.sp.onBeat(S, b);
  S.beat = real;
}
function updateTimers() {
  for (let guard = 0; guard < 50 && S.timers.some(t => t.at <= S.beat); guard++) {
    const due = S.timers.filter(t => t.at <= S.beat).sort((a, b) => a.at - b.at);
    S.timers = S.timers.filter(t => t.at > S.beat);
    due.forEach(t => { const real = S.beat; S.beat = t.at; t.fn(S); S.beat = real; });
  }
}
function updateTweens() {
  S.tweens = S.tweens.filter(t => {
    const p = U.clamp((S.beat - t.start) / t.dur, 0, 1);
    t.obj[t.k] = U.lerp(t.from, t.to, t.ease(p));
    return p < 1;
  });
}
function updateActors(dt) {
  const P = S.pair;
  if (!S.freeze) P.rot += P.spin * dt;
  if (P.hold) {
    // pivot 0: they turn around their midpoint · pivot 1: the Lead stands at pair.x/y and swings the Follow around him
    const c = Math.cos(P.rot), s = Math.sin(P.rot), h = P.sep / 2, pv = P.pivot || 0;
    S.lead.x = P.x - c * h * (1 - pv); S.lead.y = P.y - s * h * (1 - pv);
    S.follow.x = P.x + c * h * (1 + pv); S.follow.y = P.y + s * h * (1 + pv);
    S.lead.facing = P.rot; S.follow.facing = P.rot + PI;
    S.lead.lift = S.follow.lift = P.lift;
    S.lead.spinVis = S.follow.spinVis = Math.abs(P.spin);
  } else {
    const face = a => {
      if (a.faceTo) a.facing = Math.atan2(a.faceTo.y - a.y, a.faceTo.x - a.x);
      else { const vx = a.x - a.px, vy = a.y - a.py; if (vx * vx + vy * vy > 0.3) a.facing = Math.atan2(vy, vx); }
    };
    face(S.lead);
    if (P.mirror) { S.follow.x = 2 * CX - S.lead.x; S.follow.y = S.lead.y; S.follow.facing = PI - S.lead.facing; }
    else face(S.follow);
    S.lead.lift = S.follow.lift = P.lift;
  }
  for (const a of [S.lead, S.follow]) { a.px = a.x; a.py = a.y; a.pulse = Math.max(0, a.pulse - dt * 4); }
}
function updateGhosts(dt) {
  for (const gh of S.ghosts) {
    if (gh.update) gh.update(gh, dt, S);
    if (!S.freeze) gh.rot += gh.spin * dt;
    gh.pulse = Math.max(0, gh.pulse - dt * 4);
    const ta = gh.remove ? 0 : gh.targetAlpha;
    gh.alpha += (ta - gh.alpha) * Math.min(1, dt * 3);
  }
  S.ghosts = S.ghosts.filter(gh => !(gh.remove && gh.alpha < 0.03));
}
function updateBullets(dt) {
  if (!S.freeze) {
    for (const b of S.bullets) {
      if (b.update) b.update(b, dt, S);
      else {
        if (b.drag) { const f = Math.exp(-b.drag * dt); b.vx *= f; b.vy *= f; }
        b.x += b.vx * dt; b.y += b.vy * dt;
      }
      b.age += dt;
    }
  }
  S.bullets = S.bullets.filter(b => !b.dead && b.age <= b.life && b.x > -250 && b.x < 1250 && b.y > -250 && b.y < 1250);
}

// ---- player AI: samples 17 directions and picks the safest one that still heads to its target
const DIRS = [{ x: 0, y: 0 }];
for (let i = 0; i < 16; i++) DIRS.push({ x: Math.cos(i / 16 * TAU), y: Math.sin(i / 16 * TAU) });
const dancerSolid = a => S.sp.kind !== 'transition' && a.visible && !a.down && a.alpha > 0.5 && (a.lift || 0) < 0.4;
// Under the role rule a dancer's body only hurts their own role, and each half of the ribbon belongs to the dancer holding it
const bodyHurts = (a, p) => !S.roleRule || roleOf(a) === p.role;
function ribbonHurts(p, x, y) {
  if (!S.roleRule) return true;
  const L = S.lead, F = S.follow, dx = F.x - L.x, dy = F.y - L.y;
  const t = ((x - L.x) * dx + (y - L.y) * dy) / (dx * dx + dy * dy || 1);
  return (t < 0.5 ? 'lead' : 'follow') === p.role;
}
// Pass-through feedback: a soft chime and sparkle when something that can't hurt you passes through you
let chimeT = 0;
function passThrough(p, color) {
  if (p.passCD > 0) return;
  p.passCD = 0.35;
  S.burst(p.x, p.y, color, 7, 110);
  if (S.time - chimeT > 0.08) { chimeT = S.time; Audio.note(midi(93 + U.randInt(0, 4)), 0, 0.12, { type: 'sine', vol: 0.035, wet: 0.7 }); }
}
function dangerAt(p, x, y, look) {
  let d = 0;
  if (x < ARENA.x0 + 20 || x > ARENA.x1 - 20 || y < ARENA.y0 + 20 || y > ARENA.y1 - 20) d += 2;
  const fr = S.freeze ? 0 : look;
  for (const b of S.bullets) {
    if (b.harmless || b.friendly || !hurtsRole(b, p)) continue;
    const dd = Math.hypot(b.x + b.vx * fr - x, b.y + b.vy * fr - y) - b.r - p.r;
    if (dd < 40) { const k = 1 - Math.max(0, dd) / 40; d += k * k * 2; }
  }
  for (const z of S.zones) {
    if (z.harmless || !dangerFor(p, z)) continue;
    const st = zoneState(z);
    if ((st.state === 'active' || (st.state === 'warn' && z.warn - st.k < 1.6)) && contains(z, x, y, p.r + 6)) d += 3;
  }
  for (const gh of S.ghosts) {
    if (!gh.solid || gh.alpha < 0.3) continue;
    const dd = Math.hypot(gh.x - x, gh.y - y) - gh.r - p.r;
    if (dd < 30) d += (1 - Math.max(0, dd) / 30) * 2.5;
  }
  for (const a of [S.lead, S.follow]) {
    if (!dancerSolid(a) || !bodyHurts(a, p)) continue;
    const dd = Math.hypot(a.x - x, a.y - y) - BOSS_R - p.r;
    if (dd < 40) d += (1 - Math.max(0, dd) / 40) * 3;
  }
  if ((S.ribbon.on || S.ribbon.tele) && !S.lead.down && !S.follow.down) {
    const L = S.lead, F = S.follow;
    const dd = U.segDist(x, y, L.x, L.y, F.x, F.y) - S.ribbon.w / 2 - p.r;
    if (dd < 30 && ribbonHurts(p, x, y)) d += (S.ribbon.on ? 3 : 1.5) * (1 - Math.max(0, dd) / 30);
  }
  if (S.sp.danger) d += S.sp.danger(S, x, y, p) * 3;
  return d;
}
function aiMove(p, dt) {
  let tgt = S.sp.aiTarget ? S.sp.aiTarget(S, p) : null;
  if (!tgt) {
    const threatened = S.zones.some(z => !z.harmless && dangerFor(p, z) && zoneState(z).state !== 'done' && contains(z, p.x, p.y, p.r + 20));
    if (threatened) tgt = S.safeSpot(p);
    else {
      if (U.dist(p, p.wander) < 40 || Math.random() < dt * 0.3) p.wander = { x: U.rand(140, 860), y: U.rand(140, 860) };
      tgt = p.wander;
    }
  }
  const look = 0.2, tdx = tgt.x - p.x, tdy = tgt.y - p.y, tl = Math.hypot(tdx, tdy) || 1, pull = Math.min(1, tl / 60);
  let best = DIRS[0], bestScore = -Infinity;
  for (const d of DIRS) {
    const qx = p.x + d.x * SPEED * look, qy = p.y + d.y * SPEED * look;
    const danger = dangerAt(p, qx, qy, look) + 0.6 * dangerAt(p, (p.x + qx) / 2, (p.y + qy) / 2, look / 2);
    const score = -danger * 10 + ((d.x * tdx + d.y * tdy) / tl) * pull * 1.2;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  const s = Math.min(1, dt * 14);
  p.vx = U.lerp(p.vx, best.x * SPEED, s); p.vy = U.lerp(p.vy, best.y * SPEED, s);
  p.x += p.vx * dt; p.y += p.vy * dt;
}

const keys = new Set();
let lastKeyTime = -1e9;
const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
function updatePlayers(dt) {
  const now = performance.now();
  if (MOVE_KEYS.some(k => keys.has(k))) lastKeyTime = now;
  for (const p of S.players) {
    const ox = p.x, oy = p.y;
    p.inv -= dt; p.flash -= dt; p.roleFlash = Math.max(0, p.roleFlash - dt); p.passCD = (p.passCD || 0) - dt;
    if (S.beat < p.lockUntil) { /* moved by a tween */ }
    else if (p.idx === 0 && now - lastKeyTime < 2500) {
      p.manual = true;
      let x = 0, y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x--;
      if (keys.has('d') || keys.has('arrowright')) x++;
      if (keys.has('w') || keys.has('arrowup')) y--;
      if (keys.has('s') || keys.has('arrowdown')) y++;
      const L = Math.hypot(x, y) || 1;
      p.vx = x / L * SPEED; p.vy = y / L * SPEED;
      p.x += p.vx * dt; p.y += p.vy * dt;
    } else {
      p.manual = false;
      if (!(S.sp.playerAI && S.sp.playerAI(S, p, dt))) aiMove(p, dt);
    }
    p.x = U.clamp(p.x, ARENA.x0 + p.r, ARENA.x1 - p.r);
    p.y = U.clamp(p.y, ARENA.y0 + p.r, ARENA.y1 - p.r);
    const mv = Math.hypot(p.x - ox, p.y - oy);
    p.speedNow = dt > 0 ? mv / dt : 0;
    if (mv > 0.5) p.face = Math.atan2(p.y - oy, p.x - ox);
  }
}
function checkHits() {
  const ribbon = ribbonLive();
  for (const p of S.players) {
    if (p.inv > 0) continue;
    let hit = false;
    for (const b of S.bullets) {
      if (b.harmless || b.dead || b.friendly) continue;
      if (Math.hypot(b.x - p.x, b.y - p.y) < b.r * 0.8 + p.r * 0.6) {
        if (!hurtsRole(b, p)) { passThrough(p, b.color); continue; }
        b.dead = true; hit = S.hit(p); break;
      }
    }
    if (hit) continue;
    for (const z of S.zones) {
      if (!z.harmless && zoneState(z).state === 'active' && dangerFor(p, z) && contains(z, p.x, p.y, -3)) { hit = S.hit(p); break; }
    }
    if (hit) continue;
    for (const gh of S.ghosts) {
      if (gh.solid && gh.alpha > 0.4 && Math.hypot(gh.x - p.x, gh.y - p.y) < gh.r * 0.7 + p.r * 0.6) { hit = S.hit(p); break; }
    }
    if (hit) continue;
    for (const a of [S.lead, S.follow]) {
      if (dancerSolid(a) && Math.hypot(a.x - p.x, a.y - p.y) < BOSS_R + p.r * 0.6) {
        if (!bodyHurts(a, p)) { passThrough(p, ROLE_COLOR[roleOf(a)]); continue; }
        hit = S.hit(p); break;
      }
    }
    if (hit) continue;
    if (ribbon && U.segDist(p.x, p.y, S.lead.x, S.lead.y, S.follow.x, S.follow.y) < S.ribbon.w / 2 + p.r * 0.6) {
      if (ribbonHurts(p, p.x, p.y)) { S.hit(p); continue; }
      passThrough(p, '#ffe7b0');
    }
    if (S.sp.hurts && S.sp.hurts(S, p)) S.hit(p);
  }
}
function updateParticles(dt) {
  for (const q of S.particles) { q.vy += q.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt; q.age += dt; }
  S.particles = S.particles.filter(q => q.age < q.life);
}

function step(dt) {
  const sp = S.sp;
  S.time += dt;
  if (sp.bpmRamp && S.beat >= 0) S.bpm = U.lerp(sp.bpmRamp[0], sp.bpmRamp[1], U.clamp(S.beat / S.totalBeats, 0, 1));
  S.beat += dt / S.beatLen;
  while (S.nextBeat <= S.beat) { fireBeat(S.nextBeat); S.nextBeat++; }
  updateTimers();
  updateTweens();
  if (sp.update) sp.update(S, dt);
  updateActors(dt); updateGhosts(dt); updateBullets(dt); updatePlayers(dt); checkHits(); updateParticles(dt);
  S.zones = S.zones.filter(z => zoneState(z).state !== 'done');
  S.texts = S.texts.filter(t => S.beat < t.until);
  S.screen.flash = Math.max(0, S.screen.flash - dt * 2.5);
  S.screen.shake *= Math.exp(-dt * 8);
  simulateHp();
  if (S.beat >= S.totalBeats) advance();
}

// ------------------------------------------------------------------ rendering
let cv, g, dark, dg;
function w2s(x, y) {
  const sc = S.screen, dx = x - sc.camX, dy = y - sc.camY, c = Math.cos(sc.rot), s = Math.sin(sc.rot);
  return { x: 500 + sc.zoom * (c * dx - s * dy), y: 500 + sc.zoom * (s * dx + c * dy) };
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, TAU); }
function ellipse(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); }

const STYLES = {
  normal: { lead: '#1d1b26', leadTrim: '#d9b46a', follow: '#b3122e', follow2: '#e0425e', followTrim: '#ffd7a8', hair: '#2a1a12', fhair: '#5a2a1a', bodice: '#8e0d24' },
  ghost: { lead: 'rgba(170,180,240,.7)', leadTrim: 'rgba(230,235,255,.8)', follow: 'rgba(190,175,255,.55)', follow2: 'rgba(220,210,255,.45)', followTrim: 'rgba(240,240,255,.7)', hair: 'rgba(120,120,180,.8)', fhair: 'rgba(140,120,190,.8)', bodice: 'rgba(170,150,230,.7)' },
  masked: { lead: '#cfc6d8', leadTrim: '#e2b75a', follow: '#cfc6d8', follow2: '#e6e0ee', followTrim: '#e2b75a', hair: '#2b2433', fhair: '#2b2433', bodice: '#b9b0c6' },
  shadow: { lead: '#050306', leadTrim: '#2a1a22', follow: '#050306', follow2: '#120a10', followTrim: '#2a1a22', hair: '#000', fhair: '#000', bodice: '#000' },
};
function drawFigure(g, x, y, facing, kind, style = 'normal', o = {}) {
  const C = STYLES[style];
  g.save(); g.translate(x, y); g.rotate(facing); const sc = o.scale || 1; g.scale(sc, sc);
  if (kind === 'follow') {
    const fl = 19 + Math.min(10, (o.spin || 0) * 1.3);
    g.fillStyle = C.follow; g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = i / 24 * TAU, r = fl * (1 + 0.07 * Math.sin(i * 1.7 + (o.t || 0) * 9));
      i ? g.lineTo(Math.cos(a) * r - 3, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r - 3, Math.sin(a) * r);
    }
    g.closePath(); g.fill(); g.strokeStyle = C.followTrim; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = C.follow2; ellipse(g, -3, 0, fl * 0.55, fl * 0.55); g.fill();
    g.fillStyle = C.bodice; ellipse(g, 0, 0, 6, 10); g.fill();
    g.fillStyle = C.fhair; circle(g, 0, 0, 6.5); g.fill(); circle(g, -6, 0, 3.6); g.fill();
  } else {
    g.fillStyle = C.lead; ellipse(g, -4, 0, 13, 18); g.fill();
    g.strokeStyle = C.leadTrim; g.lineWidth = style === 'normal' ? 2.2 : 1.5; g.stroke();
    if (style === 'normal') { g.beginPath(); g.moveTo(-16, 0); g.lineTo(-6, 0); g.stroke(); }
    g.fillStyle = style === 'normal' ? '#34303f' : C.lead; ellipse(g, 1, 0, 8, 16); g.fill();
    g.strokeStyle = C.leadTrim; g.lineWidth = 1.2; g.stroke();
    if (style === 'normal') { g.fillStyle = '#f5efe6'; g.beginPath(); g.moveTo(3, -4); g.lineTo(8.5, 0); g.lineTo(3, 4); g.fill(); }
    g.fillStyle = C.hair; circle(g, 0, 0, 7); g.fill();
  }
  if (style === 'masked') { g.fillStyle = '#e2b75a'; ellipse(g, 4.5, 0, 2.6, 6.5); g.fill(); }
  g.restore();
}
function actorStyle(a) {
  if (S.screen.masquerade && !a.unmasked) return 'masked';
  return a.shadow ? 'shadow' : 'normal';
}
function drawActor(g, a, kind) {
  if (!a.visible || a.alpha <= 0.01) return;
  const style = actorStyle(a);
  const lift = a.lift || 0, B = BOSS_SCALE * (1 + a.pulse * 0.15);
  g.save();
  g.globalAlpha = a.alpha * (a.down ? 0.6 : 1);
  g.fillStyle = 'rgba(0,0,0,.35)'; ellipse(g, a.x + 3 * B, a.y + 5 * B, 20 * B * (1 - lift * 0.35), 12 * B * (1 - lift * 0.35)); g.fill();
  let x = a.x, y = a.y - lift * 70;
  if (a.dip) { x -= Math.cos(a.facing) * a.dip * 12 * B; y -= Math.sin(a.facing) * a.dip * 12 * B; }
  if (style === 'normal') {
    const col = kind === 'lead' ? '255,210,122' : '255,60,100', R = 34 * B;
    const grd = g.createRadialGradient(x, y, 4, x, y, R);
    grd.addColorStop(0, `rgba(${col},.6)`); grd.addColorStop(0.55, `rgba(${col},.25)`); grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd; circle(g, x, y, R); g.fill();
  }
  if (a.kick > 0.01) {
    const len = 48 * B * a.kick, ex = x + Math.cos(a.kickAngle) * len, ey = y + Math.sin(a.kickAngle) * len;
    g.strokeStyle = kind === 'lead' ? '#d9b46a' : '#e9c7a6'; g.lineWidth = 5 * B; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    g.fillStyle = kind === 'lead' ? '#d9b46a' : '#8e0d24'; circle(g, ex, ey, 4.5 * B); g.fill();
  }
  drawFigure(g, x, y, a.facing + (a.down ? 1.3 : 0), kind, style,
    { scale: B * (1 + lift * 0.28) * (1 - (a.bow || 0) * 0.2), spin: a.spinVis || 0, t: S.time });
  g.restore();
}
function drawGhost(g, gh) {
  const style = S.screen.masquerade && !gh.unmasked ? 'masked' : 'ghost';
  const sc = (gh.scale || 1.3) * (1 + gh.pulse * 0.15), half = (gh.sep || 32) / 2;
  const c = Math.cos(gh.rot) * half, s = Math.sin(gh.rot) * half;
  g.save(); g.globalAlpha = gh.alpha;
  if (gh.only) {   // a single ghost dancer (e.g. the masked partner of a real dancer)
    g.fillStyle = 'rgba(0,0,0,.25)'; ellipse(g, gh.x + 3 * sc, gh.y + 5 * sc, 20 * sc, 12 * sc); g.fill();
    drawFigure(g, gh.x, gh.y, gh.rot, gh.only, style, { scale: sc, spin: Math.abs(gh.spin), t: S.time });
    g.restore(); return;
  }
  g.fillStyle = 'rgba(0,0,0,.25)'; ellipse(g, gh.x + 3 * sc, gh.y + 5 * sc, half + 14 * sc, 14 * sc); g.fill();
  drawFigure(g, gh.x - c, gh.y - s, gh.rot, 'lead', style, { scale: sc });
  drawFigure(g, gh.x + c, gh.y + s, gh.rot + PI, 'follow', style, { scale: sc, spin: Math.abs(gh.spin), t: S.time });
  g.restore();
}
function drawRibbon(g) {
  const R = S.ribbon, L = S.lead, F = S.follow;
  if (!(R.on || R.tele) || L.down || F.down) return;
  const dx = F.x - L.x, dy = F.y - L.y, len = Math.hypot(dx, dy);
  if (len < 20) return;
  const nx = -dy / len, ny = dx / len;
  g.save();
  if (R.tele && !R.on) {
    g.globalAlpha = 0.5 + 0.5 * Math.sin(S.time * 30);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([10, 8]);
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(F.x, F.y); g.stroke();
    g.setLineDash([]); g.globalAlpha = 0.12; g.lineWidth = R.w; g.strokeStyle = '#ff6a8a';
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(F.x, F.y); g.stroke();
  } else if (len > 110) {
    const grad = g.createLinearGradient(L.x, L.y, F.x, F.y);
    grad.addColorStop(0, '#ffcf5a'); grad.addColorStop(1, '#ff3b5c');
    g.lineCap = 'round';
    g.globalAlpha = 0.3; g.strokeStyle = grad; g.lineWidth = R.w * 2.2;
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(F.x, F.y); g.stroke();
    g.globalAlpha = 1; g.lineWidth = R.w * 0.7; g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, w = Math.sin(t * PI) * Math.sin(t * 9 - S.time * 14) * 6;
      const x = L.x + dx * t + nx * w, y = L.y + dy * t + ny * w;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(F.x, F.y); g.stroke();
    if (S.roleRule) {   // the knot where the Lead's half meets the Follow's half
      const mx = (L.x + F.x) / 2, my = (L.y + F.y) / 2;
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(mx + nx * 10, my + ny * 10); g.lineTo(mx + dx / len * 7, my + dy / len * 7);
      g.lineTo(mx - nx * 10, my - ny * 10); g.lineTo(mx - dx / len * 7, my - dy / len * 7); g.closePath(); g.fill();
    }
  }
  g.restore();
}
function drawPlayer(g, p) {
  g.save();
  if (p.inv > 0 && Math.floor(S.time * 20) % 2 === 0) g.globalAlpha *= 0.4;
  if (S.screen.masquerade) drawFigure(g, p.x, p.y, p.face, 'lead', 'masked');
  else {
    const rc = ROLE_COLOR[p.role];
    if (p.roleFlash > 0) { g.globalAlpha = p.roleFlash; g.strokeStyle = rc; g.lineWidth = 4; circle(g, p.x, p.y, p.r + 8 + (0.8 - p.roleFlash) * 60); g.stroke(); g.globalAlpha = 1; }
    g.fillStyle = 'rgba(0,0,0,.35)'; ellipse(g, p.x + 2, p.y + 4, p.r, p.r * 0.7); g.fill();
    g.strokeStyle = rc; g.lineWidth = 4; circle(g, p.x, p.y, p.r + 5); g.stroke();
    g.fillStyle = p.color; circle(g, p.x, p.y, p.r); g.fill();
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = 'rgba(20,10,20,.9)'; circle(g, p.x + Math.cos(p.face) * 6, p.y + Math.sin(p.face) * 6, 3); g.fill();
  }
  if (p.flash > 0) {
    g.globalAlpha = Math.min(1, p.flash * 2); g.strokeStyle = '#ff3a5a'; g.lineWidth = 3;
    circle(g, p.x, p.y, p.r + (0.5 - p.flash) * 50); g.stroke();
  }
  g.restore();
}
function linePath(g, z, wScale = 1) {
  const dx = z.x2 - z.x1, dy = z.y2 - z.y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L * z.w / 2 * wScale, ny = dx / L * z.w / 2 * wScale;
  g.beginPath(); g.moveTo(z.x1 + nx, z.y1 + ny); g.lineTo(z.x2 + nx, z.y2 + ny); g.lineTo(z.x2 - nx, z.y2 - ny); g.lineTo(z.x1 - nx, z.y1 - ny); g.closePath();
}
function zonePath(g, z, scale = 1) {
  if (z.shape === 'line') return linePath(g, z, scale);
  g.beginPath();
  switch (z.shape) {
    case 'circle': g.arc(z.x, z.y, Math.max(0.1, z.r * scale), 0, TAU); break;
    case 'ring': g.arc(z.x, z.y, z.r1, 0, TAU); g.moveTo(z.x + z.r0, z.y); g.arc(z.x, z.y, Math.max(0.1, z.r0), 0, TAU, true); break;
    case 'rect': g.rect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h); break;
    case 'sector': g.arc(z.x, z.y, Math.max(0.1, z.r1 * scale), z.a0, z.a1); g.arc(z.x, z.y, z.r0 || 0.1, z.a1, z.a0, true); g.closePath(); break;
  }
}
function drawZone(g, z) {
  const st = zoneState(z);
  if (st.state === 'done') return;
  if (z.draw) { z.draw(g, z, st, S); return; }
  g.save();
  if (z.shape === 'line') {
    if (st.state === 'warn') {
      // Terraria-style telegraph: a thin flickering core line + a faint band showing the full width
      linePath(g, z); g.fillStyle = U.rgba(z.color, 0.05 + 0.12 * st.p); g.fill();
      g.globalAlpha = st.p > 0.75 ? 0.55 + 0.45 * Math.sin(S.time * 45) : 0.85;
      g.strokeStyle = z.color; g.lineWidth = 1.5 + st.p * 2.5;
      g.beginPath(); g.moveTo(z.x1, z.y1); g.lineTo(z.x2, z.y2); g.stroke();
    } else {
      linePath(g, z); g.fillStyle = U.rgba(z.color, 0.75 * (1 - st.p * 0.4)); g.fill();
      linePath(g, z, 0.3); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill();
    }
  } else if (st.state === 'warn') {
    let a = z.role ? 0.16 + 0.22 * st.p : 0.08 + 0.22 * st.p;
    if (st.p > 0.8) a *= 0.7 + 0.3 * Math.sin(S.time * 40);
    zonePath(g, z); g.fillStyle = U.rgba(z.color, a); g.fill('evenodd');
    g.setLineDash([10, 7]); g.lineWidth = 2.5; g.strokeStyle = U.rgba(z.color, 0.9); g.stroke(); g.setLineDash([]);
    if (z.shape === 'circle' || z.shape === 'sector') { zonePath(g, z, st.p); g.fillStyle = U.rgba(z.color, 0.22); g.fill(); }
  } else {
    zonePath(g, z); g.fillStyle = U.rgba(z.color, 0.62 * (1 - st.p * 0.5)); g.fill('evenodd');
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke();
  }
  if (z.label !== false && z.role && (z.labelAt || z.shape === 'rect' || z.shape === 'circle')) {
    const at = z.labelAt || z;
    g.globalAlpha = st.state === 'warn' ? 0.8 : 1;
    g.font = `bold 20px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(`hurts ${ROLE_NAME[z.role]}S`, at.x, at.y);
    g.fillStyle = z.color; g.fillText(`hurts ${ROLE_NAME[z.role]}S`, at.x, at.y);
  } else if (z.role && z.shape === 'rect') {   // compact marker for small role cells
    g.globalAlpha = st.state === 'warn' ? 0.85 : 1;
    g.font = `bold 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(z.role === 'lead' ? 'L' : 'F', z.x, z.y);
    g.fillStyle = z.color; g.fillText(z.role === 'lead' ? 'L' : 'F', z.x, z.y);
  }
  g.restore();
}
function drawBullet(g, b) {
  const r = b.r, moving = Math.abs(b.vx) + Math.abs(b.vy) > 1;
  const a = moving ? Math.atan2(b.vy, b.vx) : (b.ang || 0);
  const fade = b.life < Infinity ? U.clamp((b.life - b.age) / 0.3, 0, 1) : 1;
  g.save(); g.globalAlpha = fade; g.translate(b.x, b.y);
  g.strokeStyle = 'rgba(15,0,8,.85)'; g.lineWidth = 1.6;
  switch (b.shape) {
    case 'petal':
      g.rotate(a); g.fillStyle = b.color; ellipse(g, 0, 0, r * 1.5, r * 0.8); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.7)'; ellipse(g, r * 0.3, 0, r * 0.6, r * 0.3); g.fill(); break;
    case 'lance':
      g.rotate(a); g.fillStyle = b.color; ellipse(g, 0, 0, r * 2.4, r * 0.55); g.fill(); g.stroke(); break;
    case 'thorn':
      g.rotate(a); g.fillStyle = b.color; g.beginPath(); g.moveTo(r * 1.6, 0); g.lineTo(-r, -r * 0.8); g.lineTo(-r, r * 0.8); g.closePath(); g.fill(); g.stroke(); break;
    case 'crystal':
      g.rotate(a); g.fillStyle = b.color; g.beginPath(); g.moveTo(r * 1.8, 0); g.lineTo(0, -r * 0.7); g.lineTo(-r * 1.2, 0); g.lineTo(0, r * 0.7); g.closePath(); g.fill(); g.stroke(); break;
    case 'star':
      g.rotate(S.time * 4); g.fillStyle = b.color; g.beginPath();
      for (let i = 0; i < 8; i++) { const rr2 = i % 2 ? r * 0.45 : r * 1.4, aa = i / 8 * TAU; i ? g.lineTo(Math.cos(aa) * rr2, Math.sin(aa) * rr2) : g.moveTo(Math.cos(aa) * rr2, Math.sin(aa) * rr2); }
      g.closePath(); g.fill(); g.stroke(); break;
    case 'shot':
      g.rotate(a); g.fillStyle = b.color; ellipse(g, 0, 0, r * 1.8, r * 0.5); g.fill(); break;
    default:
      g.fillStyle = U.rgba(b.color, 0.22); circle(g, 0, 0, r * 1.8); g.fill();
      g.fillStyle = b.color; circle(g, 0, 0, r); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)'; circle(g, 0, 0, r * 0.42); g.fill();
  }
  g.restore();
}
function drawParticle(g, q) {
  const a = 1 - q.age / q.life;
  g.save(); g.globalAlpha = Math.min(1, a * 1.5);
  if (q.shape === 'rose') drawRose(g, q.x, q.y, q.size, q.rot);
  else if (q.shape === 'petal') { g.translate(q.x, q.y); g.rotate(q.rot); g.fillStyle = q.color; ellipse(g, 0, 0, q.size * 1.6, q.size * 0.8); g.fill(); }
  else if (q.shape === 'mask') { g.translate(q.x, q.y); g.rotate(q.rot); g.fillStyle = '#e2b75a'; ellipse(g, 0, 0, q.size * 2.2, q.size); g.fill(); g.fillStyle = '#000'; circle(g, -q.size * 0.9, 0, q.size * 0.35); g.fill(); circle(g, q.size * 0.9, 0, q.size * 0.35); g.fill(); }
  else { g.fillStyle = q.color; circle(g, q.x, q.y, q.size); g.fill(); }
  g.restore();
}
function drawTexts(g) {
  for (const t of S.texts) {
    const age = S.beat - t.born, life = t.until - t.born;
    const fade = U.clamp((t.until - S.beat) / Math.max(0.15, Math.min(0.6, life * 0.3)), 0, 1);
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (t.kind === 'say' || t.kind === 'shout') {
      const shout = t.kind === 'shout';
      const boss = t.who === S.lead || t.who === S.follow;
      const p = w2s(t.who.x, t.who.y), y = p.y - (boss ? 58 + 26 * S.screen.zoom : 50) - (shout ? 8 : 0);
      g.globalAlpha = fade * Math.min(1, age * 8);
      g.font = shout ? `bold 34px ${FONT}` : `italic 18px ${FONT}`;
      const tw = g.measureText(t.text).width;
      const pop = shout ? 1 + 0.35 * Math.max(0, 1 - age * 6) : 1;
      g.translate(p.x, y); g.scale(pop, pop);
      if (shout) {
        const col = t.who === S.follow ? '#ff3b5c' : '#ffcf5a';
        rr(g, -tw / 2 - 16, -26, tw + 32, 52, 10); g.fillStyle = 'rgba(20,6,14,.92)'; g.fill();
        g.lineWidth = 3; g.strokeStyle = col; g.stroke();
        g.beginPath(); g.moveTo(-9, 25); g.lineTo(0, 40); g.lineTo(9, 25); g.fillStyle = col; g.fill();
        g.fillStyle = col; g.fillText(t.text, 0, 2);
      } else {
        rr(g, -tw / 2 - 12, -17, tw + 24, 34, 12); g.fillStyle = 'rgba(255,247,235,.95)'; g.fill();
        g.beginPath(); g.moveTo(-7, 16); g.lineTo(0, 28); g.lineTo(7, 16); g.fill();
        g.fillStyle = '#3a1222'; g.fillText(t.text, 0, 1);
      }
    } else if (t.kind === 'float') {
      const p = w2s(t.x, t.y);
      g.globalAlpha = fade; g.font = `bold 20px ${FONT}`;
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t.text, p.x, p.y - age * 18);
      g.fillStyle = t.color; g.fillText(t.text, p.x, p.y - age * 18);
    } else {
      const pop = 1 + 0.3 * Math.max(0, 1 - age * 5);
      g.translate(500, t.y); g.scale(pop, pop);
      g.globalAlpha = fade * Math.min(1, age * 6);
      g.font = `${t.bold ? 'bold ' : ''}${t.size}px ${FONT}`;
      g.lineWidth = Math.max(3, t.size / 9); g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(t.text, 0, 0);
      g.fillStyle = t.color; g.fillText(t.text, 0, 0);
    }
    g.restore();
  }
}
function drawLabels(g) {
  g.save(); g.textAlign = 'center'; g.font = `bold 13px ${FONT}`;
  const outline = (text, x, y, color) => { g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); };
  if (!S.screen.masquerade || S.debug) for (const p of S.players) {
    const q = w2s(p.x, p.y);
    outline(p.name + (p.manual ? ' (you)' : ''), q.x, q.y - 26, p.color);
    outline(ROLE_NAME[p.role], q.x, q.y + 34, ROLE_COLOR[p.role]);
  }
  if (!S.screen.masquerade || S.debug) {
    for (const [a, hp, col] of [[S.lead, S.hp.lead, '#d9b46a'], [S.follow, S.hp.follow, '#e04060']]) {
      if (!a.visible || a.alpha < 0.3 || (a.shadow && S.screen.darkness > 0.5 && !S.debug)) continue;
      const p = w2s(a.x, a.y), y = p.y + 30 + 22 * S.screen.zoom;
      outline((S.screen.masquerade && !a.unmasked ? 'REAL ' : '') + a.name, p.x, y, col);
      g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(p.x - 32, y + 6, 64, 7);
      g.fillStyle = col; g.fillRect(p.x - 31, y + 7, 62 * U.clamp(hp, 0, 1), 5);
    }
  }
  if (S.debug) for (const gh of S.ghosts) { const q = w2s(gh.x, gh.y); outline('ghost', q.x, q.y - 30, 'rgba(200,200,255,.85)'); }
  g.restore();
}
function drawHP(g) {
  if (S.screen.hpMode === 'hidden') return;
  const x0 = 260, x1 = 740, y = 30, h = 12;
  g.save(); g.textBaseline = 'alphabetic';
  g.font = `13px ${FONT}`; g.fillStyle = '#e9dcc4'; g.textAlign = 'center';
  g.fillText('THE DANCERS', 500, y - 7);
  g.textAlign = 'left'; g.fillStyle = '#d9b46a'; g.fillText('Lead', x0, y - 7);
  g.textAlign = 'right'; g.fillStyle = '#ff8fa8'; g.fillText('Follow', x1, y - 7);
  g.fillStyle = 'rgba(0,0,0,.6)'; rr(g, x0 - 3, y - 3, x1 - x0 + 6, h + 6, 4); g.fill();
  const mid = 500, l = U.clamp(S.hp.lead, 0, 1), f = U.clamp(S.hp.follow, 0, 1);
  g.fillStyle = '#d9b46a'; g.fillRect(mid - (mid - x0) * l, y, (mid - x0) * l, h);
  g.fillStyle = '#d8304f'; g.fillRect(mid, y, (x1 - mid) * f, h);
  g.fillStyle = '#000'; g.fillRect(mid - 1, y - 2, 2, h + 4);
  g.restore();
}
function drawBeatHud(g) {
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (S.beat < 0) {
    const n = Math.floor(S.beat), f = S.beat - n;
    g.globalAlpha = 0.85 * (1 - f * 0.7);
    g.font = `bold ${150 + (1 - f) * 30}px ${FONT}`;
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeText(String(9 + n), 500, 520);
    g.fillStyle = '#ffd27a'; g.fillText(String(9 + n), 500, 520);
  }
  const ts = S.timeSig, y = 972, cur = S.beat >= 0 ? Math.floor(S.beat) % ts : -1, f = S.beat - Math.floor(S.beat);
  g.globalAlpha = 1;
  for (let i = 0; i < ts; i++) {
    const x = 500 + (i - (ts - 1) / 2) * 30, r = (i === 0 ? 8 : 5.5) + (i === cur ? (1 - f) * 5 : 0);
    g.fillStyle = i === cur ? (S.silence ? '#777' : '#ffd27a') : 'rgba(255,255,255,.22)';
    circle(g, x, y, r); g.fill();
  }
  const age = S.beat - S.loadBeat;
  if (age < 3.2) {
    g.globalAlpha = U.clamp(3.2 - age, 0, 1);
    g.font = `18px ${FONT}`; g.fillStyle = '#d9b46a';
    g.fillText(S.sp.kind === 'transition' ? 'TRANSITION' : `SET PIECE ${S.sp.id}`, 500, 150);
    g.font = `44px ${FONT}`; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(S.sp.name, 500, 195);
    g.fillStyle = '#f6ead6'; g.fillText(S.sp.name, 500, 195);
  }
  g.restore();
}
function drawCurtain(g, k) {
  if (k <= 0.001) return;
  const w = 520 * k;
  for (const side of [0, 1]) {
    const x0 = side ? 1000 - w : 0;
    const grad = g.createLinearGradient(x0, 0, x0 + w, 0);
    for (let i = 0; i <= 10; i++) grad.addColorStop(i / 10, i % 2 ? '#8e1224' : '#5a0915');
    g.fillStyle = grad; g.fillRect(x0, 0, w, 1000);
    g.fillStyle = '#d9b46a'; g.fillRect(side ? x0 : x0 + w - 4, 0, 4, 1000);
  }
  g.fillStyle = '#4a0711'; g.fillRect(0, 0, 1000, 70 * k);
  g.fillStyle = '#d9b46a'; g.fillRect(0, 70 * k - 4, 1000, 4);
}

function render() {
  const k = cv.width / 1000, sc = S.screen;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0b070c'; g.fillRect(0, 0, cv.width, cv.height);
  const shx = (Math.random() - 0.5) * sc.shake, shy = (Math.random() - 0.5) * sc.shake;
  const cam = c => { c.setTransform(k, 0, 0, k, 0, 0); c.translate(500, 500); c.scale(sc.zoom, sc.zoom); c.rotate(sc.rot); c.translate(-sc.camX + shx, -sc.camY + shy); };
  cam(g);
  drawFloor(g);
  if (S.sp.drawUnder) S.sp.drawUnder(g, S);
  g.save(); g.beginPath(); g.rect(ARENA.x0, ARENA.y0, ARENA.x1 - ARENA.x0, ARENA.y1 - ARENA.y0); g.clip();
  for (const z of S.zones) drawZone(g, z);
  g.restore();
  for (const gh of S.ghosts) drawGhost(g, gh);
  drawRibbon(g);
  drawActor(g, S.lead, 'lead'); drawActor(g, S.follow, 'follow');
  for (const p of S.players) drawPlayer(g, p);
  for (const b of S.bullets) drawBullet(g, b);
  for (const q of S.particles) drawParticle(g, q);
  if (S.sp.drawOver) S.sp.drawOver(g, S);

  if (sc.darkness > 0.01) {
    dg.setTransform(1, 0, 0, 1, 0, 0); dg.globalCompositeOperation = 'source-over';
    dg.clearRect(0, 0, dark.width, dark.height);
    dg.fillStyle = `rgba(2,0,4,${sc.darkness})`; dg.fillRect(0, 0, dark.width, dark.height);
    dg.globalCompositeOperation = 'destination-out';
    cam(dg);
    for (const L of (S.sp.lights ? S.sp.lights(S) : [])) {
      const grd = dg.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
      grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.6, 'rgba(0,0,0,.85)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      dg.fillStyle = grd; dg.beginPath(); dg.arc(L.x, L.y, L.r, 0, TAU); dg.fill();
    }
    dg.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(dark, 0, 0);
  }

  g.setTransform(k, 0, 0, k, 0, 0);
  if (sc.tintAlpha > 0) { g.fillStyle = U.rgba(sc.tint, sc.tintAlpha); g.fillRect(0, 0, 1000, 1000); }
  if (sc.vignette > 0) {
    const v = g.createRadialGradient(500, 500, 380, 500, 500, 760);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${sc.vignette})`);
    g.fillStyle = v; g.fillRect(0, 0, 1000, 1000);
  }
  drawLabels(g);
  drawTexts(g);
  drawCurtain(g, sc.curtain);
  if (S.sp.drawScreen) S.sp.drawScreen(g, S);
  if (sc.flash > 0) { g.fillStyle = U.rgba(sc.flashColor, Math.min(0.9, sc.flash)); g.fillRect(0, 0, 1000, 1000); }
  drawHP(g);
  drawBeatHud(g);
  if (Audio.on && (!Audio.ac || Audio.ac.state !== 'running')) {
    g.save(); g.font = `italic 15px ${FONT}`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,231,176,.8)';
    g.fillText('♪ click anywhere to start the music', 500, 942); g.restore();
  }
}

// ------------------------------------------------------------------ UI
const $ = s => document.querySelector(s);
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (s.playerCount) S.playerCount = s.playerCount;
    if (s.speed) S.speed = s.speed;
    S.autoAdvance = !!s.autoAdvance; S.debug = !!s.debug; Audio.on = s.sound !== false;
  } catch (e) { /* ignore */ }
}
function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ playerCount: S.playerCount, speed: S.speed, autoAdvance: S.autoAdvance, debug: S.debug, sound: Audio.on }));
}
function buildUI(phases) {
  const full = phases.length > 1, P = phases[0];
  document.title = full ? 'The Dancers · Full fight' : `The Dancers · Phase ${P.number}: ${P.title}`;
  const nav = `<a href="index.html">Overview</a><a href="fight.html" class="${full ? 'cur' : ''}">Full fight</a>` +
    [1, 2, 3].map(n => `<a href="phase${n}.html" class="${!full && n === P.number ? 'cur' : ''}">Phase ${n}</a>`).join('');
  const header = full
    ? `<div class="kicker">All three phases · one track</div><h1>The full fight</h1><p>Every set piece in order with the music running straight through. Roles are dealt once at the start and carry over.</p>`
    : `<div class="kicker">Phase ${P.number} · ${P.dance}</div><h1>${P.title}</h1><div class="meta">${P.timeSig}/4 time · ${P.bpm} BPM</div><p>${P.blurb}</p>`;
  let list = '';
  S.pieces.forEach((sp, i) => {
    if (full && (i === 0 || S.pieces[i - 1]._phase !== sp._phase)) list += `<li class="group">Phase ${sp._phase.number} · ${sp._phase.title}</li>`;
    list += `<li><button data-i="${i}" class="${sp.kind === 'transition' ? 'tr' : ''}">
      <span class="pid">${sp.id}</span><span class="pname">${sp.name}</span>
      <span class="parts">${sp.kind === 'transition' ? '<i>transition</i>' : (sp.meta ? '<b class="meta on">META</b>' : '') +
        ['boss', 'hazard', 'screen'].map(k => `<b class="${sp[k] ? 'on' : ''}" title="${k}">${k[0].toUpperCase()}</b>`).join('')}</span></button></li>`;
  });
  document.body.innerHTML = `
  <div id="app">
    <main id="stage"><canvas id="cv"></canvas>
      <div id="hint">WASD / arrows: take control of P1 · Space: pause · R: restart · [ ]: previous / next</div></main>
    <aside id="panel">
      <nav class="phases">${nav}</nav>
      <header>${header}</header>
      <ol id="pieces">${list}</ol>
      <section id="detail"></section>
      <section id="controls">
        <div class="row">
          <button id="prev" title="Previous [">⏮</button><button id="play" title="Pause (Space)">⏸</button>
          <button id="next" title="Next ]">⏭</button><button id="restart" title="Restart (R)">↺</button>
          <select id="speed">${[0.25, 0.5, 0.75, 1, 1.25].map(v => `<option value="${v}" ${v === S.speed ? 'selected' : ''}>${v}×</option>`).join('')}</select>
        </div>
        <div class="row"><span class="lbl">Players</span><div class="seg" id="pc">${[2, 3, 4].map(n => `<button data-n="${n}" class="${n === S.playerCount ? 'on' : ''}">${n}</button>`).join('')}</div>
          <button id="reroll" title="Deal new random Leader / Follower roles">Re-deal roles</button></div>
        <div class="row checks">
          <label><input type="checkbox" id="auto" ${S.autoAdvance ? 'checked' : ''}> Auto-advance</label>
          <label><input type="checkbox" id="snd" ${Audio.on ? 'checked' : ''}> Music</label>
          <label><input type="checkbox" id="dbg" ${S.debug ? 'checked' : ''}> Labels</label>
        </div>
      </section>
      <section id="stats"></section>
    </aside>
  </div>`;
  cv = $('#cv'); g = cv.getContext('2d');
  dark = document.createElement('canvas'); dg = dark.getContext('2d');
  $('#pieces').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) loadPiece(+b.dataset.i); });
  $('#prev').onclick = () => loadPiece(S.spIndex - 1);
  $('#next').onclick = () => loadPiece(S.spIndex + 1);
  $('#restart').onclick = () => loadPiece(S.spIndex);
  $('#play').onclick = togglePause;
  $('#speed').onchange = e => { S.speed = +e.target.value; saveSettings(); };
  $('#pc').addEventListener('click', e => {
    const b = e.target.closest('button[data-n]'); if (!b) return;
    S.playerCount = +b.dataset.n; saveSettings();
    document.querySelectorAll('#pc button').forEach(x => x.classList.toggle('on', x === b));
    dealRoles(S.playerCount); loadPiece(S.spIndex);
  });
  $('#reroll').onclick = () => { dealRoles(S.playerCount); loadPiece(S.spIndex); };
  $('#auto').onchange = e => { S.autoAdvance = e.target.checked; saveSettings(); };
  $('#snd').onchange = e => { Audio.on = e.target.checked; if (Audio.on) Audio.init(); saveSettings(); };
  $('#dbg').onchange = e => { S.debug = e.target.checked; saveSettings(); };
  window.addEventListener('resize', resize); resize();
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (Audio.on) Audio.init();
    if (MOVE_KEYS.includes(k)) { keys.add(k); e.preventDefault(); }
    else if (k === ' ') { togglePause(); e.preventDefault(); }
    else if (k === 'r') loadPiece(S.spIndex);
    else if (k === '[') loadPiece(S.spIndex - 1);
    else if (k === ']') loadPiece(S.spIndex + 1);
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('pointerdown', () => { if (Audio.on) Audio.init(); });
}
function togglePause() { S.paused = !S.paused; $('#play').textContent = S.paused ? '▶' : '⏸'; }
function resize() {
  const st = $('#stage'), size = Math.max(200, Math.min(st.clientWidth, st.clientHeight) - 40), dpr = window.devicePixelRatio || 1;
  cv.style.width = cv.style.height = size + 'px';
  cv.width = cv.height = dark.width = dark.height = Math.round(size * dpr);
}
function renderPanel() {
  const sp = S.sp;
  document.querySelectorAll('#pieces button').forEach(b => b.classList.toggle('active', +b.dataset.i === S.spIndex));
  const active = document.querySelector('#pieces button.active');
  if (active) active.scrollIntoView({ block: 'nearest' });
  const row = (label, text) => `<div class="part ${text ? '' : 'off'}"><span>${label}</span><p>${text || '—'}</p></div>`;
  const tempo = sp.bpmRamp ? `${sp.bpmRamp[0]} → ${sp.bpmRamp[1]} BPM` : `${sp.bpm || sp._phase.bpm} BPM`;
  $('#detail').innerHTML = `
    <h2><span>${sp.id}</span>${sp.name}${sp.meta ? ' <em class="chip">meta</em>' : ''}</h2>
    ${sp.kind === 'transition' ? `<p class="desc">${sp.desc}</p>` : row('Boss', sp.boss) + row('Hazard', sp.hazard) + row('Screen', sp.screen)}
    ${sp.cues ? `<div class="part"><span>Cues</span><p class="cues">${sp.cues}</p></div>` : ''}
    ${sp.feel ? `<p class="feel">${sp.feel}</p>` : ''}
    <div class="len">${sp.bars} bars · ${tempo} · music: ${sp.music || sp._phase.music}, intensity ${sp.intensity ?? 2}</div>`;
}
function updateStats() {
  const b = S.beat;
  const pos = b < 0 ? `Count-in ${9 + Math.floor(b)}` : `Bar ${Math.floor(b / S.timeSig) + 1} · beat ${Math.floor(b) % S.timeSig + 1}`;
  const prog = U.clamp(b / S.totalBeats, 0, 1) * 100;
  const entry = S.seq[S.seqPos], nxt = S.seq[S.seqPos + 1];
  const tagName = { routine: 'routine', shuffle: 'shuffled repeat', finale: 'finale', transition: 'transition' };
  const order = !S.autoAdvance ? 'looping this set piece'
    : `${entry && entry.sp === S.sp ? tagName[entry.tag] : 'routine'} · next: ${nxt ? `${nxt.sp.id} ${nxt.sp.name}` : (PHASES.length > 1 ? 'the fight restarts' : 'a shuffled set piece')}`;
  $('#stats').innerHTML = `
    <div class="order">${order}</div>
    <div class="progress"><i style="width:${prog}%"></i></div>
    <div class="statline"><span>${pos}</span><span>${Math.round(S.bpm)} BPM</span><span>${S.bullets.length} bullets</span></div>
    <div class="hits"><span class="lbl">Hits taken</span>${S.players.map(p => `<span class="hit" style="--c:${p.color}">${p.name} <i style="color:${ROLE_COLOR[p.role]}">${p.role === 'lead' ? 'L' : 'F'}</i>${p.manual ? ' (you)' : ''} <b>${p.hits}</b></span>`).join('')}</div>`;
}

let last = performance.now(), statT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!S.paused) step(dt * S.speed);
  render();
  statT -= dt; if (statT <= 0) { updateStats(); statT = 0.12; }
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ boot
const PHASES = [];
let booted = false;
function boot() {
  PHASES.sort((a, b) => a.number - b.number);
  S.pieces = PHASES.flatMap(P => P.pieces.map(sp => Object.assign(sp, { _phase: P })));
  loadSettings();
  if (PHASES.length > 1 && localStorage.getItem(SETTINGS_KEY + '-fight') !== 'seen') { S.autoAdvance = true; localStorage.setItem(SETTINGS_KEY + '-fight', 'seen'); }
  dealRoles(S.playerCount);
  buildSequence();
  buildUI(PHASES);
  const hash = decodeURIComponent(location.hash.slice(1));
  const idx = S.pieces.findIndex(p => p.id === hash);
  loadPiece(idx < 0 ? 0 : idx);
  requestAnimationFrame(frame);
}
function phase(def) {
  PHASES.push(def);
  if (!booted) {
    booted = true;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else setTimeout(boot, 0);
  }
}

window.Dance = { U, CX, CY, TAU, W, H, ARENA, FONT, PLAYER_COLORS, ROLE_COLOR, midi, BOSS_SCALE, BOSS_R, HOLD, ROLE_NAME,
  phase, sfx: SFX, drawRose, drawChandelier, drawFigure,
  _debug: { S, loadPiece, step, render, Audio } };   // for testing: fast-forward a set piece / render the music offline
})();
