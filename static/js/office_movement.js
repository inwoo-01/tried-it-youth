/** 위치는 실시간으로 표시하고, 멈추거나 장소를 열 때 이동 경로를 서버에 저장합니다. */
window.createOfficeMovement = function (options) {
  "use strict";
  const { viewport, world, player, hint, canMove, onInteract, onIdle } = options;
  const keys = new Map([["KeyW", [0,-1]], ["KeyA", [-1,0]], ["KeyS", [0,1]], ["KeyD", [1,0]]]);
  const held = new Set();
  const trail = [];
  let map, position, frame = null, previous = null, near = null;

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
    if (near === "desk") options.onDeskArrival?.();
    world.querySelectorAll("[data-place]").forEach((button) => button.classList.toggle("keyboard-near", button.dataset.place === near));
    const name = near && (map.places[near].name || world.querySelector(`[data-place="${near}"] b`)?.textContent);
    hint.textContent = name ? `Enter · ${name} 이용하기` : "WASD로 이동 · 가까운 장소에서 Enter";
  }

  function pause() {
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
    let dx = 0, dy = 0;
    for (const key of held) { const d = keys.get(key); dx += d[0]; dy += d[1]; }
    const length = Math.hypot(dx,dy);
    if (length) {
      const amount = 200*dt/length;
      const next = { x: position.x + dx*amount, y: position.y + dy*amount };
      const before = { ...position };
      if (OfficeWorld.clearLine(map, position, { x: next.x, y: position.y })) position.x = next.x;
      if (OfficeWorld.clearLine(map, position, { x: position.x, y: next.y })) position.y = next.y;
      if (before.x !== position.x || before.y !== position.y) trail.push({ ...position });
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
      viewport.focus({ preventScroll: true }); held.add(event.code); start();
    } else if (event.key === "Enter" && event.target === viewport && near && !event.repeat) {
      event.preventDefault(); const place = near; pause(); onInteract(place);
    }
  });
  document.addEventListener("keyup", (event) => {
    if (!held.delete(event.code)) return;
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

  return { pause, trail,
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
    isNear(place) { const p = map?.places[place]; return p && Math.hypot(position.x-p.x,position.y-p.y) <= (p.radius || 85); },
  };
};
