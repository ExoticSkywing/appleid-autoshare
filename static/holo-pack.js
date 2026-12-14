"use strict";

// 1:1 复刻 holo.yashb.xyz 物理撕包、立体萌宠表情、WebAudio 拟音与全息光学卡牌引擎
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ASSET_BASE = "/assets/assets/holo";

  const BANDS = [
    "#ff3d6e",
    "#ff8a3d",
    "#ffd34d",
    "#4fd9a0",
    "#4fb2ff",
    "#8b6cff",
    "#ff5cc8",
  ];

  // 复刻原版 SKINS 铝箔配色方案（默认首开为潮流克莱因蓝）
  const SKINS = [
    ["NO.03", "#2b3ff0"],
    ["EMBER", "#f0542c"],
    ["GRAPE", "#7a42f0"],
    ["PINE", "#0e9c79"],
    ["BUBBLE", "#ec4f9a"],
    ["NIGHT", "#23273d"],
  ];

  // 3 张 1:1 原版卡框配色与 3D 角色对应的业务实体卡数据
  const DEFAULT_CAPTION = "全套 3 项一次配齐 · 点卡片放大细看";
  const CARD_DATA = [
    {
      id: "blip",
      name: "专属账号",
      type: "ID",
      no: "01/03",
      tier: "common",
      label: "独享",
      mark: "●",
      caption: "专属账号 — 改密归你一人独享，随时秒登不再报错",
    },
    {
      id: "facet",
      name: "正版软件",
      type: "APP",
      no: "02/03",
      tier: "rare",
      label: "永久直更",
      mark: "◆",
      caption: "正版软件 — 官方装进自己号里，日后随时直接更新",
    },
    {
      id: "nova",
      name: "连网直通",
      type: "FREE",
      no: "03/03",
      tier: "ultra",
      label: "免费附赠",
      mark: "★",
      caption: "连网直通 — 额外免费附赠，软件装好直接连上",
    },
  ];

  // 原版 3D 立体角色五官坐标与素材路径（绝对保留原版黄金比例）
  const ART = {
    blip: {
      body: `${ASSET_BASE}/characters/blip/body.webp`,
      eyes: [
        [31.04, 45.33, 14.69, `${ASSET_BASE}/characters/blip/eye-left.webp`],
        [54.51, 45.37, 14.53, `${ASSET_BASE}/characters/blip/eye-right.webp`],
      ],
      mouth: [44.09, 59.84, 11.88, `${ASSET_BASE}/characters/blip/mouth.webp`],
      joy: [30.3, 47.79, 39.69, `${ASSET_BASE}/characters/blip/joy.webp`],
    },
    facet: {
      body: `${ASSET_BASE}/characters/facet/body.webp`,
      eyes: [
        [33.46, 43.58, 12.5, `${ASSET_BASE}/characters/facet/eye-left.webp`],
        [53.42, 43.68, 12.66, `${ASSET_BASE}/characters/facet/eye-right.webp`],
      ],
      mouth: [44.49, 55.4, 10.31, `${ASSET_BASE}/characters/facet/mouth.webp`],
      joy: [30.89, 41.76, 37.81, `${ASSET_BASE}/characters/facet/joy.webp`],
    },
    nova: {
      body: `${ASSET_BASE}/characters/nova/body.webp`,
      eyes: [
        [34.22, 42.47, 12.66, `${ASSET_BASE}/characters/nova/eye-left.webp`],
        [53.3, 44.49, 12.66, `${ASSET_BASE}/characters/nova/eye-right.webp`],
      ],
      mouth: [44.06, 55.48, 10.31, `${ASSET_BASE}/characters/nova/mouth.webp`],
      joy: [32.89, 41.43, 34.69, `${ASSET_BASE}/characters/nova/joy.webp`],
    },
    sparkle: {
      body: `${ASSET_BASE}/characters/sparkle/body.webp`,
      eyes: [
        [33.05, 45.52, 13.91, `${ASSET_BASE}/characters/sparkle/eye-left.webp`],
        [52.94, 42.95, 14.37, `${ASSET_BASE}/characters/sparkle/eye-right.webp`],
      ],
      mouth: [45.79, 55.74, 10, `${ASSET_BASE}/characters/sparkle/mouth.webp`],
      ouch: [34.01, 44.62, 32.03, `${ASSET_BASE}/characters/sparkle/ouch.webp`],
      sweat: [60.12, 29.9, 14.84, `${ASSET_BASE}/characters/sparkle/sweat.webp`],
    },
  };

  const TEAR_CONSTANTS = {
    TEAR: 10.5,
    N: 90,
    Y_MIN: 8,
    Y_MAX: 19.5,
    ORBIT: 0.88,
  };

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function smoothstep(a, b, x) {
    const k = clamp((x - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  }

  // 240Hz 子步进阻尼弹簧
  class Spring {
    constructor(x, response = 0.5, bounce = 0) {
      this.x = this.to = x;
      this.v = 0;
      this.set(response, bounce);
    }

    set(response, bounce = 0) {
      this.k = (2 * Math.PI / response) ** 2;
      this.c = 4 * Math.PI * (1 - bounce) / response;
      return this;
    }

    step(h) {
      this.v += (this.k * (this.to - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
  }

  function createPose(initialValues, response, bounce) {
    const pose = {};
    for (const k in initialValues) {
      pose[k] = new Spring(initialValues[k], response, bounce);
    }
    return pose;
  }

  function stepSprings(springs, dt) {
    const n = Math.ceil(dt * 240);
    if (n <= 0) return;
    const h = dt / n;
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < springs.length; j += 1) {
        springs[j].step(h);
      }
    }
  }

  function isSoundAllowed() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return false;
    if (window.RelaySound && typeof window.RelaySound.isEnabled === "function") {
      return Boolean(window.RelaySound.isEnabled());
    }
    return true;
  }

  function vibrateLight(ms) {
    try {
      if (typeof navigator.vibrate === "function" && isSoundAllowed()) {
        navigator.vibrate(ms);
      }
    } catch (_) {
      // 忽略不支持震动接口的环境
    }
  }

  // ---------- 1:1 复刻 WebAudio 物理拟音（严格联动 RelaySound 静音） ----------
  function createSoundEngine(handheld) {
    const VOLUME = 0.78;
    let sfx = null;

    function pentatonicNote(i) {
      return 440 * 2 ** ((72 + 12 * ((i / 5) | 0) + [0, 2, 4, 7, 9][i % 5] - 69) / 12);
    }

    function buildVoices(ctx) {
      const sr = ctx.sampleRate;
      const now = () => ctx.currentTime;

      const master = ctx.createGain();
      const limit = ctx.createDynamicsCompressor();
      const room = ctx.createConvolver();
      const wet = ctx.createGain();

      limit.threshold.value = -9;
      limit.knee.value = 6;
      limit.ratio.value = 8;
      limit.attack.value = 0.002;
      limit.release.value = 0.1;

      master.gain.value = isSoundAllowed() ? VOLUME : 0;
      wet.gain.value = 0.3;
      master.connect(limit).connect(ctx.destination);
      room.connect(wet).connect(master);

      const sheet = (channels, seconds, fill) => {
        const b = ctx.createBuffer(channels, (seconds * sr) | 0, sr);
        for (let c = 0; c < channels; c += 1) fill(b.getChannelData(c));
        return b;
      };

      const hiss = sheet(1, 2, (d) => {
        for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
      });

      const foil = sheet(1, 2, (d) => {
        for (let n = 0; n < 900; n += 1) {
          const start = (Math.random() * (d.length - 400)) | 0;
          const amp = Math.random() ** 3 * (Math.random() < 0.5 ? -1 : 1);
          const len = (30 + Math.random() * 260) | 0;
          for (let i = 0; i < len; i += 1) {
            d[start + i] += amp * (Math.random() * 2 - 1) * Math.exp((-i / len) * 5);
          }
        }
      });

      room.buffer = sheet(2, handheld ? 0.5 : 0.9, (d) => {
        let soft = 0;
        for (let i = 0; i < d.length; i += 1) {
          const k = i / d.length;
          soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.42 * k);
          d[i] = soft * (1 - k) ** 3;
        }
      });

      const env = (param, at, peak, attack, dur) => {
        param.setValueAtTime(0.0001, at);
        param.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
        param.exponentialRampToValueAtTime(0.0001, at + dur);
      };

      const out = (node, send) => {
        node.connect(master);
        if (send) {
          const s = ctx.createGain();
          s.gain.value = send;
          node.connect(s).connect(room);
        }
      };

      function air({
        at = now(),
        buffer = hiss,
        type = "bandpass",
        from,
        to,
        Q = 1,
        gain,
        attack = 0.004,
        dur,
        send = 0,
        pan = [0, 0],
        bell = false,
      }) {
        const s = ctx.createBufferSource();
        const f = ctx.createBiquadFilter();
        const g = ctx.createGain();
        const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        s.buffer = buffer;
        s.loop = true;
        f.type = type;
        f.Q.value = Q;
        f.frequency.setValueAtTime(from, at);
        f.frequency.exponentialRampToValueAtTime(to, at + dur);
        if (bell) {
          g.gain.setValueCurveAtTime(
            Float32Array.from({ length: 48 }, (_, i) => gain * Math.sin((Math.PI * i) / 47) ** 2),
            at,
            dur
          );
        } else {
          env(g.gain, at, gain, attack, dur);
        }
        if (p) {
          if (pan.length > 2) p.pan.setValueCurveAtTime(pan, at, dur);
          else {
            p.pan.setValueAtTime(pan[0], at);
            p.pan.linearRampToValueAtTime(pan[1], at + dur);
          }
          s.connect(f).connect(g).connect(p);
          out(p, send);
        } else {
          s.connect(f).connect(g);
          out(g, send);
        }
        s.start(at, Math.random() * 1.8);
        s.stop(at + dur + 0.02);
      }

      function chime(freq, { at = now(), gain = 0.1, dur = 0.5, send = 0.5, pan = 0 } = {}) {
        const g = ctx.createGain();
        const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        g.gain.value = gain;
        if (p) {
          p.pan.value = pan;
          g.connect(p);
          out(p, send);
        } else {
          out(g, send);
        }
        for (const [ratio, level, life] of [[1, 1, 1], [3.9, 0.18, 0.22], [9.2, 0.05, 0.08]]) {
          const o = ctx.createOscillator();
          const a = ctx.createGain();
          const d = Math.max(0.03, dur * life);
          o.frequency.value = freq * ratio;
          env(a.gain, at, level, 0.002, d);
          o.connect(a).connect(g);
          o.start(at);
          o.stop(at + d + 0.02);
        }
      }

      function coo(
        freq,
        shape,
        { at = now(), gain = 0.06, attack = 0.008, wobble = 0, send = 0.25, pan = 0, wave = "triangle" } = {}
      ) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const dur = shape[shape.length - 1][0] + 0.05;
        o.type = wave;
        for (const [s, m] of shape) {
          if (s) o.frequency.exponentialRampToValueAtTime(freq * m, at + s);
          else o.frequency.setValueAtTime(freq * m, at);
        }
        env(g.gain, at, gain, attack, dur);
        if (wobble) {
          const l = ctx.createOscillator();
          const d = ctx.createGain();
          l.frequency.value = 24;
          d.gain.value = freq * wobble;
          l.connect(d).connect(o.frequency);
          l.start(at);
          l.stop(at + dur + 0.02);
        }
        if (p) {
          p.pan.value = pan;
          o.connect(g).connect(p);
          out(p, send);
        } else {
          o.connect(g);
          out(g, send);
        }
        o.start(at);
        o.stop(at + dur + 0.02);
      }

      const sparkle = (n, at, spread, level) => {
        for (let i = 0; i < n; i += 1) {
          chime(pentatonicNote(8 + ((Math.random() * 5) | 0)), {
            at: at + Math.random() ** 1.4 * spread,
            gain: level * (0.6 + Math.random() * 0.8),
            dur: 0.35,
            send: 0.9,
            pan: Math.random() * 1.4 - 0.7,
          });
        }
      };

      const ripBody = ctx.createBufferSource();
      const ripShape = ctx.createBiquadFilter();
      const ripTop = ctx.createBiquadFilter();
      const ripGain = ctx.createGain();
      ripBody.buffer = foil;
      ripBody.loop = true;
      ripShape.type = "bandpass";
      ripShape.Q.value = 0.6;
      ripTop.type = "lowpass";
      ripTop.frequency.value = 6000;
      ripGain.gain.value = 0;
      ripBody.connect(ripShape).connect(ripTop).connect(ripGain);
      out(ripGain, 0.12);
      ripBody.start();

      let level = 0;

      return {
        ctx,
        syncMute() {
          const allow = isSoundAllowed();
          master.gain.setTargetAtTime(allow ? VOLUME : 0, now(), 0.015);
          if (!allow) {
            level = 0;
            ripGain.gain.setTargetAtTime(0, now(), 0.01);
          }
        },
        rip(v, at = now()) {
          if (!isSoundAllowed()) v = 0;
          v = clamp(v, 0, 1);
          if (Math.abs(v - level) < 0.01 && (v || !level)) return;
          const rising = v > level;
          level = v;
          ripGain.gain.setTargetAtTime(v ** 0.8 * 0.15, at, rising ? 0.008 : 0.05);
          ripShape.frequency.setTargetAtTime(1800 + 2000 * v, at, 0.02);
          ripBody.playbackRate.setTargetAtTime(0.7 + 0.8 * v, at, 0.02);
        },
        grab(at = now()) {
          if (!isSoundAllowed()) return;
          air({ at, buffer: foil, from: 3000, to: 2200, Q: 0.7, gain: 0.3, attack: 0.003, dur: 0.09 });
        },
        eep(at = now()) {
          if (!isSoundAllowed()) return;
          coo(1250, [[0, 0.82], [0.05, 1.25], [0.13, 1.02]], { at, gain: 0.05, wobble: 0.04 });
        },
        phew(at = now()) {
          if (!isSoundAllowed()) return;
          coo(900, [[0, 1.1], [0.24, 0.6]], { at, gain: 0.05, send: 0.45 });
          air({ at, from: 1500, to: 700, Q: 0.6, gain: 0.03, attack: 0.02, dur: 0.26 });
        },
        boing(at = now()) {
          if (!isSoundAllowed()) return;
          coo(340, [[0, 0.8], [0.05, 1.6], [0.12, 0.85], [0.2, 1.25], [0.3, 1]], { at, gain: 0.12, send: 0.2 });
        },
        pop(flies, at = now()) {
          if (!isSoundAllowed()) return;
          air({ at, from: 5000, to: 1800, Q: 0.9, gain: 0.14, attack: 0.002, dur: 0.1 });
          coo(300, [[0, 0.8], [0.05, 3.4]], { at, gain: 0.3, send: 0.15 });
          if (!flies) return;
          air({ at: at + 0.01, from: 500, to: 3200, Q: 0.8, gain: 0.09, attack: 0.2, dur: 0.7, send: 0.6 });
          coo(540, [[0, 1], [0.6, 3]], { at: at + 0.02, gain: 0.03, attack: 0.22, wobble: 0.012, send: 0.6 });
          sparkle(3, at + 0.12, 0.5, 0.018);
        },
        swirl(len, at = now()) {
          if (!isSoundAllowed()) return;
          air({
            at,
            from: 700,
            to: 1800,
            Q: 0.9,
            gain: 0.12,
            attack: len * 0.4,
            dur: len,
            send: 0.4,
            pan: Float32Array.from({ length: 64 }, (_, i) => {
              const u = i / 63;
              return Math.cos((1 - (1 - u) ** 2) * Math.PI * 2.5) * (1 - u) * 0.8;
            }),
          });
        },
        land(name, slot, at = now()) {
          if (!isSoundAllowed()) return;
          air({ at, from: 2600, to: 1300, Q: 0.6, gain: 0.07, attack: 0.002, dur: 0.05 });
          if (name === "nova") {
            coo(659, [[0, 0.94], [0.035, 1]], {
              at: at + 0.06,
              gain: 0.04,
              attack: 0.006,
              send: 0.06,
              pan: (slot - 1) * 0.2,
              wave: "sine",
            });
          }
        },
        lift(slot, at = now()) {
          if (!isSoundAllowed()) return;
          const side = (slot - 1) * 0.2;
          air({ at, type: "lowpass", from: 760, to: 480, Q: 0.3, gain: 0.0449, bell: true, dur: 0.22, pan: [side, side] });
        },
        tick(at = now()) {
          if (!isSoundAllowed()) return;
          coo(880, [[0, 0.9], [0.05, 1.12]], { at, gain: 0.04, send: 0 });
        },
        arrive(at = now()) {
          if (!isSoundAllowed()) return;
          air({ at, from: 900, to: 2600, gain: 0.06, attack: 0.3, dur: 0.75, send: 0.4, pan: [0.7, 0] });
          air({ at: at + 0.72, buffer: foil, from: 3000, to: 2200, Q: 0.7, gain: 0.16, attack: 0.003, dur: 0.09 });
          coo(pentatonicNote(3), [[0, 0.9], [0.05, 1.03]], { at: at + 0.78, gain: 0.05 });
          coo(pentatonicNote(5), [[0, 0.9], [0.06, 1.03]], { at: at + 0.87, gain: 0.05 });
        },
      };
    }

    function wake() {
      if (!isSoundAllowed()) return;
      if (sfx) {
        sfx.syncMute();
        if (sfx.ctx.state === "suspended") sfx.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        sfx = buildVoices(new AC({ latencyHint: "interactive" }));
        sfx.ctx.resume().catch(() => {});
      } catch (_) {
        sfx = null;
      }
    }

    function callSafe(name, ...args) {
      try {
        if (!sfx) return;
        sfx.syncMute();
        if (typeof sfx[name] === "function") sfx[name](...args);
      } catch (_) {
        // 音频错误绝不阻塞主流程
      }
    }

    return {
      wake,
      syncMute() {
        sfx?.syncMute();
      },
      silenceRip() {
        sfx?.rip(0);
      },
      rip(v) {
        callSafe("rip", v);
      },
      grab() {
        callSafe("grab");
      },
      eep() {
        callSafe("eep");
      },
      phew() {
        callSafe("phew");
      },
      boing() {
        callSafe("boing");
      },
      pop(flies) {
        callSafe("pop", flies);
      },
      swirl(len) {
        callSafe("swirl", len);
      },
      land(name, slot) {
        callSafe("land", name, slot);
      },
      lift(slot) {
        callSafe("lift", slot);
      },
      tick() {
        callSafe("tick");
      },
      arrive() {
        callSafe("arrive");
      },
    };
  }

  // ---------- 单 Canvas 透视彩带 ----------
  class ConfettiSystem {
    constructor(canvasEl, { handheld = false, colors = [...BANDS, "#fff"] } = {}) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext("2d");
      this.handheld = handheld;
      this.colors = colors;
      this.bits = [];
      this.used = false;

      this.shapes = [
        new Path2D(),
        new Path2D(),
        new Path2D("M0-6 1.3-1.3 6 0 1.3 1.3 0 6-1.3 1.3-6 0-1.3-1.3Z"),
      ];
      this.shapes[0].arc(0, 0, 4.5, 0, 7);
      if (typeof this.shapes[1].roundRect === "function") {
        this.shapes[1].roundRect(-3.5, -6, 7, 12, 2);
      } else {
        this.shapes[1].rect(-3.5, -6, 7, 12);
      }
    }

    resize(vw, vh, dpr = window.devicePixelRatio || 1) {
      if (!vw || !vh) return;
      const d = Math.min(this.handheld ? 1.5 : 2, dpr);
      this.canvas.width = Math.round(vw * d);
      this.canvas.height = Math.round(vh * d);
    }

    load() {
      this.bits = [];
      const count = this.handheld ? 120 : 220;
      for (let i = 0; i < count; i += 1) {
        this.bits.push({
          kind: i % 3,
          fill: this.colors[i % this.colors.length],
        });
      }
    }

    burst({ jag, vw, yAtFn }) {
      const yAt = yAtFn || (() => 12);
      this.bits.forEach((b, i) => {
        if (b.age !== undefined) return;
        const lx = rand(6, 94);
        const vt = 260 + 400 * Math.random() ** 1.5;
        Object.assign(b, {
          inside: true,
          lx,
          ly: yAt(lx) + rand(1, 16),
          lz: rand(4.6, 7),
          up: rand(900, 2600),
          a: ((lx - 50) / 50 + rand(-0.5, 0.5)) * clamp(vw / 1000, 0.5, 1),
          sp: rand(500, 2700),
          r: rand(0, 360),
          spin: rand(-700, 700),
          c: 2600 / vt / vt,
          slip: rand(900, 2600),
          glide: Math.sign(lx - 50) * rand(-200, 900),
          sc: rand(0.9, 1.9),
          ph: rand(0, 6.28),
          age: i < 50 ? 0 : -rand(0, 0.22),
        });
        b.x = b.y = b.z = 0;
      });
    }

    step({ dt, vw, vh, ph, yAtFn, onStageFn }) {
      const fxc = this.ctx;
      const fx = this.canvas;
      if (!fxc) return;
      if (this.used) {
        fxc.setTransform(1, 0, 0, 1, 0, 0);
        fxc.clearRect(0, 0, fx.width, fx.height);
        this.used = false;
      }
      if (!this.bits.length || !vw || !vh) return;

      const D = fx.width / vw;
      const ox = vw / 2;
      const oy = vh * 0.42;
      const R = Math.PI / 180;

      this.bits = this.bits.filter((b) => {
        if (b.age === undefined || (b.age += dt) < 0) return true;
        if (b.inside) {
          b.ly -= (b.up * dt) / Math.max(ph, 120) * 100;
          b.r += b.spin * dt;
          if (b.ly > yAtFn(b.lx)) return true;
          [b.x, b.y, b.z] = onStageFn(b.lx, b.ly, b.lz);
          b.inside = false;
          b.age = 0;
          b.r0 = b.r;
          b.vx = Math.sin(b.a) * b.sp;
          b.vy = -Math.cos(b.a) * b.sp;
          b.vz = rand(0, 160);
        }
        b.z += b.vz * dt;
        b.vy += 2600 * dt;
        b.vx += (Math.sin(b.ph) * b.slip + b.glide) * dt;
        const v = Math.hypot(b.vx, b.vy);
        const f = 1 / (1 + b.c * Math.min(1, 0.06 + b.age / 0.45) * v * dt);
        const turn = 0.35 + v / 800;
        b.vx *= f;
        b.vy *= f;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += b.spin * turn * dt;
        b.ph += 7 * turn * dt;
        if (b.y >= vh / 2 + 50) return false;

        const p = 1400 / (1400 - b.z);
        const k = D * p * b.sc;
        const cr = Math.cos(b.r * R);
        const sr = Math.sin(b.r * R);
        const cq = Math.cos((b.r - b.r0) * 0.7 * R);
        fxc.setTransform(
          k * cr,
          k * sr,
          -k * sr * cq,
          k * cr * cq,
          (ox + b.x * p) * D,
          (oy + b.y * p) * D
        );
        fxc.fillStyle = b.fill;
        fxc.fill(this.shapes[b.kind]);
        this.used = true;
        return true;
      });
    }

    hasActiveBits() {
      return this.bits.length > 0;
    }

    clear() {
      this.bits = [];
      if (this.used && this.ctx) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.used = false;
      }
    }
  }

  // ---------- 原版程序化 3D 角色与卡片 DOM 构建器（100% 零 HTML 字符串拼装） ----------
  function preloadArt() {
    const imgs = [];
    Object.values(ART).forEach((a) => {
      [
        a.body,
        ...a.eyes.map((e) => e[3]),
        a.mouth[3],
        ...(a.joy ? [a.joy[3]] : []),
        ...(a.ouch ? [a.ouch[3]] : []),
        ...(a.sweat ? [a.sweat[3]] : []),
      ].forEach((src) => {
        const img = new Image();
        img.src = src;
        img.decode?.().catch(() => {});
        imgs.push(img);
      });
    });
    return imgs;
  }

  function applyBoxPercent(el, [l, t, w]) {
    el.style.left = `${l}%`;
    el.style.top = `${t}%`;
    el.style.width = `${w}%`;
  }

  function appendRigNodes(parent, entry) {
    const body = document.createElement("img");
    body.className = "holo-rig-body";
    body.src = entry.body;
    body.alt = "";
    parent.append(body);

    entry.eyes.forEach((e) => {
      const eyeWrap = document.createElement("i");
      eyeWrap.className = "holo-rig-eye";
      applyBoxPercent(eyeWrap, e);
      const pupil = document.createElement("img");
      pupil.className = "holo-rig-pupil";
      pupil.src = e[3];
      pupil.alt = "";
      eyeWrap.append(pupil);
      parent.append(eyeWrap);
    });

    const smile = document.createElement("img");
    smile.className = "holo-rig-smile";
    applyBoxPercent(smile, entry.mouth);
    smile.src = entry.mouth[3];
    smile.alt = "";
    parent.append(smile);

    if (entry.joy) {
      const joy = document.createElement("img");
      joy.className = "holo-rig-joy";
      applyBoxPercent(joy, entry.joy);
      joy.src = entry.joy[3];
      joy.alt = "";
      parent.append(joy);
    }
  }

  function mountMascotNodes(orbEl, sparkleEntry) {
    const shade = document.createElement("img");
    shade.className = "holo-rig-shade";
    shade.src = sparkleEntry.body;
    shade.alt = "";
    orbEl.append(shade);

    appendRigNodes(orbEl, sparkleEntry);

    ["ouch", "drip"].forEach((cls) => {
      const coords = sparkleEntry[cls === "drip" ? "sweat" : cls];
      const img = document.createElement("img");
      img.className = `holo-rig-${cls}`;
      applyBoxPercent(img, coords);
      img.src = coords[3];
      img.alt = "";
      orbEl.append(img);
    });
  }

  function blinkEyes(eyeEls, times = 1) {
    for (const e of eyeEls) {
      e.animate?.(
        [{ scale: "1 1" }, { scale: "1 .08" }, { scale: "1 1" }],
        { duration: 170, iterations: times, easing: "cubic-bezier(.77,0,.175,1)" }
      );
    }
  }

  function buildCardElement(cardData) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `holo-card ${cardData.tier} ${cardData.id}`;
    el.setAttribute("aria-label", `${cardData.name}，${cardData.caption}`);
    el.setAttribute("aria-pressed", "false");

    for (let s = 0; s < 3; s += 1) {
      const slab = document.createElement("i");
      slab.className = "holo-slab";
      el.append(slab);
    }

    const face = document.createElement("div");
    face.className = "holo-card-face";

    const win = document.createElement("div");
    win.className = "holo-card-win";
    const drop = document.createElement("i");
    drop.className = "holo-card-drop";
    win.append(drop);

    const nameEl = document.createElement("b");
    nameEl.className = "holo-card-name";
    nameEl.textContent = cardData.name;

    const typeEl = document.createElement("span");
    typeEl.className = "holo-card-type";
    typeEl.textContent = cardData.type;

    const ruleEl = document.createElement("i");
    ruleEl.className = "holo-card-rule";

    const noEl = document.createElement("span");
    noEl.className = "holo-card-no";
    noEl.textContent = `No. ${cardData.no}`;

    const rarEl = document.createElement("span");
    rarEl.className = "holo-card-rar";
    rarEl.textContent = `${cardData.mark} ${cardData.label}`;

    const holo = document.createElement("i");
    holo.className = "holo-foil-layer";
    const glare = document.createElement("i");
    glare.className = "holo-glare-layer";
    const glaze = document.createElement("i");
    glaze.className = "holo-glaze-layer";

    face.append(win, nameEl, typeEl, ruleEl, noEl, rarEl, holo, glare, glaze);

    const pop = document.createElement("div");
    pop.className = "holo-card-pop";
    appendRigNodes(pop, ART[cardData.id]);

    el.append(face, pop);
    return el;
  }

  // ---------- 程序化铝箔褶皱光影与撕口几何 ----------
  function inlineSvgUrl(inner) {
    return `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'>${inner}</svg>")`;
  }

  function applyPackLighting(packStyle) {
    const f = (n) => n.toFixed(2);
    let lit = "";
    let dark = "M0 93.2V91.6";

    for (let x = 0; x < 100;) {
      const w = rand(0.5, 2.6);
      lit += `<rect x='${f(x)}' y='6.8' width='${f(w)}' height='${f(rand(3.2, 8.5))}' fill='url(%23g)' fill-opacity='${f(rand(0.08, 0.42))}'/>`;
      x += w + rand(0, 1.4);
    }

    for (let x = 0; x < 100;) {
      const w = rand(2.5, 7);
      const peak = x + w * rand(0.35, 0.65);
      x = Math.min(100, x + w);
      dark += `Q${f(peak)} ${f(rand(86.6, 90))} ${f(x)} ${f(rand(91.1, 91.7))}`;
    }

    packStyle.setProperty(
      "--shine",
      inlineSvgUrl(
        "<linearGradient id='g' x2='0' y2='1'><stop stop-color='%23fff' stop-opacity='.7'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></linearGradient>" +
          "<filter id='b'><feGaussianBlur stdDeviation='.28 .5'/></filter>" +
          `<g filter='url(%23b)'>${lit}</g>`
      )
    );
    packStyle.setProperty(
      "--shade",
      inlineSvgUrl(
        "<filter id='b'><feGaussianBlur stdDeviation='.35 .24'/></filter>" +
          `<path d='${dark}V93.2Z' fill-opacity='.1' filter='url(%23b)'/>`
      )
    );
  }

  function placePoint(q, bend) {
    q[5] = bend;
    q[1] = clamp(q[2] + bend, TEAR_CONSTANTS.Y_MIN, TEAR_CONSTANTS.Y_MAX) + q[3];
  }

  function generateTearPath() {
    const { N } = TEAR_CONSTANTS;
    const roll = rand(0.65, 1.4);
    const slope = rand(-7.5, 7.5);
    const bow = rand(-3, 3);
    const freq = rand(1.5, 3.5);
    const ph = rand(0, 6.28);
    const wob = rand(0.3, 1.1);
    const y0 = rand(10.5, 14);

    let walk = 0;
    const jag = Array.from({ length: N + 1 }, (_, i) => {
      const x = (i / N) * 100;
      const s = x / 50 - 1;
      walk = clamp(
        walk + rand(-0.25, 0.25) + (Math.random() < 0.05 ? rand(-1.5, 1.5) : 0),
        -2.2,
        2.2
      );
      const q = [
        i && i < N ? x + rand(-0.3, 0.3) : x,
        0,
        y0 + slope * s + bow * (1 - s * s) + wob * Math.sin(s * freq * Math.PI + ph) + walk,
        rand(-0.42, 0.42) + (Math.random() < 0.14 ? rand(-1.2, 1.2) : 0),
        Math.random() < 0.12 ? rand(1.2, 2.1) : rand(0.35, 1.1),
        0,
      ];
      placePoint(q, 0);
      return q;
    });

    return { jag, roll };
  }

  function steerTearPath(jag, dir, p, k) {
    const { N } = TEAR_CONSTANTS;
    const i0 = clamp(Math.round((dir > 0 ? p : 1 - p) * N), 0, N);
    for (let i = i0 + dir; i >= 0 && i <= N; i += dir) {
      placePoint(jag[i], jag[i0][5] + (k * Math.abs(i - i0) * 100) / N);
    }
  }

  function yAtTear(jag, x) {
    const { N } = TEAR_CONSTANTS;
    const f = (clamp(x, 0, 100) / 100) * N;
    const i = Math.min(N - 1, f | 0);
    return jag[i][1] + (jag[i + 1][1] - jag[i][1]) * (f - i);
  }

  function toClipPoly(points) {
    return `polygon(${points.map(([x, y]) => `${(+x).toFixed(2)}% ${(+y).toFixed(2)}%`).join(",")})`;
  }

  function mirrorPoints(points) {
    return points.map(([x, y]) => [100 - x, y]);
  }

  function edgeBand(points, sign) {
    return [...points, ...points.slice().reverse().map((q) => [q[0], q[1] + sign * q[4]])];
  }

  function createRims(packEl, beforeEl) {
    const rims = [];
    for (const s of [-1, 1]) {
      for (const deg of [80, 60, 40, 20, 0, -20, -40, -60, -80]) {
        const a = (deg * Math.PI) / 180;
        const back = (1 - Math.sin(a)) / 2;
        const o = 4;
        const b = 5 * Math.cos(a);
        const el = document.createElement("i");
        const edge = Array.from({ length: 13 }, (_, i) => [
          ((o + b * Math.sin((Math.PI * i) / 12) ** 0.8) / (o + b)) * 100,
          (i / 12) * 100,
        ]);
        const shape = [[0, 0], ...edge, [0, 100]];
        const tone = s > 0 ? `#000 ${(10 + back * 40).toFixed(0)}%` : `#fff ${(45 * (1 - back)).toFixed(0)}%`;
        el.className = "holo-rim";
        el.style.cssText =
          `${s > 0 ? "left" : "right"}:calc(50% + var(--holo-pw)*.476 - ${o}px);` +
          `width:${(o + b).toFixed(2)}px;` +
          `top:${(11.5 + back * 13).toFixed(2)}%;` +
          `bottom:${(11.5 + back * 13).toFixed(2)}%;` +
          `transform:translateZ(calc(var(--holo-d)*${(Math.sin(a) / 2).toFixed(3)}));` +
          `clip-path:${toClipPoly(s > 0 ? shape : mirrorPoints(shape))};` +
          `background:color-mix(in srgb,var(--holo-pack),${tone})`;
        packEl.insertBefore(el, beforeEl);
        rims.push({ el, s, top: 11.5 + back * 13 });
      }
    }
    return rims;
  }

  // 纯 DOM 构建双面铝箔卷曲撕条（零 HTML 字符串拼装）
  function createPlies(flapEl, count) {
    return Array.from({ length: count }, () => {
      const el = document.createElement("div");
      el.className = "holo-ply";
      el.hidden = true;

      const front = document.createElement("div");
      front.className = "holo-skin holo-ply-front";
      const tag = document.createElement("span");
      tag.className = "holo-tear-tag";
      tag.setAttribute("aria-hidden", "true");
      tag.textContent = "划开封条 ⟶";
      const lip = document.createElement("i");
      lip.className = "holo-lip";
      const shade = document.createElement("i");
      shade.className = "holo-tone";
      front.append(tag, lip, shade);

      const foil = document.createElement("div");
      foil.className = "holo-skin holo-foil";
      const under = document.createElement("i");
      under.className = "holo-tone";
      foil.append(under);

      el.append(front, foil);
      flapEl.append(el);

      return { el, front, foil, lip, shade, under, done: false };
    });
  }

  function updateTearClips({ p, dir, roll, velocity, t, pw, jag, bodyEls, bodyLipEl, rims, flapEl, plies }) {
    const d = dir;
    const K = plies.length;
    const xt = d > 0 ? p * 100 : 100 - p * 100;
    const yt = yAtTear(jag, xt);
    const tip = [xt, yt, 0, 0, 0];
    const torn = jag.filter(([x]) => (d > 0 ? x < xt : x > xt));
    const rest =
      d > 0
        ? [[xt, 0], [100, 0], [100, 100], [0, 100], ...torn, [xt, yt]]
        : [[0, 0], [xt, 0], [xt, yt], ...torn, [100, 100], [0, 100]];

    bodyEls[0].style.clipPath = toClipPoly(rest);
    if (bodyEls[1]) bodyEls[1].style.clipPath = toClipPoly(mirrorPoints(rest));
    bodyLipEl.style.clipPath = toClipPoly(edgeBand(d > 0 ? [...torn, tip] : [tip, ...torn], 1));

    for (const r of rims) {
      const side = r.s > 0 ? 100 : 0;
      if (d > 0 ? side <= xt : side >= xt) {
        r.el.style.top = `${Math.max(r.top, yAtTear(jag, side) + 1.4).toFixed(2)}%`;
      }
    }

    flapEl.style.transformOrigin = `${xt}% ${yt}%`;

    const w = 100 / K;
    const lap = 0.25;
    plies.forEach((s, k) => {
      const lo = d > 0 ? k * w : Math.max(k * w, xt);
      const hi = d > 0 ? Math.min((k + 1) * w, xt) : (k + 1) * w;
      if (hi <= lo) {
        s.el.hidden = true;
        return;
      }
      s.el.hidden = false;
      if (s.done) return;
      const L = d < 0 && lo === xt ? lo : Math.max(0, lo - lap);
      const R = d > 0 && hi === xt ? hi : Math.min(100, hi + lap);
      const span = [
        [L, yAtTear(jag, L), 0, 0, 0.8],
        ...jag.filter((q) => q[0] > L && q[0] < R),
        [R, yAtTear(jag, R), 0, 0, 0.8],
      ];
      const piece = [[L, 0], [R, 0], ...span.slice().reverse()];
      s.front.style.clipPath = toClipPoly(piece);
      s.foil.style.clipPath = toClipPoly(mirrorPoints(piece));
      s.lip.style.clipPath = toClipPoly(edgeBand(span, -1));
      s.done = d > 0 ? hi < xt || xt >= 100 : lo > xt || xt <= 0;
    });

    const k0 = clamp(Math.floor((d > 0 ? xt - 1e-6 : xt) / w), 0, K - 1);
    const bend = (2.6 + 2.6 * p) * roll;
    const jit = Math.min(1, Math.abs(velocity) * 0.4) * 1.6;
    let m = "";
    let sum = 0;

    for (let n = 0, k = k0; k >= 0 && k < K; n += 1, k -= d) {
      const x = (((n ? (d > 0 ? k + 1 : k) * w : xt) / 100) * pw).toFixed(2);
      const a = d * (bend * (0.4 + 0.3 * n) + Math.sin(t * 16 + n * 0.9) * jit);
      const s = plies[k];
      sum += a;
      m += `translateX(${x}px) rotateY(${a.toFixed(2)}deg) rotateZ(${((d * 0.9 * n) / 4).toFixed(2)}deg) translateX(-${x}px) `;
      s.el.style.transform = m;
      s.shade.style.opacity = Math.min(0.5, Math.abs(sum) / 200).toFixed(2);
      s.under.style.opacity = Math.max(0, 0.34 - Math.abs(sum) / 420).toFixed(2);
    }
  }

  function applyPackShaderVars(packStyle, rx, ry) {
    packStyle.setProperty("--gx", clamp(-ry * 0.12, -1.5, 3).toFixed(2));
    packStyle.setProperty("--gl", clamp(0.8 - ry * 0.012, 0.45, 1).toFixed(2));
    packStyle.setProperty("--gm", clamp(50 + ry * 1.2, 20, 80).toFixed(1));
    packStyle.setProperty("--gt", clamp(0.85 + rx * 0.015, 0.5, 1).toFixed(2));
    packStyle.setProperty("--sh", clamp(ry * 1.2 + rx * 0.8, -22, 22).toFixed(1));
  }

  function applyCardFoilVars(faceStyle, rx, ry, alpha) {
    const nx = clamp(ry / 24, -1, 1) * alpha;
    const ny = clamp(rx / 24, -1, 1) * alpha;
    faceStyle.setProperty("--px", (50 + nx * 50).toFixed(1));
    faceStyle.setProperty("--py", (50 - ny * 50).toFixed(1));
    faceStyle.setProperty("--hyp", Math.min(1, Math.hypot(nx, ny)).toFixed(3));
  }

  // ---------- 彩虹波动光流（35 带，全 createElementNS） ----------
  const NR = 35;
  const CY = 107.5;
  const SPAN = 1500;
  const TIP = 36;

  function tintHex(hex, k) {
    return (
      "#" +
      [1, 3, 5]
        .map((i) =>
          Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k)
            .toString(16)
            .padStart(2, "0")
        )
        .join("")
    );
  }

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const key in attrs) {
      node.setAttribute(key, String(attrs[key]));
    }
    return node;
  }

  class RainbowFlow {
    constructor(raysSvgEl, { handheld = false, reduce = false } = {}) {
      this.rays = raysSvgEl;
      this.handheld = handheld;
      this.reduce = reduce;
      this.step = handheld ? 3.5 : 2.5;
      this.lines = [];
      this.ribbons = [];
      this.motes = [];
      this.bandEls = [];
      this.edgeEls = [];
      this.stops = [];
      this.fadeTargets = [];
      this.reach = 0;
      this.drained = false;
      this.Y0 = 62.5;
      this.R0 = 45;
    }

    sprout(pw, ph, vw, vh) {
      const k0 = rand(0, 7) | 0;
      const u = Math.max(pw, 120) / 100;
      this.drained = false;
      this.Y0 = 62.5 + ((TEAR_CONSTANTS.Y_MAX - TEAR_CONSTANTS.TEAR) / 100) * (ph / u);
      this.R0 = CY - this.Y0;

      this.lines = Array.from({ length: NR + 1 }, (_, j) => {
        const ox = 3 + (94 * j) / NR;
        const x = 50 + ((ox - 50) * this.R0) / 45;
        const a = Math.atan2(x - 50, this.R0) + rand(-0.012, 0.012);
        return {
          ox,
          x,
          ux: Math.sin(a),
          uy: -Math.cos(a),
          ph: j * 0.35 + rand(-0.1, 0.1),
          r: Math.hypot(x - 50, this.R0),
        };
      });

      this.ribbons = Array.from({ length: NR }, (_, j) => {
        const r = (this.lines[j].r + this.lines[j + 1].r) / 2;
        return {
          mx: (this.lines[j].ox + this.lines[j + 1].ox) / 2,
          gx: (this.lines[j].x + this.lines[j + 1].x) / 2,
          r,
          L: 0,
          c: BANDS[(j + k0) % 7],
          on: false,
          len: 0,
          g: new Spring(0, 0.4, this.reduce ? 0 : 0.3),
        };
      });

      const { Y0, R0, handheld } = this;
      const defs = svgEl("defs");

      const moteGrad = svgEl("radialGradient", { id: "holoStudioMote" });
      moteGrad.append(
        svgEl("stop", { offset: ".2", "stop-color": "#fff" }),
        svgEl("stop", { offset: ".45", "stop-color": "#fff", "stop-opacity": ".55" }),
        svgEl("stop", { offset: "1", "stop-color": "#fff", "stop-opacity": "0" })
      );
      defs.append(moteGrad);

      this.ribbons.forEach((b, j) => {
        const ux = (this.lines[j].ux + this.lines[j + 1].ux) / 2;
        const uy = (this.lines[j].uy + this.lines[j + 1].uy) / 2;
        const hot = 26 + Y0 - 62.5;
        const grad = svgEl("linearGradient", {
          id: `holoStudioBand${j}`,
          gradientUnits: "userSpaceOnUse",
          x1: b.gx.toFixed(2),
          y1: Y0.toFixed(2),
          x2: (b.gx + ux * hot).toFixed(2),
          y2: (Y0 + uy * hot).toFixed(2),
        });
        grad.append(
          svgEl("stop", { "stop-color": tintHex(b.c, 0.7) }),
          svgEl("stop", { offset: "1", "stop-color": b.c })
        );
        defs.append(grad);
      });

      const fadeGrad = svgEl("radialGradient", {
        id: "holoStudioFadeG",
        gradientUnits: "userSpaceOnUse",
        cx: "50",
        cy: (Y0 + R0).toFixed(2),
        r: String(SPAN),
      });
      this.stops = [
        svgEl("stop", { "stop-color": "#fff", "stop-opacity": "0" }),
        svgEl("stop", { "stop-color": "#fff" }),
        svgEl("stop", { "stop-color": "#fff" }),
        svgEl("stop", { "stop-color": "#fff", "stop-opacity": "0" }),
      ];
      fadeGrad.append(...this.stops);

      const fadeMask = svgEl("mask", { id: "holoStudioFade", maskUnits: "userSpaceOnUse" });
      const fadeRect = svgEl("rect", { fill: "url(#holoStudioFadeG)" });
      fadeMask.append(fadeRect);

      const bloomFilter = svgEl("filter", { id: "holoStudioBloom", filterUnits: "userSpaceOnUse" });
      bloomFilter.append(svgEl("feGaussianBlur", { stdDeviation: "2.4" }));
      const merge = svgEl("feMerge");
      merge.append(svgEl("feMergeNode"), svgEl("feMergeNode", { in: "SourceGraphic" }));
      bloomFilter.append(merge);

      defs.append(fadeGrad, fadeMask, bloomFilter);

      const outerGroup = svgEl("g", handheld ? {} : { filter: "url(#holoStudioBloom)" });
      const maskGroup = svgEl("g", handheld ? {} : { mask: "url(#holoStudioFade)" });

      this.bandEls = this.ribbons.map((_, j) => {
        const p = svgEl("path", { fill: `url(#holoStudioBand${j})` });
        maskGroup.append(p);
        return p;
      });

      this.edgeEls = [];
      if (!handheld) {
        const edgeWrap = svgEl("g", { fill: "none", stroke: "#fff", "stroke-opacity": ".7", "stroke-width": ".4" });
        for (let j = 0; j < NR + 1; j += 1) {
          const p = svgEl("path");
          edgeWrap.append(p);
          this.edgeEls.push(p);
        }
        maskGroup.append(edgeWrap);
      }

      this.motes = Array.from({ length: 10 }, () => {
        const el = svgEl("circle", { fill: "url(#holoStudioMote)" });
        maskGroup.append(el);
        return { el, j: -1, u: Math.random(), v: rand(0.2, 0.8), sp: rand(0.3, 0.5), r: rand(1.6, 3) };
      });

      outerGroup.append(maskGroup);
      this.rays.replaceChildren(defs, outerGroup);
      this.fadeTargets = [fadeMask, fadeRect, bloomFilter];
      this.fit(pw, ph, vw, vh);
    }

    fit(pw, ph, vw, vh) {
      const u = Math.max(pw, 120) / 100;
      const room = 2.5 + (vh / 2 - ph * (0.5 - TEAR_CONSTANTS.TEAR / 100)) / u;
      const w = Math.min(vw / 2 / u, room * 1.2 + 60) + 20;
      this.reach = this.reduce ? 45 + room * 0.6 : (45 + room) * Math.hypot(47 / 45, 1) + TIP + 20;
      for (const b of this.ribbons) b.L = this.reach - b.r;
      const box = { x: 50 - w, y: 32.5 - room, width: 2 * w, height: room + 60 };
      for (const el of this.fadeTargets) {
        for (const k in box) el.setAttribute(k, box[k].toFixed(1));
      }
    }

    pour({ dt, t, openedAt, state, tear, anchor, pw, ph, vw, vh }) {
      const { reduce, handheld, lines, ribbons, step: STEP, Y0, R0, reach } = this;
      if (!ribbons.length) return;

      const pVal = typeof tear.p === "number" ? tear.p : tear.p.x;
      const ft = reduce ? 0 : t;
      const xt = tear.dir > 0 ? pVal * 100 : 100 - pVal * 100;
      const sway = Math.sin(ft * 0.9) * 1.5;
      const go = !reduce && (state === "open" || state === "spread");
      const s = t - openedAt;
      const u = Math.max(pw, 120) / 100;
      const a = (anchor.rz * Math.PI) / 180;
      const roof = 60 + ((-vh / 2 - anchor.y) / Math.cos(a) + ph * (0.5 - TEAR_CONSTANTS.TEAR / 100)) / u;
      const soft = TIP;

      const full = ((Y0 + R0 - roof) * ribbons[0].r) / R0 + soft + 20;
      const far = go ? reach + (full - reach) * (1 - (1 - Math.min(1, s / 0.5)) ** 2) : reach;
      const tail = R0 - 5 + (go ? (full + 21 - R0) * clamp((s - 0.35) / 0.55, 0, 1) ** 2 : 0);
      const carry = go ? (45 * s * s) / (s + 0.25) : 0;

      for (const b of ribbons) {
        if (state === "idle" && pVal > 0 && (tear.dir > 0 ? b.mx < xt : b.mx > xt)) b.on = true;
        b.g.to = b.on ? 1 : 0;
        b.len = b.L * Math.max(0, b.g.x) + far - reach;
      }

      if (!handheld && this.stops.length === 4) {
        [tail - 16, tail, far - soft, far].forEach((o, i) => {
          this.stops[i].setAttribute("offset", clamp(Math.min(o, far) / SPAN, 0, 1).toFixed(4));
        });
      }

      const at = (j, d) => {
        const e = lines[j];
        const k = Math.min(1, d / 90);
        const w = (0.4 + 2 * k) * Math.sin(((d - carry) / 22 - ft * 1.4) * 2 * Math.PI + e.ph) + sway * k;
        return [e.x + e.ux * d - e.uy * w, Y0 + e.uy * d + e.ux * w];
      };

      const lead = handheld ? 0 : 20;
      const side = vw / 2 / u + 14;
      const fix = (v) => Math.round(v * 20) / 20;

      const edges = lines.map((e, j) => {
        const stop = Math.min((Y0 - roof) / -e.uy, (side - Math.abs(e.x - 50)) / Math.abs(e.ux)) + 24;
        const len = Math.min(Math.max(ribbons[j - 1]?.len || 0, ribbons[j]?.len || 0), stop);
        const i0 = Math.max(0, Math.floor((tail - lead - e.r) / STEP));
        const pts = [];
        if (len > i0 * STEP) {
          for (let i = i0; ; i += 1) {
            const d = Math.min(i * STEP, len);
            const [x, y] = at(j, d);
            pts.push(`${fix(x)} ${fix(y)}`);
            if (d >= len) break;
          }
        }
        return { i0, pts };
      });

      const upto = (e, len) => e.pts.slice(0, Math.max(0, Math.ceil(len / STEP) - e.i0 + 1));
      ribbons.forEach((b, j) => {
        const A = upto(edges[j], b.len);
        const B = upto(edges[j + 1], b.len);
        this.bandEls[j].setAttribute("d", A.length > 1 && B.length > 1 ? `M${A.join("L")}L${B.slice().reverse().join("L")}Z` : "");
      });
      this.edgeEls.forEach((el, j) => {
        el.setAttribute("d", edges[j].pts.length > 1 ? `M${edges[j].pts.join("L")}` : "");
      });

      this.drained = go && s > 0.9;

      const out = ribbons.flatMap((b, j) => (b.on ? [j] : []));
      for (const m of this.motes) {
        if (!reduce) m.u += dt * m.sp;
        if (m.u > 1 || !ribbons[m.j]?.on) {
          if (m.u > 1) m.u -= 1;
          if (!out.length) {
            m.el.setAttribute("opacity", "0");
            continue;
          }
          m.j = out[rand(0, out.length) | 0];
        }
        const len = ribbons[m.j].len;
        const d0 = Math.max(0, tail - lines[m.j].r);
        const d = d0 + m.u * (len - d0);
        const [x1, y1] = at(m.j, d);
        const [x2, y2] = at(m.j + 1, d);
        m.el.setAttribute("cx", (x1 + (x2 - x1) * m.v).toFixed(2));
        m.el.setAttribute("cy", (y1 + (y2 - y1) * m.v).toFixed(2));
        m.el.setAttribute("r", (m.r * (0.6 + m.u * 0.7)).toFixed(2));
        m.el.setAttribute("opacity", (Math.sin(Math.PI * m.u) * Math.min(1, len / 20)).toFixed(2));
      }
    }

    getGrowthSprings() {
      return this.ribbons.map((b) => b.g);
    }

    nudgeActive(dp) {
      for (const b of this.ribbons) {
        if (b.on) b.g.v += dp * 6;
      }
    }

    isDrained() {
      return this.drained;
    }
  }

  // ---------- 3 张 5:7 卡片错落微倾角阵型计算（1:1 复刻右图优雅叠扇 + 不遮字体 + 给足底部留白） ----------
  function computeFanPose({ slot, count, cardWidth, vw, vh }) {
    const cw = Math.max(cardWidth, 120);
    const tall = vh > vw * 1.15 || vw < 560;

    if (tall) {
      // 上 2 并排微倾 + 下 1 压轴微交叠，整体偏上适配 iPhone Safari 矮可视高度并留足底部控件区
      const w = Math.min((vw - 38) / 2, (vh - 185) / 2.25 / 1.4, cw * 0.92);
      const h = w * 1.4;
      const baseS = w / cw;
      const centerOffsetY = -vh * 0.092;

      if (slot === 0) {
        return {
          x: -(w * 0.51 + 4),
          y: centerOffsetY - h * 0.48,
          z: 0,
          rz: -5,
          s: baseS,
        };
      }
      if (slot === 1) {
        return {
          x: w * 0.51 + 4,
          y: centerOffsetY - h * 0.48 + 4,
          z: 10,
          rz: 4.5,
          s: baseS,
        };
      }
      return {
        x: 0,
        y: centerOffsetY + h * 0.42,
        z: 42,
        rz: -1.5,
        s: baseS * 1.03,
      };
    }

    // 桌面横屏：3 张 5:7 大卡温和扇形排开
    const n = count;
    const m = slot - (n - 1) / 2;
    const s = clamp(Math.min((vw - 72) / (cw * 3.3), (vh - 210) / (cw * 1.4)), 0.65, 1.04);
    const w = cw * s;
    const gap = Math.min(w * 1.08, (vw - 48 - w) / Math.max(n - 1, 1));
    return {
      x: m * gap,
      y: -vh * 0.055 + m * m * 8 * s,
      z: m === 0 ? 36 : 0,
      rz: m * 4.5,
      s,
    };
  }

  function computeOrbitPose({ card, t, vw, vh }) {
    const f = card.f;
    const u = clamp((t - card.from) / TEAR_CONSTANTS.ORBIT, 0, 1);
    const turn = 1 - (1 - u) ** 2;
    const out = smoothstep(0.52, 1, u);
    const ring = Math.sin(Math.min(1, u / 0.42) * Math.PI / 2) * (1 - out);
    const a = card.end + (1 - turn) * (card.even - card.end + Math.PI * 2.5);
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const W = Math.min(vw * 0.33, 410);
    const mid = card.y0 + (card.vy / 9) * (1 - Math.exp(-9 * Math.max(0, t - card.from)));
    const cy = mid + (-vh * 0.05 - mid) * smoothstep(0, 0.42, u);

    return {
      x: card.x0 * (1 - out) + f.x * out + cos * W * ring,
      y: cy * (1 - out) + f.y * out + sin * W * 0.2 * ring,
      z: f.z * out + sin * 280 * ring,
      rz: card.rz0 * (1 - out) + f.rz * out - cos * 8 * ring,
      ry: -cos * 26 * ring,
      rx: 7 * ring,
      u,
      done: u === 1,
    };
  }

  function projectOnStage({ lx, ly, lz, pw, ph, pose, fallY = 0 }) {
    const R = Math.PI / 180;
    const rx = typeof pose.rx === "number" ? pose.rx : pose.rx.x;
    const ry = typeof pose.ry === "number" ? pose.ry : pose.ry.x;
    const rz = typeof pose.rz === "number" ? pose.rz : pose.rz.x;
    const px = typeof pose.x === "number" ? pose.x : pose.x.x;
    const py = typeof pose.y === "number" ? pose.y : pose.y.x;

    const cx = Math.cos(rx * R);
    const sx = Math.sin(rx * R);
    const cy = Math.cos(ry * R);
    const sy = Math.sin(ry * R);
    const cz = Math.cos(rz * R);
    const sz = Math.sin(rz * R);

    const x0 = ((lx - 50) / 100) * pw;
    const y0 = ((ly - 50) / 100) * ph;
    const x1 = x0 * cz - y0 * sz;
    const y1 = x0 * sz + y0 * cz;
    const x2 = x1 * cy + lz * sy;
    const z2 = -x1 * sy + lz * cy;

    return [x2 + px, y1 * cx - z2 * sx + py + fallY, y1 * sx + z2 * cx];
  }

  // ---------- 摄影棚主控器 ----------
  let controller = null;

  function ensureStudioController() {
    if (controller) return controller;

    const modal = document.getElementById("benefitModal");
    const stageEl = document.getElementById("holoStage");
    const scene = document.getElementById("holoScene");
    const pack = document.getElementById("holoPack");
    const flap = document.getElementById("holoFlap");
    const hit = document.getElementById("holoHit");
    const ground = document.getElementById("holoGround");
    const flow = document.getElementById("holoFlow");
    const rays = document.getElementById("holoRays");
    const fx = document.getElementById("holoConfettiCanvas");
    const orb = pack?.querySelector(".holo-orb");
    const seriesEl = pack?.querySelector(".holo-pack-series");
    const replayBtn = document.getElementById("holoReplayBtn");
    const captionEl = document.getElementById("holoCaption");

    if (!modal || !stageEl || !scene || !pack || !flap || !hit || !ground || !flow || !rays || !fx || !orb) {
      return null;
    }

    if (!orb.querySelector(".holo-rig-body")) {
      mountMascotNodes(orb, ART.sparkle);
    }
    const mascotEyes = [...orb.querySelectorAll(".holo-rig-eye")];
    const mascotPupils = [...orb.querySelectorAll(".holo-rig-pupil")];
    preloadArt();

    const bodyEls = [...pack.querySelectorAll(":scope > .holo-skin")];
    const bodyLip = pack.querySelector(".holo-lips .holo-lip");
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handheldQuery = window.matchMedia("(pointer: coarse)");

    let reduce = reduceQuery.matches;
    let handheld = handheldQuery.matches;
    const K = handheld ? 8 : 12;

    const P = createPose({ x: 0, y: 0, rx: 0, ry: 0, rz: 0 }, 0.7, 0.28);
    const eye = createPose({ x: 0, y: 0 }, 0.18, 0.3);
    const tear = {
      p: new Spring(0, 0.1),
      th: new Spring(0, 0.28, 0.35),
      ph: new Spring(0, 0.3, 0.2),
      dir: 1,
      last: 0,
      roll: 1,
    };
    const squeeze = new Spring(0, 0.3, 0.45);
    const glow = new Spring(0, 0.5);

    const sound = createSoundEngine(handheld);
    const rainbow = new RainbowFlow(rays, { handheld, reduce });
    const confetti = new ConfettiSystem(fx, { handheld, colors: [...BANDS, "#fff"] });

    let anchor = { y: 0, rz: 0, rx: 0, ry: 0, sq: 0 };
    const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, in: false, touch: false };

    let active = false;
    let openedOnce = false;
    let skinIdx = -1;
    let state = "enter";
    let settleTimer = null;
    let jag = null;
    let fall = null;
    let fly = null;
    let drag = null;
    let wasDrag = false;
    let cards = [];
    let focusedIndex = -1;
    let spreadAt = 0;
    let t = 0;
    let last = performance.now();
    let openedAt = 0;
    let blinkAt = 2.4;
    let nudgeAt = 4.6;
    let calm = false;
    let idleSince = 0;
    let PW = 260;
    let PH = 376;
    let rims = [];
    let plies = [];
    let rafId = null;

    function syncCaption(text) {
      if (captionEl) captionEl.textContent = text;
    }

    function syncChromeForPhase(phase) {
      modal.dataset.holoPhase = phase;
      if (phase === "spread") {
        replayBtn?.classList.remove("hidden");
        const activeCard = focusedIndex !== -1 ? cards[focusedIndex] : null;
        syncCaption(activeCard ? activeCard.d.caption : DEFAULT_CAPTION);
      } else {
        replayBtn?.classList.add("hidden");
        syncCaption("横向划开顶部封条，或轻点卡袋撕开");
      }
    }

    function measure() {
      PW = pack.offsetWidth || 260;
      PH = pack.offsetHeight || 376;
      confetti.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    }

    function fanOf(c) {
      return computeFanPose({
        slot: c.slot,
        count: cards.length,
        cardWidth: c.el.offsetWidth || 210,
        vw: window.innerWidth,
        vh: window.innerHeight,
      });
    }

    function doClips(p) {
      updateTearClips({
        p,
        dir: tear.dir,
        roll: tear.roll,
        velocity: tear.p.v,
        t,
        pw: PW,
        jag,
        bodyEls,
        bodyLipEl: bodyLip,
        rims,
        flapEl: flap,
        plies,
      });
    }

    function clearCards() {
      cards.forEach((c) => c.el.remove());
      cards = [];
      focusedIndex = -1;
    }

    function wakeLoop() {
      idleSince = 0;
      calm = false;
      if (active && rafId === null) {
        last = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }
    }

    function setFocusedCard(index) {
      focusedIndex = index;
      cards.forEach((c, idx) => {
        const isFocus = idx === focusedIndex;
        c.focused = isFocus;
        c.el.setAttribute("aria-pressed", String(isFocus));
      });
      if (focusedIndex !== -1) {
        sound.lift(focusedIndex);
        syncCaption(cards[focusedIndex].d.caption);
      } else {
        syncCaption(DEFAULT_CAPTION);
      }
      wakeLoop();
    }

    function spawnCards({ immediate = false } = {}) {
      clearCards();
      const maxTearY = jag ? Math.max(...jag.map((q) => q[1])) : 14;

      cards = CARD_DATA.map((d, i) => {
        const el = buildCardElement(d);
        el.style.zIndex = String(CARD_DATA.length - i);
        scene.append(el);

        const c = {
          el,
          d,
          i,
          slot: i,
          face: el.querySelector(".holo-card-face"),
          eyes: [...el.querySelectorAll(".holo-rig-eye")],
          blinkAt: t + rand(0.8, 3.4),
          phase: immediate ? "spread" : "in",
          hover: false,
          focused: false,
          until: -1,
          hx: 0.5,
          hy: 0.5,
          kb: false,
          glad: false,
          up: false,
          landAt: immediate ? t - 1 : -10,
          rank: i + 1,
          f: null,
          p: null,
        };
        c.f = fanOf(c);
        c.p = createPose(
          {
            x: immediate ? c.f.x : P.x.x,
            y: immediate ? c.f.y : P.y.x + PH * ((maxTearY + 0.8 + 38.2) / 100 - 0.5),
            z: immediate ? c.f.z : 3.5 - i * 1.75,
            rx: 0,
            ry: 0,
            rz: immediate ? c.f.rz : P.rz.x,
            s: immediate ? c.f.s : 0.94,
          },
          0.55,
          0.22
        );

        if (immediate) {
          el.classList.add("is-out");
          applyCardFoilVars(c.face.style, 2, -2, 1);
        }

        el.addEventListener("pointermove", (e) => {
          if (c.phase !== "spread") return;
          const r = el.getBoundingClientRect();
          if (r.width && r.height) {
            c.hx = clamp((e.clientX - r.left) / r.width, 0, 1);
            c.hy = clamp((e.clientY - r.top) / r.height, 0, 1);
          }
          if (e.pointerType === "mouse") c.hover = true;
          else c.until = t + 0.9;
          wakeLoop();
        });

        el.addEventListener("pointerleave", () => {
          c.hover = false;
        });

        el.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
          sound.wake();
          if (c.phase !== "spread") return;
          const r = el.getBoundingClientRect();
          if (r.width && r.height) {
            c.hx = clamp((e.clientX - r.left) / r.width, 0, 1);
            c.hy = clamp((e.clientY - r.top) / r.height, 0, 1);
          }
          if (e.pointerType !== "mouse") c.until = t + 0.9;
          wakeLoop();
        });

        el.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state !== "spread") return;
          sound.wake();
          setFocusedCard(focusedIndex === i ? -1 : i);
          vibrateLight(8);
        });

        el.addEventListener("focus", () => {
          c.kb = el.matches(":focus-visible");
          wakeLoop();
        });

        el.addEventListener("blur", () => {
          c.kb = false;
        });

        return c;
      });

      // 确保卡 3（Nova）排在 DOM 末尾获得最高自然叠放层级
      cards.forEach((c) => scene.append(c.el));
    }

    function enterPack({ rotateSkin = false } = {}) {
      window.clearTimeout(settleTimer);
      reduce = reduceQuery.matches;
      handheld = handheldQuery.matches;
      clearCards();
      confetti.clear();
      syncChromeForPhase("pack");

      state = "enter";
      skinIdx = rotateSkin ? (skinIdx + 1) % SKINS.length : 0;
      const chosen = SKINS[skinIdx];
      if (seriesEl) seriesEl.textContent = chosen[0];
      pack.style.setProperty("--holo-pack", chosen[1]);
      applyPackLighting(pack.style);

      const generated = generateTearPath();
      jag = generated.jag;
      tear.roll = generated.roll;

      for (const s of bodyEls) s.style.clipPath = "";
      bodyLip.style.clipPath = "";
      for (const s of plies) {
        s.el.hidden = true;
        s.done = false;
        s.el.style.transform = "";
      }
      for (const r of rims) {
        r.el.style.top = `${r.top}%`;
        const tone = r.s > 0 ? "#000 32%" : "#fff 26%";
        r.el.style.background = `color-mix(in srgb, ${chosen[1]}, ${tone})`;
      }

      flap.className = "holo-flap";
      flap.style.transform = "";
      rays.style.cssText = "";
      pack.style.visibility = flow.style.visibility = "";
      pack.classList.remove("is-held", "is-hurt", "is-tug");
      scene.classList.remove("is-flat");

      rainbow.sprout(PW, PH, window.innerWidth, window.innerHeight);
      if (!reduce) {
        confetti.load();
        sound.arrive();
      }

      hit.disabled = false;
      fall = fly = drag = null;
      spreadAt = 0;
      tear.last = 0;
      tear.dir = 1;

      for (const s of [tear.p, tear.th, tear.ph, squeeze, glow, ...Object.values(P)]) {
        s.x = s.to = s.v = 0;
      }
      for (const s of Object.values(P)) s.set(0.7, 0.28);

      if (!reduce) {
        P.x.x = window.innerWidth * 0.62;
        P.y.x = -50;
        P.ry.x = -200;
        P.rz.x = 16;
      }

      settleTimer = window.setTimeout(() => {
        if (active && state === "enter") state = "idle";
      }, reduce ? 0 : 950);

      wakeLoop();
    }

    function showSpreadDirectly() {
      window.clearTimeout(settleTimer);
      reduce = reduceQuery.matches;
      confetti.clear();
      pack.style.visibility = "hidden";
      flow.style.visibility = "hidden";
      flap.className = "holo-flap";
      ground.style.opacity = "0";
      hit.disabled = true;
      scene.classList.add("is-flat");
      state = "spread";
      spreadAt = t - 1;
      spawnCards({ immediate: true });
      syncChromeForPhase("spread");
      if (!reduce) {
        cards.forEach((c, idx) => {
          c.p.y.x = c.f.y + 30;
          c.p.s.x = c.f.s * 0.88;
          c.p.y.v = -160 - idx * 35;
        });
      }
      wakeLoop();
    }

    function startTear() {
      if (!pack.classList.contains("is-hurt")) sound.eep();
      flap.classList.add("is-on");
      pack.classList.remove("is-tug");
      pack.classList.add("is-held", "is-hurt");
    }

    function finishTear(response) {
      tear.p.set(response);
      tear.p.to = 1;
      tear.th.to = rand(14, 30);
      tear.ph.to = -rand(20, 44);
      wakeLoop();
    }

    function openPack() {
      if (drag && hit.hasPointerCapture?.(drag.id)) {
        try {
          hit.releasePointerCapture(drag.id);
        } catch (_) {}
      }
      state = "open";
      openedAt = t;
      drag = null;
      tear.p.x = tear.p.to = 1;
      doClips(1);
      hit.disabled = true;
      openedOnce = true;

      try {
        window.dispatchEvent(new CustomEvent("holopack:opened"));
      } catch (_) {}

      P.rx.set(0.3);
      P.ry.set(0.3);
      P.rx.to = P.ry.to = 0;

      if (reduce) {
        pack.style.visibility = flow.style.visibility = "hidden";
        flap.className = "holo-flap";
      } else {
        fly = {
          x: 0,
          y: 0,
          vx: tear.dir * 240,
          vy: -1900,
          th: tear.th.x,
          vth: 520,
          ph: tear.ph.x,
          vph: -320,
        };
        P.y.v += 320;
        P.rz.v -= tear.dir * 40;
        confetti.burst({ jag, vw: window.innerWidth, yAtFn: (x) => yAtTear(jag, x) });
      }

      spawnCards({ immediate: reduce });
      sound.rip(0);
      sound.pop(!reduce);
      vibrateLight(18);
      if (reduce) {
        syncChromeForPhase("spread");
        cards.forEach((c) => sound.land(c.d.id, c.slot));
      }
      wakeLoop();
    }

    function unwindCards() {
      spreadAt = t;
      scene.classList.add("is-flat");
      sound.swirl(TEAR_CONSTANTS.ORBIT);
      for (const c of cards) {
        const p = c.p;
        const f = (c.f = fanOf(c));
        Object.assign(c, {
          phase: "orbit",
          from: t + c.i * 0.04,
          x0: p.x.x,
          y0: p.y.x,
          vy: p.y.v,
          rz0: p.rz.x,
          even: (-c.slot * 2 * Math.PI) / cards.length,
          end: Math.PI / 2 - (c.slot - 1) * 0.55,
        });
        c.landAt = c.from + TEAR_CONSTANTS.ORBIT;
        p.s.to = f.s;
        for (const k in p) {
          if (k !== "s") p[k].k = p[k].c = p[k].v = 0;
        }
      }
    }

    function orbitCard(c) {
      const p = c.p;
      const pose = computeOrbitPose({ card: c, t, vw: window.innerWidth, vh: window.innerHeight });
      p.x.x = pose.x;
      p.y.x = pose.y;
      p.z.x = pose.z;
      p.rz.x = pose.rz;
      p.ry.x = pose.ry;
      p.rx.x = pose.rx;
      if (pose.done) {
        c.phase = "spread";
        c.el.classList.add("is-out");
        for (const k in p) p[k].set(0.5, 0.22);
        sound.land(c.d.id, c.slot);
      }
    }

    function frame(now) {
      if (!active) {
        rafId = null;
        return;
      }

      if (handheld && now - last < (calm ? 30 : 14)) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      t += dt;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const motion = reduce ? 0 : 1;
      const held = pack.classList.contains("is-held");
      const tug =
        motion && drag?.moved && !tear.p.to
          ? Math.sign(drag.dy) * 170 * (1 - 1 / (1 + Math.abs(drag.dy) / 170))
          : 0;
      squeeze.to = tug ? -Math.abs(tug) / 90 : held && state === "idle" ? motion : 0;

      if (state === "enter" || state === "idle") {
        const hold = drag?.moved ? 0.25 : 1;
        const tilt = hold * (reduce ? 0.5 : 1);
        const nx = pointer.in ? clamp((pointer.x / vw) * 2 - 1, -1, 1) : 0;
        const ny = pointer.in ? clamp((pointer.y / vh) * 2 - 1, -1, 1) : 0;

        P.y.to = -vh * 0.025 + Math.sin(t * 1.4) * 7 * motion + tug;
        P.ry.to = nx * 22 * tilt;
        P.rx.to = -ny * 16 * tilt - squeeze.x * 6;
        P.rz.to = Math.sin(t * 0.9) * 1.6 * motion - (held && tear.p.x > 0 ? tear.dir * tear.p.x * 3 : 0);

        if (state === "idle" && !drag && tear.p.to < 1 && motion && t > nudgeAt) {
          P.rz.v += (Math.random() < 0.5 ? -1 : 1) * 70;
          if (tear.p.to) tear.th.v += 120;
          nudgeAt = t + rand(4, 7);
        }
      }

      if (t > blinkAt) {
        blinkAt = t + rand(2.2, 5.5);
        if (motion && !pack.classList.contains("is-held")) blinkEyes(mascotEyes);
      }

      {
        const dx = pointer.x - (vw / 2 + P.x.x);
        const dy = pointer.y - (vh / 2 + P.y.x - PH * 0.02);
        const dl = Math.hypot(dx, dy) || 1;
        const k = pointer.in ? Math.min(1, dl / 260) * PW * 0.014 : 0;
        eye.x.to = (dx / dl) * k;
        eye.y.to = (dy / dl) * k;
      }

      const springs = [
        ...Object.values(P),
        ...Object.values(eye),
        tear.p,
        tear.th,
        tear.ph,
        squeeze,
        glow,
        ...rainbow.getGrowthSprings(),
        ...cards.flatMap((c) => Object.values(c.p)),
      ];
      stepSprings(springs, dt);

      if (state === "idle" && tear.p.x > 0) {
        const p = Math.min(1, tear.p.x);
        const dp = p - tear.last;
        tear.last = p;
        sound.rip(dp > 0 ? (dp / Math.max(dt, 0.004) / 4) ** 0.6 : 0);
        if (dp > 0 && motion) {
          P.rz.v += rand(-1, 1) * Math.min(dp, 0.02) * 900;
          P.y.v += dp * 420;
          tear.th.v += dp * 300;
          squeeze.v += dp * 20;
          rainbow.nudgeActive(dp);
        }
        if (dp > 0 || Math.abs(tear.p.v) > 0.001) doClips(p);
        const draft = drag ? 0 : motion * (Math.sin(t * 5.3) + Math.sin(t * 8.7) * 0.5);
        flap.style.transform = `rotateZ(${(tear.th.x + draft) * tear.dir}deg) rotateX(${tear.ph.x + draft * 1.5}deg)`;
        if (p > 0.985 && tear.p.to >= 1) openPack();
      }

      glow.to =
        (state === "idle" && tear.p.x > 0) ||
        ((state === "open" || state === "spread") && !reduce && !rainbow.isDrained())
          ? 1
          : 0;
      if (glow.x > 0.003 || glow.to) {
        rays.style.opacity = glow.x.toFixed(3);
        rainbow.pour({ dt, t, openedAt, state, tear, anchor, pw: PW, ph: PH, vw, vh });
      }

      if (fly) {
        fly.vy += 2600 * dt;
        fly.x += fly.vx * dt;
        fly.y += fly.vy * dt;
        fly.th += fly.vth * dt;
        fly.ph += fly.vph * dt;
        flap.style.transform = `translate3d(${fly.x}px,${fly.y}px,0) rotateZ(${fly.th * tear.dir}deg) rotateX(${fly.ph}deg)`;
        if (t - openedAt > 1.6) {
          fly = null;
          flap.className = "holo-flap";
        }
      }

      if (state === "open" && !fall && !reduce && t - openedAt > 0.02) {
        fall = { y: 0, v: (1500 * PH) / 420 };
      }
      if (fall && fall.y < vh + 240) {
        fall.v += 2800 * dt;
        fall.y += fall.v * dt;
        P.rz.to = tear.dir * 9;
      }

      if (pack.style.visibility !== "hidden") {
        const fy = fall ? fall.y : 0;
        pack.style.transform = `translate3d(${P.x.x}px,${P.y.x + fy}px,0) rotateX(${P.rx.x}deg) rotateY(${P.ry.x}deg) rotateZ(${P.rz.x}deg) scale3d(${1 + 0.03 * squeeze.x},${1 - 0.06 * squeeze.x},1)`;
        if (!fall) {
          applyPackShaderVars(pack.style, P.rx.x, P.ry.x);
          for (const el of mascotPupils) el.style.transform = `translate(${eye.x.x}px,${eye.y.x}px)`;
        }
        if (fy > vh) pack.style.visibility = "hidden";
      }

      if (!fall) {
        anchor = { y: P.y.x, rz: P.rz.x, rx: P.rx.x, ry: P.ry.x, sq: squeeze.x };
        flow.style.transform = pack.style.transform;
      } else if (Math.abs(anchor.rz) + Math.abs(anchor.rx) + Math.abs(anchor.sq) > 0.01) {
        const k = Math.exp(-dt / 0.05);
        anchor.rz *= k;
        anchor.rx *= k;
        anchor.ry *= k;
        anchor.sq *= k;
        flow.style.transform = `translate3d(${P.x.x}px,${anchor.y}px,0) rotateX(${anchor.rx}deg) rotateY(${anchor.ry}deg) rotateZ(${anchor.rz}deg) scale3d(${1 + 0.03 * anchor.sq},${1 - 0.06 * anchor.sq},1)`;
      }

      ground.style.transform = `translate3d(${P.x.x}px,${-vh * 0.025 + PH / 2 + 24}px,0) scale(${1 - (P.y.x + vh * 0.025) / 300})`;
      ground.style.opacity =
        state === "enter" || state === "idle"
          ? String(clamp(1 - Math.abs(P.x.x) / 300, 0, 1))
          : fall
            ? String(clamp(1 - fall.y / 160, 0, 1))
            : "0";

      if (state === "open" && !spreadAt && reduce) {
        spreadAt = t;
        scene.classList.add("is-flat");
      }
      if (state === "open" && !spreadAt && !reduce && cards.every((c) => c.phase === "shot")) {
        const mouth = P.y.x + (fall ? fall.y : 0) + PH * (Math.max(...jag.map((q) => q[1])) / 100 - 0.5);
        const ch = PW * 1.176;
        if (cards.every((c) => c.p.y.x + ch * 0.36 < mouth)) unwindCards();
      }

      for (const c of cards) {
        if (c.phase === "orbit") orbitCard(c);
      }
      [...cards].sort((a, b) => a.p.z.x - b.p.z.x).forEach((c, idx) => {
        c.rank = idx + 1;
      });

      const tall = vh > vw * 1.15 || vw < 560;

      for (const c of cards) {
        const p = c.p;
        const since = t - openedAt;
        if (c.phase === "in" && !reduce && since > c.i * 0.028) {
          c.phase = "shot";
          p.s.to = c.f.s;
          p.y.k = 0;
          p.y.c = 1.2;
          p.y.v = (-rand(1200, 1400) * PH) / 420;
        }
        if (c.phase === "spread") {
          const f = c.f;
          const w = t * 0.8 + c.i * 1.9;
          const activeTouch = t < c.until;
          const on = c.focused || c.hover || activeTouch || c.kb;
          if (c.kb && !c.hover && !activeTouch && !c.focused) {
            c.hx = 0.5 + Math.sin(t * 1.7) * 0.22 * motion;
            c.hy = 0.5 + Math.cos(t * 1.3) * 0.16 * motion;
          }
          if (on !== c.glad) {
            c.glad = on;
            c.el.classList.toggle("is-glad", on);
            if (on && !c.focused) sound.lift(c.slot);
          }
          if (motion && t > c.blinkAt) {
            c.blinkAt = t + rand(2.2, 5.5);
            blinkEyes(c.eyes, Math.random() < 0.25 ? 2 : 1);
          }

          const anyFocused = focusedIndex !== -1;
          const tiltActive = c.hover || activeTouch;
          if (c.focused) {
            const cw = c.el.offsetWidth || 210;
            const ch = c.el.offsetHeight || 294;
            const maxZoom = Math.min((vw - 48) / cw, (vh - 190) / ch);
            p.x.to = 0;
            p.y.to = -vh * 0.092;
            p.z.to = 140;
            p.rz.to = 0;
            p.s.to = clamp(maxZoom, f.s * 1.08, f.s * 1.26);
            p.rx.to = tiltActive ? (0.5 - c.hy) * 28 : Math.cos(w * 0.9) * 3.5 * motion;
            p.ry.to = tiltActive ? (c.hx - 0.5) * 32 : Math.sin(w) * 7 * motion;
          } else {
            p.x.to = f.x;
            p.y.to = f.y + (on ? -12 : Math.sin(w * 1.2) * 4 * motion);
            p.z.to = anyFocused ? f.z - 60 : f.z + (on ? 68 : 0);
            p.rz.to = on ? f.rz * 0.3 : f.rz;
            p.s.to = anyFocused ? f.s * 0.88 : f.s;
            p.rx.to = on ? (0.5 - c.hy) * 32 : Math.cos(w * 0.9) * 4 * motion;
            p.ry.to = on ? (c.hx - 0.5) * 36 : Math.sin(w) * 7 * motion;
          }
        }

        const loose = c.phase === "spread" || c.phase === "orbit";
        const rx = loose ? p.rx.x - clamp(p.y.v * 0.006, -8, 8) : P.rx.x;
        const ry = loose ? p.ry.x + clamp(p.x.v * 0.008, -12, 12) : P.ry.x;
        c.el.style.transform = `translate3d(${p.x.x}px,${p.y.x}px,${p.z.x}px) rotateZ(${p.rz.x}deg) rotateX(${rx}deg) rotateY(${ry}deg) scale(${p.s.x})`;

        if (loose) c.up = c.focused || c.hover || t < c.until || c.kb || (c.up && p.z.x > c.f.z + 24);
        c.el.style.zIndex = c.focused ? "20" : c.up ? "15" : c.phase === "orbit" || tall ? String(c.rank) : String(c.i + 1);
        c.el.style.opacity = focusedIndex !== -1 && !c.focused ? "0.52" : "1";

        if (c.phase === "spread") {
          const a = reduce ? 1 : clamp((t - c.landAt - 0.2) / 0.5, 0, 1);
          if (a && (!handheld || c.up || a < 1)) {
            applyCardFoilVars(c.face.style, rx, ry, a);
          }
        }
      }

      if (state === "open" && spreadAt && t > spreadAt + (reduce ? 0.08 : TEAR_CONSTANTS.ORBIT + 0.04)) {
        state = "spread";
        syncChromeForPhase("spread");
      }

      confetti.step({
        dt,
        vw,
        vh,
        ph: PH,
        yAtFn: (x) => yAtTear(jag, x),
        onStageFn: (lx, ly, lz) =>
          projectOnStage({ lx, ly, lz, pw: PW, ph: PH, pose: P, fallY: fall ? fall.y : 0 }),
      });

      calm =
        (state === "spread" && !confetti.hasActiveBits() && !cards.some((c) => c.up || t < c.landAt + 1)) ||
        (state === "idle" && !drag && !tear.p.x);

      if (calm && focusedIndex === -1 && !pointer.in && (!motion || (state === "spread" && t > spreadAt + TEAR_CONSTANTS.ORBIT + 1.8))) {
        if (!idleSince) idleSince = now;
        if (now - idleSince > 2200) {
          rafId = null;
          return;
        }
      } else {
        idleSince = 0;
      }

      rafId = window.requestAnimationFrame(frame);
    }

    // ---------- 交互绑定 ----------
    function onHitPointerDown(e) {
      if (e.button || drag) return;
      wasDrag = false;
      sound.wake();
      if (state === "enter") {
        window.clearTimeout(settleTimer);
        state = "idle";
        squeeze.v -= 6;
        for (const s of Object.values(P)) s.set(0.28, 0.25);
      }
      if (state !== "idle") return;
      hit.setPointerCapture?.(e.pointerId);
      sound.grab();
      drag = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        p0: tear.p.to,
        moved: false,
        dy: 0,
        k: 0,
      };
      wakeLoop();
    }

    function letGo(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      wasDrag = drag.moved;
      drag = null;
      if (!wasDrag || state !== "idle") return;
      if (tear.p.to > 0.55) {
        finishTear(0.18);
        return;
      }
      if (pack.classList.contains("is-hurt")) sound.phew();
      else sound.boing();
      pack.classList.remove("is-held", "is-hurt", "is-tug");
      tear.th.to = 3 + tear.p.to * 10;
      tear.ph.to = -tear.p.to * 14;
      wakeLoop();
    }

    function onHitPointerMove(e) {
      if (e.pointerId !== drag?.id || state !== "idle") return;
      if (e.pointerType === "mouse" && !e.buttons) {
        letGo(e);
        return;
      }
      const dx = e.clientX - drag.x0;
      let dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 6) return;
        drag.moved = true;
        tear.p.set(0.1);
        pack.classList.add("is-tug");
      }
      if (tear.p.to === 0) {
        drag.dy = dy;
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 0.5) return;
        tear.dir = dx < 0 ? -1 : 1;
        drag.y0 = e.clientY;
        dy = 0;
      }
      startTear();
      tear.p.to = clamp(
        drag.p0 + (drag.p0 ? Math.abs(dx) : dx * tear.dir) / (PW * 0.85),
        tear.p.to,
        1
      );
      tear.th.to = 6 + tear.p.to * 14 + clamp(-dy * 0.16, -6, 22);
      tear.ph.to = -(8 + tear.p.to * 22) - clamp(-dy * 0.2, 0, 24);
      drag.k = (drag.k || 0) + ((clamp(dy / Math.max(60, Math.abs(dx)), -0.7, 0.7) * PW) / PH - (drag.k || 0)) * 0.3;
      steerTearPath(jag, tear.dir, tear.p.x, drag.k);
      wakeLoop();
    }

    function onHitClick(e) {
      if (wasDrag && e.detail) {
        wasDrag = false;
        return;
      }
      if (state !== "idle") return;
      sound.wake();
      if (!tear.p.to) tear.dir = Math.random() < 0.5 ? -1 : 1;
      startTear();
      finishTear(tear.p.to ? 0.18 : 0.55);
    }

    function trackPointer(e) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.in = true;
      pointer.touch = e.pointerType !== "mouse";
      if (active) wakeLoop();
    }

    function onResize() {
      if (!active) return;
      measure();
      rainbow.fit(PW, PH, window.innerWidth, window.innerHeight);
      if (state === "idle" && tear.p.x > 0) doClips(Math.min(1, tear.p.x));
      cards.forEach((c) => {
        c.f = fanOf(c);
      });
      wakeLoop();
    }

    hit.addEventListener("pointerdown", onHitPointerDown);
    hit.addEventListener("pointermove", onHitPointerMove);
    hit.addEventListener("pointerup", letGo);
    hit.addEventListener("pointercancel", letGo);
    hit.addEventListener("lostpointercapture", letGo);
    hit.addEventListener("click", onHitClick);

    stageEl.addEventListener("pointermove", trackPointer);
    stageEl.addEventListener("pointerleave", () => {
      pointer.in = false;
    });
    stageEl.addEventListener("click", () => {
      if (state === "spread" && focusedIndex !== -1) {
        setFocusedCard(-1);
      }
    });
    window.addEventListener("resize", onResize);

    document.getElementById("soundToggle")?.addEventListener("click", () => {
      window.setTimeout(() => sound.syncMute(), 0);
    });

    replayBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      sound.wake();
      sound.tick();
      enterPack({ rotateSkin: true });
    });

    controller = {
      open({ alreadyOpened = false } = {}) {
        active = true;
        sound.wake();
        if (alreadyOpened) openedOnce = true;
        if (!rims.length) rims = createRims(pack, flap);
        if (!plies.length) plies = createPlies(flap, K);

        window.requestAnimationFrame(() => {
          if (!active) return;
          measure();
          if (openedOnce) {
            showSpreadDirectly();
          } else {
            enterPack({ rotateSkin: false });
          }
        });
      },
      pause() {
        active = false;
        window.clearTimeout(settleTimer);
        sound.silenceRip();
        confetti.clear();
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
      hasOpenedOnce() {
        return openedOnce;
      },
    };

    return controller;
  }

  window.HoloPackModal = {
    open(options) {
      const ctrl = ensureStudioController();
      ctrl?.open(options);
    },
    pause() {
      controller?.pause();
    },
    hasOpenedOnce() {
      return Boolean(controller?.hasOpenedOnce());
    },
  };
})();
