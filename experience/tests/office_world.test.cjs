const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const world = require("../../static/js/office_world.js");
const map = JSON.parse(readFileSync(join(__dirname,"../../scenarios/office_map_v1.json"),"utf8"));

function controller(width=1000,height=600) {
  const docEvents = {}, winEvents = {}, viewportEvents = {}, frames = new Map();
  let enabled = true, id = 0, time = 0;
  const interactions = [];
  const classes = { toggle() {}, remove() {} };
  const root = { contains: target => Boolean(target.inRoot) };
  const viewport = { inRoot:true, closest: selector => selector === ".office-rpg" ? root : null, focus() {},
    getBoundingClientRect: () => ({left:0,top:0,width,height}),
    addEventListener: (name,fn) => { viewportEvents[name] = fn; } };
  const player = { style:{}, classList:classes };
  const stage = { style:{setProperty(name,value){this[name]=value;}}, querySelectorAll:()=>[],querySelector:()=>({textContent:"place"}) };
  const window = { addEventListener: (name,fn)=>{winEvents[name]=fn;} };
  const document = { addEventListener: (name,fn)=>{docEvents[name]=fn;} };
  vm.runInNewContext(readFileSync(join(__dirname,"../../static/js/office_movement.js"),"utf8"), {
    window, document, OfficeWorld:world,
    requestAnimationFrame: fn=>{frames.set(++id,fn);return id;}, cancelAnimationFrame: id=>frames.delete(id),
  });
  const movement = window.createOfficeMovement({ viewport, world:stage, player, hint:{textContent:""},
    canMove:()=>enabled,onInteract:place=>interactions.push(place),onIdle() {} });
  movement.sync(map,map.spawn);
  function advance(count,ms=16) {
    for (let i=0;i<count;i++) {
      time += ms;
      const pending = [...frames.values()]; frames.clear(); pending.forEach(fn=>fn(time));
    }
  }
  function key(code,extra={}) {
    const event = {code,key:code,target:viewport,preventDefault(){this.defaultPrevented=true;},...extra};
    docEvents.keydown(event); return event;
  }
  function walk(code,frames) { key(code); advance(frames); docEvents.keyup({code}); }
  // 예전 200px/s에서 frames만큼 걸은 것(첫 프레임은 dt=0이라 제자리, 이후 프레임당 3.2px)과 같은 거리를
  // 지금 속도로 걷는다. 남는 거리는 마지막 한 프레임을 짧게 해서 채워, 속도를 바꿔도 같은 지점을 지나가게 한다.
  function walkSame(code,frames) {
    const distance=(frames-1)*3.2, step=movement.speed*.016, full=Math.floor(distance/step);
    const rest=distance-full*step;
    key(code); advance(1); advance(full);
    if (rest>1e-9) advance(1,rest/movement.speed*1000);
    docEvents.keyup({code});
  }
  return { movement, advance, key, walk, walkSame, interactions, stage, player, docEvents, winEvents, viewportEvents,
    enable(value) {enabled=value;}, position:()=>({x:parseFloat(player.style.left)*map.width/100,y:parseFloat(player.style.top)*map.height/100}) };
}

test("WASD reaches the toilet and pantry, and Enter ignores their map markers", () => {
  const h=controller();
  // 세로 복도 → 가로 복도에서 왼쪽 → 아래 줄 복도로 내려가 화장실, 그대로 오른쪽 탕비실(200px/s 기준 프레임당 3.2px)
  h.walkSame("KeyS",49);
  h.walkSame("KeyA",76);
  h.walkSame("KeyS",67);
  h.walkSame("KeyA",70);
  // 화장실·탕비실은 걸어갈 수만 있고 상호작용하지 않는다(interactive: false). Space·Enter 모두 반응하지 않는다.
  for (const place of ["toilet", "pantry"]) {
    const {x, y} = map.places[place], position = h.position();
    assert.ok(Math.hypot(position.x - x, position.y - y) <= map.places[place].radius);
    assert.equal(h.movement.isNear(place), false);
    assert.equal(h.key("Space",{key:" "}).defaultPrevented, undefined);
    assert.equal(h.key("Enter",{key:"Enter"}).defaultPrevented, undefined);
    assert.deepEqual(h.interactions, []);
    if (place === "toilet") h.walkSame("KeyD",133);
  }
  let previous=map.spawn;
  for(const point of h.movement.trail) {
    assert.deepEqual(Object.keys(point).sort(),["x","y"]);
    assert.ok(world.clearLine(map,previous,point));
    assert.ok(Math.hypot(point.x-previous.x,point.y-previous.y)<=30);
    previous=point;
  }
  const {x, y} = map.places.desk;
  h.movement.reset({x, y});
  h.key("Space",{key:" "});
  assert.deepEqual(h.interactions, ["desk"]);
});

