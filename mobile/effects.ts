import { liveEffects, type EventCue, type Theme } from '../shared/model.js';
import { clamp, effectPhase } from '../shared/clock.js';

type Pen = CanvasRenderingContext2D;
const PI = Math.PI,
  tw = PI * 2;
const sin = Math.sin,
  cos = Math.cos;
const seed = (n: number) => {
  const k = sin(n * 113.235 + 19.87) * 8785.41;
  return k - Math.floor(k);
};
const smooth = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const ramp = (t: number) => smooth(t * 7) * smooth((1 - t) * 4.2);
const alpha = (hex: string, a: number) =>
  hex +
  Math.floor(255 * clamp(a, 0, 1))
    .toString(16)
    .padStart(2, '0');

function glow(c: Pen, x: number, y: number, r: number, color: string, opacity = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(color, opacity));
  g.addColorStop(0.4, alpha(color, opacity * 0.38));
  g.addColorStop(1, alpha(color, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function star(c: Pen, x: number, y: number, r: number, tint: string) {
  c.fillStyle = tint;
  c.beginPath();
  c.moveTo(x, y - r);
  for (let k = 0; k < 4; k++)
    c.quadraticCurveTo(x, y, x + cos((k * PI) / 2) * r, y + sin((k * PI) / 2) * r);
  c.fill();
}
function streak(c: Pen, x: number, y: number, dx: number, dy: number, col: string, w: number) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + dx, y + dy);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}

/** Cache only individual quills. The joints, flight paths and articulated poses stay live. */
const vanes = new Map<number, HTMLCanvasElement>();
function vane(dark: boolean, detail: boolean) {
  const key = Number(dark) * 2 + Number(detail);
  const cached = vanes.get(key);
  if (cached) return cached;
  const tile = document.createElement('canvas');
  tile.width = 108;
  tile.height = 416;
  const c = tile.getContext('2d')!;
  c.translate(54, 32);
  c.scale(52, 376);
  const g = c.createLinearGradient(-0.8, 0, 0.9, 0.3);
  const palette = dark
    ? ['#fe8560', '#38142d', '#0c0b24', '#3a244e', '#a9576e']
    : ['#ffdb96', '#ffffef', '#fffef9', '#c7d7fa', '#697fc7'];
  palette.forEach((k, i) => g.addColorStop(i / 4, k));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(-0.64, 0.22, -0.88, 0.61, -0.19, 0.93);
  c.lineTo(0.03, 0.83);
  c.lineTo(-0.1, 0.95);
  c.quadraticCurveTo(0.08, 0.99, 0.36, 1);
  c.bezierCurveTo(1.08, 0.63, 0.64, 0.27, 0, 0);
  c.fill();
  c.strokeStyle = dark ? '#fe886287' : '#fffaead9';
  c.lineWidth = 0.033;
  c.beginPath();
  c.moveTo(-0.03, -0.04);
  c.quadraticCurveTo(-0.02, 0.64, 0.36, 0.98);
  c.stroke();
  if (detail)
    for (let j = 1; j < 24; j++) {
      const a = 0.035 + j * 0.035;
      c.lineWidth = 0.006;
      c.strokeStyle = dark ? '#ef99af42' : '#6c81ca36';
      c.beginPath();
      c.moveTo(0.29 * a * a, a);
      c.quadraticCurveTo(0.3, a + 0.03, 0.5 * sin(a * 3) + 0.11, a + 0.12);
      c.stroke();
      c.strokeStyle = dark ? '#0c061a66' : '#ffffffaa';
      c.beginPath();
      c.moveTo(0.29 * a * a, a);
      c.quadraticCurveTo(-0.1, a + 0.04, -0.41 * sin(a * 3), a + 0.1);
      c.stroke();
    }
  vanes.set(key, tile);
  return tile;
}
function feather(
  c: Pen,
  x: number,
  y: number,
  width: number,
  length: number,
  rotation: number,
  dark: boolean,
  side: number,
  detail = false,
) {
  c.save();
  c.translate(x, y);
  c.rotate(rotation);
  c.scale(side, 1);
  c.drawImage(
    vane(dark, detail),
    (-width * 54) / 52,
    (-length * 32) / 376,
    (width * 108) / 52,
    (length * 416) / 376,
  );
  c.restore();
}

