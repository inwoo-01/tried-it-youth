/** 기존 사무실 배경을 재사용합니다. 게임 상태는 서버가 관리합니다. */
window.drawOfficeScene = function (canvas, state = {}) {
    const c = canvas.getContext("2d");
    if (!c) return;
    c.imageSmoothingEnabled = false;
    const day = state.day || 1;
    const tier = state.tier || 1;
    const owned = new Set(state.purchased || []);
    const fill = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
    const box = (x, y, w, h, color, edge="#243748", p=5) => {
      fill(x, y, w, h, edge); fill(x+p, y+p, w-p*2, h-p*2, color);
    };
    const label = (word, x, y, font=18, color="#f9efd9") => {
      c.fillStyle=color; c.font=`bold ${font}px system-ui`; c.fillText(word, x, y);
    };
    const table=(x,y,w,h)=>{
      fill(x+6,y+9,w,h,"#5a3a32"); box(x,y,w,h,tier>=2?"#d1a478":"#b98255","#714c39");
      fill(x+9,y+12,w-18,5,tier>=2?"#e6c392":"#db9d68");
    };
    const screen=(x,y)=>{
      box(x,y,65,44,tier>=3?"#324879":"#243e57","#172333");
      fill(x+9,y+8,46,25,tier>=3?"#a4ffe0":"#7bc2cf"); fill(x+29,y+44,7,12,"#495867");
    };
    const plant=(x,y)=>{
      box(x-13,y+15,26,30,"#c18259","#784935",3);
      [-15,-8,0,9,15].forEach((dx,i)=>fill(x+dx-6,y+(i%2)*4-7,14,23,i%2?"#2c926c":"#4caf82"));
    };

    // 바닥·벽: DAY가 바뀌면 자동으로 색이 달라집니다.
    fill(0,0,1000,600,tier>=3?"#0a2941":"#142333");
    const floor=tier>=3?"#c5b8a5":tier>=2?"#bea078":"#ac8259";
    box(29,60,945,510,floor,tier>=3?"#427c88":"#395369",8);
    for(let y=160;y<562;y+=30){
      fill(38,y,927,2,tier>=3?"#b0a18e":"#8a6248");
      for(let x=38;x<965;x+=65) fill(x+((y/30|0)%2)*32,y,2,28,tier>=3?"#b6a997":"#9a7050");
    }
    box(29,25,945,115,tier>=3?"#f0f1e5":tier>=2?"#e5e9e2":"#d7e0d8","#40596c",9);
    [75,205,338].forEach((x)=>{
      box(x,41,104,81,tier>=3?"#a0e5f0":"#72bfd6","#597887",7);
      fill(x+48,46,6,71,"#4c687a"); fill(x+7,85,91,6,"#a0dcef");
    });

    // 회사 이름은 항상 문해전자입니다. 좌측 제목과 중복돼도 DAY 도감과 겹치지 않게 배치.
    box(480,54,220,53,tier>=3?"#dcfff2":"#f5e7cb","#6e746a",5);
    label("문해전자",503,88,25,tier>=3?"#24746c":"#315f58");
    // DAY 숫자는 이미 화면 헤더와 오른쪽 진행표에 표시됩니다.
    // 캔버스에도 중복 표시하면 우측 '회사어 도감' 클릭 버튼과 시각적으로 겹쳐
    // 학습자가 도감이 아닌 날짜 간판을 누르게 됩니다. 이 장식은 제거합니다.
    // 실제 DAY 변경은 Python 서비스의 next_day 동작으로만 처리합니다.

    // 왼쪽 회의 공간
    box(61,160,284,205,tier>=3?"#b6d6d7":"#aab3b4","#647b88",7);
    table(83,240,237,95);
    [116,196,274].forEach((x)=>box(x-13,214,26,27,tier>=2?"#327480":"#44598e","#1d3053",3));
    [116,196,274].forEach((x)=>box(x-13,346,26,19,tier>=2?"#327480":"#44598e","#1d3053",3));
    label("회의실",97,194,19,"#324b5a");

    // 오른쪽 동료 공간과 업무용 책장
    box(652,159,223,204,tier>=2?"#e0ebe6":"#d0d8ce","#7c98a6",6);
    table(670,260,185,71); screen(737,251);
    box(425,147,173,77,tier>=3?"#b0c3b5":"#b58a6a","#594d4b",6);
    for(let x=440;x<586;x+=15) fill(x,160,10,49,["#557f8b","#b5716a","#d3b45e"][x%3]);

    // 내 자리
    const carpet=owned.has("rug")?"#79aaa8":tier>=3?"#e5c9ad":"#bd9873";
    box(295,404,363,140,carpet,"#8d6b57",9);
    table(373,435,207,71); screen(445,424);
    label("MY DESK",415,532,16,"#614b3d");

    // 소파와 휴식 공간
    box(718,426,223,121,"#c4a28c","#926b61",7);
    box(745,454,170,69,tier>=2?"#448c9b":"#70638e","#423e68",7);
    fill(760,464,141,15,tier>=2?"#75b5b2":"#8779a8");

    // 기본 소품과 상호작용 장치
    plant(625,219); plant(927,370); plant(340,388);
    box(791,145,156,53,"#f1e8d5","#3d7181",5);
    label("회사어 도감",803,178,18,"#466671");

    // DAY 4부터 기본 사무실 레벨업. 상점 구매와 무관하게 진행됩니다.
    if(tier>=2){
      box(468,111,238,21,"#6093a0","#325665",3);
      label("GROWING OFFICE",497,126,14,"#f2f9e9");
      box(62,377,165,29,"#ddccaa","#66847d",4);
      label("협업 · 성장",83,398,18,"#35706d");
      plant(699,408);
    }
    // DAY 7에는 조명 간판과 사무실 장비가 추가됩니다.
    if(tier>=3){
      for(let x of [75,380,700]){ box(x,136,88,11,"#fff8c1","#75afaf",3); }
      box(61,172,40,33,"#fcf1d6","#286e79",3);
      label("★",72,195,18,"#d3933e");
      screen(565,255);
      box(612,39,62,13,"#ffd16d","#37747c",3);
    }

    // 유저가 상점에서 구입한 소품은 각각 고유 위치에 그려집니다.
    if(owned.has("plant")) plant(575,408);
    if(owned.has("art")){ box(704,40,40,75,"#f4e7c8","#876c5c",4); label("★",714,89,25,"#f2ac52"); }
    if(owned.has("monitor")) screen(520,424);
    if(owned.has("lamp")){ fill(612,435,7,70,"#64525a"); box(600,432,35,22,"#ffe4aa","#735f60",3); }
    if(owned.has("sofa")){ box(794,469,40,28,"#f3cca0","#bc8c7b",4); box(848,469,40,28,"#f2e7ce","#bc8c7b",4); }
  };
