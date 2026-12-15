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
      back: {
        eyebrow: "NO.01 · 个人专属",
        items: [
          { title: "一人独享", desc: "改密完全归你，不与他人混用" },
          { title: "稳定直登", desc: "告别反复弹验证码与登录报错" },
          { title: "安全可控", desc: "密码与设备完全由你自己掌控" },
        ],
        stamp: "独享认证 · 永久归属",
      },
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
      back: {
        eyebrow: "NO.02 · 官方正版",
        items: [
          { title: "官方渠道", desc: "亲手装入自己账号，安全放心" },
          { title: "随时直更", desc: "日后新版本一点就更，不用重装" },
          { title: "记录无忧", desc: "无需反复卸载，本地数据不丢失" },
        ],
        stamp: "正版直装 · 随时更新",
      },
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
      back: {
        eyebrow: "NO.03 · ★ 免费附赠",
        items: [
          { title: "免费赠送", desc: "全套方案额外附赠，零附加费" },
          { title: "装好即用", desc: "无需自己四处摸索找连网方式" },
          { title: "一步到位", desc: "软件与连网一次配齐，到手即连" },
        ],
        stamp: "免费附赠 · 装好即用",
      },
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
        flip(toBack = true, at = now()) {
          if (!isSoundAllowed()) return;
          // 清脆纸牌翻面划过空气的高通滤波白噪（~65ms）与轻弹音
          air({
            at,
            type: "highpass",
            from: toBack ? 1800 : 2400,
            to: toBack ? 4200 : 1500,
            Q: 0.9,
            gain: 0.085,
            attack: 0.004,
            dur: 0.065,
            send: 0.25,
          });
          coo(
            toBack ? 720 : 620,
            toBack ? [[0, 0.92], [0.045, 1.18]] : [[0, 1.08], [0.05, 0.84]],
            { at: at + 0.008, gain: 0.042, attack: 0.003, send: 0.12, wave: "triangle" }
          );
        },
        coinFlip(at = now()) {
          if (!isSoundAllowed()) return;
          // 首次硬币快旋专属拟音：指弹脆鸣 + 4 拍衰减切牌气流声
          chime(1560, { at, gain: 0.055, dur: 0.16, send: 0.32 });
          air({
            at,
            type: "highpass",
            from: 2400,
            to: 5200,
            Q: 1.0,
            gain: 0.08,
            attack: 0.003,
            dur: 0.055,
            send: 0.2,
          });
          const beats = [
            [0.09, 0.068, 2200, 3600],
            [0.2, 0.052, 2000, 3300],
            [0.36, 0.038, 1800, 2900],
            [0.55, 0.028, 1500, 2400],
          ];
          for (const [offset, g, f0, f1] of beats) {
            air({
              at: at + offset,
              type: "highpass",
              from: f0,
              to: f1,
              Q: 0.9,
              gain: g,
              attack: 0.002,
              dur: 0.045,
              send: 0.16,
            });
          }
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
      flip(toBack) {
        callSafe("flip", toBack);
      },
      coinFlip() {
        callSafe("coinFlip");
      },
      tick() {
        callSafe("tick");
      },
      arrive() {
        callSafe("arrive");
      },
    };
  }

  // ---------- 单 Canvas 合并层：透视彩带 + 高帧率无滤镜彩虹光流 ----------
  class ConfettiSystem {
    constructor(canvasEl, { handheld = false, colors = [...BANDS, "#fff"] } = {}) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext("2d");
      this.handheld = handheld;
      this.colors = colors;
      this.bits = [];
      this.used = false;
      this.dpr = 1;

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
      // 移动端限制最大 1.5 倍分辨率以兼顾清晰度与帧率
      this.dpr = Math.min(this.handheld ? 1.5 : 2, dpr);
      this.canvas.width = Math.round(vw * this.dpr);
      this.canvas.height = Math.round(vh * this.dpr);
    }

    clearFrame() {
      if (!this.ctx || !this.used) return;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.used = false;
    }

    markUsed() {
      this.used = true;
    }

    load() {
      this.bits = [];
      const count = this.handheld ? 96 : 180;
      for (let i = 0; i < count; i += 1) {
        this.bits.push({
          kind: i % 3,
          fill: this.colors[i % this.colors.length],
        });
      }
    }

    burst({ vw, yAtFn }) {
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
          age: i < 45 ? 0 : -rand(0, 0.22),
        });
        b.x = b.y = b.z = 0;
      });
    }

    step({ dt, vw, vh, ph, yAtFn, onStageFn }) {
      const fxc = this.ctx;
      if (!fxc || !this.bits.length || !vw || !vh) return;

      const D = this.dpr;
      const ox = vw / 2;
      const oy = vh * 0.42;
      const R = Math.PI / 180;

      let writeIdx = 0;
      for (let idx = 0; idx < this.bits.length; idx += 1) {
        const b = this.bits[idx];
        if (b.age === undefined || (b.age += dt) < 0) {
          this.bits[writeIdx++] = b;
          continue;
        }
        if (b.inside) {
          b.ly -= ((b.up * dt) / Math.max(ph, 120)) * 100;
          b.r += b.spin * dt;
          if (b.ly > yAtFn(b.lx)) {
            this.bits[writeIdx++] = b;
            continue;
          }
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
        if (b.y >= vh / 2 + 50) continue;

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
        this.bits[writeIdx++] = b;
      }
      this.bits.length = writeIdx;
    }

    hasActiveBits() {
      return this.bits.length > 0;
    }

    clear() {
      this.bits = [];
      this.clearFrame();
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

  // 纯 SVG DOM 节点绘制背面右上角极简无边框双面工艺微标
  function createBackCraftMark() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "holo-back-mark");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const paths = [
      "M20 11a8.1 8.1 0 0 0-15.5-2m-.5-4v4h4",
      "M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
    ];
    for (const d of paths) {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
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

    const foilWrap = document.createElement("div");
    foilWrap.className = "holo-foil-wrap";
    const holo = document.createElement("i");
    holo.className = "holo-foil-layer";
    foilWrap.append(holo);

    const glare = document.createElement("i");
    glare.className = "holo-glare-layer";
    const glaze = document.createElement("i");
    glaze.className = "holo-glaze-layer";
    const dim = document.createElement("i");
    dim.className = "holo-dim-layer";

    face.append(win, nameEl, typeEl, ruleEl, noEl, rarEl, foilWrap, glare, glaze, dim);

    const pop = document.createElement("div");
    pop.className = "holo-card-pop";
    appendRigNodes(pop, ART[cardData.id]);

    // 实体卡背面容器（纯 DOM 构建，默认隐藏零额外 GPU 开销）
    const back = document.createElement("div");
    back.className = "holo-card-back";
    back.setAttribute("aria-hidden", "true");

    const backFrame = document.createElement("i");
    backFrame.className = "holo-back-frame";

    const backHead = document.createElement("div");
    backHead.className = "holo-back-head";
    const eyebrow = document.createElement("span");
    eyebrow.className = "holo-back-eyebrow";
    eyebrow.textContent = cardData.back.eyebrow;
    const craftMark = createBackCraftMark();
    backHead.append(eyebrow, craftMark);

    const backList = document.createElement("div");
    backList.className = "holo-back-list";
    cardData.back.items.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "holo-back-item";
      const dot = document.createElement("span");
      dot.className = "holo-back-dot";
      dot.textContent = String(idx + 1);
      const copy = document.createElement("div");
      copy.className = "holo-back-copy";
      const title = document.createElement("strong");
      title.className = "holo-back-item-title";
      title.textContent = item.title;
      const desc = document.createElement("span");
      desc.className = "holo-back-item-desc";
      desc.textContent = item.desc;
      copy.append(title, desc);
      row.append(dot, copy);
      backList.append(row);
    });

    const backStamp = document.createElement("div");
    backStamp.className = "holo-back-stamp";
    backStamp.textContent = cardData.back.stamp;

    back.append(backFrame, backHead, backList, backStamp);

    el.append(face, pop, back);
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

    // 使用纯线性渐变柔和模拟褶皱高光与底边阴影，避免内联 SVG feGaussianBlur 触发每帧重模糊
    packStyle.setProperty(
      "--shine",
      inlineSvgUrl(
        "<linearGradient id='g' x2='0' y2='1'><stop stop-color='%23fff' stop-opacity='0'/><stop offset='.22' stop-color='%23fff' stop-opacity='.66'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></linearGradient>" +
          `<g>${lit}</g>`
      )
    );
    packStyle.setProperty(
      "--shade",
      inlineSvgUrl(
        "<linearGradient id='sg' x2='0' y2='1'><stop stop-color='%23000' stop-opacity='0'/><stop offset='.45' stop-color='%23000' stop-opacity='.11'/></linearGradient>" +
          `<path d='${dark}V93.2Z' fill='url(%23sg)'/>`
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

  // 仅更新纯 GPU 合成变换与透明度变量，彻底避免驱动渐变重绘
  function applyCardFoilVars(faceStyle, rx, ry, alpha) {
    const nx = clamp(ry / 24, -1, 1) * alpha;
    const ny = clamp(rx / 24, -1, 1) * alpha;
    faceStyle.setProperty("--fx", (nx * 24).toFixed(2));
    faceStyle.setProperty("--fy", (-ny * 24).toFixed(2));
    faceStyle.setProperty("--h", Math.min(1, Math.hypot(nx, ny)).toFixed(3));
    faceStyle.setProperty("--fa", alpha.toFixed(3));
  }

  // ---------- 高帧率 Canvas2D 彩虹波动光流（零 SVG feGaussianBlur、零每帧 DOM 重写） ----------
  const CY = 107.5;
  const TIP = 36;

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function tintRgbStr(hex, k) {
    const r = Math.round(parseInt(hex.slice(1, 3), 16) * (1 - k) + 255 * k);
    const g = Math.round(parseInt(hex.slice(3, 5), 16) * (1 - k) + 255 * k);
    const b = Math.round(parseInt(hex.slice(5, 7), 16) * (1 - k) + 255 * k);
    return `${r},${g},${b}`;
  }

  // 离屏预渲染一颗柔光圆形微尘贴图，避免热循环反复构建 radialGradient
  function createMoteSprite() {
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const gctx = c.getContext("2d");
    if (gctx) {
      const gr = gctx.createRadialGradient(12, 12, 0, 12, 12, 12);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.4, "rgba(255,255,255,0.55)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      gctx.fillStyle = gr;
      gctx.fillRect(0, 0, 24, 24);
    }
    return c;
  }

  class RainbowFlow {
    constructor({ handheld = false, reduce = false } = {}) {
      this.handheld = handheld;
      this.reduce = reduce;
      this.nr = handheld ? 20 : 28;
      this.step = handheld ? 5.2 : 3.8;
      this.lines = [];
      this.ribbons = [];
      this.motes = [];
      this.reach = 0;
      this.drained = false;
      this.Y0 = 62.5;
      this.R0 = 45;
      this.moteSprite = createMoteSprite();
      this.activeIndices = [];
    }

    sprout(pw, ph, vw, vh) {
      const k0 = rand(0, 7) | 0;
      const u = Math.max(pw, 120) / 100;
      const nr = this.nr;
      this.drained = false;
      this.Y0 = 62.5 + ((TEAR_CONSTANTS.Y_MAX - TEAR_CONSTANTS.TEAR) / 100) * (ph / u);
      this.R0 = CY - this.Y0;

      this.lines = Array.from({ length: nr + 1 }, (_, j) => {
        const ox = 3 + (94 * j) / nr;
        const x = 50 + ((ox - 50) * this.R0) / 45;
        const a = Math.atan2(x - 50, this.R0) + rand(-0.012, 0.012);
        return {
          ox,
          x,
          ux: Math.sin(a),
          uy: -Math.cos(a),
          ph: j * 0.35 + rand(-0.1, 0.1),
          r: Math.hypot(x - 50, this.R0),
          ptsX: new Float32Array(64),
          ptsY: new Float32Array(64),
          ptCount: 0,
          i0: 0,
        };
      });

      this.ribbons = Array.from({ length: nr }, (_, j) => {
        const r = (this.lines[j].r + this.lines[j + 1].r) / 2;
        const color = BANDS[(j + k0) % 7];
        return {
          mx: (this.lines[j].ox + this.lines[j + 1].ox) / 2,
          gx: (this.lines[j].x + this.lines[j + 1].x) / 2,
          ux: (this.lines[j].ux + this.lines[j + 1].ux) / 2,
          uy: (this.lines[j].uy + this.lines[j + 1].uy) / 2,
          r,
          L: 0,
          c: color,
          tintRgb: tintRgbStr(color, 0.65),
          baseRgba0: hexToRgba(color, 0),
          baseRgbaStrong: hexToRgba(color, 0.92),
          glowRgba: hexToRgba(color, 0.24),
          on: false,
          len: 0,
          g: new Spring(0, 0.4, this.reduce ? 0 : 0.3),
        };
      });

      this.motes = Array.from({ length: this.handheld ? 7 : 10 }, () => ({
        j: -1,
        u: Math.random(),
        v: rand(0.2, 0.8),
        sp: rand(0.3, 0.5),
        r: rand(1.6, 3),
      }));

      this.fit(pw, ph, vw, vh);
    }

    fit(pw, ph, vw, vh) {
      const u = Math.max(pw, 120) / 100;
      const room = 2.5 + (vh / 2 - ph * (0.5 - TEAR_CONSTANTS.TEAR / 100)) / u;
      this.reach = this.reduce ? 45 + room * 0.6 : (45 + room) * Math.hypot(47 / 45, 1) + TIP + 20;
      for (const b of this.ribbons) b.L = this.reach - b.r;
    }

    pourAndDraw({ rainbowCanvas, dpr, dt, t, openedAt, state, tear, anchor, px, pw, ph, vw, vh, glowAlpha }) {
      const ctx = rainbowCanvas?.getContext("2d");
      if (!ctx) return false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, rainbowCanvas.width, rainbowCanvas.height);

      const { reduce, handheld, lines, ribbons, step: STEP, Y0, R0, reach } = this;
      if (!ribbons.length || glowAlpha <= 0.003) return false;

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

      const lead = handheld ? 0 : 16;
      const side = vw / 2 / u + 14;

      // 预计算每条导引线的波形轨迹点并复用 TypedArray，零垃圾回收压力
      for (let j = 0; j < lines.length; j += 1) {
        const e = lines[j];
        const stop = Math.min((Y0 - roof) / -e.uy, (side - Math.abs(e.x - 50)) / Math.abs(e.ux)) + 24;
        const leftLen = j > 0 ? ribbons[j - 1].len : 0;
        const rightLen = j < ribbons.length ? ribbons[j].len : 0;
        const len = Math.min(Math.max(leftLen, rightLen), stop);
        const i0 = Math.max(0, Math.floor((tail - lead - e.r) / STEP));
        e.i0 = i0;
        let count = 0;
        if (len > i0 * STEP) {
          for (let i = i0; ; i += 1) {
            const d = Math.min(i * STEP, len);
            const k = Math.min(1, d / 90);
            const w = (0.4 + 2 * k) * Math.sin(((d - carry) / 22 - ft * 1.4) * 2 * Math.PI + e.ph) + sway * k;
            if (count >= e.ptsX.length) {
              const nx = new Float32Array(e.ptsX.length * 2);
              const ny = new Float32Array(e.ptsY.length * 2);
              nx.set(e.ptsX);
              ny.set(e.ptsY);
              e.ptsX = nx;
              e.ptsY = ny;
            }
            e.ptsX[count] = e.x + e.ux * d - e.uy * w;
            e.ptsY[count] = Y0 + e.uy * d + e.ux * w;
            count += 1;
            if (d >= len) break;
          }
        }
        e.ptCount = count;
      }

      // 映射到卡袋顶口中心并随卡片袋轻度旋转，在卡片后方层柔和喷涌（无硬直边裁切）
      const mouthY = ph * (TEAR_CONSTANTS.TEAR / 100 - 0.5);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, (vw / 2 + px) * dpr, (vh / 2 + anchor.y) * dpr);
      ctx.rotate(a);
      ctx.translate(0, mouthY);
      ctx.scale(u, u);
      ctx.translate(-50, -62.5);

      ctx.globalAlpha = glowAlpha;
      ctx.lineJoin = "round";
      for (let j = 0; j < ribbons.length; j += 1) {
        const b = ribbons[j];
        const eA = lines[j];
        const eB = lines[j + 1];
        const nA = Math.min(eA.ptCount, Math.max(0, Math.ceil(b.len / STEP) - eA.i0 + 1));
        const nB = Math.min(eB.ptCount, Math.max(0, Math.ceil(b.len / STEP) - eB.i0 + 1));
        if (nA < 2 || nB < 2) continue;

        ctx.beginPath();
        ctx.moveTo(eA.ptsX[0], eA.ptsY[0]);
        for (let k = 1; k < nA; k += 1) ctx.lineTo(eA.ptsX[k], eA.ptsY[k]);
        for (let k = nB - 1; k >= 0; k -= 1) ctx.lineTo(eB.ptsX[k], eB.ptsY[k]);
        ctx.closePath();

        // 先画一圈极轻外溢柔光模拟 Bloom，避免生硬边缘
        const startDist = Math.max(0, tail - b.r - lead);
        const endDist = Math.max(startDist + 10, b.len);
        const x1 = b.gx + b.ux * startDist;
        const y1 = Y0 + b.uy * startDist;
        const x2 = b.gx + b.ux * endDist;
        const y2 = Y0 + b.uy * endDist;
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, `rgba(${b.tintRgb},0)`);
        grad.addColorStop(0.18, `rgba(${b.tintRgb},0.9)`);
        grad.addColorStop(0.7, b.baseRgbaStrong);
        grad.addColorStop(1, b.baseRgba0);

        ctx.strokeStyle = b.glowRgba;
        ctx.lineWidth = 4.2;
        ctx.stroke();

        ctx.fillStyle = grad;
        ctx.fill();
      }

      if (!handheld) {
        ctx.strokeStyle = "rgba(255,255,255,0.46)";
        ctx.lineWidth = 0.36;
        ctx.beginPath();
        for (let j = 0; j < lines.length; j += 1) {
          const e = lines[j];
          if (e.ptCount < 2) continue;
          ctx.moveTo(e.ptsX[0], e.ptsY[0]);
          for (let k = 1; k < e.ptCount; k += 1) ctx.lineTo(e.ptsX[k], e.ptsY[k]);
        }
        ctx.stroke();
      }

      // 飘浮发光微尘（使用预渲染离屏贴图）
      const act = this.activeIndices;
      act.length = 0;
      for (let j = 0; j < ribbons.length; j += 1) {
        if (ribbons[j].on) act.push(j);
      }
      if (act.length) {
        for (const m of this.motes) {
          if (!reduce) m.u += dt * m.sp;
          if (m.u > 1 || m.j < 0 || !ribbons[m.j]?.on) {
            if (m.u > 1) m.u -= 1;
            m.j = act[(Math.random() * act.length) | 0];
          }
          const len = ribbons[m.j].len;
          const d0 = Math.max(0, tail - lines[m.j].r);
          if (len <= d0) continue;
          const d = d0 + m.u * (len - d0);
          const e1 = lines[m.j];
          const e2 = lines[m.j + 1];
          const k = Math.min(1, d / 90);
          const w1 = (0.4 + 2 * k) * Math.sin(((d - carry) / 22 - ft * 1.4) * 2 * Math.PI + e1.ph) + sway * k;
          const w2 = (0.4 + 2 * k) * Math.sin(((d - carry) / 22 - ft * 1.4) * 2 * Math.PI + e2.ph) + sway * k;
          const mx1 = e1.x + e1.ux * d - e1.uy * w1;
          const my1 = Y0 + e1.uy * d + e1.ux * w1;
          const mx2 = e2.x + e2.ux * d - e2.uy * w2;
          const my2 = Y0 + e2.uy * d + e2.ux * w2;
          const cx = mx1 + (mx2 - mx1) * m.v;
          const cy = my1 + (my2 - my1) * m.v;
          const rad = m.r * (0.65 + m.u * 0.7);
          ctx.globalAlpha = glowAlpha * Math.sin(Math.PI * m.u) * Math.min(1, len / 20);
          ctx.drawImage(this.moteSprite, cx - rad, cy - rad, rad * 2, rad * 2);
        }
      }

      ctx.restore();
      this.drained = go && s > 0.9;
      return true;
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
    const rainbowCanvas = document.getElementById("holoRainbowCanvas");
    const fx = document.getElementById("holoConfettiCanvas");
    const orb = pack?.querySelector(".holo-orb");
    const seriesEl = pack?.querySelector(".holo-pack-series");
    const replayBtn = document.getElementById("holoReplayBtn");
    const captionEl = document.getElementById("holoCaption");

    if (!modal || !stageEl || !scene || !pack || !flap || !hit || !ground || !fx || !orb) {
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
    // 精简卷曲撕条分片数：触屏 4 片、桌面 6 片，降低每帧 clip-path 与合成开销
    const K = handheld ? 4 : 6;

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
    const rainbow = new RainbowFlow({ handheld, reduce });
    const confetti = new ConfettiSystem(fx, { handheld, colors: [...BANDS, "#fff"] });

    let anchor = { y: 0, rz: 0, rx: 0, ry: 0, sq: 0 };
    const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, in: false, touch: false };

    let active = false;
    let openedOnce = false;
    let skinIdx = -1;
    let state = "enter";
    let settleTimer = null;
    let enterAt = 0;
    let jag = null;
    let maxTearY = 14;
    let fall = null;
    let fly = null;
    let drag = null;
    let wasDrag = false;
    let cards = [];
    // 页面会话内仅记录每张卡首次硬币快旋触发状态，重温撕包时清空
    const coinFlippedIds = new Set();
    let focusedIndex = -1;
    let leavingIndex = -1;
    let spreadAt = 0;
    let t = 0;
    let last = performance.now();
    let openedAt = 0;
    let blinkAt = 2.4;
    let nudgeAt = 4.6;
    let calm = false;
    let idleSince = 0;
    let rainbowCleared = true;
    // 统一在 resize 与初始化阶段缓存尺寸，彻底杜绝 rAF 热循环同步回流
    let VW = window.innerWidth || 390;
    let VH = window.innerHeight || 664;
    let PW = 260;
    let PH = 376;
    let CW = 210;
    let CH = 294;
    let rims = [];
    let plies = [];
    let allSprings = [];
    let lastPackShaderRx = 999;
    let lastPackShaderRy = 999;
    let lastTapAt = 0;
    let rafId = null;

    function rebuildSprings() {
      allSprings = [
        ...Object.values(P),
        ...Object.values(eye),
        tear.p,
        tear.th,
        tear.ph,
        squeeze,
        glow,
        ...rainbow.getGrowthSprings(),
      ];
      for (let i = 0; i < cards.length; i += 1) {
        const vals = Object.values(cards[i].p);
        for (let j = 0; j < vals.length; j += 1) allSprings.push(vals[j]);
      }
    }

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
      VW = window.innerWidth || 390;
      VH = window.innerHeight || 664;
      PW = pack.offsetWidth || 260;
      PH = pack.offsetHeight || 376;
      CW = PW * 0.84;
      CH = CW * 1.4;
      confetti.resize(VW, VH, window.devicePixelRatio);
      if (rainbowCanvas) {
        rainbowCanvas.width = Math.round(VW * confetti.dpr);
        rainbowCanvas.height = Math.round(VH * confetti.dpr);
        rainbowCleared = true;
      }
    }

    function fanOf(c) {
      return computeFanPose({
        slot: c.slot,
        count: cards.length,
        cardWidth: CW,
        vw: VW,
        vh: VH,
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
      leavingIndex = -1;
      rebuildSprings();
    }

    function wakeLoop() {
      idleSince = 0;
      calm = false;
      if (active && rafId === null) {
        last = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }
    }

    function computeCoinSpinDeg(spin, curTime) {
      const u = clamp((curTime - spin.start) / spin.dur, 0, 1);
      const ease = 1 - Math.pow(1 - u, 3.8);
      return spin.from + (spin.to - spin.from) * ease;
    }

    // 中途打断硬币快旋时归一化到 [-180, 180) 最短路径，绝不倒转多圈鬼畜
    function interruptCardSpin(c, curTime) {
      c.peek = null;
      if (c.coinSpin) {
        const curDeg = computeCoinSpinDeg(c.coinSpin, curTime);
        const norm = ((curDeg % 360) + 540) % 360 - 180;
        c.coinSpin = null;
        c.p.flip.set(0.42, 0.14);
        c.p.flip.x = norm;
        c.p.flip.v = 0;
      }
    }

    function updateCardCaptionAndA11y() {
      for (let i = 0; i < cards.length; i += 1) {
        const c = cards[i];
        const summary = c.flipped
          ? `${c.d.name}背面保障：${c.d.back.items.map((it) => `${it.title}，${it.desc}`).join("；")}。轻点翻回正面。`
          : `${c.d.name}，${c.d.caption}${i === focusedIndex ? "。轻点卡面可翻看背面。" : ""}`;
        c.el.setAttribute("aria-label", summary);
      }
      if (focusedIndex !== -1 && cards[focusedIndex]) {
        const cur = cards[focusedIndex];
        if (cur.flipped) {
          syncCaption("背面保障 · 轻点翻回正面，点空白处收起");
        } else if (!coinFlippedIds.has(cur.d.id)) {
          syncCaption(`${cur.d.caption} · 轻点卡片旋翻背面`);
        } else {
          syncCaption(`${cur.d.caption} · 轻点翻看背面`);
        }
      } else {
        syncCaption(DEFAULT_CAPTION);
      }
    }

    // 切位瞬间一次性锁定稳定层级与暗化遮罩，严禁在切位飞行中途反复跳变 z-index 或写父级 opacity
    function syncStableFocusLayers() {
      const tall = VH > VW * 1.15 || VW < 560;
      const anyFocus = focusedIndex !== -1;
      for (let idx = 0; idx < cards.length; idx += 1) {
        const c = cards[idx];
        const isFocus = idx === focusedIndex;
        const isLeaving = idx === leavingIndex;
        c.focused = isFocus;
        c.el.setAttribute("aria-pressed", String(isFocus));
        c.el.classList.toggle("is-focused", isFocus);
        c.el.classList.toggle("is-dimmed", anyFocus && !isFocus);
        const baseZ = c.phase === "orbit" || tall ? String(c.rank) : String(c.i + 1);
        const nextZ = isFocus ? "20" : isLeaving ? "12" : baseZ;
        if (nextZ !== c.lastZ) {
          c.lastZ = nextZ;
          c.el.style.zIndex = nextZ;
        }
      }
    }

    function setFocusedCard(index) {
      const prev = focusedIndex;
      focusedIndex = index;
      leavingIndex = prev !== -1 && prev !== index ? prev : -1;
      for (let i = 0; i < cards.length; i += 1) {
        const c = cards[i];
        c.until = -1;
        interruptCardSpin(c, t);
        c.flipped = false;
        if (c.phase === "spread") {
          for (const k in c.p) {
            if (k === "flip") c.p[k].set(0.42, 0.14);
            else c.p[k].set(0.36, 0.16);
          }
          c.p.flip.to = 0;
        }
      }
      // 尚未翻过面的卡片首次进 C 位后，安排一次克制的轻掀微晃邀请
      if (focusedIndex !== -1 && cards[focusedIndex] && !reduce && !coinFlippedIds.has(cards[focusedIndex].d.id)) {
        cards[focusedIndex].peek = { start: t + 0.28, dur: 0.54, peak: 15 };
      }
      syncStableFocusLayers();
      if (focusedIndex !== -1) {
        sound.lift(focusedIndex);
      }
      updateCardCaptionAndA11y();
      wakeLoop();
    }

    function toggleCardFlip(index) {
      const c = cards[index];
      if (!c || c.phase !== "spread") return;
      c.peek = null;
      if (c.coinSpin) {
        // 硬币快旋中途被点击打断，直接归回到正面最短路径
        interruptCardSpin(c, t);
        c.flipped = false;
        c.p.flip.to = 0;
        sound.flip(false);
      } else {
        c.flipped = !c.flipped;
        if (c.flipped && !reduce && !coinFlippedIds.has(c.d.id)) {
          // 每张卡仅首次从正面翻往背面触发 900° 硬币快旋定格
          coinFlippedIds.add(c.d.id);
          const startDeg = ((c.p.flip.x % 360) + 540) % 360 - 180;
          c.coinSpin = { start: t, dur: 0.82, from: startDeg, to: 900 };
          c.p.flip.x = startDeg;
          c.p.flip.to = 180;
          c.p.flip.v = 0;
          sound.coinFlip();
        } else {
          c.coinSpin = null;
          c.p.flip.set(0.42, 0.14);
          c.p.flip.to = c.flipped ? 180 : 0;
          sound.flip(c.flipped);
        }
      }
      vibrateLight(10);
      updateCardCaptionAndA11y();
      wakeLoop();
    }

    function spawnCards({ immediate = false } = {}) {
      clearCards();
      maxTearY = jag ? Math.max(...jag.map((q) => q[1])) : 14;

      cards = CARD_DATA.map((d, i) => {
        const el = buildCardElement(d);
        el.style.zIndex = String(CARD_DATA.length - i);
        if (!immediate) el.classList.add("is-flying");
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
          flipped: false,
          flipVis: false,
          backShown: false,
          coinSpin: null,
          peek: null,
          until: -1,
          hx: 0.5,
          hy: 0.5,
          kb: false,
          glad: false,
          up: false,
          landAt: immediate ? t - 1 : -10,
          rank: i + 1,
          lastZ: String(CARD_DATA.length - i),
          lastOp: "1",
          lastFoilRx: 999,
          lastFoilRy: 999,
          lastFoilA: -1,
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
            flip: 0,
          },
          0.55,
          0.22
        );
        c.p.flip.set(0.42, 0.14);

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

        const endCardTouch = (e) => {
          if (e.pointerType !== "mouse" && c.until > t) {
            c.until = t + 0.16;
            wakeLoop();
          }
        };
        el.addEventListener("pointerup", endCardTouch);
        el.addEventListener("pointercancel", endCardTouch);

        el.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state !== "spread") return;
          sound.wake();
          if (focusedIndex === i) {
            toggleCardFlip(i);
          } else {
            setFocusedCard(i);
            vibrateLight(8);
          }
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
      rebuildSprings();
    }

    function enterPack({ rotateSkin = false } = {}) {
      window.clearTimeout(settleTimer);
      reduce = reduceQuery.matches;
      handheld = handheldQuery.matches;
      if (rotateSkin) coinFlippedIds.clear();
      clearCards();
      confetti.clear();
      if (rainbowCanvas && !rainbowCleared) {
        const rctx = rainbowCanvas.getContext("2d");
        rctx?.setTransform(1, 0, 0, 1, 0, 0);
        rctx?.clearRect(0, 0, rainbowCanvas.width, rainbowCanvas.height);
        rainbowCleared = true;
      }
      syncChromeForPhase("pack");

      state = "enter";
      enterAt = t;
      lastPackShaderRx = 999;
      lastPackShaderRy = 999;
      skinIdx = rotateSkin ? (skinIdx + 1) % SKINS.length : 0;
      const chosen = SKINS[skinIdx];
      if (seriesEl) seriesEl.textContent = chosen[0];
      pack.style.setProperty("--holo-pack", chosen[1]);
      applyPackLighting(pack.style);

      const generated = generateTearPath();
      jag = generated.jag;
      maxTearY = Math.max(...jag.map((q) => q[1]));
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
      flap.style.display = "";
      flap.style.transform = "";
      pack.style.display = "";
      pack.style.visibility = "";
      if (flow) flow.style.display = "none";
      pack.classList.remove("is-held", "is-hurt", "is-tug");
      scene.classList.remove("is-flat");

      rainbow.sprout(PW, PH, VW, VH);
      rebuildSprings();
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
      for (const s of Object.values(P)) s.set(0.52, 0.24);

      if (!reduce) {
        P.x.x = VW * 0.62;
        P.y.x = -50;
        P.ry.x = -200;
        P.rz.x = 16;
      }

      settleTimer = window.setTimeout(() => {
        if (active && state === "enter") state = "idle";
      }, reduce ? 0 : 750);

      wakeLoop();
    }

    function showSpreadDirectly() {
      window.clearTimeout(settleTimer);
      reduce = reduceQuery.matches;
      confetti.clear();
      if (rainbowCanvas && !rainbowCleared) {
        const rctx = rainbowCanvas.getContext("2d");
        rctx?.setTransform(1, 0, 0, 1, 0, 0);
        rctx?.clearRect(0, 0, rainbowCanvas.width, rainbowCanvas.height);
        rainbowCleared = true;
      }
      pack.style.display = "none";
      pack.style.visibility = "hidden";
      if (flow) flow.style.display = "none";
      flap.className = "holo-flap";
      flap.style.display = "none";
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
        pack.style.display = "none";
        pack.style.visibility = "hidden";
        if (flow) flow.style.display = "none";
        flap.className = "holo-flap";
        flap.style.display = "none";
      } else {
        fly = {
          x: 0,
          y: 0,
          vx: tear.dir * 260,
          vy: -2050,
          th: tear.th.x,
          vth: 520,
          ph: tear.ph.x,
          vph: -320,
        };
        P.y.v += 320;
        P.rz.v -= tear.dir * 40;
        confetti.burst({ vw: VW, yAtFn: (x) => yAtTear(jag, x) });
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
      const pose = computeOrbitPose({ card: c, t, vw: VW, vh: VH });
      p.x.x = pose.x;
      p.y.x = pose.y;
      p.z.x = pose.z;
      p.rz.x = pose.rz;
      p.ry.x = pose.ry;
      p.rx.x = pose.rx;
      if (pose.done) {
        c.phase = "spread";
        // 卡片落位后移除飞行期冻结类，采用利落弹簧参数并平滑点亮全息光膜
        c.el.classList.remove("is-flying");
        c.el.classList.add("is-out");
        for (const k in p) {
          if (k === "flip") p[k].set(0.42, 0.14);
          else p[k].set(0.36, 0.16);
        }
        sound.land(c.d.id, c.slot);
      }
    }

    function frame(now) {
      if (!active) {
        rafId = null;
        return;
      }

      if (handheld && calm && now - last < 28) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      t += dt;

      // 卡袋入场到后半段（220ms 后）提前放开接管，防止心急用户第一划扑空
      if (state === "enter" && !reduce && t - enterAt >= 0.22) {
        window.clearTimeout(settleTimer);
        state = "idle";
      }

      const vw = VW;
      const vh = VH;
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

        if (t > blinkAt) {
          blinkAt = t + rand(2.2, 5.5);
          if (motion && !held) blinkEyes(mascotEyes);
        }

        const dx = pointer.x - (vw / 2 + P.x.x);
        const dy = pointer.y - (vh / 2 + P.y.x - PH * 0.02);
        const dl = Math.hypot(dx, dy) || 1;
        const k = pointer.in ? Math.min(1, dl / 260) * PW * 0.014 : 0;
        eye.x.to = (dx / dl) * k;
        eye.y.to = (dy / dl) * k;
      }

      stepSprings(allSprings, dt);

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
        if (Math.abs(dp) > 0.0002 || Math.abs(tear.p.v) > 0.001) doClips(p);
        const draft = drag ? 0 : motion * (Math.sin(t * 5.3) + Math.sin(t * 8.7) * 0.5);
        flap.style.transform = `rotateZ(${(tear.th.x + draft) * tear.dir}deg) rotateX(${tear.ph.x + draft * 1.5}deg)`;
        if (p > 0.985 && tear.p.to >= 1) {
          openPack();
        } else if (tear.p.to === 0 && !drag && p <= 0.028) {
          // 轻微误触松手弹回零点后，立即复位遮罩避免半截残影
          tear.p.x = tear.last = tear.p.v = 0;
          for (const s of bodyEls) s.style.clipPath = "";
          bodyLip.style.clipPath = "";
          for (const s of plies) {
            s.el.hidden = true;
            s.done = false;
          }
          flap.className = "holo-flap";
          flap.style.transform = "";
        }
      }

      glow.to =
        (state === "idle" && tear.p.x > 0) ||
        ((state === "open" || state === "spread") && !reduce && !rainbow.isDrained())
          ? 1
          : 0;

      if (fly) {
        fly.vy += 2600 * dt;
        fly.x += fly.vx * dt;
        fly.y += fly.vy * dt;
        fly.th += fly.vth * dt;
        fly.ph += fly.vph * dt;
        flap.style.transform = `translate3d(${fly.x}px,${fly.y}px,0) rotateZ(${fly.th * tear.dir}deg) rotateX(${fly.ph}deg)`;
        if (t - openedAt > 0.62 || fly.y < -vh * 0.72) {
          fly = null;
          flap.className = "holo-flap";
          flap.style.display = "none";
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

      if (pack.style.display !== "none" && pack.style.visibility !== "hidden") {
        const fy = fall ? fall.y : 0;
        pack.style.transform = `translate3d(${P.x.x}px,${P.y.x + fy}px,0) rotateX(${P.rx.x}deg) rotateY(${P.ry.x}deg) rotateZ(${P.rz.x}deg) scale3d(${1 + 0.03 * squeeze.x},${1 - 0.06 * squeeze.x},1)`;
        if (!fall && (state === "enter" || state === "idle")) {
          if (Math.abs(P.rx.x - lastPackShaderRx) > 0.25 || Math.abs(P.ry.x - lastPackShaderRy) > 0.25) {
            lastPackShaderRx = P.rx.x;
            lastPackShaderRy = P.ry.x;
            applyPackShaderVars(pack.style, P.rx.x, P.ry.x);
          }
          for (const el of mascotPupils) el.style.transform = `translate(${eye.x.x}px,${eye.y.x}px)`;
        }
        // 退场卡袋一离开可视底部立刻彻底撤出渲染树，避免与出场三卡争抢 GPU
        if (fy > vh * 0.62 + PH * 0.55) {
          pack.style.display = "none";
          pack.style.visibility = "hidden";
        }
      }

      if (!fall) {
        anchor = { y: P.y.x, rz: P.rz.x, rx: P.rx.x, ry: P.ry.x, sq: squeeze.x };
      } else if (Math.abs(anchor.rz) + Math.abs(anchor.rx) + Math.abs(anchor.sq) > 0.01) {
        const k = Math.exp(-dt / 0.05);
        anchor.rz *= k;
        anchor.rx *= k;
        anchor.ry *= k;
        anchor.sq *= k;
      }

      if (pack.style.display !== "none") {
        ground.style.transform = `translate3d(${P.x.x}px,${-vh * 0.025 + PH / 2 + 24}px,0) scale(${1 - (P.y.x + vh * 0.025) / 300})`;
        ground.style.opacity =
          state === "enter" || state === "idle"
            ? String(clamp(1 - Math.abs(P.x.x) / 300, 0, 1))
            : fall
              ? String(clamp(1 - fall.y / 160, 0, 1))
              : "0";
      } else if (ground.style.opacity !== "0") {
        ground.style.opacity = "0";
      }

      if (state === "open" && !spreadAt && reduce) {
        spreadAt = t;
        scene.classList.add("is-flat");
      }
      if (state === "open" && !spreadAt && !reduce && cards.every((c) => c.phase === "shot")) {
        const mouth = P.y.x + (fall ? fall.y : 0) + PH * (maxTearY / 100 - 0.5);
        const chRef = PW * 1.176;
        if (cards.every((c) => c.p.y.x + chRef * 0.36 < mouth)) unwindCards();
      }

      for (let i = 0; i < cards.length; i += 1) {
        if (cards[i].phase === "orbit") orbitCard(cards[i]);
      }

      // 零分配计算 3 张卡片 Z 序排名
      if (cards.length === 3) {
        const z0 = cards[0].p.z.x;
        const z1 = cards[1].p.z.x;
        const z2 = cards[2].p.z.x;
        cards[0].rank = 1 + (z0 > z1 ? 1 : 0) + (z0 > z2 ? 1 : 0);
        cards[1].rank = 1 + (z1 >= z0 ? 1 : 0) + (z1 > z2 ? 1 : 0);
        cards[2].rank = 1 + (z2 >= z0 ? 1 : 0) + (z2 >= z1 ? 1 : 0);
      }

      const tall = vh > vw * 1.15 || vw < 560;

      let cardsMoving = false;
      const idleSwing = handheld ? 0 : motion;

      for (let i = 0; i < cards.length; i += 1) {
        const c = cards[i];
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
          if (motion && !handheld && t > c.blinkAt) {
            c.blinkAt = t + rand(2.2, 5.5);
            blinkEyes(c.eyes, Math.random() < 0.25 ? 2 : 1);
          }

          const anyFocused = focusedIndex !== -1;
          const tiltActive = c.hover || activeTouch;
          if (c.focused) {
            const maxZoom = Math.min((vw - 48) / CW, (vh - 190) / CH);
            p.x.to = 0;
            p.y.to = -vh * 0.092;
            // 移动端适度收敛 Z 轴景深与放大倍数，杜绝超高倍纹理重栅格化抖动
            p.z.to = handheld ? 64 : 120;
            p.rz.to = 0;
            p.s.to = clamp(handheld ? maxZoom * 0.94 : maxZoom, f.s * 1.08, handheld ? f.s * 1.22 : f.s * 1.26);
            p.rx.to = tiltActive ? (0.5 - c.hy) * 28 : handheld ? 1.5 : Math.cos(w * 0.9) * 3.5 * idleSwing;
            p.ry.to = tiltActive ? (c.hx - 0.5) * 32 : handheld ? -2 : Math.sin(w) * 7 * idleSwing;
          } else {
            p.x.to = f.x;
            p.y.to = f.y + (on ? -12 : Math.sin(w * 1.2) * 4 * idleSwing);
            p.z.to = anyFocused ? f.z - (handheld ? 28 : 56) : f.z + (on ? 68 : 0);
            p.rz.to = on ? f.rz * 0.3 : f.rz;
            p.s.to = anyFocused ? f.s * 0.88 : f.s;
            p.rx.to = on ? (0.5 - c.hy) * 32 : Math.cos(w * 0.9) * 4 * idleSwing;
            p.ry.to = on ? (c.hx - 0.5) * 36 : Math.sin(w) * 7 * idleSwing;
          }
        }

        const loose = c.phase === "spread" || c.phase === "orbit";
        const rx = loose ? p.rx.x - clamp(p.y.v * 0.006, -8, 8) : P.rx.x;
        const ry = loose ? p.ry.x + clamp(p.x.v * 0.008, -12, 12) : P.ry.x;
        let flipDeg = p.flip ? p.flip.x : 0;
        let zBoost = 0;
        let sBoost = 1;
        let rxBoost = 0;

        if (c.coinSpin) {
          const u = clamp((t - c.coinSpin.start) / c.coinSpin.dur, 0, 1);
          const ease = 1 - Math.pow(1 - u, 3.8);
          flipDeg = c.coinSpin.from + (c.coinSpin.to - c.coinSpin.from) * ease;
          const arc = Math.sin(Math.PI * Math.pow(u, 0.72));
          zBoost = arc * (handheld ? 22 : 34);
          sBoost = 1 + arc * 0.055;
          rxBoost = arc * 6;
          if (u >= 1) {
            c.coinSpin = null;
            p.flip.x = 180;
            p.flip.to = 180;
            p.flip.v = 0;
            flipDeg = 180;
          }
        } else if (c.peek) {
          if (t >= c.peek.start) {
            const pu = (t - c.peek.start) / c.peek.dur;
            if (pu >= 1) {
              c.peek = null;
            } else {
              flipDeg += Math.pow(Math.sin(Math.PI * pu), 1.35) * c.peek.peak;
            }
          }
        }

        c.el.style.transform = `translate3d(${p.x.x}px,${p.y.x}px,${p.z.x + zBoost}px) rotateZ(${p.rz.x}deg) rotateX(${rx + rxBoost}deg) rotateY(${ry + flipDeg}deg) scale(${p.s.x * sBoost})`;

        // 360° 周期归一化正反面显隐切换：确保 2.5 圈旋转中正反 0 穿模、0 镂空
        const normFlip = ((flipDeg % 360) + 360) % 360;
        const backShown = normFlip > 88 && normFlip < 272;
        const flipVis = Boolean(c.coinSpin) || p.flip.to > 0 || (normFlip > 2 && normFlip < 358);
        if (flipVis !== c.flipVis) {
          c.flipVis = flipVis;
          c.el.classList.toggle("is-flip-visible", flipVis);
        }
        if (backShown !== c.backShown) {
          c.backShown = backShown;
          c.el.classList.toggle("is-back-shown", backShown);
        }

        if (loose) c.up = c.focused || c.hover || t < c.until || c.kb || (c.up && p.z.x > c.f.z + 24);
        // 有焦点或有卡片正在退回时保持同步一次性确定的层级，只在无焦点静态态允许悬停微抬
        if (focusedIndex === -1 && leavingIndex === -1) {
          const nextZ = c.up ? "15" : c.phase === "orbit" || tall ? String(c.rank) : String(c.i + 1);
          if (nextZ !== c.lastZ) {
            c.lastZ = nextZ;
            c.el.style.zIndex = nextZ;
          }
        }

        // 检测是否所有卡片弹簧、硬币快旋与微晃邀约都已收敛
        if (
          c.phase !== "spread" ||
          Boolean(c.coinSpin) ||
          Boolean(c.peek) ||
          Math.abs(p.x.to - p.x.x) > 0.15 ||
          Math.abs(p.y.to - p.y.x) > 0.15 ||
          Math.abs(p.z.to - p.z.x) > 0.2 ||
          Math.abs(p.s.to - p.s.x) > 0.002 ||
          Math.abs(p.rx.to - p.rx.x) > 0.15 ||
          Math.abs(p.ry.to - p.ry.x) > 0.15 ||
          Math.abs(p.flip.to - flipDeg) > 0.25 ||
          Math.abs(p.x.v) > 0.8 ||
          Math.abs(p.y.v) > 0.8 ||
          Math.abs(p.rx.v) > 0.8 ||
          Math.abs(p.ry.v) > 0.8 ||
          Math.abs(p.flip.v) > 1.2
        ) {
          cardsMoving = true;
        }

        // 仅在卡片落位 spread 且正面朝前时写入纯合成变换变量并节流，飞行期与背面态完全冻结
        if (c.phase === "spread" && !c.backShown) {
          const a = reduce ? 1 : clamp((t - c.landAt) / 0.24, 0, 1);
          if (a && (!handheld || c.up || a < 1 || focusedIndex !== -1 || cardsMoving)) {
            if (
              Math.abs(rx - c.lastFoilRx) > 0.15 ||
              Math.abs(ry - c.lastFoilRy) > 0.15 ||
              Math.abs(a - c.lastFoilA) > 0.02
            ) {
              c.lastFoilRx = rx;
              c.lastFoilRy = ry;
              c.lastFoilA = a;
              applyCardFoilVars(c.face.style, rx, ry, a);
            }
          }
        }
      }

      if (!cardsMoving && leavingIndex !== -1) {
        leavingIndex = -1;
        syncStableFocusLayers();
      }

      if (state === "open" && spreadAt && t > spreadAt + (reduce ? 0.08 : TEAR_CONSTANTS.ORBIT + 0.04)) {
        state = "spread";
        syncChromeForPhase("spread");
      }

      // 彩虹光流独立绘制在后方层 #holoRainbowCanvas，仅在真正清零瞬间 clearRect 一次
      if (rainbowCanvas) {
        if (glow.x > 0.003 || glow.to) {
          rainbow.pourAndDraw({
            rainbowCanvas,
            dpr: confetti.dpr,
            dt,
            t,
            openedAt,
            state,
            tear,
            anchor,
            px: P.x.x,
            pw: PW,
            ph: PH,
            vw,
            vh,
            glowAlpha: clamp(glow.x, 0, 1),
          });
          rainbowCleared = false;
        } else if (!rainbowCleared) {
          const rctx = rainbowCanvas.getContext("2d");
          rctx?.setTransform(1, 0, 0, 1, 0, 0);
          rctx?.clearRect(0, 0, rainbowCanvas.width, rainbowCanvas.height);
          rainbowCleared = true;
        }
      }
      confetti.clearFrame();
      confetti.step({
        dt,
        vw,
        vh,
        ph: PH,
        yAtFn: (x) => yAtTear(jag, x),
        onStageFn: (lx, ly, lz) =>
          projectOnStage({ lx, ly, lz, pw: PW, ph: PH, pose: P, fallY: fall ? fall.y : 0 }),
      });

      const hasPointerHold = cards.some((c) => c.hover || t < c.until || c.kb);
      calm =
        (state === "spread" && !confetti.hasActiveBits() && !cardsMoving && rainbowCleared && !hasPointerHold) ||
        (state === "idle" && !drag && !tear.p.x);

      const canSleepInFocus = handheld || !motion || (focusedIndex === -1 && !pointer.in);
      if (calm && canSleepInFocus && (!motion || state !== "spread" || t > spreadAt + TEAR_CONSTANTS.ORBIT + 0.45)) {
        if (!idleSince) idleSince = now;
        const sleepDelay = handheld && state === "spread" ? 320 : 2000;
        if (now - idleSince > sleepDelay) {
          rafId = null;
          return;
        }
      } else {
        idleSince = 0;
      }

      rafId = window.requestAnimationFrame(frame);
    }

    // ---------- 交互绑定（全袋面高敏双向划撕 + 220ms 提前接管 + 防 Safari 抢夺） ----------
    function triggerTapOpen() {
      if (state === "enter") {
        window.clearTimeout(settleTimer);
        state = "idle";
      }
      if (state !== "idle") return;
      sound.wake();
      if (!tear.p.to) tear.dir = Math.random() < 0.5 ? -1 : 1;
      startTear();
      finishTear(tear.p.to ? 0.18 : 0.42);
    }

    function onHitPointerDown(e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault?.();
      if (drag && hit.hasPointerCapture?.(drag.id)) {
        try {
          hit.releasePointerCapture(drag.id);
        } catch (_) {}
      }
      wasDrag = false;
      sound.wake();
      if (state === "enter") {
        window.clearTimeout(settleTimer);
        state = "idle";
        squeeze.v -= 6;
        for (const s of Object.values(P)) s.set(0.28, 0.25);
      }
      if (state !== "idle") return;
      try {
        hit.setPointerCapture?.(e.pointerId);
      } catch (_) {}
      sound.grab();
      const nowMs = performance.now();
      drag = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        lastX: e.clientX,
        lastT: nowMs,
        vx: 0,
        p0: tear.p.to,
        moved: false,
        dy: 0,
        k: 0,
      };
      wakeLoop();
    }

    function letGo(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const curDrag = drag;
      if (hit.hasPointerCapture?.(curDrag.id)) {
        try {
          hit.releasePointerCapture(curDrag.id);
        } catch (_) {}
      }
      wasDrag = curDrag.moved;
      drag = null;
      if (state !== "idle") return;

      // 几乎未位移视为轻点：不依赖延迟原生 click，直接干脆自动撕开
      if (!curDrag.moved) {
        lastTapAt = performance.now();
        triggerTapOpen();
        return;
      }

      const fastFlick = Math.abs(curDrag.vx) >= 420;
      const isCancel = e?.type === "pointercancel" || e?.type === "lostpointercapture";
      // 降低完成门槛：划过 >= 26% 宽度或具备甩手横向速度即干脆一撕到底
      if (tear.p.to >= 0.26 || fastFlick || (isCancel && tear.p.to >= 0.18)) {
        if (tear.p.to === 0) {
          const dxTotal = (e?.clientX ?? curDrag.lastX) - curDrag.x0;
          tear.dir = (Math.abs(curDrag.vx) >= 120 ? curDrag.vx : dxTotal) < 0 ? -1 : 1;
          startTear();
        }
        finishTear(0.18);
        return;
      }

      // 拉动太短且慢时迅速弹回，并将目标进度清零避免半撕残影卡死
      if (pack.classList.contains("is-hurt")) sound.phew();
      else sound.boing();
      pack.classList.remove("is-held", "is-hurt", "is-tug");
      tear.p.set(0.14);
      tear.p.to = 0;
      tear.th.to = 0;
      tear.ph.to = 0;
      wakeLoop();
    }

    function onHitPointerMove(e) {
      if (e.pointerId !== drag?.id || state !== "idle") return;
      if (e.pointerType === "mouse" && !e.buttons) {
        letGo(e);
        return;
      }
      e.preventDefault?.();

      const nowMs = performance.now();
      const dtMs = Math.max(4, nowMs - drag.lastT);
      const instVx = (e.clientX - drag.lastX) / (dtMs / 1000);
      drag.vx = drag.vx * 0.35 + instVx * 0.65;
      drag.lastX = e.clientX;
      drag.lastT = nowMs;

      const dx = e.clientX - drag.x0;
      let dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        tear.p.set(0.08);
        pack.classList.add("is-tug");
      }

      // 放宽斜向手势容忍度（|dx| >= |dy| * 0.42）且支持双向自由划撕
      if (tear.p.to === 0) {
        drag.dy = dy;
        const horizReady = Math.abs(dx) >= 6 && Math.abs(dx) >= Math.abs(dy) * 0.42;
        const flickReady = Math.abs(drag.vx) >= 420 && Math.abs(dx) >= 4;
        if (!horizReady && !flickReady) return;
        tear.dir = dx < 0 ? -1 : 1;
        drag.x0 = e.clientX - tear.dir * 6;
        drag.y0 = e.clientY;
        dy = 0;
      }

      startTear();
      const spanPx = Math.max(120, PW * 0.62);
      const curDx = e.clientX - drag.x0;
      const forward = drag.p0 > 0 ? Math.abs(curDx) : curDx * tear.dir;
      tear.p.to = clamp(drag.p0 + Math.max(0, forward) / spanPx, tear.p.to, 1);
      tear.th.to = 6 + tear.p.to * 14 + clamp(-dy * 0.16, -6, 22);
      tear.ph.to = -(8 + tear.p.to * 22) - clamp(-dy * 0.2, 0, 24);
      drag.k = (drag.k || 0) + ((clamp(dy / Math.max(50, Math.abs(curDx)), -0.7, 0.7) * PW) / PH - (drag.k || 0)) * 0.3;
      steerTearPath(jag, tear.dir, tear.p.x, drag.k);
      wakeLoop();
    }

    function onHitClick(e) {
      if (e.detail && performance.now() - lastTapAt < 450) {
        return;
      }
      if (wasDrag && e.detail) {
        wasDrag = false;
        return;
      }
      if (state === "enter" && (reduce || t - enterAt >= 0.22 || e.detail === 0)) {
        window.clearTimeout(settleTimer);
        state = "idle";
      }
      if (state !== "idle") return;
      triggerTapOpen();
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
      rainbow.fit(PW, PH, VW, VH);
      if (state === "idle" && tear.p.x > 0) doClips(Math.min(1, tear.p.x));
      cards.forEach((c) => {
        c.f = fanOf(c);
      });
      wakeLoop();
    }

    hit.addEventListener(
      "touchstart",
      (e) => {
        if (active && (state === "idle" || state === "enter")) e.preventDefault();
      },
      { passive: false }
    );
    hit.addEventListener("pointerdown", onHitPointerDown);
    hit.addEventListener("pointermove", onHitPointerMove);
    hit.addEventListener("pointerup", letGo);
    hit.addEventListener("pointercancel", letGo);
    hit.addEventListener("lostpointercapture", letGo);
    hit.addEventListener("click", onHitClick);

    // 舞台底图区域作为大面积兜底捕手：防止卡袋进场侧转时触摸落空导致划不动
    function isInsideExpandedPack(clientX, clientY) {
      const cx = VW / 2 + P.x.x * 0.45;
      const cy = VH / 2 + P.y.x;
      return Math.abs(clientX - cx) <= PW * 0.72 + 28 && Math.abs(clientY - cy) <= PH * 0.62 + 32;
    }

    stageEl.addEventListener("pointerdown", (e) => {
      if (e.target === hit) return;
      if ((state === "idle" || state === "enter") && isInsideExpandedPack(e.clientX, e.clientY)) {
        onHitPointerDown(e);
      }
    });
    stageEl.addEventListener("pointermove", (e) => {
      trackPointer(e);
      if (e.target !== hit && drag && e.pointerId === drag.id) {
        onHitPointerMove(e);
      }
    });
    stageEl.addEventListener("pointerup", (e) => {
      if (e.target !== hit && drag && e.pointerId === drag.id) letGo(e);
    });
    stageEl.addEventListener("pointercancel", (e) => {
      if (e.target !== hit && drag && e.pointerId === drag.id) letGo(e);
    });
    stageEl.addEventListener("pointerleave", () => {
      pointer.in = false;
    });
    stageEl.addEventListener("click", (e) => {
      if (state === "spread" && focusedIndex !== -1) {
        setFocusedCard(-1);
        return;
      }
      if (e.target !== hit && (state === "idle" || state === "enter") && isInsideExpandedPack(e.clientX, e.clientY)) {
        onHitClick(e);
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
        // 关闭弹窗或 Esc 退出时自动复位翻面与 C 位态，确保下次打开洁净正面登场
        focusedIndex = -1;
        leavingIndex = -1;
        for (let i = 0; i < cards.length; i += 1) {
          const c = cards[i];
          interruptCardSpin(c, t);
          c.flipped = false;
          c.flipVis = false;
          c.backShown = false;
          if (c.p?.flip) c.p.flip.x = c.p.flip.to = c.p.flip.v = 0;
          c.el.classList.remove("is-back-shown", "is-flip-visible");
        }
        if (cards.length) {
          syncStableFocusLayers();
          updateCardCaptionAndA11y();
        }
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