/** Two articulated wings, with a distinct shoulder, wrist, primaries and secondary fan. */
function wings(c: Pen, p: number, dark: boolean, col: string) {
  const t = smooth(p * 3.7),
    close = smooth((p - 0.63) * 2.7);
  const spread = dark ? 0.96 - 0.9 * smooth(p * 1.33) : 0.14 + 0.86 * t - 0.24 * close;
  const lift = dark ? 135 * p * p : -44 * t + 22 * close;
  const featherLight = dark ? '#ec6543' : '#fff4c9';
  glow(c, 500, 135 + lift, 400, dark ? '#e53938' : col, 0.33);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(500 + side * 36, 268 + lift);
    c.scale(side, 1);
    const beat = sin((p * 2.4 + 0.07) * tw);
    // The elbow rises first, the wrist follows with a small phase lag.
    const elbowX = 96 * spread + 42,
      elbowY = -116 * spread + 12 * beat;
    const wristX = elbowX + 139 * spread,
      wristY = elbowY - 9 + 25 * sin(p * tw * 2.4);
    const secondaryX = wristX + 34 * spread;
    const sweep = (1 - spread) * 0.88;
    const body = c.createLinearGradient(0, -95, 190, 110);
    body.addColorStop(0, dark ? '#382139' : '#ffffef');
    body.addColorStop(1, dark ? '#12091c' : '#bfcdf6');
    c.fillStyle = body;
    c.save();
    c.globalAlpha *= 0.73;
    c.beginPath();
    c.moveTo(-15, 3);
    c.bezierCurveTo(34, -20, elbowX - 20, elbowY - 76, elbowX + 38, elbowY - 50);
    c.quadraticCurveTo(wristX, elbowY - 21, secondaryX, wristY);
    c.quadraticCurveTo(wristX, wristY + 85, elbowX, 38);
    c.quadraticCurveTo(12, 70, -15, 3);
    c.fill();
    c.restore();
    for (let i = 0; i < 13; i++) {
      const u = i / 12,
        L = 262 - 148 * u + 18 * sin(PI * u);
      const theta = -2.11 + u * 1.36 + sweep + beat * 0.05 * u;
      feather(c, wristX - 18 * u, wristY + 15 * u, 30 - 8 * u, L, theta, dark, 1, true);
    }
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      feather(
        c,
        elbowX + u * (wristX - elbowX),
        elbowY - 29 + 30 * u,
        32,
        170 + 23 * sin(u * PI),
        -0.33 - 0.79 * u + sweep * 0.42,
        dark,
        1,
      );
    }
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      feather(
        c,
        u * (elbowX + 24),
        elbowY * u - 33,
        29,
        100 + 37 * u,
        -0.68 + 0.27 * u + sweep * 0.36,
        dark,
        1,
        true,
      );
    }
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      feather(
        c,
        u * elbowX + 12,
        elbowY * u - 28 - 8 * sin(u * PI),
        18,
        56 + 24 * u,
        -1.07 + 0.43 * u,
        dark,
        1,
      );
    }
    c.restore();
  }
  if (!dark) {
    const y = 62 + lift * 0.3 + 14 * sin(p * tw);
    c.save();
    c.translate(500, y);
    c.rotate(-0.09);
    c.shadowBlur = 16;
    c.shadowColor = '#fff1bc';
    c.strokeStyle = '#fffadd';
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(0, 0, 76 * t, 12 * t, 0, 0, tw);
    c.stroke();
    c.restore();
  } else {
    for (let i = 0; i < 7; i++) {
      const a = (i * tw) / 7 - 0.5 + p * 0.67;
      c.lineWidth = 3;
      c.strokeStyle = '#ff925d';
      c.beginPath();
      c.ellipse(
        500 + cos(a) * p * p * 140,
        90 + sin(a) * p * p * 65 + lift,
        72,
        13,
        0.1 + sin(i) * p,
        a,
        a + 0.68,
      );
      c.stroke();
    }
  }
  for (let j = 0; j < 24; j++) {
    const a = seed(j + 22),
      b = seed(j + 41),
      u = (p + 0.8 * b) % 1;
    const x = 500 + (j % 2 ? -1 : 1) * (82 + 410 * a) + sin(u * tw + j) * 34;
    const y = dark ? -90 + 620 * u * u : 455 - 498 * u;
    c.save();
    c.globalAlpha *= ramp(u);
    feather(c, x, y, 6 + 11 * b, 29 + 55 * b, u * (dark ? 6 : 4) + j, dark, j % 2 ? -1 : 1);
    c.restore();
  }
  for (let j = 0; j < 50; j++) {
    const t = (p + seed(j)) % 1;
    star(c, seed(j + 8) * 1000, (dark ? 1 - t : t) * 455, 2 + 6 * seed(j + 49) * sin(t * PI), featherLight);
  }
}

