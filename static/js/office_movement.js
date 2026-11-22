/** 위치는 실시간으로 표시하고, 멈추거나 장소를 열 때 이동 경로를 서버에 저장합니다. */
window.createOfficeMovement = function (options) {
  "use strict";
  const { viewport, world, player, hint, canMove, onInteract, onIdle, onFacing = () => {} } = options;
  const keys = new Map([["KeyW", [0,-1]], ["KeyA", [-1,0]], ["KeyS", [0,1]], ["KeyD", [1,0]]]);
  const FACING = { KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right" };
  // 이동 속도(월드 px/초). 서버(office_space.move)는 경로의 한 점에서 다음 점까지 30px를 넘으면 거부한다.
  // 한 프레임에 쌓이는 점 사이 거리는 최대 SPEED × MAX_DT이므로 250 × 0.04 = 10px로 이 제한 안쪽이다.
  // 이 방식으로 올릴 수 있는 최대 속도는 30 ÷ 0.04 = 750px/s이다.
  const SPEED = 250, MAX_DT = .04;
  // 짧게 톡 눌렀다 떼도 최소 이만큼은 움직인다(월드 px). 꾹 누르면 초당 SPEED만큼.
  const TAP_STEP = 12;
  let facing = "down", press = null;
  const held = new Set();
  const trail = [];
  let map, position, frame = null, previous = null, near = null;

  function isNear(place) {
    const target = map?.places[place];
    return Boolean(target && target.interactive !== false
      && Math.hypot(position.x - target.x, position.y - target.y) <= (target.radius || 85));
  }

  function show() {
    if (!map) return;
    // 지도는 전체 영역을 채우고, 고정된 논리 좌표를 백분율로 표시합니다.
    // 배경만 화면 비율에 맞춰 늘어나며 HTML 캐릭터는 찌그러지지 않습니다.
    player.style.left = `${position.x / map.width * 100}%`;
    player.style.top = `${position.y / map.height * 100}%`;
    world.style.transform = "none";
    const target = Object.entries(map.places).filter(([id]) => isNear(id))
      .sort((a,b) => Math.hypot(position.x-a[1].x, position.y-a[1].y) - Math.hypot(position.x-b[1].x, position.y-b[1].y))[0];
    near = canMove() ? target?.[0] : null;
    world.querySelectorAll("[data-place]").forEach((button) => button.classList.toggle("keyboard-near", button.dataset.place === near));
    const name = near && (map.places[near].name || world.querySelector(`[data-place="${near}"] b`)?.textContent);
    hint.textContent = name ? `Space · ${name} 이용하기` : "WASD로 이동 · 가까운 장소에서 Space";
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
    held.clear();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; previous = null;
    player.classList.remove("is-walking");
  }
  function start() { if (frame === null) frame = requestAnimationFrame(tick); }
  function tick(time) {
    frame = null;
    if (!canMove()) { pause(); return; }
    const dt = previous === null ? 0 : Math.min((time - previous) / 1000, MAX_DT);
    previous = time;
    let dx = 0, dy = 0;
    for (const key of held) { const d = keys.get(key); dx += d[0]; dy += d[1]; }
    const length = Math.hypot(dx,dy);
    if (length) {
      const amount = SPEED*dt/length, before = { ...position };
      step(dx*amount, dy*amount);
      // 대각선 입력인데 한쪽이 벽에 막혀 미끄러지면 실제로 움직이는 쪽을 본다
      const mx = position.x - before.x, my = position.y - before.y;
      if (dx && dy && mx && !my) face(mx > 0 ? "right" : "left");
      else if (dx && dy && my && !mx) face(my > 0 ? "down" : "up");
      if (press) press.travel += SPEED*dt;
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
    } else if (event.code === "Space" && event.target === viewport && near && !event.repeat) {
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

  return { pause, trail, speed: SPEED, facing: () => facing,
    sync(layout, saved) {
      map = layout;
      if (!position || !trail.length) position = { ...saved };
      world.style.width = "100%"; world.style.height = "100%";
      world.querySelectorAll("[data-place], [data-map-marker]").forEach((element) => {
        const p = map.places[element.dataset.place || element.dataset.mapMarker];
        if (p) { element.style.left = `${p.x / map.width * 100}%`; element.style.top = `${p.y / map.height * 100}%`; }
      });
      show();
    },
    reset(saved) { pause(); trail.length = 0; position = { ...saved }; show(); },
    isNear,
  };
};
