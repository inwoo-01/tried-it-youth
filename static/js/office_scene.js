/**
 * 방마다 복도 쪽 세로 벽의 빈틈(출입문)을 맵 JSON의 벽 데이터에서 찾습니다.
 * 그림과 충돌 판정이 같은 벽 rect를 쓰므로, 문을 그리는 위치와 실제로 지나갈 수 있는 위치가 같습니다.
 * 반환: [{room, x, y0, y1}] — x는 벽의 왼쪽 끝, y0~y1이 비어 있는 구간.
 */
window.officeDoorways = function (map) {
  return map.rooms.map((room) => {
    const [rx, ry, rw, rh] = room.rect;
    const x = room.side === "left" ? rx + rw - 8 : rx;
    const parts = map.walls.filter(([wx, wy, ww, wh]) => wx === x && ww === 8 && wy >= ry && wy + wh <= ry + rh)
      .sort((a, b) => a[1] - b[1]);
    for (let i = 0; i + 1 < parts.length; i++) {
      const y0 = parts[i][1] + parts[i][3], y1 = parts[i + 1][1];
      if (y1 > y0) return { room: room.id, side: room.side, x, y0, y1 };
    }
    return null;
  }).filter(Boolean);
};

/** 한 장의 고정 지도에 여섯 공간을 그립니다. 같은 가구 rect로 서버 충돌도 판정합니다. */
window.drawOfficeScene = function (canvas, state = {}, map = null) {
  const c = canvas.getContext("2d");
  if (!c || !map) return;
  // 화면에 보이는 크기(기기 픽셀)로 직접 그린다. 1600×1080을 그린 뒤 CSS로 줄이면
  // 최근접 이웃 축소에서 1px 선이 빠지거나 굵기가 들쭉날쭉해진다.
  let sx = 1, sy = 1;
  if (canvas.clientWidth && canvas.clientHeight) {
    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    sx = W / map.width; sy = H / map.height;
  }
  c.imageSmoothingEnabled = false;
  const tier = state.tier || 1;
  const owned = new Set(state.purchased || []);
  // 꾸미기 소품 자리: 서버가 보낸 state.placements[소품] = {slot, x, y}(소품 그림의 가운데).
  // 예전 상태처럼 자리 정보가 없으면 원래 기본 자리에 그린다(서버 DECOR_SLOTS의 첫 자리와 같은 좌표).
  const DEFAULT_SPOT = { plant: [666,290], art: [1417,76], rug: [510,268], "desk-clock": [453,274], lamp: [375,270], sofa: [1330,880] };
  const spot = (id) => {
    const p = state.placements && state.placements[id];
    return p ? { slot: p.slot, x: p.x, y: p.y, facing: p.facing || "down" }
      : { slot: null, x: DEFAULT_SPOT[id][0], y: DEFAULT_SPOT[id][1], facing: "down" };
  };
  // 월드 좌표 사각형을 기기 픽셀 경계에 맞춰 칠한다. 아주 얇은 선도 최소 1px은 남긴다.
  const fill = (x,y,w,h,color) => {
    if (w <= 0 || h <= 0) return;
    const X0 = Math.round(x*sx), Y0 = Math.round(y*sy);
    const X1 = Math.max(X0+1, Math.round((x+w)*sx)), Y1 = Math.max(Y0+1, Math.round((y+h)*sy));
    c.fillStyle=color; c.fillRect(X0,Y0,X1-X0,Y1-Y0);
  };
  const box = (x,y,w,h,color,edge="#637477",p=5) => {
    fill(x,y,w,h,edge); fill(x+p,y+p,w-p*2,h-p*2,color);
  };
  // 이모지 대신 도트 그림(한 글자 = 한 칸). 다른 스프라이트와 같은 외곽선 픽셀 톤을 맞춥니다.
  const PIXEL = {
    cup: { colors: { o: "#20303a", w: "#faf3e6", c: "#7a5530", m: "#80dbd5" },
      rows: ["oooooo..", "ommmmo..", "owccwooo", "owwwwo.o", "owwwwooo", ".owwo...", "..oo...."] },
    cookie: { colors: { o: "#7a5530", b: "#d9a35f", d: "#5a3b20" },
      rows: ["..ooo..", ".obbbo.", "obdbbbo", "obbbdbo", "obdbbbo", ".obbbo.", "..ooo.."] },
    star: { colors: { o: "#af7c3d", y: "#f5bc65" },
      rows: ["...o...", "..oyo..", "ooyyyoo", ".oyyyo.", ".oyoyo.", "oo...oo"] },
  };
  const symbol = (name,x,y,size=24) => {
    const art = PIXEL[name], unit = Math.max(2, Math.round(size / art.rows.length));
    const top = y - art.rows.length * unit; // 예전 글자 기준선(y) 위로 그립니다.
    art.rows.forEach((row,r) => { for(let k=0;k<row.length;k++) if(art.colors[row[k]]) fill(x+k*unit,top+r*unit,unit,unit,art.colors[row[k]]); });
  };
  // 기존 그림 규칙(실측): 테두리 = 같은 색을 밝기 약 0.66배로 어둡게, 두께는 짧은 변 기준
  // ~12px→2, ~20px→3, ~60px→4, 80px 이상→5. 새 소품은 이 규칙으로 그린다.
  const prop = (x,y,w,h,color) => {
    const short = Math.min(w,h), p = short < 16 ? 2 : short < 40 ? 3 : short < 75 ? 4 : 5;
    box(x,y,w,h,color,shade(color,.66),Math.min(p, Math.floor(short/3) || 1));
  };
  // 소품 id로 정해지는 고정 난수. 같은 종류도 방마다 조금씩 다르게 그리되, 새로고침해도 모양은 같다.
  function rng(id) {
    let s = [...String(id)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    return (n) => { s = (s * 1103515245 + 12345) >>> 0; return (s >>> 16) % n; };
  }
  function plant(x,y,w=32,h=40,variant=0) {
    box(x+w*.2,y+h*.6,w*.6,h*.4,["#c78c65","#d9d4c7","#7f9399"][variant%3],["#805d49","#9a9586","#4f6066"][variant%3],3);
    fill(x+w*.4,y,7,h*.7,"#3c9477");
    if(variant%3===1) { fill(x+w*.15,y+4,w*.3,12,"#6bb29a"); fill(x+w*.55,y+8,w*.35,12,"#80bea0"); fill(x+w*.3,y-2,w*.35,10,"#80bea0"); }
    else if(variant%3===2) { fill(x+w*.1,y+12,w*.8,10,"#4f9a80"); fill(x+w*.25,y+2,w*.5,12,"#6bb29a"); }
    else { fill(x,y+9,w*.65,14,"#6bb29a"); fill(x+w*.4,y+3,w*.6,17,"#80bea0"); }
  }
  // 쿠션 소파: 바라보는 방향(facing)마다 다르게 그린다. 정면·뒤쪽은 120×56, 옆(왼쪽·오른쪽)은 56×84.
  function sofa({x:cx, y:cy, facing="down"}) {
    const BACK="#7fa39d", SEAT="#8fb3ac", ARM="#76988f", EDGE="#557a77", ARM_EDGE="#4f706b", LEG="#5b4a3e", SHINE="#a9c7c0";
    const CREAM=["#f0d7ab","#bfa384"], LILAC=["#dacbe7","#a697b2"];
    if (facing === "left" || facing === "right") {
      // 옆모습: 등받이가 바라보는 반대쪽에 세로로 길게, 팔걸이는 위아래, 쿠션은 바라보는 쪽에 기대어 있다
      const x=cx-28, y=cy-42, toRight = facing === "right";
      const backX = toRight ? x : x+38, seatX = toRight ? x+14 : x, cushionX = toRight ? x+20 : x+12;
      fill(seatX+4,y+80,6,4,LEG); fill(seatX+32,y+80,6,4,LEG);
      box(seatX,y+6,42,72,SEAT,EDGE,4);
      fill(seatX+(toRight?14:6),y+16,22,52,SHINE);
      box(backX,y,18,84,BACK,EDGE,4);
      box(seatX,y,42,14,ARM,ARM_EDGE,4); box(seatX,y+68,42,14,ARM,ARM_EDGE,4);
      box(cushionX,y+18,24,22,...CREAM,3); box(cushionX,y+44,24,22,...LILAC,3);
      return;
    }
    const x=cx-60, y=cy-28;
    fill(x+10,y+50,8,6,LEG); fill(x+102,y+50,8,6,LEG);
    if (facing === "up") {
      // 뒷모습: 앞쪽(아래)에 등받이 뒷면이 크게 보이고, 그 위로 쿠션 윗부분만 살짝 보인다
      box(x,y+4,120,26,SEAT,EDGE,4);
      box(x+26,y+2,30,12,...CREAM,3); box(x+64,y+2,30,12,...LILAC,3);
      box(x,y+8,20,40,ARM,ARM_EDGE,4); box(x+100,y+8,20,40,ARM,ARM_EDGE,4);
      box(x+6,y+16,108,36,BACK,EDGE,4);
      fill(x+16,y+26,88,4,"#6c918a"); fill(x+16,y+38,88,4,"#6c918a");
      return;
    }
    // 정면: 위쪽 등받이, 아래 좌석, 양옆 팔걸이, 쿠션 두 개
    box(x+8,y,104,26,BACK,EDGE,4);
    box(x,y+20,120,32,SEAT,EDGE,4);
    fill(x+20,y+32,80,6,SHINE);
    box(x,y+10,20,42,ARM,ARM_EDGE,4); box(x+100,y+10,20,42,ARM,ARM_EDGE,4);
    box(x+26,y+8,30,22,...CREAM,3); box(x+64,y+8,30,22,...LILAC,3);
  }
  function monitor(x,y,w=70,h=48) {
    box(x,y,w,h,"#a4d8df","#496773",4);
    fill(x+8,y+8,w-16,3,"#d4f3ee");
    fill(x+w*.45,y+h,8,11,"#536675");
    fill(x+w*.28,y+h+10,w*.45,5,"#71858d");
  }
  function table(x,y,w,h) {
    fill(x+4,y+6,w,h,"#5e534e55");
    box(x,y,w,h,tier>=2?"#cfaa80":"#c49d73","#826851",5);
    fill(x+9,y+9,w-18,4,"#e4c69e");
  }
  function chair(x,y,color="#779ba1") {
    box(x,y,36,22,color,"#536a75",3);
    fill(x+4,y+22,5,8,"#536a75"); fill(x+27,y+22,5,8,"#536a75");
  }
  function roomFloor(room) {
    const [x,y,w,h]=room.rect;
    fill(x,y,w,h,room.floor);
    if(room.pattern==="tile") {
      for(let row=y+8;row<y+h-8;row+=40) {
        for(let col=x+8;col<x+w-8;col+=40) {
          fill(col,row,Math.min(39,x+w-8-col),Math.min(39,y+h-8-row),
            ((col-x+row-y)/40|0)%2?room.floor:room.line);
        }
      }
    } else {
      for(let row=y+26;row<y+h-8;row+=28) {
        fill(x+8,row,w-16,1,room.line);
        for(let col=x+30;col<x+w-8;col+=95) {
          fill(col+((row-y)/28|0)%2*22,row-24,1,24,room.line);
        }
      }
    }
  }
  // #rrggbb 색을 어둡게(ratio<1)·밝게(ratio>1) 만듭니다.
  const shade = (hex, ratio) => "#" + [1,3,5].map((i) =>
    Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i,i+2),16)*ratio))).toString(16).padStart(2,"0")).join("");
  // 윗벽 앞면: 위에서 내려다본 지도에서 벽이 서 있는 것처럼 보이게, 윗벽 바로 아래에 바닥보다 어두운 띠를 깝니다.
  // 앞면은 걷는 영역 위쪽 끝(벽 + 캐릭터 반경)보다 위에 있어 충돌 판정과 어긋나지 않습니다.
  function wallFace(room) {
    const [x,y,w]=room.rect, top=y+8, face=12;
    // 바닥색보다 두 단계 어두운 판(.6) + 더 어두운 위 모서리·이음매·걸레받이
    fill(x+8,top,w-16,face,shade(room.floor,.6));
    fill(x+8,top,w-16,2,shade(room.floor,.48));
    for(let col=x+8+48;col<x+w-8;col+=48) fill(col,top+2,2,face-5,shade(room.floor,.54));
    fill(x+8,top+face-3,w-16,3,shade(room.floor,.4));
    // 벽 앞면 아래 바닥 그림자: 진한 줄 2px + 옅은 줄 3px로 벽이 바닥 위에 서 있는 느낌을 준다
    fill(x+8,top+face,w-16,2,shade(room.floor,.5));
    fill(x+8,top+face+2,w-16,3,shade(room.floor,.82));
  }
  // 출입문(양여닫이): 벽이 끊긴 자리에 문지방 타일, 양쪽 벽 끝에 나무 문틀,
  // 문틀에 달린 문짝 두 장이 방 안쪽으로 90° 열린 모양. 모두 그림이라 충돌 판정은 벽 rect 그대로입니다.
  function doorway(door) {
    const {x,y0,y1,side}=door, inward = side==="left" ? -1 : 1;
    // 문지방: 벽 두께보다 양옆으로 6px씩 넓게, 바닥과 다른 돌 타일
    fill(x-6,y0,20,y1-y0,"#cfc6b4");
    fill(x-6,y0,2,y1-y0,"#a99f8b"); fill(x+12,y0,2,y1-y0,"#a99f8b");
    for(let y=y0+10;y<y1;y+=14) fill(x-4,y,16,1,"#b8ae99");
    // 문 앞 매트(복도 쪽): 고무 테두리 + 코코넛 섬유 결. 바닥에 납작하게 깔린 판이라 그림자 없이 그린다
    // 문 폭의 절반 길이, 복도 쪽으로 넓게 깐 짧은 매트(길쭉하면 벤치처럼 보인다)
    const mw=32, mh=Math.round((y1-y0)/2), mx = inward<0 ? x+8+2 : x-2-mw, my=Math.round((y0+y1-mh)/2);
    fill(mx,my,mw,mh,"#5a4d43");
    fill(mx+2,my+2,mw-4,mh-4,"#a5845b");
    fill(mx+5,my+5,mw-10,mh-10,"#8f6f4a");
    for(let ry=my+7;ry<my+mh-6;ry+=3) fill(mx+7,ry,mw-14,1,"#7d603f");
    fill(mx+2,my+2,mw-4,1,"#bf9d70");
    // 문틀: 벽 끝에서 14px, 벽(8px)보다 양옆 3px씩 두꺼운 나무 기둥
    for(const fy of [y0-14, y1]) {
      fill(x-3,fy,14,14,"#5a3c28");
      fill(x-1,fy+2,10,10,"#8f6440"); fill(x-1,fy+2,10,2,"#b98a5a");
      fill(x-3,fy===y1?fy+14:fy-2,14,2,"#3a271a");
    }
    // 문짝: 문틀에서 방 안쪽으로 열려 벽과 수직으로 놓인 나무판 + 손잡이
    const leaf=46, thick=10, lx = inward<0 ? x-leaf : x+8;
    for(const ly of [y0, y1-thick]) {
      fill(lx,ly+thick,leaf,3,"#5e534e40");
      fill(lx,ly,leaf,thick,"#7a5530"); fill(lx+2,ly+2,leaf-4,thick-4,"#b98a5a");
      fill(lx+2,ly+2,leaf-4,2,"#d3a874");
      fill(inward<0 ? lx+5 : lx+leaf-9, ly+thick/2-2, 4, 4, "#f5d58a");
    }
  }

  // 아래나 위에 빈 여백을 만들지 않고 지도 전체를 바닥·방·가구로 채웁니다.
  fill(0,0,map.width,map.height,"#b7b9b4");
  for(let y=0;y<map.height;y+=36) {
    fill(0,y,map.width,1,"#a3aaa5");
    for(let x=0;x<map.width;x+=72) fill(x+(y/36%2)*36,y,1,35,"#c9cec7");
  }
  map.rooms.forEach(roomFloor);
  // 복도 바닥의 밝은 동선 줄. 맵 JSON의 walkways(세로 복도 → 가로 복도 → 아래 줄 복도)를 따릅니다.
  (map.walkways || [[782,20,36,map.height-40]]).forEach(([x,y,w,h]) => fill(x,y,w,h,"#d4d7cc"));
  if(owned.has("rug")) { const r = spot("rug"); box(r.x-150,r.y-48,300,96,"#a2c5b7","#789d92",5); }

  map.rooms.forEach(wallFace);
  for(const wall of map.walls) {
    const [x,y,w,h]=wall;
    fill(x,y,w,h,"#77817c");
    if(w>h)fill(x+2,y+1,w-4,3,"#d8ddd1");
    else fill(x+1,y+2,3,h-4,"#d8ddd1");
  }
  window.officeDoorways(map).forEach(doorway);

  for(const object of map.objects) {
    const [x,y,w,h]=object.rect;
    if(object.type==="plant") { plant(x,y,w,h,rng(object.id)(3)); continue; }
    if(object.type==="desk") {
      // 책상마다 모니터 구성·서류 위치·컵·의자 위치가 조금씩 다르다(id 기반 고정 난수)
      const r = rng(object.id), flip = r(2) === 1, single = r(3) === 0;
      table(x,y,w,h);
      const mx=Math.round(x+w/2-60+(r(3)-1)*10);
      if(single) {
        monitor(mx+12,y-10,64,40);
        box(mx+84,y+8,34,22,"#9aa3a8","#47616e",2); fill(mx+88,y+11,26,14,"#cfeef0");
      } else { monitor(mx,y-10,56,38); monitor(mx+64,y-10,56,38); }
      if(r(2)) { fill(mx+(single?60:44),y-6,7,7,"#f7f1c8"); fill(mx+(single?68:52),y-4,6,6,"#f5d0c8"); }
      box(mx+22,y+h-22,76,13,"#d9dfdc","#7f8f8c",2);
      for(let k=0;k<3;k++) fill(mx+27,y+h-19+k*3,66,1,"#aab6b3");
      box(mx+104,y+h-21,11,13,"#eef1ee","#7f8f8c",2);
      // 서류 더미(1~3장, 왼쪽 또는 오른쪽)와 컵(텀블러 또는 머그, 반대편)
      const sheets = 1 + r(3), px = flip ? x+w-58 : x+12, cx = flip ? x+16 : x+w-30;
      [[0,"#ede9d8"],[3,"#f6f2e2"],[6,"#e6efe9"]].slice(0,sheets).forEach(([o,color])=>box(px+(flip?-o:o),y+14-o,40,26,color,"#a9a68f",2));
      fill(px+8,y+16,24,2,"#8fa6a4"); fill(px+8,y+21,18,2,"#8fa6a4");
      if(r(2)) { box(cx,y+16,15,25,"#3c8fb0","#2a5f78",2); fill(cx+2,y+13,11,4,"#20303a"); fill(cx+4,y+22,3,12,"#80c4dc"); }
      else { box(cx,y+24,16,16,["#fbfbf6","#f5bc65","#b5716a"][r(3)],"#8a9996",2); fill(flip?cx-4:cx+16,y+28,4,7,"#8a9996"); }
      // 의자: 좌우 위치를 흔들고, 가끔은 옆으로 돌아간 의자
      const chx = x+w*.45-18+(r(5)-2)*9, chairColor = tier>=2?"#69a99f":"#7f9da7";
      if(r(3)===0) { box(chx+4,y+h+5,26,32,chairColor,"#536a75",3); fill(chx+8,y+h+37,5,6,"#536a75"); }
      else chair(chx,y+h+7,chairColor);
    } else if(object.type==="conference") {
      table(x,y,w,h);
      for(let i=0;i<4;i++) {
        chair(x+22+i*90,y-38,"#a593ba");
        chair(x+22+i*90,y+h+10,"#a593ba");
      }
      for(let i=0;i<3;i++) {
        fill(x+45+i*110,y+30,45,30,"#f5f0dd");
        fill(x+50+i*110,y+37,25,2,"#9fb0b1");
        box(x+85+i*110,y+53,14,14,"#bed6cc","#8aa6a1",2);
      }
      // 노트북 한 대와 물병
      box(x+w-70,y+24,44,30,"#9aa3a8","#47616e",3); fill(x+w-64,y+29,32,18,"#cfeef0");
      box(x+18,y+20,12,24,"#bfe3ec","#6f9aa6",2);
      // 빔 프로젝터(스크린을 향함): 테이블 가운데 위쪽
      prop(x+w/2-17,y+6,34,18,"#d9dfdc"); fill(x+w/2-6,y+4,12,4,"#20303a"); fill(x+w/2+9,y+12,3,3,"#80dbd5");
    } else if(object.type==="presentation") {
      box(x,y,w,h,"#f3f1e8","#7a8890",3);
      fill(x+22,y+5,90,2,"#9aaeb1"); fill(x+22,y+10,130,2,"#bac9c8");
    } else if(object.type==="cabinet") {
      box(x,y,w,h,"#b7c6bd","#7b8e88",4);
      const rows=Math.max(2,Math.floor(h/42)), rowHeight=(h-10)/rows;
      for(let i=0;i<rows;i++) {
        fill(x+6,y+6+i*rowHeight,w-12,rowHeight-3,i%2?"#d1c5ab":"#b9cbd0");
        fill(x+w*.4,y+13+i*rowHeight,w*.2,4,"#7b8d8b");
      }
    } else if(object.type==="chart") {
      box(x,y,w,h,"#f5edda","#958970",4);
      ["#80b6ac","#d3a275","#9badd0","#bb9fbf"].forEach((color,i)=>fill(x+22+i*34,y+10+i%2*5,20,h-15-i%2*5,color));
    } else if(object.type==="sofa") {
      box(x,y,w,h,"#8ba7a2","#617d7f",5);
      fill(x+12,y+8,w-24,10,"#b9c9ba");
    } else if(object.type==="stall") {
      // 칸막이 화장실: 양옆 칸막이 벽, 안쪽 변기(물탱크+변좌), 아래쪽 반쯤 열린 문
      fill(x,y,w,h,"#dcebec");
      fill(x,y,6,h,"#74999f"); fill(x+w-6,y,6,h,"#74999f"); fill(x,y,w,6,"#74999f");
      box(x+w/2-20,y+10,40,16,"#f6f7ef","#8eaab0",3);
      box(x+w/2-16,y+28,32,40,"#f6f7ef","#8eaab0",4);
      box(x+w/2-10,y+36,20,24,"#c7e1e1","#a6bec0",3);
      fill(x+w-20,y+52,10,12,"#ece8d6"); fill(x+w-18,y+50,6,3,"#b7b29b");
      fill(x+6,y+h-10,w*.45,10,"#8fb6bb"); fill(x+6,y+h-10,w*.45,2,"#bcd8da");
      fill(x+w*.45-2,y+h-12,4,4,"#e9c46a");
    } else if(object.type==="vanity") {
      // 거울 달린 세면대: 벽에 거울 2개, 아래 상판에 세면볼 2개와 수전
      // 거울은 세면대 바로 위 벽(벽 앞면 띠)에 건다
      box(x+6,y-22,w/2-10,16,"#cfe9ef","#7b98a2",2); box(x+w/2+4,y-22,w/2-10,16,"#cfe9ef","#7b98a2",2);
      fill(x+10,y-19,8,2,"#f4fbfb"); fill(x+w/2+8,y-19,8,2,"#f4fbfb");
      box(x,y+6,w,h-6,"#eef4ed","#8ea9ad",4);
      [x+14,x+w/2+8].forEach((bx)=>{
        box(bx,y+14,w/2-22,22,"#b2d5db","#779da7",3);
        fill(bx+(w/2-22)/2-2,y+8,4,8,"#7b98a2");
      });
    } else if(object.type==="dryer") {
      box(x,y,w,h,"#f3efde","#a2b0aa",3);
      fill(x+6,y+h-7,w-12,4,"#68868e");
    // ── 벽걸이 소품: 벽 윗선+앞면(약 20px 띠) 안에 걸리도록 작게 그린다 ──
    } else if(object.type==="whiteboard") {
      box(x,y,w,h,"#fbfbf6","#7a8890",2);
      fill(x+6,y+4,w*.42,2,"#3c8fb0"); fill(x+6,y+8,w*.58,2,"#b5574f"); fill(x+6,y+12,w*.3,2,"#3c8fb0");
      box(x+w-26,y+4,18,9,"#fbfbf6","#3c8fb0",1);
      fill(x+4,y+h-2,w-8,2,"#9aa49d");
    } else if(object.type==="noticeboard") {
      box(x,y,w,h,"#c9a46c","#8a6a44",2);
      ["#f7f1c8","#cfe8f0","#f5d0c8","#e0f0cf","#f7f1c8"].forEach((color,i)=>{
        const px=x+5+i*((w-14)/5), py=y+3+(i%2)*2;
        if(px+10<x+w-3) { fill(px,py,10,h-8,color); fill(px+4,py-1,3,2,"#b5574f"); }
      });
    } else if(object.type==="clock") {
      fill(x+3,y,w-6,h,"#2b3440"); fill(x,y+3,w,h-6,"#2b3440");
      fill(x+3,y+2,w-6,h-4,"#fbfbf6"); fill(x+2,y+3,w-4,h-6,"#fbfbf6");
      fill(x+w/2-1,y+3,2,h/2-2,"#20303a"); fill(x+w/2,y+h/2-1,w/2-3,2,"#20303a");
    // ── 부서별 전용 소품(기존 테두리·팔레트 규칙을 따르는 prop()로 그림) ──
    } else if(object.type==="serverrack") {
      // 개발: 서버랙. 칸마다 상태 LED(민트·금색)
      prop(x,y,w,h,"#47616e");
      for(let k=0;k<4;k++) {
        prop(x+5,y+6+k*((h-12)/4),w-10,(h-12)/4-3,"#2b3440");
        fill(x+9,y+10+k*((h-12)/4),3,3,k%2?"#f5bc65":"#80dbd5"); fill(x+15,y+10+k*((h-12)/4),12,2,"#536a75");
      }
    } else if(object.type==="cables") {
      // 개발: 바닥에 늘어진 케이블 뭉치(통과 가능)
      [["#20303a",0],["#3c8fb0",3],["#b5574f",6]].forEach(([color,o])=>{
        fill(x,y+o,w*.45,2,color); fill(x+w*.45,y+o-2,2,4,color); fill(x+w*.45,y+o-2,w*.55,2,color);
      });
    } else if(object.type==="figure") {
      // 개발: 모니터 옆 작은 피규어(금색 로봇)
      fill(x+2,y+h-3,w-4,3,"#47616e");
      prop(x+2,y+5,w-4,h-8,"#f5bc65"); fill(x+3,y,w-6,6,"#f5bc65"); fill(x+4,y+2,1,1,"#20303a"); fill(x+w-5,y+2,1,1,"#20303a");
    } else if(object.type==="moodboard") {
      // 마케팅: 벽걸이 무드보드(사진·색 견본)
      prop(x,y,w,h,"#fbfbf6");
      ["#b5716a","#f5bc65","#6bb29a","#9badd0","#e8bde5"].forEach((color,i)=>fill(x+4+i*((w-8)/5),y+3+(i%2)*3,(w-8)/5-2,h-9,color));
    } else if(object.type==="samplebox") {
      // 마케팅: 뚜껑이 열린 샘플 상자 안의 제품들
      prop(x,y+6,w,h-6,"#d2a874");
      fill(x+3,y,w-6,6,"#e9d2a5");
      ["#3c8fb0","#b5716a","#6bb29a"].forEach((color,i)=>fill(x+5+i*((w-10)/3),y+9,(w-10)/3-2,8,color));
    } else if(object.type==="binders") {
      // 인사·총무: 서류철 더미(색깔 등 라벨)
      ["#557f8b","#c9a46c","#7a6aa0","#6bb29a"].forEach((color,i)=>{
        prop(x+(i%2)*3,y+h-10-i*9,w-3,10,color); fill(x+(i%2)*3+5,y+h-7-i*9,8,3,"#fbfbf6");
      });
    } else if(object.type==="approval") {
      // 인사·총무: 결재판(클립보드+서류) + 도장 + 인주
      prop(x,y,24,h,"#8a6a44"); fill(x+8,y-1,8,4,"#9aa3a8"); fill(x+3,y+4,18,h-7,"#fbfbf6");
      fill(x+5,y+8,12,1,"#8fa6a4"); fill(x+5,y+12,10,1,"#8fa6a4"); fill(x+12,y+h-10,6,6,"#c9574f");
      prop(x+28,y+6,8,16,"#6b4a34"); fill(x+28,y+20,8,4,"#c9574f");
      prop(x+w-12,y+12,12,10,"#47616e"); fill(x+w-10,y+14,8,5,"#b5574f");
    } else if(object.type==="projscreen") {
      // 회의실: 벽 위 케이스에서 내려온 빔프로젝터 스크린 + 비친 발표 화면
      prop(x-6,y,w+12,8,"#9aa3a8");
      fill(x,y+8,w,h-12,"#fbfbf6"); fill(x,y+h-4,w,4,"#47616e");
      fill(x+10,y+12,w-20,h-22,"#d9eef3");
      fill(x+18,y+16,w*.35,3,"#3c8fb0"); fill(x+18,y+22,w*.5,2,"#9aaeb1");
      fill(x+w*.62,y+15,w*.22,h-28,"#f5bc65");
    } else if(object.type==="calendar") {
      box(x,y,w,h,"#fbfbf6","#8a9996",2); fill(x+2,y+2,w-4,4,"#c9574f");
      for(let r=0;r<2;r++) for(let k=0;k<4;k++) fill(x+4+k*4,y+8+r*4,2,2,"#9aa49d");
    } else if(object.type==="aircon") {
      box(x,y,w,h,"#eef1ee","#8a9996",2);
      for(let k=0;k<3;k++) fill(x+4,y+h-6+k*1.5,w-8,1,"#aab6b3");
      fill(x+w-8,y+3,3,2,"#80dbd5");
    } else if(object.type==="frame") {
      box(x,y,w,h,"#9ad0e0","#8a6a44",2);
      fill(x+2,y+h*.55,w-4,h*.45-2,"#6bb29a");
      fill(x+w*.3,y+h*.35,w*.25,h*.25,"#4f9a80"); fill(x+w-8,y+3,4,4,"#f5d58a");
    } else if(object.type==="printer") {
      box(x,y+10,w,h-10,"#d6dcd9","#6f7f7c",3);
      box(x+6,y,w-12,14,"#eef1ee","#8a9996",2);
      fill(x+8,y+h-14,w-16,6,"#47616e"); fill(x+10,y+h-12,w-20,2,"#fbfbf6");
      fill(x+w-12,y+18,5,4,"#80dbd5");
    } else if(object.type==="bin") {
      box(x,y+4,w,h-4,"#7f9399","#4f6066",2); fill(x-1,y,w+2,6,"#5c6f75");
      fill(x+4,y+10,w-8,2,"#9fb1b6");
    } else if(object.type==="water") {
      box(x+5,y,w-10,18,"#a9dcef","#5c9cb4",3); fill(x+9,y+4,4,10,"#d6f1fa");
      box(x,y+16,w,h-16,"#f1f4f1","#8a9996",3);
      fill(x+6,y+24,5,5,"#3c8fb0"); fill(x+w-11,y+24,5,5,"#b5574f"); fill(x+5,y+h-10,w-10,4,"#9aa49d");
    } else if(object.type==="boxes") {
      [[0,12,34,24],[30,12,32,24],[12,0,34,16]].forEach(([ox,oy,bw,bh])=>{
        box(x+ox,y+oy,bw,bh,"#d2a874","#93703f",2); fill(x+ox+bw/2-2,y+oy+2,4,bh-4,"#e9d2a5");
      });
    } else if(object.type==="banner") {
      fill(x+w/2-2,y+h-6,4,6,"#47616e"); fill(x+2,y+h-4,w-4,4,"#47616e");
      box(x,y,w,h-6,"#f5bc65","#af7c3d",3);
      fill(x+5,y+8,w-10,4,"#fbfbf6"); fill(x+5,y+16,w-10,14,"#b5716a"); fill(x+5,y+36,w-14,3,"#fbfbf6");
    } else if(object.type==="sidetable") {
      box(x,y,w,h,"#c49d73","#826851",3);
      box(x+10,y+5,12,14,"#c78c65","#805d49",2); fill(x+12,y+1,8,6,"#6bb29a");
      box(x+w-14,y+16,9,10,"#fbfbf6","#8a9996",2);
    } else if(object.type==="coatrack") {
      fill(x+w/2-2,y+6,4,h-10,"#6b4a34"); fill(x+2,y+h-4,w-4,4,"#4a3424");
      fill(x+2,y+6,w-4,3,"#6b4a34"); box(x,y+10,10,18,"#47616e","#2b3440",2); box(x+w-10,y+8,10,14,"#b5716a","#7a4a44",2);
    } else if(object.type==="wcsign") {
      box(x,y,w,h,"#fbfbf6","#47616e",2);
      fill(x+7,y+3,4,4,"#3c8fb0"); fill(x+6,y+7,6,h-9,"#3c8fb0");
      fill(x+w/2-1,y+3,2,h-6,"#9aa49d");
      fill(x+w-11,y+3,4,4,"#c9574f"); fill(x+w-12,y+7,6,h-9,"#c9574f");
    } else if(object.type==="cart") {
      box(x,y+10,w,h-14,"#e9c46a","#a8853a",3);
      box(x+6,y,18,18,"#7fb7c8","#4f7f8e",2); fill(x+w-14,y-14,4,26,"#8a6a44"); box(x+w-20,y-18,16,8,"#d9dfdc","#7f8f8c",2);
      fill(x+4,y+h-4,8,4,"#20303a"); fill(x+w-12,y+h-4,8,4,"#20303a");
    } else if(object.type==="wetsign") {
      // 미끄럼 주의 A형 표지판: 위로 좁아지는 노란 판 + 검은 줄무늬("!"는 퀘스트 마커와 헷갈려 쓰지 않음)
      for(let i=0;i<h;i+=2) { const inset=Math.round((h-i)/h*5); fill(x+inset,y+i,w-inset*2,2,Math.floor(i/6)%2?"#20303a":"#f5d33a"); }
      fill(x,y+h-2,w,2,"#a8853a");
    } else if(object.type==="standboard") {
      // 복도의 세워 두는 안내 게시판: 다리 둘 + 코르크판 + 메모
      fill(x+5,y+h-12,3,12,"#47616e"); fill(x+w-8,y+h-12,3,12,"#47616e");
      box(x,y,w,h-12,"#c9a46c","#8a6a44",3);
      fill(x+5,y+6,8,10,"#f7f1c8"); fill(x+15,y+9,8,9,"#cfe8f0"); fill(x+7,y+20,12,8,"#f5d0c8");
    } else if(object.type==="vending") {
      box(x,y,w,h,"#c9574f","#7a3430",3);
      box(x+4,y+5,w-8,h*.55,"#cfe9ef","#7b98a2",2);
      for(let r=0;r<3;r++) for(let k=0;k<2;k++) fill(x+7+k*8,y+9+r*9,6,6,["#f5bc65","#6bb29a","#9badd0"][(r+k)%3]);
      fill(x+5,y+h-12,w-10,6,"#20303a");
    } else if(object.type==="recycle") {
      [["#3c8fb0","#2a5f78"],["#6bb29a","#3f7a64"],["#e9c46a","#a8853a"]].forEach(([color,edge],i)=>{
        box(x+i*22,y+4,20,h-4,color,edge,2); fill(x+i*22+3,y,14,5,edge);
      });
    } else if(object.type==="counter") {
      table(x,y,w,h);
      // 커피 머신, 정수기, 냉장고, 간식 선반을 나란히 놓습니다.
      box(x+18,y-3,80,68,"#475e68","#324852",4);
      box(x+30,y+6,56,22,"#c2d5cd","#77958f",3);
      symbol("cup",x+41,y+54,25);
      box(x+135,y-8,56,77,"#edf4ee","#91aaaf",4);
      box(x+144,y-4,38,35,"#94c6d6","#6c9ba7",3);
      fill(x+156,y+34,15,5,"#6c9ba7");
      // 전자레인지(정수기와 냉장고 사이)
      box(x+196,y+8,40,26,"#d9dfdc","#6f7f7c",3); fill(x+200,y+12,24,18,"#47616e"); fill(x+228,y+14,4,4,"#80dbd5");
      box(x+240,y-14,94,88,"#d7e4dd","#8fa7a3",5);
      fill(x+245,y+18,84,4,"#8fa7a3");fill(x+315,y+32,5,18,"#839b99");
      box(x+390,y-6,130,75,"#d7b68b","#9c7e5b",4);
      ["#e9cd84","#a1c2ad","#d8a79e","#a8bbd5"].forEach((color,i)=>{
        box(x+402+i*28,y+5,21,23,color,"#a18c72",2);
        box(x+402+i*28,y+35,21,23,color,"#a18c72",2);
      });
    } else if(object.type==="table") {
      table(x,y,w,h);
      chair(x+10,y+h+9,"#99b4a2");chair(x+w-46,y+h+9,"#99b4a2");
      symbol("cup",x+30,y+42,27); symbol("cookie",x+w-62,y+43,26);
    }
  }

  // 예전에 구매한 모니터는 기존 자리에 둡니다.
  if(owned.has("monitor")) monitor(584,236,40,30);
  // 아래 소품은 자리 좌표(가운데)를 기준으로 그린다. 크기: 시계 30×20, 조명 35×61, 화분 32×40, 포스터 55×56.
  if(owned.has("desk-clock")) {
    const {x:cx,y:cy}=spot("desk-clock"), x=cx-15, y=cy-10;
    box(x,y,30,20,"#d28e6a","#20303a",2);
    fill(x+4,y+4,22,12,"#385962");
    fill(x+7,y+7,2,6,"#b7efc6"); fill(x+12,y+7,2,2,"#b7efc6"); fill(x+12,y+11,2,2,"#b7efc6");
    box(x+17,y+6,6,8,"#385962","#b7efc6",1);
  }
  if(owned.has("lamp")) {
    const {x:cx,y:cy}=spot("lamp"), x=cx-3, y=cy-30;
    fill(x,y+14,7,47,"#8d7c6b"); box(x-14,y,35,21,"#f3dc9f","#b7a37b",3);
  }
  if(owned.has("plant")) { const {x,y}=spot("plant"); plant(x-16,y-20); }
  if(owned.has("sofa")) sofa(spot("sofa"));
  if(owned.has("art")) {
    const {x:cx,y:cy}=spot("art"), x=cx-27, y=cy-28;
    box(x,y,55,56,"#f5e4be","#9c927b",5);symbol("star",x+13,y+40,29);
  }
  if(tier>=2) { plant(750,345);plant(810,690); }
  if(tier>=3) {
    for(const room of map.rooms) {
      const [x,y,w]=room.rect;
      for(let i=0;i<5;i++)box(x+70+i*(w-120)/5,y+12,32,8,"#f7e6a6","#bfb58d",2);
    }
  }
  // 건물 전체는 같은 한 장의 지도입니다. 외곽도 화면 끝까지 그립니다.
  fill(0,0,map.width,8,"#727e79");fill(0,map.height-8,map.width,8,"#727e79");
  fill(0,0,8,map.height,"#727e79");fill(map.width-8,0,8,map.height,"#727e79");
};