function sky(c: Pen, p: number, col: string) {
  for (let i = 0; i < 22; i++) {
    const q = clamp((p - seed(i) * 0.5) * 1.88, 0, 1);
    const x = seed(i + 1) * 1200 + 200 - 580 * q,
      y = seed(i + 2) * 320 - 160 + 430 * q;
    const g = c.createLinearGradient(x, y, x + 168, y - 124);
    g.addColorStop(0, col);
    g.addColorStop(1, alpha(col, 0));
    c.save();
    c.globalAlpha *= sin(q * PI);
    c.strokeStyle = g;
    c.lineWidth = 1 + 3 * seed(i);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 168, y - 124);
    c.stroke();
    star(c, x, y, 4 + (i % 6), '#fffcee');
    c.restore();
  }
}
function petals(c: Pen, p: number, col: string, snow: boolean) {
  for (let j = 0; j < 90; j++) {
    const r = seed(j),
      u = (p * (0.6 + r * 0.7) + seed(j + 53)) % 1;
    const x = seed(j + 13) * 1100 - 50 + 45 * sin(u * tw + j),
      y = u * 550 - 50;
    c.save();
    c.translate(x, y);
    c.rotate(u * PI * 2.5 + tw * r);
    c.globalAlpha *= ramp(u);
    if (snow) {
      const size = 2 + 9 * r;
      if (j % 4 === 0) {
        for (let k = 0; k < 6; k++) {
          c.rotate(PI / 3);
          streak(c, 0, 0, 0, size, col, 1.8);
          streak(c, 0, size * 0.47, 3, size * 0.24, col, 1);
          streak(c, 0, size * 0.47, -3, size * 0.24, col, 1);
        }
      } else {
        c.fillStyle = '#eaffff';
        c.beginPath();
        c.arc(0, 0, size * 0.32, 0, tw);
        c.fill();
      }
    } else {
      c.scale((0.5 + r * 0.9) * cos(u * tw + j), 0.35 + r);
      c.fillStyle = j % 3 ? col : '#ffe4f2';
      c.beginPath();
      c.moveTo(0, -8);
      c.bezierCurveTo(-14, -14, -13, 7, 0, 15);
      c.bezierCurveTo(13, 7, 14, -14, 3, -11);
      c.fill();
      streak(c, 0, 13, -1, -12, '#f2759c66', 1);
    }
    c.restore();
  }
}
function cracks(c: Pen, p: number, col: string) {
  const t = smooth(p * 4.4);
  c.save();
  c.translate(720, 171);
  for (let j = 0; j < 17; j++) {
    const a = (j * tw) / 17 + seed(j) * 0.24;
    let x = 0,
      y = 0;
    for (let i = 1; i < 14 * t; i++) {
      const n = 31 * i + j,
        w = seed(n) * 0.45 - 0.225;
      const len = 13 + 32 * seed(n + 11),
        dx = len * cos(a + w),
        dy = len * sin(a + w);
      streak(c, x, y, dx, dy, col, 2.3 - i * 0.12);
      if (i % 3 === 0) streak(c, x, y, 34 * cos(a + 0.6), 34 * sin(a + 0.6), '#c4ecfaca', 0.95);
      x += dx;
      y += dy;
    }
  }
  c.restore();
  if (p > 0.2)
    for (let i = 0; i < 45; i++) {
      const t = (p - 0.2) / 0.8;
      const angle = seed(i) * tw,
        r = (100 + 300 * seed(i + 212)) * t,
        x = 720 + cos(angle) * r,
        y = 171 + sin(angle) * r + 230 * t * t;
      c.fillStyle = i % 2 ? alpha(col, 0.54) : '#596aca77';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + r * 0.11, y + 4);
      c.lineTo(x + 3, y + r * 0.08);
      c.closePath();
      c.fill();
    }
}
function shower(c: Pen, p: number, col: string) {
  for (let i = 0; i < 180; i++) {
    const s = seed(i + 27),
      n = seed(i),
      t = (s + p * (2.1 + n)) % 1;
    const x = 1100 * seed(4 * i + 1) - 90 * t;
    streak(c, x, t * 560 - 50, -4 - n * 6, 20 + n * 29, alpha(col, 0.2 + 0.58 * s), 0.65 + 1.8 * n);
  }
}
function spray(c: Pen, p: number, col: string) {
  const colors = [col, '#ff629f', '#6ffff0', '#baff44', '#ffffff', '#af85fe'];
  for (let j = 0; j < 146; j++) {
    const t = clamp((p - seed(j + 29) * 0.16) * 1.26, 0, 1),
      from = j % 2 === 0;
    const speed = 420 + seed(j + 79) * 900;
    const a = (0.26 + seed(j) * 0.25) * PI;
    const x = from ? 36 + t * speed * cos(a) : 965 - t * speed * cos(a);
    const y = 491 - t * speed * sin(a) + 670 * t * t;
    c.save();
    c.translate(x, y);
    c.rotate(11 * t + seed(j + 13) * tw);
    c.scale(1, sin(31 * t + j));
    c.fillStyle = colors[j % colors.length];
    c.fillRect(-7, -3, 14 + 2 * seed(j), 7);
    c.restore();
  }
}
const beams = new Map<string, HTMLCanvasElement>();
function skyCurtain(c: Pen, p: number, col: string) {
  for (let k = 0; k < 3; k++) {
    const hue = [col, '#ba77ff', '#6edcff'][k];
    let beam = beams.get(hue);
    if (!beam) {
      beam = document.createElement('canvas');
      beam.width = 4;
      beam.height = 260;
      const b = beam.getContext('2d')!;
      const glow = b.createLinearGradient(0, 0, 0, 260);
      glow.addColorStop(0, alpha(hue, 0));
      glow.addColorStop(0.37, alpha(hue, 0.15));
      glow.addColorStop(0.79, alpha(hue, 0.7));
      glow.addColorStop(0.89, hue);
      glow.addColorStop(1, alpha(hue, 0));
      b.fillStyle = glow;
      b.fillRect(0, 0, 4, 260);
      if (beams.size >= 10) beams.clear();
      beams.set(hue, beam);
    }
    const base = 78 + k * 54;
    c.save();
    c.transform(1, 0, -0.19, 1, 0, 0);
    const a = c.globalAlpha;
    for (let x = 0; x < 1120; x += 4) {
      const u = x * 0.011;
      const y =
        base + sin(u + 0.42 * k + p * tw) * 52 + sin(0.44 * u - 3 * p) * 43 + sin(1.8 * u - p * tw) * 17;
      const len = 120 + 96 * seed(x + k) + 60 * sin(u - 2 * p);
      c.globalAlpha = a * (0.24 + 0.14 * sin(0.7 * u + p * 5) + 0.2 * seed(x * 3 + k));
      c.drawImage(beam, x, y - 0.88 * len, 4.6, len);
    }
    c.restore();
  }
}
function water(c: Pen, p: number, col: string) {
  const count = 5;
  for (let i = 0; i < count; i++) {
    const baseline = 366 + 24 * i;
    const g = c.createLinearGradient(0, baseline - 105, 0, baseline + 99);
    const tone = i % 2 ? '#447cff' : col;
    g.addColorStop(0, alpha(tone, 0.04));
    g.addColorStop(0.51, alpha(tone, 0.36));
    g.addColorStop(1, alpha(tone, 0.03));
    c.fillStyle = g;
    c.strokeStyle = alpha(tone, 0.77);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-1, 550);
    for (let x = -10; x <= 1016; x += 12) {
      const y =
        baseline +
        sin(x * 0.009 + tw * p + i * 0.37) * (57 - i * 2) +
        cos(x * 0.014 - 9 * p + i * 0.3) * 25;
      c.lineTo(x, y);
    }
    c.lineTo(1050, 560);
    c.fill();
    c.stroke();
  }
}
/** A physical stamp lands once. A small deterministic paper texture is baked into its mask. */
let stamp: HTMLCanvasElement | undefined;
function inkMark() {
  if (stamp) return stamp;
  const tile = document.createElement('canvas');
  tile.width = 600;
  tile.height = 380;
  const g = tile.getContext('2d')!;
  g.translate(300, 190);
  g.fillStyle = '#fff4da';
  g.strokeStyle = '#1d1126';
  g.lineJoin = 'round';
  g.lineWidth = 24;
  g.beginPath();
  g.roundRect(-258, -142, 516, 284, 29);
  g.fill();
  g.stroke();
  g.strokeStyle = '#ec2444';
  g.lineWidth = 17;
  g.stroke();
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(-234, -119, 468, 238, 14);
  g.stroke();
  g.fillStyle = '#e61e3b';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.font = '900 183px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
  g.fillText('有罪', 0, -7, 408);
  g.fillStyle = '#21152f';
  g.fillRect(-138, 86, 276, 56);
  g.fillStyle = '#fff7e8';
  g.font = '900 39px sans-serif';
  g.fillText('G U I L T Y', 0, 117);
  // Flecks are fixed to the print as it rebounds.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 580; i++)
    g.fillRect(seed(i) * 544 - 272, seed(i + 719) * 310 - 155, 1 + seed(i + 91) * 6, 1 + seed(i + 3) * 2);
  stamp = tile;
  return tile;
}
function verdict(c: Pen, t: number, col: string) {
  const hit = clamp((t - 0.135) * 2, 0, 1);
  const x = 805,
    y = 176;
  c.save();
  c.translate(x, y);
  if (hit > 0) {
    c.save();
    c.globalAlpha *= 1 - smooth(hit);
    const r = 124 + hit * 445;
    c.strokeStyle = '#fffcdd';
    c.lineWidth = 16 * (1 - hit) + 2;
    c.beginPath();
    c.arc(0, 0, r, 0, tw);
    c.stroke();
    for (let i = 0; i < 82; i++) {
      const a = (i * tw) / 82 + seed(i) * 0.06;
      const dist = 116 + seed(i + 43) * 425 + 310 * hit;
      const len = 56 + seed(i) * 320;
      const ux = cos(a),
        uy = sin(a);
      c.fillStyle = i % 3 === 0 ? '#21172b' : i % 3 === 1 ? col : '#fff5cf';
      c.beginPath();
      c.moveTo(ux * dist, uy * dist);
      c.lineTo(ux * (dist + len) - uy * 5, uy * (dist + len) + ux * 5);
      c.lineTo(ux * (dist + len) + uy * 8, uy * (dist + len) - ux * 8);
      c.fill();
    }
    c.restore();
    for (let i = 0; i < 32; i++) {
      const a = (i * tw) / 32,
        dist = 126 + seed(i + 18) * 600 * hit;
      c.fillStyle = i % 4 ? col : '#221732';
      c.beginPath();
      c.arc(cos(a) * dist, sin(a) * dist + hit * hit * 190, 2 + seed(i) * 6, 0, tw);
      c.fill();
    }
  }
  const drop = smooth(t / 0.135);
  const bounce = sin(hit * 40) * Math.exp(-10 * hit);
  const scale = 1 + 1.45 * (1 - drop) - 0.13 * bounce;
  c.rotate(-0.29 + 0.32 * (1 - drop) + bounce * 0.06);
  c.scale(scale, scale);
  c.drawImage(inkMark(), -171, -108, 342, 216);
  c.restore();
}

