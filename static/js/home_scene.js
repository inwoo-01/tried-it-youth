/**
 * 시작 화면 배경: "아침 출근길" 도트 장면.
 * 화면 크기에 맞춰 작은 해상도로 그린 뒤 정수 배율로 키워 픽셀이 또렷하게 보이게 합니다.
 * 앞줄에는 커피와 가방을 든 주인공, 뒷줄에는 다른 출근자들이 걸어갑니다.
 * Enter 키를 누르면 '게임 시작' 링크로 이동합니다.
 */
(function () {
  const root = document.querySelector(".office-home");
  const canvas = root && root.querySelector(".office-home-scene");
  if (!canvas) return;
  const c = canvas.getContext("2d");
  if (!c) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SKY = ["#7ec8e3", "#8dd0e6", "#9dd7e8", "#addeea", "#bfe5ec", "#d0ebec", "#e2efe6", "#f2efd8", "#fbe7c0"];
  const GROUND_DEPTH = 26; // 지평선 아래(인도+도로) 높이, 논리 픽셀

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
  ];

  let W = 0, H = 0, horizon = 0, scale = 1;
  let buildings = [], farBuildings = [], clouds = [], birds = [], trees = [];

  // 매번 같은 도시 모양이 나오도록 고정 시드 난수를 씁니다.
  function rng(seed) {
    return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  const fill = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x | 0, y | 0, w | 0, h | 0); };

  function sprite(rows, x, y, colors, flip) {
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const k = flip ? row[row.length - 1 - rx] : row[rx];
        if (colors[k]) fill(x + rx, y + ry, 1, 1, colors[k]);
      }
    });
  }

  function layout() {
    const rect = root.getBoundingClientRect();
    scale = Math.max(2, Math.round(rect.height / 150));
    W = Math.ceil(rect.width / scale);
    H = Math.ceil(rect.height / scale);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = W * scale + "px";
    canvas.style.height = H * scale + "px";
    c.imageSmoothingEnabled = false;
    horizon = H - GROUND_DEPTH;

    const r = rng(11);
    farBuildings = [];
    for (let x = -4; x < W; ) {
      const w = 6 + Math.floor(r() * 10);
      farBuildings.push({ x, w, h: 14 + Math.floor(r() * 30) });
      x += w + 1;
    }
    const tones = ["#5e7f8f", "#47616e", "#6b8a7f", "#8a7a6e", "#4f6d80"];
    buildings = [];
    for (let x = -2; x < W; ) {
      const w = 10 + Math.floor(r() * 12);
      buildings.push({ x, w, h: 18 + Math.floor(r() * 34), tone: tones[Math.floor(r() * tones.length)] });
      x += w + 2 + Math.floor(r() * 4);
    }
    trees = [];
    for (let x = 6 + Math.floor(r() * 10); x < W; x += 34 + Math.floor(r() * 20)) trees.push(x);
    clouds = [0.1, 0.45, 0.8].map((f, i) => ({ x: f * W, y: Math.round(H * (0.1 + i * 0.07)), w: 16 + i * 5 }));
    birds = [0, 1, 2].map((i) => ({ x: r() * W, y: Math.round(H * 0.18 + i * 5), p: i * 2 }));
  }

  function drawSky(t) {
    const band = Math.ceil(horizon / SKY.length);
    SKY.forEach((color, i) => fill(0, i * band, W, band + 1, color));
    // 아침 해(왼쪽 위)
    const sx = Math.round(W * 0.12), sy = Math.round(horizon * 0.3), sr = 7;
    for (let y = -sr - 2; y <= sr + 2; y++) {
      const halo = Math.floor(Math.sqrt(Math.max(0, (sr + 2) ** 2 - y * y)));
      fill(sx - halo, sy + y, halo * 2 + 1, 1, "#fff0c8");
    }
    for (let y = -sr; y <= sr; y++) {
      const half = Math.floor(Math.sqrt(sr * sr - y * y));
      fill(sx - half, sy + y, half * 2 + 1, 1, y > 2 ? "#ffd98a" : "#ffe7a3");
    }
    // 구름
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

    // 문해전자 사옥(오른쪽, 가장 높은 건물)
    const cw = Math.max(26, Math.round(W * 0.12));
    const cx = Math.round(W * 0.78 - cw / 2);
    const ch = Math.round(horizon * 0.66);
    const ct = horizon - ch;
    fill(cx - 1, ct - 1, cw + 2, ch + 1, "#1d3040");
    fill(cx, ct, cw, ch, "#2f4a5c");
    fill(cx + 2, ct + 4, cw - 4, 5, "#80dbd5");
    fill(cx + 4, ct + 6, cw - 8, 1, "#2f4a5c");
    fill(Math.round(cx + cw / 2), ct - 7, 1, 6, "#47616e");
    for (let y = ct + 13; y < horizon - 9; y += 5) {
      for (let x = cx + 3; x < cx + cw - 3; x += 4) {
        fill(x, y, 2, 3, (x + y) % 7 ? "#9fd8e0" : "#cfeef0");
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
    // 인도(타일) → 연석 → 도로
    fill(0, horizon, W, 19, "#d9cfbd");
    for (let y = horizon + 4; y < horizon + 19; y += 5) fill(0, y, W, 1, "#c4b8a3");
    for (let x = 0; x < W; x += 8) fill(x, horizon, 1, 19, "#c4b8a3");
    fill(0, horizon + 19, W, 2, "#8a8f92");
    fill(0, horizon + 21, W, H - horizon - 21, "#4a5560");
    for (let x = 2; x < W; x += 12) fill(x, horizon + 23, 6, 1, "#f2efd8");
  }

  function drawWalkers(t) {
    WALKERS.forEach((w) => {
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
    const x = reduceMotion ? Math.round(W * 0.2) : Math.floor(t / 90) % span - 16;
    const step = reduceMotion ? 0 : Math.floor(t / 180) % 2;
    const rows = HERO_TOP.concat(HERO_LEGS[step]);
    const feet = horizon + 16;
    // 발밑 그림자
    fill(x + 3, feet, 11, 1, "#c4b8a3");
    sprite(rows, x, feet - rows.length - step, HERO_COLOR, false);
  }

  function frame(t) {
    drawSky(t);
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
  new ResizeObserver(() => { layout(); frame(reduceMotion ? 0 : performance.now()); }).observe(root);

  // Enter 키로 시작(입력창이 없는 화면이라 안전합니다)
  const start = root.querySelector(".office-home-start");
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && start && document.activeElement !== start) start.click();
  });
})();