test("every saved path point stays within the server's 30px step even at low frame rates", () => {
  // 서버(office_space.move)는 한 점에서 다음 점까지 30px를 넘으면 경로를 거부한다.
  // 프레임이 느려도(dt는 0.04초로 잘림) 한 프레임 이동이 이 제한을 넘지 않아야 한다.
  const h=controller();
  h.key("KeyS"); h.key("KeyA");
  h.advance(40,160); // 프레임 사이 160ms(약 6fps). dt는 0.04초로 잘린다
  h.docEvents.keyup({code:"KeyS"}); h.docEvents.keyup({code:"KeyA"});
  assert.ok(h.movement.trail.length);
  let previous=map.spawn;
  for(const point of h.movement.trail) {
    assert.ok(Math.hypot(point.x-previous.x,point.y-previous.y)<=30);
    previous=point;
  }
});

test("Space (not Enter) interacts with the nearby place", () => {
  const h=controller();
  const {x, y} = map.places.meeting;
  h.movement.reset({x, y});
  assert.equal(h.key("Enter",{key:"Enter"}).defaultPrevented, undefined);
  assert.deepEqual(h.interactions,[]);
  assert.equal(h.key("Space",{key:" "}).defaultPrevented, true);
  assert.deepEqual(h.interactions,["meeting"]);
});

test("clicks and pointer events never move the player", () => {
  const h=controller();
  const event = {clientX:800,clientY:400,target:{closest:()=>null}};
  for (const name of ["pointerdown","click","touchstart"]) h.viewportEvents[name]?.(event);
  h.advance(300);
  assert.deepEqual(h.position(),map.spawn);
  assert.equal(h.movement.trail.length,0);
  assert.deepEqual(h.interactions,[]);
});

test("WASD uses physical keys and pauses for typing, dialogs and lost focus", () => {
  for (const stop of ["release","dialog","blur"]) {
    const h=controller();
    assert.equal(h.key("KeyA",{key:"A"}).defaultPrevented,true);
    h.advance(5);
    assert.ok(h.position().x < map.spawn.x);
    const before=h.position();
    if(stop==="release")h.docEvents.keyup({code:"KeyA"});
    if(stop==="dialog")h.enable(false);
    if(stop==="blur")h.winEvents.blur();
    h.advance(10); h.enable(true); h.advance(10);
    assert.deepEqual(h.position(),before);
  }
  const h=controller();
  h.key("KeyA",{target:{inRoot:true,closest:()=>({})}});
  h.advance(10); assert.deepEqual(h.position(),map.spawn);
});

test("arrow keys do not move and diagonal WASD keeps the same speed", () => {
  const h=controller();
  assert.equal(h.key("ArrowLeft").defaultPrevented,undefined);
  h.advance(20); assert.deepEqual(h.position(),map.spawn);
  h.key("KeyA"); h.key("KeyW"); h.advance(6);
  const p=h.position();
  // 첫 프레임(dt=0)을 빼고 5프레임 × 16ms 동안 속도만큼, 대각선이어도 같은 거리
  assert.ok(Math.abs(Math.hypot(p.x-map.spawn.x,p.y-map.spawn.y)-5*.016*h.movement.speed)<.001);
});