/** A folded glider follows the tangent to a gust. Keep the trail attached to its tail. */
function breeze(c: Pen, t: number, col: string) {
  const position = (s: number) => ({
    x: -138 + 1380 * s + 125 * sin(s * tw),
    y: 313 - 159 * s - 94 * sin(3 * PI * s) + 27 * cos(5 * PI * s),
  });
  const q = smooth(t * 0.93 + 0.05);
  for (let j = 0; j < 17; j++) {
    const u = (j - 8) / 8;
    const start = q - 0.64;
    c.strokeStyle = alpha(j % 3 ? col : '#fffce2', 0.6 - 0.41 * Math.abs(u));
    c.lineWidth = j % 6 === 0 ? 5 : 1.35;
    c.beginPath();
    for (let i = 0; i <= 62; i++) {
      const s = start + (0.64 * i) / 62,
        p = position(s);
      const delta = u * (1 - i / 62) * (210 + 42 * sin(i / 8 + j * 0.09));
      c.lineTo(p.x, p.y + delta);
    }
    c.stroke();
  }
  for (let j = 0; j < 18; j++) {
    const p = position(q - 0.68 * seed(j + 40));
    star(c, p.x, p.y + 105 * sin(7 * j + 4 * t), 3 + seed(28 + j) * 10, '#fff8d6');
  }
  const p = position(q),
    next = position(q + 0.004);
  c.save();
  c.translate(p.x, p.y);
  c.rotate(Math.atan2(next.y - p.y, next.x - p.x) * 0.67);
  const size = 0.72 + 0.57 * sin(q * PI);
  c.scale(size, size * (0.73 + 0.25 * cos(4 * PI * q)));
  glow(c, 0, 0, 140, '#ffffff', 0.48);
  const plane = (a: number, b: number, d: number, e: number, tint: string) => {
    c.beginPath();
    c.moveTo(109, -10);
    c.lineTo(a, b);
    c.lineTo(d, e);
    c.closePath();
    c.lineJoin = 'round';
    c.lineWidth = 1.9;
    c.strokeStyle = '#17387c';
    c.fillStyle = tint;
    c.fill();
    c.stroke();
  };
  plane(-109, -80, -50, 0, '#e6ffff');
  plane(-50, 0, -69, 55, '#619add');
  plane(-69, 55, -20, 19, '#184589');
  plane(-20, 19, -75, 79, '#f9ffff');
  streak(c, -65, -53, 116, 33, col, 4);
  c.restore();
}
const heartRows = ['01100110', '12211221', '12322221', '12222221', '01222210', '00122100', '00011000'];
function pixelHeart(c: Pen, x: number, y: number, scale: number, col: string) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  for (let i = 0; i < heartRows.length; i++) {
    const row = heartRows[i];
    for (let j = 0; j < row.length; j++) {
      if (row[j] === '0') continue;
      c.fillStyle = row[j] === '1' ? '#20172e' : row[j] === '3' ? '#fffce7' : i >= 4 ? '#f32581' : col;
      c.fillRect(j - 4, i - 3.5, 1.05, 1.05);
    }
  }
  c.restore();
}
function hearts(c: Pen, t: number, col: string) {
  const k = 1 + 0.19 * Math.pow(Math.max(0, cos(t * tw * 3)), 6);
  for (let j = 0; j < 23; j++) {
    const p = (t * (0.55 + 0.5 * seed(j)) + seed(j + 53)) % 1;
    const x = seed(j + 75) * 1050 - 25 + 46 * sin(j + p * tw);
    c.save();
    c.globalAlpha *= ramp(p);
    pixelHeart(c, x, 532 - p * 580, (2.7 + seed(j + 82) * 6.3) * k, j % 3 ? col : '#ff83ca');
    c.restore();
  }
  c.save();
  c.translate(813, 162);
  c.rotate(0.16 * sin(t * tw) - 0.14);
  glow(c, 0, 0, 180, '#ff4daf', 0.56);
  pixelHeart(c, 0, 0, 25 * k, col);
  star(c, 105, -65, 47 * k, '#ffffd6');
  star(c, -118, 43, 34 * k, '#fff7d3');
  c.restore();
}

