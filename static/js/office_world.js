/** WASD 이동의 공통 충돌 규칙. Node 테스트에서도 같은 함수를 실행합니다. */
(function (scope) {
  "use strict";
  function canStand(map, x, y) {
    const [left, top, right, bottom] = map.bounds;
    const r = map.radius;
    return x >= left + r && x <= right - r && y >= top + r && y <= bottom - r
      && !(map.obstacles || [...map.walls, ...map.objects.filter(item=>item.solid).map(item=>item.rect)])
        .some(([ox, oy, w, h]) => x + r > ox && x - r < ox + w && y + r > oy && y - r < oy + h);
  }
  function clearLine(map, from, to) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4));
    for (let i = 1; i <= steps; i++) {
      if (!canStand(map, from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps)) return false;
    }
    return true;
  }
  const api = { canStand, clearLine };
  if (typeof module !== "undefined") module.exports = api;
  else scope.OfficeWorld = api;
})(globalThis);
