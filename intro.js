/* 中原風雲錄 오프닝 애니메이션
 * 흐름: 수묵 풍경 서책 배경 → 먹 검흔 대결(빠르게 연속 충돌) → 일격 → 먹이 화면 전체로 퍼짐
 *       → 먹 입자가 중앙으로 모여 제목(한자+한글)이 됨 → "서책을 넘긴다." → 책장 넘김
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const INK = '#17110d';
  const INK_CLEAR = 'rgba(23,17,13,0)';
  const TITLE = '中原風雲錄';
  const HANGUL = '중원풍운록';
  // 궁서체(윈도우 기본 글꼴). 없는 기기에서는 Noto Serif KR → 명조 순으로 대신 사용
  const FONT = '"Gungsuh","궁서","Noto Serif KR","Batang",serif';

  // ───────── 타이밍 (밀리초). 숫자를 바꾸면 연출 속도가 바뀝니다 ─────────
  const T = { clashes: [] };
  (function buildTimes() {
    const count = 16; // 칼이 부딪히는 횟수 (늘리면 대결이 길어져요)
    const gapStart = 580; // 처음 충돌 간격
    const gapEnd = 260; // 마지막 충돌 간격 (점점 빨라짐)
    let t = 500;
    for (let i = 0; i < count; i++) {
      T.clashes.push(t);
      t += gapStart - (gapStart - gapEnd) * (i / (count - 1));
    }
    T.finalHit = t + 400; // 마지막 일격
  })();
  T.burst = T.finalHit + 120; // 먹이 퍼지기 시작
  T.gather = T.burst + 1400; // 먹이 중앙으로 모이기 시작
  T.text = T.gather + 1800; // 제목이 또렷해짐
  T.prompt = T.text + 700; // 안내 문구와 [서책을 넘긴다.] 등장

  // ───────── 화면 요소 ─────────
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const book = document.getElementById('book');
  const cover = document.getElementById('cover');
  const promptBox = document.getElementById('prompt');
  const yesBtn = document.getElementById('yes');
  const skipBtn = document.getElementById('skip');

  // ───────── 도우미 함수 ─────────
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  // 같은 숫자를 주면 항상 같은 값이 나오는 난수 (풍경이 새로고침해도 똑같이 그려지도록)
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ───────── 상태 ─────────
  let W = 0, H = 0, DPR = 1;
  let paper, inkLayer, inkCtx, textCanvas;
  let points = [];
  let strokes = [], drops = [], flashes = [], particles = [], blobs = [];
  let shake = 0;
  let burstInit = false, promptShown = false, opened = false, finished = false;
  let burstX = 0, burstY = 0;
  let startTime = 0, lastTs = 0, curNow = 0, raf = 0;

  // ───────── 수묵 풍경: 먼 산, 폭포가 걸린 절벽, 대나무 숲 ─────────
  function makeLandscape(g) {
    const R = mulberry32(20261201);
    const r = (a = 1, b) => (b === undefined ? R() * a : a + R() * (b - a));
    const portrait = H > W * 1.15;
    const m = Math.min(W, H);
    const wash = (a) => `rgba(52,46,38,${a})`;

    // 안개: 부드러운 타원
    const mist = (x, y, rx, ry, a) => {
      g.save();
      g.translate(x, y);
      g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      gr.addColorStop(0, `rgba(232,218,184,${a})`);
      gr.addColorStop(1, 'rgba(232,218,184,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.fill();
      g.restore();
    };

    // 산봉우리 능선: 뾰족한 봉우리 + 아래로 번지는 먹물
    const peaks = (baseY, amp, alpha) => {
      const f1 = r(0.004, 0.007), f2 = r(0.009, 0.015), f3 = r(0.02, 0.03);
      const p1 = r(TAU), p2 = r(TAU), p3 = r(TAU);
      const pts = [];
      const stepX = Math.max(4, W / 120);
      for (let x = -20; x <= W + 20; x += stepX) {
        const h =
          (1 - Math.abs(Math.sin(x * f1 + p1))) * 0.6 +
          (1 - Math.abs(Math.sin(x * f2 + p2))) * 0.3 +
          (Math.sin(x * f3 + p3) * 0.5 + 0.5) * 0.1;
        pts.push([x, baseY - amp * h]);
      }
      g.beginPath();
      g.moveTo(-20, H + 10);
      pts.forEach((p) => g.lineTo(p[0], p[1]));
      g.lineTo(W + 20, H + 10);
      g.closePath();
      const gr = g.createLinearGradient(0, baseY - amp, 0, baseY + amp * 0.6);
      gr.addColorStop(0, wash(alpha));
      gr.addColorStop(1, wash(0));
      g.fillStyle = gr;
      g.fill();
      g.strokeStyle = wash(alpha * 0.7);
      g.lineWidth = 1.2;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    };

    // 1) 겹겹이 이어진 먼 산과 안개
    peaks(H * 0.56, H * 0.3, 0.16);
    mist(W * 0.5, H * 0.46, W * 0.7, H * 0.13, 0.6);
    peaks(H * 0.7, H * 0.28, 0.24);
    mist(W * 0.45, H * 0.62, W * 0.7, H * 0.12, 0.5);
    peaks(H * 0.82, H * 0.2, 0.3);

    // 2) 오른쪽의 높은 절벽
    const cl = W * (portrait ? 0.7 : 0.77);
    const wob = [r(TAU), r(TAU), r(TAU)];
    const edge = (y) =>
      cl +
      Math.sin(y * 0.011 + wob[0]) * W * 0.012 +
      Math.sin(y * 0.029 + wob[1]) * W * 0.006 +
      Math.sin(y * 0.071 + wob[2]) * W * 0.003 -
      (y / H) * W * 0.05;
    const cb = H * 0.8; // 절벽 아래쪽 끝

    g.beginPath();
    g.moveTo(edge(-10), -10);
    for (let y = -10; y <= cb; y += 8) g.lineTo(edge(y), y);
    g.lineTo(W + 20, cb);
    g.lineTo(W + 20, -10);
    g.closePath();
    const cg = g.createLinearGradient(cl - W * 0.05, 0, W, 0);
    cg.addColorStop(0, wash(0.5));
    cg.addColorStop(1, wash(0.72));
    g.fillStyle = cg;
    g.fill();

    // 바위 윤곽선
    g.strokeStyle = wash(0.5);
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.beginPath();
    for (let y = -10; y <= cb; y += 8) (y === -10 ? g.moveTo(edge(y), y) : g.lineTo(edge(y), y));
    g.stroke();

    // 바위결(준법): 짙은 획과 밝은 획
    g.lineCap = 'round';
    for (let i = 0; i < 650; i++) {
      const y = r(-10, cb), x = r(edge(y), W);
      const len = r(0.01, 0.045) * H, tilt = r(-0.35, 0.35);
      g.strokeStyle = `rgba(25,20,16,${r(0.04, 0.14)})`;
      g.lineWidth = r(1, 3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(tilt) * len, y + Math.cos(tilt) * len);
      g.stroke();
    }
    for (let i = 0; i < 220; i++) {
      const y = r(-10, cb), x = r(edge(y), W);
      const len = r(0.01, 0.035) * H, tilt = r(-0.3, 0.3);
      g.strokeStyle = `rgba(232,218,184,${r(0.05, 0.12)})`;
      g.lineWidth = r(1, 2.5);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(tilt) * len, y + Math.cos(tilt) * len);
      g.stroke();
    }

    // 3) 절벽에서 쏟아지는 폭포
    const wx = edge(H * 0.3) + W * (portrait ? 0.08 : 0.055);
    const wy0 = H * 0.07, wy1 = cb;
    const ww = W * (portrait ? 0.04 : 0.02);
    g.fillStyle = wash(0.35);
    g.beginPath();
    g.ellipse(wx, wy0, ww * 2.4, H * 0.03, 0, 0, TAU);
    g.fill();
    const wg = g.createLinearGradient(0, wy0, 0, wy1);
    wg.addColorStop(0, 'rgba(238,228,205,0)');
    wg.addColorStop(0.08, 'rgba(238,228,205,0.75)');
    wg.addColorStop(1, 'rgba(238,228,205,0.85)');
    g.fillStyle = wg;
    g.beginPath();
    g.moveTo(wx - ww * 0.5, wy0);
    g.lineTo(wx + ww * 0.5, wy0);
    g.lineTo(wx + ww * 0.9, wy1);
    g.lineTo(wx - ww * 0.9, wy1);
    g.closePath();
    g.fill();
    for (let i = 0; i < 16; i++) {
      const off = r(-0.5, 0.5);
      g.strokeStyle = r() < 0.5 ? `rgba(250,244,228,${r(0.3, 0.6)})` : `rgba(90,95,100,${r(0.08, 0.2)})`;
      g.lineWidth = r(1, 2.2);
      g.beginPath();
      for (let y = wy0; y <= wy1; y += 16) {
        const t = (y - wy0) / (wy1 - wy0);
        const x = wx + off * ww * (1 + 0.8 * t) + Math.sin(y * 0.04 + i) * ww * 0.04;
        if (y === wy0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // 폭포 아래 못과 물보라
    mist(wx, wy1, W * 0.16, H * 0.06, 0.95);
    mist(wx, wy1 - H * 0.05, W * 0.1, H * 0.08, 0.6);
    g.strokeStyle = 'rgba(60,55,48,0.12)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(wx - W * 0.02, wy1 + H * 0.02 + i * H * 0.012, W * (0.05 + 0.02 * i), H * 0.008, 0, 0, TAU);
      g.stroke();
    }

    // 4) 왼쪽의 대나무 숲
    const zone = W * (portrait ? 0.36 : 0.27);
    const stalks = [];
    const sn = portrait ? 7 : 11;
    for (let i = 0; i < sn; i++) {
      const depth = r();
      stalks.push({
        x: r(-0.02 * W, zone),
        depth,
        thick: m * (0.006 + 0.014 * depth),
        a: 0.14 + 0.36 * depth,
        lean: r(-0.04, 0.04) * H,
        base: H * (0.84 + 0.14 * depth),
      });
    }
    stalks.sort((a, b) => a.depth - b.depth); // 먼 것부터 그림

    const leaves = (x, y, s) => {
      const cnt = Math.floor(r(3, 6));
      g.fillStyle = `rgba(40,50,38,${s.a * 0.9})`;
      for (let k = 0; k < cnt; k++) {
        const side = r() < 0.5 ? -1 : 1;
        const th = Math.PI / 2 + side * r(0.3, 1.25);
        const l = H * r(0.05, 0.09) * (0.6 + 0.6 * s.depth);
        const wd = l * 0.13;
        const dx = Math.cos(th), dy = Math.sin(th);
        const bx = x + side * s.thick * 0.3, by = y;
        const tx = bx + dx * l, ty = by + dy * l;
        const mx = bx + dx * l * 0.5, my = by + dy * l * 0.5;
        g.beginPath();
        g.moveTo(bx, by);
        g.quadraticCurveTo(mx - dy * wd * 2, my + dx * wd * 2, tx, ty);
        g.quadraticCurveTo(mx + dy * wd * 2, my - dx * wd * 2, bx, by);
        g.fill();
      }
    };

    const drawStalk = (s) => {
      const sx = (y) => s.x + s.lean * ((s.base - y) / H);
      let y0 = s.base;
      while (y0 > -20) {
        const seg = H * r(0.06, 0.09) * (0.6 + 0.6 * s.depth);
        const y1 = y0 - seg;
        const t0 = (s.base - y0) / s.base, t1 = (s.base - y1) / s.base;
        const w0 = s.thick * (1 - 0.35 * t0), w1 = s.thick * (1 - 0.35 * t1);
        // 줄기 마디 하나
        g.fillStyle = `rgba(44,52,42,${s.a * 0.75})`;
        g.beginPath();
        g.moveTo(sx(y0) - w0 / 2, y0);
        g.lineTo(sx(y0) + w0 / 2, y0);
        g.lineTo(sx(y1) + w1 / 2, y1);
        g.lineTo(sx(y1) - w1 / 2, y1);
        g.closePath();
        g.fill();
        // 빛 받는 면
        g.strokeStyle = `rgba(232,218,184,${s.a * 0.5})`;
        g.lineWidth = Math.max(1, w0 * 0.18);
        g.beginPath();
        g.moveTo(sx(y0) - w0 * 0.22, y0);
        g.lineTo(sx(y1) - w1 * 0.22, y1);
        g.stroke();
        // 마디 선
        g.strokeStyle = `rgba(30,36,30,${Math.min(1, s.a * 1.1)})`;
        g.lineWidth = Math.max(1.5, s.thick * 0.3);
        g.beginPath();
        g.moveTo(sx(y1) - w1 * 0.65, y1);
        g.lineTo(sx(y1) + w1 * 0.65, y1);
        g.stroke();
        // 잎
        if (y1 < H * 0.7 && r() < 0.75) leaves(sx(y1), y1, s);
        y0 = y1;
      }
      // 밑동의 풀
      g.strokeStyle = `rgba(44,52,42,${s.a * 0.8})`;
      g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const gx = s.x + r(-0.02, 0.02) * W;
        g.beginPath();
        g.moveTo(gx, s.base);
        g.lineTo(gx + r(-0.02, 0.02) * W, s.base - H * r(0.02, 0.05));
        g.stroke();
      }
    };

    stalks.filter((s) => s.depth < 0.4).forEach(drawStalk);
    mist(zone * 0.5, H * 0.6, zone * 1.1, H * 0.22, 0.35);
    stalks.filter((s) => s.depth >= 0.4).forEach(drawStalk);

    // 5) 아랫부분 땅과 안개
    g.beginPath();
    g.moveTo(-20, H + 10);
    for (let x = -20; x <= W + 20; x += Math.max(6, W / 100)) {
      g.lineTo(x, H * 0.93 + Math.sin(x * 0.01 + 2) * H * 0.012 + Math.sin(x * 0.037) * H * 0.006);
    }
    g.lineTo(W + 20, H + 10);
    g.closePath();
    const gg = g.createLinearGradient(0, H * 0.9, 0, H);
    gg.addColorStop(0, wash(0));
    gg.addColorStop(0.4, wash(0.2));
    gg.addColorStop(1, wash(0.3));
    g.fillStyle = gg;
    g.fill();
    mist(W * 0.5, H * 0.93, W * 0.7, H * 0.07, 0.5);
  }

  // ───────── 배경: 낡은 서책 종이 + 수묵 풍경 ─────────
  function makePaper() {
    paper = document.createElement('canvas');
    paper.width = Math.floor(W * DPR);
    paper.height = Math.floor(H * DPR);
    const g = paper.getContext('2d');
    g.scale(DPR, DPR);
    g.fillStyle = '#d9c79e';
    g.fillRect(0, 0, W, H);

    // 얼룩
    for (let i = 0; i < 16; i++) {
      const x = rand(W), y = rand(H), r = rand(60, 200);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(130,90,40,${rand(0.06, 0.14)})`);
      gr.addColorStop(1, 'rgba(130,90,40,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // 수묵 풍경
    makeLandscape(g);

    // 거친 종이 질감
    const n = Math.floor((W * H) / 700);
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(${Math.floor(rand(80, 140))},${Math.floor(rand(55, 100))},30,${rand(0.02, 0.08)})`;
      g.fillRect(rand(W), rand(H), rand(1, 3), rand(1, 3));
    }
    // 종이 섬유
    g.strokeStyle = 'rgba(110,80,40,0.07)';
    g.lineWidth = 1;
    g.beginPath();
    const fibers = Math.floor((W * H) / 6000);
    for (let i = 0; i < fibers; i++) {
      const x = rand(W), y = rand(H), a = rand(TAU), l = rand(6, 22);
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
    g.stroke();
    // 가장자리 그을림
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    vg.addColorStop(0, 'rgba(60,35,10,0)');
    vg.addColorStop(1, 'rgba(60,35,10,0.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  // ───────── 제목(한자+한글) → 입자 좌표 만들기 ─────────
  function drawSpaced(g, str, cx, y, spacing) {
    const chars = [...str];
    const total = spacing * (chars.length - 1);
    chars.forEach((ch, i) => {
      const x = cx - total / 2 + i * spacing;
      g.fillText(ch, x, y);
      g.strokeText(ch, x, y); // 획을 살짝 굵게 (먹 글씨 느낌)
    });
  }

  function makeText() {
    textCanvas = document.createElement('canvas');
    textCanvas.width = Math.floor(W * DPR);
    textCanvas.height = Math.floor(H * DPR);
    const g = textCanvas.getContext('2d');
    g.scale(DPR, DPR);
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.lineJoin = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    const portrait = H > W * 1.15; // 세로 화면(스마트폰)이면 한자는 세로쓰기
    let fs, box;
    if (portrait) {
      fs = Math.min(H * 0.1, W * 0.38);
      const gap = fs * 1.08;
      const y0 = H * 0.35 - gap * 2;
      g.font = `bold ${fs}px ${FONT}`;
      g.lineWidth = fs * 0.02;
      [...TITLE].forEach((ch, i) => {
        g.fillText(ch, W / 2, y0 + gap * i);
        g.strokeText(ch, W / 2, y0 + gap * i);
      });
      const fs2 = Math.min(fs * 0.42, (W * 0.7) / 6.8);
      const y2 = y0 + gap * 4 + fs * 0.5 + fs2 * 1.1;
      g.font = `bold ${fs2}px ${FONT}`;
      g.lineWidth = fs2 * 0.03;
      drawSpaced(g, HANGUL, W / 2, y2, fs2 * 1.45);
      box = { y0: y2 - fs2 * 0.75, y1: y2 + fs2 * 0.75 };
    } else {
      fs = Math.min((W * 0.8) / 5.4, H * 0.27);
      const yh = H * 0.38;
      g.font = `bold ${fs}px ${FONT}`;
      g.lineWidth = fs * 0.02;
      drawSpaced(g, TITLE, W / 2, yh, fs * 1.1);
      const fs2 = fs * 0.26;
      const y2 = yh + fs * 0.5 + fs2 * 1.2;
      g.font = `bold ${fs2}px ${FONT}`;
      g.lineWidth = fs2 * 0.03;
      drawSpaced(g, HANGUL, W / 2, y2, fs2 * 1.7);
      box = { y0: y2 - fs2 * 0.75, y1: y2 + fs2 * 0.75 };
    }

    const mobile = Math.min(W, H) < 600;
    const target = mobile ? 2600 : 4800; // 한자 입자 개수 목표
    const step = Math.max(2, Math.sqrt((0.45 * 5 * fs * fs) / target));
    const step2 = Math.max(1.6, step * 0.5); // 작은 한글은 더 촘촘하게

    const iw = textCanvas.width, ih = textCanvas.height;
    const data = g.getImageData(0, 0, iw, ih).data;
    points = [];
    const sample = (ya, yb, st) => {
      for (let y = ya; y < yb; y += st) {
        for (let x = 0; x < W; x += st) {
          const ix = Math.min(iw - 1, Math.floor(x * DPR));
          const iy = Math.min(ih - 1, Math.max(0, Math.floor(y * DPR)));
          if (data[(iy * iw + ix) * 4 + 3] > 120) {
            points.push({ x: x + rand(-0.3, 0.3) * st, y: y + rand(-0.3, 0.3) * st, sz: st * 1.1 });
          }
        }
      }
    };
    sample(0, box.y0, step);
    sample(box.y0, box.y1, step2);
    sample(box.y1, H, step);

    for (let i = points.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [points[i], points[j]] = [points[j], points[i]];
    }
  }

  function setup() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    inkLayer = document.createElement('canvas');
    inkLayer.width = canvas.width;
    inkLayer.height = canvas.height;
    inkCtx = inkLayer.getContext('2d');
    inkCtx.scale(DPR, DPR);
    makePaper();
    makeText();
    particles.forEach((p, i) => {
      const q = points[i % points.length];
      if (q) { p.tx = q.x; p.ty = q.y; p.sf = q.sz; }
    });
  }

  // ───────── 먹 검흔(붓 자국) ─────────
  function bez(s, u) {
    const v = 1 - u;
    return [
      v * v * s.p0[0] + 2 * v * u * s.p1[0] + u * u * s.p2[0],
      v * v * s.p0[1] + 2 * v * u * s.p1[1] + u * u * s.p2[1],
    ];
  }

  // 붓 굵기: 가늘게 시작 → 부딪히는 곳에서 가장 굵음 → 날카롭게 흩어짐
  function wAt(s, u) {
    const c = s.clashAt;
    if (u <= c) return s.W * (0.12 + 0.88 * Math.pow(u / c, 0.8));
    return s.W * Math.pow(Math.max(0, 1 - (u - c) / (1 - c)), 0.6) + 0.5;
  }

  // 두 줄의 검흔(좌·우)이 한 점에서 부딪히도록 한 쌍을 만듭니다
  function makeClash(tHit, idx, big) {
    const m = Math.min(W, H), d = Math.hypot(W, H);
    const cx = big ? W * rand(0.42, 0.58) : W * rand(0.3, 0.7);
    const cy = big ? H * rand(0.38, 0.5) : H * rand(0.28, 0.62);
    const L = d * (big ? 0.3 : rand(0.16, 0.25));
    const through = big ? 0.7 : 0.14; // 부딪힌 뒤 더 뻗는 비율
    const clashAt = 1 / (1 + through);
    // 뒤로 갈수록 붓이 더 빨리 움직임 (320ms → 170ms)
    const dur = big ? 520 : Math.round(320 - (150 * idx) / (T.clashes.length - 1));
    const kc = 1 - Math.sqrt(1 - clashAt);
    const t0 = tHit - kc * dur;
    const Wd = m * (big ? 0.034 : 0.021) * rand(0.85, 1.15);
    const thetas = big
      ? [rand(0.45, 0.8), Math.PI - rand(0.45, 0.8)] // 마지막은 X자로 교차
      : [rand(-0.85, 0.85), Math.PI + rand(-0.85, 0.85)];

    const pair = [];
    thetas.forEach((th, j) => {
      const dx = Math.cos(th), dy = Math.sin(th);
      const p0 = [cx - dx * L, cy - dy * L];
      const p2 = [cx + dx * through * L, cy + dy * through * L];
      const len = L * (1 + through);
      const bend = len * rand(0.08, 0.2) * (Math.random() < 0.5 ? -1 : 1);
      const p1 = [(p0[0] + p2[0]) / 2 - dy * bend, (p0[1] + p2[1]) / 2 + dx * bend];
      const specks = [];
      for (let i = 0; i < 16; i++) specks.push({ u: rand(0.05, 1), off: rand(-1.5, 1.5), r: rand(0.08, 0.2) });
      const s = {
        p0, p1, p2, t0, dur, W: Wd, life: 700, clashAt, tHit,
        primary: j === 0, hit: false, dead: false, cx, cy, big,
        nx: -dy, ny: dx, specks,
      };
      strokes.push(s);
      pair.push(s);
    });

    // 실제 부딪히는 지점(두 붓끝의 중간)
    const pa = bez(pair[0], clashAt), pb = bez(pair[1], clashAt);
    pair[0].cx = (pa[0] + pb[0]) / 2;
    pair[0].cy = (pa[1] + pb[1]) / 2;
    if (big) { burstX = pair[0].cx; burstY = pair[0].cy; }
  }

  function buildTimeline() {
    strokes = [];
    T.clashes.forEach((t, i) => makeClash(t, i, false));
    makeClash(T.finalHit, 0, true);
  }

  function drawStroke(s, now) {
    if (s.dead || now < s.t0) return;
    const k = clamp((now - s.t0) / s.dur);
    const head = 1 - Math.pow(1 - k, 2);
    let a = 1;
    const end = s.t0 + s.dur;
    if (now > end) {
      a = 1 - (now - end) / s.life;
      if (a <= 0) { s.dead = true; return; }
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = INK;
    ctx.beginPath();
    const n = 100, m = Math.floor(head * n);
    for (let i = 0; i <= m; i++) {
      const u = i / n;
      const [x, y] = bez(s, u);
      const r = wAt(s, u);
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    // 붓끝의 먹 덩어리
    const [hx, hy] = bez(s, head);
    const hr = wAt(s, head) * 1.1;
    ctx.moveTo(hx + hr, hy);
    ctx.arc(hx, hy, hr, 0, TAU);
    // 튄 먹 방울
    for (const sp of s.specks) {
      if (sp.u > head) continue;
      const [x, y] = bez(s, sp.u);
      const r = wAt(s, sp.u);
      const px = x + s.nx * sp.off * r, py = y + s.ny * sp.off * r;
      const rr = sp.r * s.W;
      ctx.moveTo(px + rr, py);
      ctx.arc(px, py, rr, 0, TAU);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ───────── 충돌: 먹 튀김 · 섬광 · 충격선 · 화면 흔들림 ─────────
  function splatter(x, y, big) {
    const sc = clamp(Math.min(W, H) / 700, 0.6, 1.6);
    const n = big ? 90 : 20;
    for (let i = 0; i < n; i++) {
      const a = rand(TAU);
      const v = rand(2, 12) * sc * (big ? 1.5 : 1);
      drops.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: 1 + Math.pow(Math.random(), 2.5) * 6 * sc,
        age: 0, life: rand(400, 900), dead: false,
      });
    }
  }

  function onHit(s) {
    splatter(s.cx, s.cy, s.big);
    const lines = [];
    const cnt = s.big ? 18 : 10;
    for (let i = 0; i < cnt; i++) lines.push({ a: rand(TAU), len: rand(0.5, 1) });
    flashes.push({
      x: s.cx, y: s.cy, t0: curNow, dur: s.big ? 460 : 200,
      R: Math.min(W, H) * (s.big ? 0.55 : 0.26), lines, big: s.big,
    });
    shake = Math.max(shake, s.big ? 22 : 7);
  }

  function updateDrops(dt) {
    const f = dt / 16.67, fr = Math.pow(0.92, f);
    for (const d of drops) {
      d.age += dt;
      d.x += d.vx * f;
      d.y += d.vy * f;
      d.vx *= fr;
      d.vy *= fr;
      if (d.age > d.life) {
        d.dead = true;
        if (d.r > 1.6) { // 종이에 먹 자국으로 남김
          inkCtx.globalAlpha = 0.9;
          inkCtx.fillStyle = INK;
          inkCtx.beginPath();
          inkCtx.arc(d.x, d.y, d.r, 0, TAU);
          inkCtx.fill();
          inkCtx.globalAlpha = 1;
        }
      }
    }
    drops = drops.filter((d) => !d.dead);
  }

  function drawDrops() {
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x + d.r, d.y);
      ctx.arc(d.x, d.y, d.r, 0, TAU);
    }
    ctx.fill();
    for (const d of drops) {
      if (Math.hypot(d.vx, d.vy) > 1.5) {
        ctx.lineWidth = d.r * 1.3;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.vx * 1.6, d.y - d.vy * 1.6);
        ctx.stroke();
      }
    }
  }

  function drawFlashes(now) {
    for (const f of flashes) {
      const k = (now - f.t0) / f.dur;
      if (k >= 1) { f.dead = true; continue; }
      if (k < 0) continue;
      const e = easeOut(k);
      const r = f.R * (0.35 + 0.65 * e);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, `rgba(255,252,238,${0.95 * (1 - k)})`);
      g.addColorStop(1, 'rgba(255,252,238,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = INK;
      ctx.lineWidth = f.big ? 3 : 2;
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      for (const l of f.lines) {
        const r0 = f.R * 0.12 * (1 + e);
        const r1 = f.R * l.len * (0.4 + 0.8 * e);
        ctx.moveTo(f.x + Math.cos(l.a) * r0, f.y + Math.sin(l.a) * r0);
        ctx.lineTo(f.x + Math.cos(l.a) * r1, f.y + Math.sin(l.a) * r1);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    flashes = flashes.filter((f) => !f.dead);
  }

  // ───────── 폭발: 먹이 화면 전체로 퍼짐 ─────────
  function initBurst() {
    const d = Math.hypot(W, H);
    particles = points.map((p) => {
      const a = rand(TAU);
      const v = d * 0.034 * Math.pow(Math.random(), 0.6) + 2;
      return {
        x: burstX, y: burstY, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        tx: p.x, ty: p.y,
        s0: 2 + Math.pow(Math.random(), 3) * 9, sf: p.sz, size: 3,
        delay: rand(0, 400), dur: rand(1000, 1500), amp: rand(-0.25, 0.25),
        started: false, sx: 0, sy: 0, nx: 0, ny: 0,
      };
    });
    blobs = [];
    for (let i = 0; i < 70; i++) {
      const a = rand(TAU), dist = rand(0.1, 0.7) * d;
      blobs.push({
        x: burstX + Math.cos(a) * dist, y: burstY + Math.sin(a) * dist,
        r: rand(0.03, 0.09) * d, delay: (dist / d) * 500,
      });
    }
  }

  function drawFlood(now) {
    const fk = now - T.burst;
    if (fk < 0) return;
    let a;
    if (fk < 250) a = 0.97 * (fk / 250);
    else if (fk < 500) a = 0.97;
    else a = Math.max(0, 0.97 * (1 - (fk - 500) / 700));
    if (a <= 0) return;

    const R = Math.max(1, Math.hypot(W, H) * 0.75 * easeOut(clamp(fk / 450)));
    ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(burstX, burstY, 0, burstX, burstY, R);
    g.addColorStop(0, INK);
    g.addColorStop(0.88, INK);
    g.addColorStop(1, INK_CLEAR);
    ctx.fillStyle = g;
    ctx.fillRect(-60, -60, W + 120, H + 120);

    ctx.fillStyle = INK;
    ctx.beginPath();
    for (const b of blobs) {
      const bk = clamp((fk - b.delay) / 350);
      if (bk <= 0) continue;
      const r = b.r * easeOut(bk);
      ctx.moveTo(b.x + r, b.y);
      ctx.arc(b.x, b.y, r, 0, TAU);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function updateParticles(now, dt) {
    const f = dt / 16.67, fr = Math.pow(0.955, f);
    for (const p of particles) {
      if (now < T.gather) {
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.vx *= fr;
        p.vy *= fr;
        p.size = p.s0;
      } else {
        if (!p.started) {
          p.started = true;
          p.sx = p.x;
          p.sy = p.y;
          const dx = p.tx - p.sx, dy = p.ty - p.sy;
          const len = Math.hypot(dx, dy) || 1;
          p.nx = -dy / len;
          p.ny = dx / len;
          p.amp *= len;
        }
        const k = clamp((now - T.gather - p.delay) / p.dur);
        const e = easeInOut(k);
        const bend = Math.sin(Math.PI * e) * p.amp;
        p.x = p.sx + (p.tx - p.sx) * e + p.nx * bend;
        p.y = p.sy + (p.ty - p.sy) * e + p.ny * bend;
        p.size = p.s0 + (p.sf - p.s0) * e;
      }
    }
  }

  function drawParticlesAndTitle(now) {
    const ta = clamp((now - T.text) / 900);
    const pa = 1 - ta;
    if (pa > 0 && particles.length) {
      ctx.globalAlpha = pa;
      ctx.fillStyle = INK;
      ctx.beginPath();
      for (const p of particles) {
        const r = p.size / 2;
        ctx.moveTo(p.x + r, p.y);
        ctx.arc(p.x, p.y, r, 0, TAU);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (ta > 0) {
      ctx.globalAlpha = ta;
      ctx.drawImage(textCanvas, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  // ───────── 메인 루프 ─────────
  function frame(ts) {
    if (finished) return;
    if (!startTime) { startTime = ts; lastTs = ts; }
    const now = ts - startTime;
    curNow = now;
    const dt = Math.min(50, ts - lastTs);
    lastTs = ts;
    const f = dt / 16.67;

    // 이벤트
    for (const s of strokes) {
      if (s.primary && !s.hit && now >= s.tHit) {
        s.hit = true;
        if (now - s.tHit < 250) onHit(s);
      }
    }
    if (now >= T.burst && !burstInit) { burstInit = true; initBurst(); }
    if (burstInit) updateParticles(now, dt);
    updateDrops(dt);

    // 화면 흔들림
    shake *= Math.pow(0.88, f);
    if (shake < 0.3) shake = 0;
    const sx = shake ? rand(-shake, shake) : 0;
    const sy = shake ? rand(-shake, shake) : 0;
    ctx.setTransform(DPR, 0, 0, DPR, sx * DPR, sy * DPR);
    ctx.clearRect(-60, -60, W + 120, H + 120);

    // 그리기 (아래층부터)
    ctx.drawImage(paper, -30, -30, W + 60, H + 60);
    const inkA = now < T.burst ? 1 : Math.max(0, 1 - (now - T.burst) / 400);
    if (inkA > 0) {
      ctx.globalAlpha = inkA;
      ctx.drawImage(inkLayer, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    for (const s of strokes) drawStroke(s, now);
    drawDrops();
    drawFlashes(now);
    drawFlood(now);
    drawParticlesAndTitle(now);

    // 처음엔 어둠 속에서 서서히 밝아짐
    if (now < 700) {
      ctx.fillStyle = `rgba(10,7,5,${1 - now / 700})`;
      ctx.fillRect(-60, -60, W + 120, H + 120);
    }

    if (!promptShown && now >= T.prompt) {
      promptShown = true;
      promptBox.classList.add('show');
    }
    raf = requestAnimationFrame(frame);
  }

  // ───────── 책장 넘김 ─────────
  function openBook() {
    if (opened) return;
    opened = true;
    skipBtn.style.display = 'none';
    document.body.classList.add('opening');
    cover.classList.add('flip');
    cover.addEventListener('animationend', (e) => {
      if (e.animationName !== 'flip') return;
      finished = true;
      cancelAnimationFrame(raf);
      book.remove();
      document.body.classList.remove('locked', 'opening');
      window.scrollTo(0, 0);
    });
  }

  yesBtn.addEventListener('click', openBook);

  skipBtn.addEventListener('click', () => {
    if (opened) return;
    if (curNow < T.prompt) startTime -= T.prompt + 50 - curNow; // 연출을 끝까지 건너뜀
    setTimeout(openBook, 350);
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!finished && W) setup();
    }, 200);
  });

  // ───────── 시작: 글꼴이 준비된 뒤 실행 ─────────
  async function init() {
    try {
      if (document.fonts && document.fonts.load) {
        await Promise.race([
          document.fonts.load(`bold 100px ${FONT}`, TITLE + HANGUL),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      }
    } catch (e) { /* 글꼴이 안 불러져도 기본 글꼴로 진행 */ }
    if (finished) return;
    setup();
    buildTimeline();
    raf = requestAnimationFrame(frame);
  }
  window.addEventListener('load', init);
})();