/** Project a rotating grid on a sphere. Each mirror reflects its own moving strip of light. */
function disco(c: Pen, t: number, col: string) {
  const x = 796,
    y = 141 - 196 * (1 - smooth(t * 4.8)) - 180 * smooth((t - 0.78) * 5);
  const palette = ['#ff84c1', '#98edff', '#9e86ff', col, '#ffdc89', '#e6f9ff'];
  for (let i = 0; i < 38; i++) {
    const a = (i * tw) / 38 + t * 1.9;
    const shade = palette[i % palette.length];
    c.fillStyle = alpha(shade, 0.11 + 0.19 * seed(i));
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 1050 * cos(a), y + 1050 * sin(a));
    c.lineTo(x + 1050 * cos(a + 0.038), y + 1050 * sin(a + 0.038));
    c.fill();
    const radius = 185 + seed(i + 34) * 730;
    const cx = x + cos(a) * radius,
      cy = y + sin(a) * radius;
    if (cx > 0 && cx < 1000 && cy > 0 && cy < 500) star(c, cx, cy, 8 + 16 * seed(i), shade);
  }
  c.save();
  c.translate(x, y);
  streak(c, 0, -80, 0, -350, '#ffe7bc', 2);
  glow(c, 0, 0, 224, col, 0.68);
  c.rotate(-0.21);
  c.fillStyle = '#21144a';
  c.beginPath();
  c.arc(0, 0, 102, 0, tw);
  c.fill();
  const rows = 15,
    step = PI / rows;
  for (let i = 0; i < rows; i++) {
    const phi = (i + 0.5) * step - PI / 2;
    const h = cos(phi) * step * 97 * 0.9;
    const count = 2 * Math.round(16 * cos(phi));
    for (let j = 0; j < count; j++) {
      const a = ((tw * (j / count + t * 0.72)) % tw) - PI;
      if (Math.abs(a) > PI / 2) continue;
      const dx = sin(a) * cos(phi) * 99,
        dy = sin(phi) * 99;
      const w = ((cos(a) * cos(phi) * tw) / count) * 89;
      const flash = (cos(a * 5 + phi * 3 - t * 7) + sin(phi * 6 + t * 9) + 2) / 4;
      c.fillStyle = flash > 0.81 ? '#ffffff' : alpha(palette[(j + 4 * i) % 6], 0.36 + flash * 0.63);
      c.fillRect(dx - w / 2, dy - h / 2, w, h);
    }
  }
  c.strokeStyle = '#fffdeb';
  c.lineWidth = 2;
  c.stroke();
  star(c, -60, -57, 30 + 23 * Math.pow(cos(t * 6), 4), '#ffffea');
  star(c, 69, 53, 22 + 18 * Math.pow(sin(t * 6), 4), '#fffafb');
  c.restore();
}
function drawCue(c: Pen, e: EventCue, ms: number, power: number) {
  const t = effectPhase(e.at, e.duration, ms);
  if (t <= 0 || t >= 1) return;
  c.save();
  const opacity = power * e.power * ramp(t);
  c.globalAlpha = opacity;
  switch (e.effect) {
    case 'verdict':
      verdict(c, t, e.tint ?? '#fa2948');
      break;
    case 'breeze':
      breeze(c, t, e.tint ?? '#a3f8ff');
      break;
    case 'hearts':
      hearts(c, t, e.tint ?? '#ff65bf');
      break;
    case 'disco':
      disco(c, t, e.tint ?? '#bb9aff');
      break;
    case 'wings':
    case 'fallen':
      wings(c, t, e.effect === 'fallen', e.tint ?? '#ffedbe');
      break;
    case 'spark':
      spray(c, t, e.tint ?? '#ffd344');
      break;
    case 'meteor':
      sky(c, t, e.tint ?? '#8ffff7');
      break;
    case 'rain':
      shower(c, t, e.tint ?? '#91aeff');
      break;
    case 'bloom':
    case 'snow':
      petals(c, t, e.tint ?? (e.effect === 'snow' ? '#d5fbff' : '#ffaabf'), e.effect === 'snow');
      break;
    case 'aurora':
      skyCurtain(c, t, e.tint ?? '#88ffd3');
      break;
    case 'tide':
      water(c, t, e.tint ?? '#72ffdc');
      break;
    case 'shatter':
      cracks(c, t, e.tint ?? '#d1f5ff');
      break;
    case 'eclipse': {
      const x = 500 + 280 * (t - 0.5);
      c.fillStyle = '#0c082665';
      c.fillRect(0, 0, 1000, 500);
      glow(c, 500, 176, 240, e.tint ?? '#ff9472', 0.93);
      c.fillStyle = '#fff2d5';
      c.beginPath();
      c.arc(500, 176, 85, 0, tw);
      c.fill();
      c.fillStyle = '#0e0e28';
      c.beginPath();
      c.arc(x, 176, 83, 0, tw);
      c.fill();
      break;
    }
    case 'signal': {
      c.translate(500, 250);
      for (let i = 0; i < 60; i++) {
        const n = seed(i),
          a = n * tw,
          r = 90 + ((seed(i + 5) + t * 1.9) % 1) * 430;
        streak(
          c,
          cos(a) * r,
          sin(a) * r,
          cos(a) * 135,
          sin(a) * 135,
          i % 2 ? (e.tint ?? '#fe69c1') : '#ffe782',
          2 + n * 9,
        );
      }
      break;
    }
  }
  c.restore();
}
export class Painter {
  private ctx: Pen;
  private width = 0;
  private height = 0;
  private last = -1;
  private drawn = false;
  private observer: ResizeObserver;
  private state?: [Theme, EventCue[], number, number, boolean];
  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.observer = new ResizeObserver(() => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio || 1, 1.65, 1500 / Math.max(w, h, 1));
      this.width = canvas.width = Math.max(1, Math.round(w * ratio));
      this.height = canvas.height = Math.max(1, Math.round(h * ratio));
      this.last = -1;
      this.drawn = false;
      if (this.state) this.draw(...this.state);
    });
    this.observer.observe(canvas);
  }
  draw(theme: Theme, events: EventCue[], ms: number, power: number, playing: boolean) {
    const previous = this.state;
    this.state = [theme, events, ms, power, playing];
    if (!this.width || !this.height) return;
    if (
      playing &&
      previous?.[0] === theme &&
      previous[3] === power &&
      previous[4] &&
      ms >= this.last &&
      ms - this.last < 32
    )
      return;
    this.last = ms;
    const live = power ? liveEffects(events, ms) : [];
    const weather = power && theme === 'midnight';
    if (!live.length && !weather && !this.drawn) return;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    c.setTransform(this.width / 1000, 0, 0, this.height / 500, 0, 0);
    if (weather) {
      c.globalAlpha = 0.26 * power;
      shower(c, ms / 1850, '#bac5de');
      c.globalAlpha = 1;
    }
    for (const ev of live) drawCue(c, ev, ms, power);
    this.drawn = !!(live.length || weather);
  }
  dispose() {
    this.observer.disconnect();
  }
}