/**
 * 지도 바깥 여백(장식 영역): 채도를 낮춘 보도블록 + 화단, 지도를 둘러싼 건물 외벽과 창문.
 * 마지막에 어두운 막을 한 겹 덮어 걸어갈 수 있는 바닥으로 보이지 않게 합니다. 상호작용은 없습니다.
 * box: 무대 안에서 지도가 차지하는 {left, top, width, height}(CSS px), k: 지도 배율(월드 1px당 CSS px)
 */
window.drawOfficeExterior = function (canvas, box, k) {
  const c = canvas.getContext("2d");
  if (!c || !canvas.clientWidth) return;
  const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
  const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  c.imageSmoothingEnabled = false;
  const s = dpr; // CSS px → 기기 픽셀
  const fill = (x, y, w, h, color) => {
    const X0 = Math.round(x * s), Y0 = Math.round(y * s), X1 = Math.max(X0 + 1, Math.round((x + w) * s)), Y1 = Math.max(Y0 + 1, Math.round((y + h) * s));
    c.fillStyle = color; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  };
  const cw = W / s, ch = H / s, tile = Math.max(12, 40 * k);
  // 보도블록: 지도 타일과 같은 크기로, 지도 가장자리에서 시작해 이어지게
  fill(0, 0, cw, ch, "#7d8784");
  for (let y = box.top % tile - tile; y < ch; y += tile) {
    fill(0, y, cw, 1, "#717a77");
    for (let x = box.left % (tile * 2) - tile * 2; x < cw; x += tile * 2) fill(x + (Math.round((y - box.top) / tile) % 2 ? tile : 0), y, 1, tile, "#727b78");
  }
  // 화단: 지도에서 한 칸 떨어진 여백에 일정 간격으로(여백이 좁으면 생략)
  // 화단: 흙 상자 안에 관목을 긴 쪽 방향으로 늘어놓는다(세로 화단도 위아래로 채움)
  const bed = (x, y, w, h) => {
    fill(x, y, w, h, "#5f5b52"); fill(x + 2, y + 2, w - 4, h - 4, "#6b6457");
    const along = Math.max(w, h), across = Math.min(w, h), r = across * .3, step = r * 2.3;
    for (let i = 0; i < Math.floor((along - 6) / step); i++) {
      const p = 4 + i * step, bx = w >= h ? x + p : x + across / 2 - r, by = w >= h ? y + h / 2 - r : y + p;
      fill(bx, by, r * 2, r * 2, i % 2 ? "#6f8a74" : "#7a9480");
      fill(bx + r * .5, by + r * .3, r, r * .6, "#8aa28e");
    }
  };
  const gap = tile * .9, bw = tile * 2.6, bh = tile * .8, wall = Math.max(6, 14 * k), win = Math.max(10, 70 * k);
  const left = box.left, top = box.top, lamps = [];
  // 가로등은 화단 사이 빈칸에 둔다(머리 불빛은 어두운 막 위에 다시 그려 은은하게 빛나게)
  if (left > bh + gap * 2) for (let y = box.top; y + bw < box.top + box.height; y += bw + tile * 1.4) {
    bed(left - gap - bh, y, bh, bw); bed(box.left + box.width + gap, y + tile * .7, bh, bw);
    if (y + bw + tile * 1.4 + bw < box.top + box.height) {
      lamps.push([left - gap - bh / 2, y + bw + tile * .7], [box.left + box.width + gap + bh / 2, y + bw + tile * 1.4]);
    }
  }
  if (top > bh + gap * 2) for (let x = box.left; x + bw < box.left + box.width; x += bw + tile * 1.4) {
    bed(x, top - gap - bh, bw, bh); bed(x + tile * .7, box.top + box.height + gap, bw, bh);
    if (x + bw + tile * 1.4 + bw < box.left + box.width) {
      lamps.push([x + bw + tile * .7, top - gap - bh / 2], [x + bw + tile * 1.4, box.top + box.height + gap + bh / 2]);
    }
  }
  // 외벽 아래(바깥쪽 발치) 꽃 화단: 벽에 붙은 좁은 흙띠에 잎과 꽃을 번갈아 심는다. 자리가 있는 변에만
  const strip = Math.max(4, tile * .3), flowers = ["#e59aa6", "#f3d27a", "#f6f1e7", "#c79be0"];
  const footBed = (x, y, w, h) => {
    fill(x, y, w, h, "#5f5b52");
    const along = Math.max(w, h), across = Math.min(w, h), d = Math.max(2, across * .45), step = d * 1.6;
    for (let i = 0, p = d * .5; p + d < along; i++, p += step) {
      const fx = w >= h ? x + p : x + (across - d) / 2, fy = w >= h ? y + (across - d) / 2 : y + p;
      fill(fx, fy, d, d, i % 3 === 2 ? flowers[(i / 3 | 0) % 4] : i % 2 ? "#6f8a74" : "#7a9480");
    }
  };
  const room = strip + 2;
  if (left - wall > room) {
    footBed(box.left - wall - strip, box.top - wall, strip, box.height + wall * 2);
    footBed(box.left + box.width + wall, box.top - wall, strip, box.height + wall * 2);
  }
  if (top - wall > room) {
    footBed(box.left - wall, box.top - wall - strip, box.width + wall * 2, strip);
    footBed(box.left - wall, box.top + box.height + wall, box.width + wall * 2, strip);
  }
  // 가로등 기둥: 위에서 본 둥근 받침 + 기둥 그림자
  const lampR = Math.max(3, tile * .14);
  lamps.forEach(([x, y]) => {
    fill(x - lampR, y - lampR, lampR * 2, lampR * 2, "#3b4245");
    fill(x, y, lampR * 2.2, Math.max(1, lampR * .5), "#2f363955");
    fill(x - lampR * .5, y - lampR * .5, lampR, lampR, "#59615f");
  });
  // 건물 외벽: 지도를 두른 콘크리트 띠 + 창문. 창마다 보통·불 켜진·불 꺼진·블라인드 창을 섞는다(위치 기반 고정 무늬)
  fill(box.left - wall, box.top - wall, box.width + wall * 2, box.height + wall * 2, "#5d6664");
  fill(box.left - wall, box.top - wall, box.width + wall * 2, 2, "#848d8a");
  const KINDS = ["glass", "lit", "glass", "dark", "blind", "glass", "lit", "blind", "dark"];
  const pane = (x, y, w, h, n) => {
    const kind = KINDS[(n * 7 + 3) % KINDS.length];
    if (kind === "lit") { fill(x, y, w, h, "#d9c27a"); fill(x + w * .15, y + h * .2, w * .7, h * .6, "#f0dc98"); return; }
    if (kind === "dark") { fill(x, y, w, h, "#33434b"); return; }
    if (kind === "blind") {
      fill(x, y, w, h, "#b4b2a3");
      const horiz = w >= h, n2 = Math.max(2, Math.floor((horiz ? w : h) / 3));
      for (let i = 1; i < n2; i++) horiz ? fill(x + i * w / n2, y, 1, h, "#8f8c7d") : fill(x, y + i * h / n2, w, 1, "#8f8c7d");
      return;
    }
    fill(x, y, w, h, "#7d97a1");
  };
  let n = 0;
  for (let x = box.left + win * .4; x + win * .6 < box.left + box.width; x += win * 1.6) {
    pane(x, box.top - wall + wall * .25, win * .6, wall * .5, n++); pane(x, box.top + box.height + wall * .25, win * .6, wall * .5, n++);
  }
  for (let y = box.top + win * .4; y + win * .6 < box.top + box.height; y += win * 1.6) {
    pane(box.left - wall + wall * .25, y, wall * .5, win * .6, n++); pane(box.left + box.width + wall * .25, y, wall * .5, win * .6, n++);
  }
  // 어두운 막: 바깥은 이동·상호작용 영역이 아님을 분명히
  fill(0, 0, cw, ch, "#0f1c2459");
  // 가로등 불빛: 막 위에 은은한 빛 + 따뜻한 등 머리
  lamps.forEach(([x, y]) => {
    fill(x - lampR * 2.6, y - lampR * 2.6, lampR * 5.2, lampR * 5.2, "#f6e3a10f");
    fill(x - lampR * 1.7, y - lampR * 1.7, lampR * 3.4, lampR * 3.4, "#f6e3a11c");
    fill(x - lampR * .7, y - lampR * .7, lampR * 1.4, lampR * 1.4, "#f3d98a");
  });
};
