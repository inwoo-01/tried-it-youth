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
  c.imageSmoothingEnabled = false;
  const tier = state.tier || 1;
  const owned = new Set(state.purchased || []);
  const fill = (x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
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
  function plant(x,y,w=32,h=40) {
    box(x+w*.2,y+h*.6,w*.6,h*.4,"#c78c65","#805d49",3);
    fill(x+w*.4,y,7,h*.7,"#3c9477");
    fill(x,y+9,w*.65,14,"#6bb29a"); fill(x+w*.4,y+3,w*.6,17,"#80bea0");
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
    fill(x+8,top,w-16,face,shade(room.floor,.72));
    fill(x+8,top,w-16,2,shade(room.floor,.6));
    for(let col=x+8+48;col<x+w-8;col+=48) fill(col,top+2,2,face-4,shade(room.floor,.66));
    fill(x+8,top+face-3,w-16,3,shade(room.floor,.52));
  }
  // 출입문: 벽이 끊긴 자리에 문지방, 양쪽 벽 끝에 문틀, 방 안쪽에 발판 매트를 둡니다.
  function doorway(door) {
    const {x,y0,y1,side}=door, inward = side==="left" ? -1 : 1;
    fill(x,y0,8,y1-y0,"#cdbb98");
    for(let y=y0+6;y<y1;y+=12) fill(x+2,y,4,2,"#b29c76");
    // 문틀은 양쪽 벽 rect 끝 10px 안에만 그려 충돌 영역 밖으로 나가지 않습니다.
    fill(x,y0-10,8,10,"#4f5a57"); fill(x+2,y0-8,4,6,"#9aa49d");
    fill(x,y1,8,10,"#4f5a57"); fill(x+2,y1+2,4,6,"#9aa49d");
    const matW=26, matX = inward<0 ? x-matW-2 : x+10;
    box(matX,y0+14,matW,y1-y0-28,"#7d9c8e","#58766b",3);
    for(let y=y0+22;y<y1-22;y+=8) fill(matX+6,y,matW-12,2,"#6a897c");
  }

  // 아래나 위에 빈 여백을 만들지 않고 지도 전체를 바닥·방·가구로 채웁니다.
  fill(0,0,map.width,map.height,"#b7b9b4");
  for(let y=0;y<map.height;y+=36) {
    fill(0,y,map.width,1,"#a3aaa5");
    for(let x=0;x<map.width;x+=72) fill(x+(y/36%2)*36,y,1,35,"#c9cec7");
  }
  map.rooms.forEach(roomFloor);
  // 중앙 동선은 실제 출입문을 이어 줍니다. 추가적인 하단 빈 복도를 만들지 않습니다.
  fill(782,20,36,map.height-40,"#d4d7cc");
  if(owned.has("rug")) box(360,220,300,96,"#a2c5b7","#789d92",5);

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
    if(object.type==="plant") { plant(x,y,w,h); continue; }
    if(object.type==="desk") {
      table(x,y,w,h); monitor(x+w*.34,y-7,72,45);
      fill(x+25,y+35,38,20,"#ede9d8");
      fill(x+30,y+40,23,2,"#8fa6a4"); fill(x+30,y+46,20,2,"#8fa6a4");
      box(x+w-48,y+23,21,29,"#b8c8a0","#839a86",2);
      chair(x+w*.45-18,y+h+7,tier>=2?"#69a99f":"#7f9da7");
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
    } else if(object.type==="presentation") {
      box(x,y,w,h,"#f3f1e8","#7a8890",4);
      fill(x+22,y+7,90,3,"#9aaeb1"); fill(x+22,y+14,130,3,"#bac9c8");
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
      if(owned.has("sofa")) {
        box(x+40,y+15,34,20,"#f0d7ab","#bfa384",3);
        box(x+w-74,y+15,34,20,"#dacbe7","#a697b2",3);
      }
    } else if(object.type==="stall") {
      box(x,y,w,h,"#a4cbd0","#74999f",5);
      fill(x+7,y+7,w-14,18,"#d9ebea");
      box(x+w*.25,y+37,w*.5,h*.48,"#f6f7ef","#a6bec0",5);
      box(x+w*.35,y+47,w*.3,h*.22,"#c7e1e1","#9dbbbd",4);
      fill(x+w-16,y+27,4,17,"#e9e4c3");
    } else if(object.type==="sink") {
      box(x,y,w,h,"#eef4ed","#8ea9ad",4);
      box(x+8,y+6,w-16,37,"#b2d5db","#779da7",3);
      fill(x+15,y+11,w-30,3,"#e2f4f1");
      box(x+8,y+57,w-16,31,"#d7e6e2","#a3bcbf",4);
      fill(x+w*.45,y+49,8,17,"#7b98a2");
    } else if(object.type==="dryer") {
      box(x,y,w,h,"#f3efde","#a2b0aa",3);
      fill(x+10,y+h-8,w-20,4,"#68868e");
    } else if(object.type==="counter") {
      table(x,y,w,h);
      // 커피 머신, 정수기, 냉장고, 간식 선반을 나란히 놓습니다.
      box(x+18,y-3,80,68,"#475e68","#324852",4);
      box(x+30,y+6,56,22,"#c2d5cd","#77958f",3);
      symbol("cup",x+41,y+54,25);
      box(x+135,y-8,56,77,"#edf4ee","#91aaaf",4);
      box(x+144,y-4,38,35,"#94c6d6","#6c9ba7",3);
      fill(x+156,y+34,15,5,"#6c9ba7");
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

  if(owned.has("monitor")) monitor(555,240,62,43);
  if(owned.has("lamp")) {
    fill(650,254,7,47,"#8d7c6b"); box(636,240,35,21,"#f3dc9f","#b7a37b",3);
  }
  if(owned.has("plant")) plant(650,270);
  if(owned.has("art")) {
    box(1390,48,55,56,"#f5e4be","#9c927b",5);symbol("star",1403,88,29);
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
