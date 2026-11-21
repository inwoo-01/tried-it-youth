/** 위치는 실시간으로 표시하고, 멈추거나 장소를 열 때 이동 경로를 서버에 저장합니다. */
window.createOfficeMovement = function (options) {
  "use strict";
  const { viewport, world, player, hint, canMove, onInteract, onIdle, onFacing = () => {} } = options;
  const keys = new Map([["KeyW", [0,-1]], ["KeyA", [-1,0]], ["KeyS", [0,1]], ["KeyD", [1,0]]]);
  const FACING = { KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right" };
  // 짧게 톡 눌렀다 떼도 최소 이만큼은 움직인다(월드 px). 꾹 누르면 원래대로 초당 200px.
  const TAP_STEP = 12;
  let facing = "down", press = null;
  const held = new Set();
  const trail = [];
  let map, position, frame = null, previous = null, near = null;
  // 클릭 자동 이동: { points: 남은 경유점, onArrive }. 키보드를 누르거나 멈추면 취소됩니다.
  let auto = null;
  const AUTO_SPEED = 480; // 키보드(200)보다 빠르게 걸어 '걷는 시간'을 줄입니다.
  const GRID = 20;

  function show() {
    if (!map) return;
    // 지도는 전체 영역을 채우고, 고정된 논리 좌표를 백분율로 표시합니다.
    // 배경만 화면 비율에 맞춰 늘어나며 HTML 캐릭터는 찌그러지지 않습니다.
    player.style.left = `${position.x / map.width * 100}%`;
    player.style.top = `${position.y / map.height * 100}%`;
    world.style.transform = "none";
    const target = Object.entries(map.places).filter(([id, p]) =>
      Math.hypot(position.x - p.x, position.y - p.y) <= (p.radius || 85))
      .sort((a,b) => Math.hypot(position.x-a[1].x, position.y-a[1].y) - Math.hypot(position.x-b[1].x, position.y-b[1].y))[0];
    near = canMove() ? target?.[0] : null;
    world.querySelectorAll("[data-place]").forEach((button) => button.classList.toggle("keyboard-near", button.dataset.place === near));
    const name = near && (map.places[near].name || world.querySelector(`[data-place="${near}"] b`)?.textContent);
    hint.textContent = name ? `Enter · ${name} 이용하기` : "WASD로 이동 · 가까운 장소에서 Enter";
  }

  // 장애물 목록을 한 번만 만들어 둔 지도(충돌 계산을 빠르게)
  let solidMap = null;
  function solid() {
    if (!solidMap || solidMap.source !== map) {
      solidMap = { ...map, source: map,
        obstacles: map.obstacles || [...map.walls, ...map.objects.filter((item) => item.solid).map((item) => item.rect)] };
    }
    return solidMap;
  }

  /**
   * 현재 위치에서 장소 가까이(반경 안)까지 가는 경로. 20px 격자 BFS 뒤 직선으로 이을 수 있는 점은 건너뜁니다.
   * 모든 구간은 키보드 이동·서버와 같은 clearLine 규칙을 통과합니다.
   */
  function findPath(target, reach) {
    // 경로 계획은 반지름을 3px 넉넉히 잡아 가구 모서리에 붙지 않게 합니다.
    // (서버는 다른 간격으로 선분을 검사하므로, 모서리에 딱 붙은 경로는 서버에서 거부될 수 있음)
    const m = { ...solid(), radius: solid().radius + 3 };
    const [left, top, right, bottom] = m.bounds;
    const cols = Math.floor((right - left) / GRID), rows = Math.floor((bottom - top) / GRID);
    const point = (i, j) => ({ x: left + i * GRID, y: top + j * GRID });
    const key = (i, j) => j * (cols + 1) + i;
    const ok = new Map();
    const stand = (i, j) => {
      const k = key(i, j);
      if (!ok.has(k)) { const p = point(i, j); ok.set(k, OfficeWorld.canStand(m, p.x, p.y)); }
      return ok.get(k);
    };
    // 출발: 지금 위치에서 곧바로 갈 수 있는 가장 가까운 격자점
    const si = Math.round((position.x - left) / GRID), sj = Math.round((position.y - top) / GRID);
    let start = null;
    for (let r = 0; r <= 2 && !start; r++) {
      for (let dj = -r; dj <= r && !start; dj++) {
        for (let di = -r; di <= r && !start; di++) {
          const i = si + di, j = sj + dj;
          if (i >= 0 && j >= 0 && i <= cols && j <= rows && stand(i, j) && OfficeWorld.clearLine(solid(), position, point(i, j))) start = [i, j];
        }
      }
    }
    if (!start) return null;
    const from = new Map([[key(...start), null]]);
    const queue = [start];
    let goal = null;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (queue.length) {
      const [i, j] = queue.shift();
      const p = point(i, j);
      if (Math.hypot(p.x - target.x, p.y - target.y) <= reach) { goal = [i, j]; break; }
      for (const [di, dj] of dirs) {
        const ni = i + di, nj = j + dj, k = key(ni, nj);
        if (ni < 0 || nj < 0 || ni > cols || nj > rows || from.has(k) || !stand(ni, nj)) continue;
        if (di && dj && !OfficeWorld.clearLine(m, p, point(ni, nj))) continue;
        from.set(k, [i, j]);
        queue.push([ni, nj]);
      }
    }
    if (!goal) return null;
    const cells = [];
    for (let c = goal; c; c = from.get(key(...c))) cells.unshift(point(...c));
    // 직선으로 이어지는 점은 건너뛰어 자연스럽게 걷게 합니다.
    const points = [];
    let here = position, index = 0;
    while (index < cells.length) {
      let far = index;
      for (let k = cells.length - 1; k > index; k--) if (OfficeWorld.clearLine(here === position ? solid() : m, here, cells[k])) { far = k; break; }
      points.push(cells[far]);
      here = cells[far];
      index = far + 1;
    }
    return points;
  }

  // 벽에 막혀 못 움직여도 바라보는 방향은 입력대로 바꾼다
  function face(next) {
    if (!next || next === facing) return;
    facing = next;
    if (player.dataset) player.dataset.facing = next;
    onFacing(next);
  }
  // 축을 나눠 충돌을 확인하며 한 걸음 옮긴다. 벽을 따라 미끄러지듯 움직인다.
  function step(dx, dy) {
    const next = { x: position.x + dx, y: position.y + dy };
    const before = { ...position };
    if (OfficeWorld.clearLine(map, position, { x: next.x, y: position.y })) position.x = next.x;
    if (OfficeWorld.clearLine(map, position, { x: position.x, y: next.y })) position.y = next.y;
    if (before.x !== position.x || before.y !== position.y) trail.push({ ...position });
  }

  function pause() {
    press = null;
    auto = null;
    held.clear();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; previous = null;
    player.classList.remove("is-walking");
  }
  function start() { if (frame === null) frame = requestAnimationFrame(tick); }
  function tick(time) {
    frame = null;
    if (!canMove()) { pause(); return; }
    const dt = previous === null ? 0 : Math.min((time - previous) / 1000, .04);
    previous = time;
    if (held.size) auto = null; // 키보드를 누르면 자동 이동은 그만둡니다.
    if (auto) {
      let budget = AUTO_SPEED * dt;
      while (budget > 0 && auto.points.length) {
        const p = auto.points[0], d = Math.hypot(p.x - position.x, p.y - position.y);
        const ax = p.x - position.x, ay = p.y - position.y;
        if (d) face(Math.abs(ax) >= Math.abs(ay) ? (ax > 0 ? "right" : "left") : (ay > 0 ? "down" : "up"));
        if (d <= budget) { position = { ...p }; auto.points.shift(); budget -= d; }
        else { position = { x: position.x + (p.x - position.x) * budget / d, y: position.y + (p.y - position.y) * budget / d }; budget = 0; }
        trail.push({ ...position });
      }
      player.classList.add("is-walking");
      show();
      if (!auto.points.length) {
        const done = auto.onArrive;
        pause(); show();
        done();
        return;
      }
      frame = requestAnimationFrame(tick);
      return;
    }
    let dx = 0, dy = 0;
    for (const key of held) { const d = keys.get(key); dx += d[0]; dy += d[1]; }
    const length = Math.hypot(dx,dy);
    if (length) {
      const amount = 200*dt/length;
      step(dx*amount, dy*amount);
      if (press) press.travel += 200*dt;
    }
    player.classList.toggle("is-walking", Boolean(length));
    show();
    if (!held.size) {
      pause(); show();
      onIdle();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  document.addEventListener("keydown", (event) => {
    if (!map || !canMove() || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey
      || !viewport.closest(".office-rpg").contains(event.target)
      || event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    if (keys.has(event.code)) {
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      if (!event.repeat && !held.has(event.code)) press = { code: event.code, travel: 0 };
      held.add(event.code); face(FACING[event.code]); start();
    } else if (event.key === "Enter" && event.target === viewport && near && !event.repeat) {
      event.preventDefault(); const place = near; pause(); onInteract(place);
    }
  });
  document.addEventListener("keyup", (event) => {
    if (!held.delete(event.code)) return;
    // 방금 누른 키를 짧게 떼면, 아직 못 간 만큼 채워 최소 한 걸음(TAP_STEP)은 움직인다.
    if (press && press.code === event.code && press.travel < TAP_STEP && map && canMove()) {
      const [dx, dy] = keys.get(event.code);
      step(dx * (TAP_STEP - press.travel), dy * (TAP_STEP - press.travel));
    }
    if (press && press.code === event.code) press = null;
    if (held.size) face(FACING[[...held].at(-1)]);
    if (!held.size) { pause(); show(); onIdle(); }
  });
  // 사무실 클릭은 키보드 초점만 옮깁니다. 캐릭터 이동은 WASD 입력에서만 시작합니다.
  viewport.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("button")) viewport.focus({ preventScroll: true });
  });
  document.addEventListener("focusin", (event) => { if (event.target !== viewport) { pause(); onIdle(); } });
  window.addEventListener("blur", () => { pause(); onIdle(); });
  document.addEventListener("visibilitychange", () => { pause(); onIdle(); });
  window.addEventListener("resize", show);
  // 화면 크기가 바뀔 때만 전체 지도를 다시 맞추며 플레이어 추적은 하지 않습니다.
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(show).observe(viewport);

  return { pause, trail, facing: () => facing,
    sync(layout, saved) {
      map = layout;
      if (!position || !trail.length) position = { ...saved };
      world.style.width = "100%"; world.style.height = "100%";
      world.querySelectorAll("[data-place]").forEach((button) => {
        const p = map.places[button.dataset.place];
        if (p) { button.style.left = `${p.x / map.width * 100}%`; button.style.top = `${p.y / map.height * 100}%`; }
      });
      show();
    },
    reset(saved) { pause(); trail.length = 0; position = { ...saved }; show(); },
    isWalking() { return Boolean(auto); },
    /** 장소를 클릭하면 그 앞(반경 안)까지 걸어간 뒤 onArrive를 부릅니다. 이미 가까우면 바로 부릅니다. */
    walkTo(place, onArrive) {
      const p = map?.places[place];
      if (!p || !canMove()) { onArrive(); return; }
      const radius = p.radius || 85;
      if (Math.hypot(position.x - p.x, position.y - p.y) <= radius - 10) { onArrive(); return; }
      const points = findPath(p, Math.max(30, radius - 20));
      if (!points) { onArrive(); return; }
      pause();
      auto = { points, onArrive };
      previous = null;
      start();
    },
    isNear(place) { const p = map?.places[place]; return p && Math.hypot(position.x-p.x,position.y-p.y) <= (p.radius || 85); },
  };
};
