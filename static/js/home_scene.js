/**
 * 시작 화면 배경: "아침 출근길" 도트 장면.
 * 페이지 전체를 덮는 캔버스 하나에 그려, 화면 끝에서 끝까지 이어진 거리처럼 보이게 합니다.
 * - 시작 화면 상자(.office-home) 영역이 "무대"입니다. 해·메인 건물·문해전자 사옥은 이 안에만 그리고,
 *   하늘 띠와 지평선 높이도 이 상자를 기준으로 맞춥니다.
 * - 그 바깥에는 채도를 낮춘 원경 건물 실루엣을 반복 타일로 깔아, 메인 건물보다 뒤로 물러나 보이게 합니다.
 * - 하늘·구름·새·가로수·인도·도로·출근자·주인공은 화면 전체 폭을 씁니다.
 * 작은 해상도로 그린 뒤 정수 배율로 키워 픽셀이 또렷하게 보이게 합니다.
 * 스페이스 바를 누르면 '게임 시작' 링크로 이동합니다.
 */
(function () {
  const root = document.querySelector(".office-home");
  if (!root) return;

  // 본문 전체를 덮는 배경 레이어(스타일은 home.css의 .office-home-world)
  const world = document.createElement("div");
  world.className = "office-home-world";
  world.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  world.appendChild(canvas);
  document.body.prepend(world);
  const c = canvas.getContext("2d");
  if (!c) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SKY = ["#7ec8e3", "#8dd0e6", "#9dd7e8", "#addeea", "#bfe5ec", "#d0ebec", "#e2efe6", "#f2efd8", "#fbe7c0"];
  const SKY_ABOVE = ["#71c1e0", "#64b9dc", "#58b1d8", "#4ca9d4", "#42a1cf"]; // 무대 위로 갈수록 짙어지는 하늘
  const GROUND_DEPTH = 26; // 지평선 아래(인도+도로) 높이, 논리 픽셀
  const SKYLINE_TILE = 72; // 원경 실루엣 반복 타일 너비, 논리 픽셀

  // 주인공(오른쪽을 보고 걷는 신입사원). 16칸 너비.
  // h=머리 s=피부 k=그늘 e=눈 j=재킷 J=재킷 그늘 w=셔츠 t=넥타이 c=컵 C=컵 뚜껑 b/B=가방 p=바지 o=신발
  const HERO_TOP = [
    "......hhhh......",
    ".....hhhhhhh....",
    "....hhhhhhhhh...",
    "....hhhhsssss...",
    "....hhhsssess...",
    "....hhhssssss...",
    ".....hssssssk...",
    "......kkkk......",
    ".....jjwtwjj....",
    "....jjjwtwjjj.CC",
    "....jJjwtwjjjscc",
    "...BjJjwtwjj..cc",
    "..BbjJjjtjjj....",
    "..BbbJjjjjjj....",
    "..BbbJjjjjjj....",
    "..Bbbsjjjjjj....",
    "......pppppp....",
  ];
  const HERO_LEGS = [
    [
      "......pp..pp....",
      ".....pp....pp...",
      ".....pp.....pp..",
      "....pp......pp..",
      "....pp.......pp.",
      "...ooo.......ooo",
    ],
    [
      "......pppppp....",
      ".......pppp.....",
      ".......pppp.....",
      ".......pppp.....",
      ".......pppp.....",
      ".......ooooo....",
    ],
  ];
  const HERO_COLOR = {
    h: "#3a2a24", s: "#f2c7a0", k: "#d9a682", e: "#20303a", j: "#3c5a73", J: "#2b4458",
    w: "#faf3e6", t: "#f5bc65", c: "#faf3e6", C: "#80dbd5", b: "#af7c3d", B: "#7a5530",
    p: "#20303a", o: "#121d28",
  };

  // 뒷줄 출근자(작은 8칸 캐릭터). 재킷 색만 바꿔 여러 사람으로 보이게 합니다.
  const WALKER = [
    "..hhhh..",
    ".hhhhhh.",
    ".hssssh.",
    "..ssss..",
    ".jjwwjj.",
    "jjjwwjjj",
    "jjjwwjjj",
    "sjjjjjjs",
    "..jjjj..",
    "..pppp..",
  ];
  const WALKER_LEGS = [["..p..p..", ".p....p."], ["..p..p..", "...pp..."]];
  const WALKERS = [
    { start: 0.1, speed: 0.011, dir: 1, j: "#b5716a", h: "#20303a" },
    { start: 0.6, speed: 0.009, dir: -1, j: "#557f8b", h: "#6b4a34" },
    { start: 0.35, speed: 0.013, dir: 1, j: "#7a6aa0", h: "#20303a" },
    { start: 0.85, speed: 0.010, dir: -1, j: "#8a7a4e", h: "#3a2a24" },
  ];

  // W·H: 캔버스 전체 크기, ox·oy·sw·sh: 무대(시작 화면 상자)의 위치와 크기 — 모두 논리 픽셀
  let W = 0, H = 0, ox = 0, oy = 0, sw = 0, sh = 0, horizon = 0, band = 1, scale = 1, panelRight = 0;
  let buildings = [], farBuildings = [], skyline = [], clouds = [], birds = [], trees = [];

  // 매번 같은 도시 모양이 나오도록 고정 시드 난수를 씁니다.
  function rng(seed) {
    return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  const mod = (n, m) => ((n % m) + m) % m;

  const fill = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x | 0, y | 0, w | 0, h | 0); };

  function sprite(rows, x, y, colors, flip) {
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const k = flip ? row[row.length - 1 - rx] : row[rx];
        if (colors[k]) fill(x + rx, y + ry, 1, 1, colors[k]);
      }
    });
  }

  // 무대 안에서만 건물을 늘어놓습니다. 상자 끝에서 잘린 건물이 생기지 않게 마지막 건물은 폭을 맞춥니다.
  function rowInStage(r, minW, spanW, gap) {
    const list = [];
    for (let x = 0; x < sw; ) {
      let w = minW + Math.floor(r() * spanW);
      if (sw - x < minW) break;
      if (x + w > sw) w = sw - x;
      list.push({ x: ox + x, w, r: r() });
      x += w + gap(r);
    }
    return list;
  }

  function layout() {
    const host = world.getBoundingClientRect();
    const rect = root.getBoundingClientRect();
    scale = Math.max(2, Math.round(rect.height / 150));
    const relX = rect.left - host.left;
    const relY = rect.top - host.top;
    // 캔버스를 (-scale, 0] 만큼 당겨 놓아 무대의 왼쪽 위가 정확히 도트 경계에 오게 합니다.
    const offX = mod(relX, scale) - scale;
    const offY = mod(relY, scale) - scale;
    W = Math.ceil((host.width - offX) / scale);
    H = Math.ceil((host.height - offY) / scale);
    ox = Math.round((relX - offX) / scale);
    oy = Math.round((relY - offY) / scale);
    sw = Math.ceil(rect.width / scale);
    sh = Math.ceil(rect.height / scale);
    horizon = oy + sh - GROUND_DEPTH;
    band = Math.ceil((sh - GROUND_DEPTH) / SKY.length);
    // 패널 오른쪽 끝(픽셀 테두리 8px 포함). 사옥이 패널 테두리에 딱 붙어 어두운 세로 띠가 생기지 않게 쓴다.
    const panel = root.querySelector(".office-home-panel");
    panelRight = panel ? Math.ceil((panel.getBoundingClientRect().right + 8 - host.left - offX) / scale) : ox;

    canvas.width = W;
    canvas.height = H;
    Object.assign(canvas.style, {
      left: offX + "px", top: offY + "px", width: W * scale + "px", height: H * scale + "px",
    });
    c.imageSmoothingEnabled = false;

    const r = rng(11);
    farBuildings = rowInStage(r, 6, 10, () => 1).map((b) => ({ ...b, h: 14 + Math.floor(b.r * 30) }));
    const tones = ["#5e7f8f", "#47616e", "#6b8a7f", "#8a7a6e", "#4f6d80"];
    buildings = rowInStage(r, 10, 12, (rr) => 2 + Math.floor(rr() * 4)).map((b) => ({
      ...b, h: 18 + Math.floor(b.r * 34), tone: tones[Math.floor(b.r * 97) % tones.length],
    }));

    // 원경 실루엣 타일: 폭을 딱 SKYLINE_TILE에 맞춰 이어 붙여도 이음매가 보이지 않게 합니다.
    const rs = rng(29);
    skyline = [];
    for (let x = 0; x < SKYLINE_TILE; ) {
      let w = 7 + Math.floor(rs() * 9);
      if (SKYLINE_TILE - x - w < 7) w = SKYLINE_TILE - x;
      skyline.push({ x, w, back: 22 + Math.floor(rs() * 22), front: 12 + Math.floor(rs() * 18), win: rs() < 0.5 });
      x += w;
    }

    trees = [];
    for (let x = 6 + Math.floor(r() * 10); x < W; x += 34 + Math.floor(r() * 20)) trees.push(x);
    const cloudCount = Math.max(3, Math.round(W / 90));
    clouds = Array.from({ length: cloudCount }, (_, i) => ({
      x: ((i + r() * 0.5) / cloudCount) * (W + 40),
      y: oy + Math.round((sh - GROUND_DEPTH) * (0.08 + (i % 3) * 0.08)),
      w: 14 + Math.floor(r() * 12),
    }));
    const birdCount = Math.max(3, Math.round(W / 110));
    birds = Array.from({ length: birdCount }, (_, i) => ({
      x: r() * W, y: oy + Math.round(sh * 0.18) + (i % 3) * 5, p: i * 2,
    }));
  }

  function drawSky(t) {
    // 무대 안 하늘 띠는 양옆으로 그대로 잇고, 무대 위로는 점점 짙은 하늘색 띠를 쌓습니다.
    fill(0, 0, W, oy, SKY_ABOVE[SKY_ABOVE.length - 1]);
    for (let i = 1; oy - (i - 1) * band > 0; i++) {
      fill(0, oy - i * band, W, band, SKY_ABOVE[Math.min(i - 1, SKY_ABOVE.length - 1)]);
    }
    SKY.forEach((color, i) => fill(0, oy + i * band, W, band + 1, color));
    // 아침 해(무대 왼쪽 위)
    const sx = ox + Math.round(sw * 0.12), sy = oy + Math.round((sh - GROUND_DEPTH) * 0.3), sr = 7;
    for (let y = -sr - 2; y <= sr + 2; y++) {
      const halo = Math.floor(Math.sqrt(Math.max(0, (sr + 2) ** 2 - y * y)));
      fill(sx - halo, sy + y, halo * 2 + 1, 1, "#fff0c8");
    }
    for (let y = -sr; y <= sr; y++) {
      const half = Math.floor(Math.sqrt(sr * sr - y * y));
      fill(sx - half, sy + y, half * 2 + 1, 1, y > 2 ? "#ffd98a" : "#ffe7a3");
    }
    // 구름(화면 전체 폭을 흐름)
    clouds.forEach((cl) => {
      const drift = reduceMotion ? 0 : t / 350;
      const x = Math.round(((cl.x + drift) % (W + 40)) - 20);
      fill(x + 4, cl.y - 2, cl.w - 10, 2, "#ffffff");
      fill(x + 2, cl.y, cl.w - 2, 2, "#ffffff");
      fill(x, cl.y + 2, cl.w, 2, "#ffffff");
      fill(x + 1, cl.y + 4, cl.w - 2, 1, "#d6eaf0");
    });
    // 날아가는 새(날갯짓 2프레임)
    birds.forEach((b) => {
      const x = Math.round(((b.x + (reduceMotion ? 0 : t / 120)) % (W + 20)) - 10);
      const up = reduceMotion ? 0 : (Math.floor(t / 220) + b.p) % 2;
      fill(x, b.y + up, 1, 1, "#3c5a73");
      fill(x + 1, b.y + 1, 1, 1, "#3c5a73");
      fill(x + 2, b.y + up, 1, 1, "#3c5a73");
    });
  }

  // 원경: 채도 낮은 2단 실루엣을 화면 전체에 반복. 메인 건물이 이 위를 덮어 중앙이 주인공이 됩니다.
  function drawSkyline() {
    for (let base = mod(ox, SKYLINE_TILE) - SKYLINE_TILE; base < W; base += SKYLINE_TILE) {
      skyline.forEach((b) => fill(base + b.x, horizon - b.back, b.w - 1, b.back, "#c3d8de"));
      skyline.forEach((b) => {
        const x = base + b.x + 1, top = horizon - b.front;
        fill(x, top, b.w - 2, b.front, "#a3bcc5");
        if (!b.win) return;
        for (let y = top + 3; y < horizon - 2; y += 4) fill(x + 2, y, Math.max(1, b.w - 6), 1, "#b4cbd2");
      });
    }
  }

  function drawCity() {
    farBuildings.forEach((b) => fill(b.x, horizon - b.h, b.w, b.h, "#b4d2db"));
    buildings.forEach((b) => {
      const top = horizon - b.h;
      fill(b.x, top, b.w, b.h, b.tone);
      fill(b.x, top, b.w, 1, "#2f4555");
      let k = 0;
      for (let y = top + 3; y < horizon - 3; y += 4) {
        for (let x = b.x + 2; x < b.x + b.w - 2; x += 3) {
          k++;
          fill(x, y, 2, 2, (k + b.w) % 5 === 0 ? "#cfeef0" : "#9fd8e0");
        }
      }
    });

    // 문해전자 사옥(무대 오른쪽, 가장 높은 건물)
    // 패널 오른쪽에 자리가 넉넉하면 그 빈 공간 가운데에 세워 패널 테두리와 떨어뜨립니다.
    // 자리가 모자라면(좁은 화면) 원래 자리에 두고 패널 뒤로 일부가 가려지게 둡니다.
    const sky = sh - GROUND_DEPTH;
    const cw = Math.max(26, Math.round(sw * 0.12));
    const free = ox + sw - panelRight;
    const cx = free >= cw + 12
      ? Math.round(panelRight + (free - cw) / 2)
      : ox + Math.round(sw * 0.78 - cw / 2);
    const ch = Math.round(sky * 0.66);
    const ct = horizon - ch;
    fill(cx - 1, ct - 1, cw + 2, ch + 1, "#1d3040");
    fill(cx, ct, cw, ch, "#2f4a5c");
    fill(cx + 2, ct + 4, cw - 4, 5, "#80dbd5");
    fill(cx + 4, ct + 6, cw - 8, 1, "#2f4a5c");
    fill(Math.round(cx + cw / 2), ct - 7, 1, 6, "#47616e");
    for (let y = ct + 13; y < horizon - 9; y += 5) {
      for (let x = cx + 3; x < cx + cw - 3; x += 4) {
        fill(x, y, 2, 3, (x - ox + y - oy) % 7 ? "#9fd8e0" : "#cfeef0");
      }
    }
    const door = Math.round(cx + cw / 2) - 4;
    fill(door - 2, horizon - 10, 12, 2, "#80dbd5");
    fill(door, horizon - 8, 8, 8, "#faf3e6");
    fill(door + 4, horizon - 8, 1, 8, "#47616e");
  }

  function drawStreet() {
    // 가로수
    trees.forEach((x) => {
      fill(x + 3, horizon - 6, 2, 6, "#784935");
      fill(x, horizon - 14, 8, 8, "#4caf82");
      fill(x + 1, horizon - 16, 6, 2, "#4caf82");
      fill(x + 1, horizon - 9, 6, 2, "#2c926c");
    });
    // 인도(타일) → 연석 → 도로. 타일 줄눈·차선은 무대 기준 격자에 맞춥니다.
    fill(0, horizon, W, 19, "#d9cfbd");
    for (let y = horizon + 4; y < horizon + 19; y += 5) fill(0, y, W, 1, "#c4b8a3");
    for (let x = mod(ox, 8); x < W; x += 8) fill(x, horizon, 1, 19, "#c4b8a3");
    fill(0, horizon + 19, W, 2, "#8a8f92");
    fill(0, horizon + 21, W, Math.max(0, H - horizon - 21), "#4a5560");
    for (let x = mod(ox + 2, 12) - 12; x < W; x += 12) fill(x, horizon + 23, 6, 1, "#f2efd8");
  }

  function drawWalkers(t) {
    // 좁은 화면에서는 인도가 붐비지 않게 출근자를 줄입니다.
    WALKERS.slice(0, W < 200 ? 3 : WALKERS.length).forEach((w) => {
      const span = W + 16;
      const moved = reduceMotion ? 0 : t * w.speed;
      let x = ((w.start * span + moved) % span) - 8;
      if (w.dir < 0) x = W - x - 8;
      const legs = WALKER_LEGS[reduceMotion ? 0 : Math.floor(t / 260 + w.start * 10) % 2];
      const colors = { h: w.h, s: "#f2c7a0", j: w.j, w: "#faf3e6", p: "#20303a" };
      sprite(WALKER.concat(legs), Math.round(x), horizon + 4 - (WALKER.length + 2), colors, w.dir < 0);
    });
  }

  function drawHero(t) {
    const span = W + 32;
    const x = reduceMotion ? ox + Math.round(sw * 0.2) : Math.floor(t / 90) % span - 16;
    const step = reduceMotion ? 0 : Math.floor(t / 180) % 2;
    const rows = HERO_TOP.concat(HERO_LEGS[step]);
    const feet = horizon + 16;
    // 발밑 그림자
    fill(x + 3, feet, 11, 1, "#c4b8a3");
    sprite(rows, x, feet - rows.length - step, HERO_COLOR, false);
  }

  function frame(t) {
    drawSky(t);
    drawSkyline();
    drawCity();
    drawStreet();
    drawWalkers(t);
    drawHero(t);
  }

  let last = -1;
  function loop(t) {
    // 도트 느낌을 살리려고 초당 약 12프레임만 그립니다.
    if (t - last >= 83) { frame(t); last = t; }
    requestAnimationFrame(loop);
  }

  layout();
  if (reduceMotion) {
    frame(0);
  } else {
    requestAnimationFrame(loop);
  }
  // 무대 크기나 화면(본문) 크기가 바뀌면 다시 배치합니다.
  const relayout = () => { layout(); frame(reduceMotion ? 0 : performance.now()); };
  new ResizeObserver(relayout).observe(root);
  new ResizeObserver(relayout).observe(document.body);

  // 스페이스 바로 시작(입력창이 없는 화면이라 안전합니다). 게임 안 상호작용 키와 같은 키입니다.
  // 다른 버튼(전체화면 버튼 등)에 포커스가 있으면 그 버튼의 Space 동작만 일어나게 둡니다.
  // 링크는 Space로 눌리지 않으므로 '게임 시작' 링크에 초점이 있어도 여기서 시작합니다.
  // preventDefault로 Space의 기본 동작(페이지 스크롤)을 막습니다.
  const start = root.querySelector(".office-home-start");
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || !start) return;
    if (e.target instanceof Element && e.target.closest("button, input, textarea, select, a:not(.office-home-start)")) return;
    e.preventDefault();
    start.click();
  });
})();