test("a short tap still moves one step and facing follows input even against a wall", () => {
  const h=controller();
  h.key("KeyD"); h.docEvents.keyup({code:"KeyD"});
  assert.ok(Math.abs(h.position().x-(map.spawn.x+12))<1e-6);
  assert.ok(Math.abs(h.position().y-map.spawn.y)<1e-6);
  assert.equal(h.movement.facing(),"right");
  // 위쪽 벽(복도 끝)까지 붙인 뒤 W를 누르면 움직이지 않아도 위를 본다.
  h.walk("KeyW",200);
  const blocked=h.position();
  h.key("KeyA"); h.docEvents.keyup({code:"KeyA"});
  h.key("KeyW"); h.docEvents.keyup({code:"KeyW"});
  assert.equal(h.movement.facing(),"up");
  assert.equal(h.position().y, blocked.y);
});

test("sliding along a wall with diagonal keys faces the direction actually moved", () => {
  const h=controller();
  h.walk("KeyW",200); // 복도 위쪽 끝까지
  // 이동은 한 걸음 단위라 벽 바로 앞(한 걸음 미만)에 멈출 수 있다. 대각선으로 몇 프레임 더 밀어 벽에 완전히 붙인다.
  // 프레임 수는 짧게 둔다(빠른 속도에서도 복도 오른쪽 벽에 닿지 않게).
  h.key("KeyD"); h.key("KeyW"); h.advance(3);
  const top=h.position();
  h.advance(3); // 마지막에 W를 눌렀지만 위는 막혀 오른쪽으로만 간다
  assert.ok(h.position().x>top.x);
  assert.equal(h.position().y,top.y);
  assert.equal(h.movement.facing(),"right");
  h.docEvents.keyup({code:"KeyD"}); h.docEvents.keyup({code:"KeyW"});
});

test("the whole map stays fixed while the icon moves and reset clears pending movement", () => {
  const h=controller(1000,900);
  const fixedTransform=h.stage.style.transform;
  h.walk("KeyD",240);
  assert.equal(h.stage.style.transform,"none");
  assert.equal(h.stage.style.transform,fixedTransform);
  assert.equal(h.stage.style.width,"100%");
  assert.equal(h.stage.style.height,"100%");
  assert.notDeepEqual(h.position(),map.spawn);
  assert.ok(h.movement.trail.length);
  h.movement.reset(map.spawn);
  assert.equal(h.movement.trail.length,0);
  assert.deepEqual(h.position(),map.spawn);
});

test("room walls, furniture and the outer boundary block movement", () => {
  const h=controller();
  h.walkSame("KeyD",80);
  h.walkSame("KeyW",80);
  assert.ok(h.position().y >= 531 && h.position().y < map.spawn.y);
  assert.equal(world.canStand(map,200,470),false);
  assert.equal(world.canStand(map,800,1100),false);
  assert.equal(world.clearLine(map,{x:780,y:400},{x:755,y:400}),false);
});

test("drawn doorways match the collision gaps in every room wall", () => {
  const window={};
  vm.runInNewContext(readFileSync(join(__dirname,"../../static/js/office_scene.js"),"utf8"),{window});
  const doors=window.officeDoorways(map);
  assert.deepEqual(doors.map(d=>d.room).sort(),map.rooms.map(r=>r.id).sort());
  for(const d of doors) {
    const mid=(d.y0+d.y1)/2, inside=d.side==="left"?d.x-30:d.x+38, outside=d.side==="left"?d.x+40:d.x-32;
    assert.ok(world.clearLine(map,{x:outside,y:mid},{x:inside,y:mid}),`${d.room} door is passable`);
    assert.equal(world.canStand(map,d.x+4,d.y0-2),false,`${d.room} upper frame blocks`);
    assert.equal(world.canStand(map,d.x+4,d.y1+2),false,`${d.room} lower frame blocks`);
  }
});

test("canvas does not draw room titles, corridor names or directions", () => {
  const labels=[];
  const context = {fillRect(){},save(){},restore(){},translate(){},fillText(text){labels.push(text);}};
  const window={};
  vm.runInNewContext(readFileSync(join(__dirname,"../../static/js/office_scene.js"),"utf8"),{window});
  window.drawOfficeScene({width:map.width,height:map.height,getContext:()=>context},{day:7,tier:3},map);
  const forbidden = /화장실|탕비실|업무\s?공간|연결\s?복도|오른쪽.*복도|회의실|MY DESK/;
  assert.ok(labels.every(label=>!forbidden.test(label)));
});
