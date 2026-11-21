/**
 * 가운데 복도를 오르내리는 장식용 순찰 직원.
 * 경로는 맵 JSON의 patrol({sprite, x, y0, y1, speed})에서 읽습니다.
 * 클릭·충돌·서버 저장이 없는 그림일 뿐이라 게임 진행에는 영향을 주지 않습니다.
 * 움직임 줄이기 설정이면 한자리에 서 있고, 탭이 숨겨지면 멈춥니다.
 */
window.startOfficePatrol = function (world, map) {
  "use strict";
  const route = map && map.patrol;
  if (!world || !route || world.querySelector(".office-patrol")) return;
  const el = document.createElement("span");
  el.className = "office-hotspot office-patrol";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<span class="spot-sprite"><canvas></canvas></span>';
  world.appendChild(el);
  const canvas = el.querySelector("canvas");
  let y = route.y0, dir = 1, facing = null, previous = null;

  function place() {
    el.style.left = `${route.x / map.width * 100}%`;
    el.style.top = `${y / map.height * 100}%`;
    const next = dir > 0 ? "down" : "up";
    if (next !== facing) { facing = next; window.drawOfficeSprite?.(canvas, route.sprite, facing); }
  }

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { place(); return; }
  el.classList.add("is-walking");
  function tick(time) {
    if (document.hidden) { previous = null; requestAnimationFrame(tick); return; }
    const dt = previous === null ? 0 : Math.min((time - previous) / 1000, .05);
    previous = time;
    y += dir * route.speed * dt;
    if (y >= route.y1) { y = route.y1; dir = -1; }
    if (y <= route.y0) { y = route.y0; dir = 1; }
    place();
    requestAnimationFrame(tick);
  }
  place();
  requestAnimationFrame(tick);
};
