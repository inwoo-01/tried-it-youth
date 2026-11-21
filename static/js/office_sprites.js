/**
 * 사무실 지도·상단 바에 쓰는 도트 스프라이트. 스토리·캐릭터 선택과 같은 외곽선 픽셀 톤입니다.
 * drawOfficeSprite(canvas, kind): 캔버스 크기를 논리 픽셀로 맞추고 그립니다(CSS로 키우고 pixelated).
 *  - 사람(16×24): manager 김 팀장, director 유 부장, assistant 최 대리, marketing 마케팅팀, hr 인사·총무팀,
 *                 ai AI 선배(로봇), player-female / player-male 주인공
 *  - 소품(16×16): desk 내 자리(컴퓨터), shop 꾸미기 상점(쇼핑백), meeting 회의실, toilet 화장실, pantry 탕비실
 *  - 아이콘(12×12): icon-mail, icon-coin, icon-menu
 * 이모지 대신 이 그림을 써서 시작 화면·스토리와 아트 톤을 맞춥니다.
 */
(function () {
  "use strict";
  const O = "#20303a"; // 외곽선
  const SKIN = "#f2c7a0";

  const PEOPLE = {
    manager:   { hair: "#4a4a52", temple: "#9aa0a6", jacket: "#2b3440", shirt: "#e8eef0", tie: "#b5574f" },
    director:  { hair: "#20303a", temple: "#9aa0a6", jacket: "#47616e", shirt: "#e8eef0", tie: "#3c8fb0", beard: true },
    assistant: { hair: "#6b4a34", long: true, jacket: "#7a6aa0", shirt: "#faf3e6", skirt: "#2f4a5c" },
    marketing: { hair: "#3a2a24", bob: true, jacket: "#b5716a", shirt: "#faf3e6", skirt: "#2f4a5c", laptop: true },
    hr:        { hair: "#3a2a24", jacket: "#557f8b", shirt: "#faf3e6", tie: null, lanyard: true },
    "player-female": { hair: "#3a2a24", long: true, jacket: "#5a7d9a", shirt: "#faf3e6", skirt: "#2f4a5c", badge: true },
    "player-male":   { hair: "#3a2a24", jacket: "#3c5a73", shirt: "#faf3e6", tie: "#f5bc65", badge: true },
  };

  // 글자 그림(한 글자 = 한 칸)으로 그리는 소품·아이콘
  const ART = {
    "shop-plant": {
      size: [12, 12], colors: { o: O, g: "#569b76", l: "#8dc699", p: "#d5a482" },
      rows: [
        "............",
        ".......ooo..",
        "..oo..oglo..",
        ".oglo.oggo..",
        ".ogggoggo...",
        "..oggogo....",
        "...ogog.....",
        "..oooooooo..",
        "..oppppppo..",
        "...oppppo...",
        "...oppppo...",
        "....oooo....",
      ],
    },
    "shop-art": {
      size: [12, 12], colors: { o: O, w: "#f8e7ba", y: "#d89243" },
      rows: [
        "............",
        ".oooooooooo.",
        ".owwwwwwwwo.",
        ".owwwywwwwo.",
        ".owwyyywwwo.",
        ".oyyyyyyywo.",
        ".owyyyyywwo.",
        ".owyywyywwo.",
        ".owywwwywwo.",
        ".owwwwwwwwo.",
        ".oooooooooo.",
        "............",
      ],
    },
    "shop-rug": {
      size: [12, 12], colors: { o: O, t: "#7cb8a8", l: "#c4e1c3", w: "#f7e8c4" },
      rows: [
        "............",
        "............",
        "..oooooooo..",
        ".otttttttto.",
        "oolllllllloo",
        "wolwllllwlow",
        "wollllllllow",
        "wolwllllwlow",
        "oolllllllloo",
        ".otttttttto.",
        "..oooooooo..",
        "............",
      ],
    },
    "shop-desk-clock": {
      size: [12, 12], colors: { o: O, c: "#d28e6a", s: "#385962", n: "#b7efc6" },
      rows: [
        "............",
        "............",
        "..oooooooo..",
        ".occcccccco.",
        ".osssssssso.",
        ".osnsnsnnso.",
        ".osnsssnnso.",
        ".osnsnsnnso.",
        ".osssssssso.",
        ".oooooooooo.",
        "..oo....oo..",
        "............",
      ],
    },
    "shop-lamp": {
      size: [12, 12], colors: { o: O, y: "#f4ce79", l: "#fff0bb", b: "#ad8268" },
      rows: [
        "............",
        "....oooo....",
        "...oyyyyo...",
        "...oylyyo...",
        "..oyllyyyo..",
        "..oooooooo..",
        ".....bo.....",
        ".....bo.....",
        ".....bo.....",
        "...oooooo...",
        "..obbbbbbo..",
        "..oooooooo..",
      ],
    },
    "shop-sofa": {
      size: [12, 12], colors: { o: O, t: "#96b6aa", p: "#dec9e8", l: "#efdfef" },
      rows: [
        "............",
        "............",
        "..oooooooo..",
        ".otttttttto.",
        ".ottopootto.",
        "oo.oplppo.oo",
        "otoplppppoto",
        "otoppppppoto",
        "otttttttttto",
        "oooooooooooo",
        ".oo......oo.",
        "............",
      ],
    },
    desk: {
      size: [16, 16], colors: { o: O, s: "#9fd8e0", l: "#cfeef0", y: "#f5bc65", b: "#af7c3d", g: "#47616e", k: "#9aa3a8" },
      rows: [
        "................",
        ".oooooooooooooo.",
        ".osssssssssssso.",
        ".oslllllllllllso",
        ".osyyyyyyyyyysso",
        ".osybyyyyyybysso",
        ".osyybyyyybyysso",
        ".osyyybbbbyyysso",
        ".osyyyyyyyyyysso",
        ".osssssssssssso.",
        ".oooooooooooooo.",
        "......oggo......",
        ".....oggggo.....",
        "..oooooooooooo..",
        "..okkkkkkkkkko..",
        "..oooooooooooo..",
      ],
    },
    shop: {
      size: [16, 16], colors: { o: O, p: "#e8bde5", d: "#c493c0", w: "#ffe7a3" },
      rows: [
        "................",
        ".....oooooo.....",
        "....o......o....",
        "....o......o....",
        "..oooooooooooo..",
        "..oppppppppppo..",
        "..oppppppppppo..",
        "..opppppwpppdo..",
        "..oppppwwwppdo..",
        "..opppppwpppdo..",
        "..oppppppppddo..",
        "..oppppppppddo..",
        "..opppppppdddo..",
        "..oddddddddddo..",
        "..oooooooooooo..",
        "................",
      ],
    },
    meeting: {
      size: [16, 16], colors: { o: O, w: "#fbfbf6", t: "#c49d73", c: "#a593ba", m: "#3c8fb0" },
      rows: [
        ".oooooooooooooo.",
        ".owwwwwwwwwwwwo.",
        ".owmmmmwwwwwwwo.",
        ".owwwwwwmmmmwwo.",
        ".owmmmwwwwwwwwo.",
        ".oooooooooooooo.",
        ".......oo.......",
        "................",
        "..oooooooooooo..",
        "..otttttttttto..",
        "..oooooooooooo..",
        "...o........o...",
        ".ooo.oo..oo.ooo.",
        ".oco.oc..co.oco.",
        ".ooo.oo..oo.ooo.",
        "................",
      ],
    },
    toilet: {
      size: [16, 16], colors: { o: O, b: "#3c8fb0", w: "#fbfbf6", p: "#e8bde5" },
      rows: [
        "oooooooooooooooo",
        "obbbbbbbbbbbbbbo",
        "obbwwbbbbbbppbbo",
        "obbwwbbbbbbppbbo",
        "obbbbbbwbbbbbbbo",
        "obwwwwbwbbppppbo",
        "obwwwwbwbbppppbo",
        "obbwwbbwbpppppbo",
        "obbwwbbwbbbppbbo",
        "obbwbwbwbbbpbpbo",
        "obbwbwbwbbbpbpbo",
        "obbbbbbwbbbbbbbo",
        "obbbbbbbbbbbbbbo",
        "oooooooooooooooo",
        "................",
        "................",
      ],
    },
    pantry: {
      size: [16, 16], colors: { o: O, w: "#faf3e6", c: "#7a5530", m: "#80dbd5", s: "#d6eaf0" },
      rows: [
        "................",
        ".....s...s......",
        "......s...s.....",
        ".....s...s......",
        "................",
        "..oooooooooo....",
        "..ommmmmmmmo....",
        "..owwwwwwwwoooo.",
        "..owcccccwwo..o.",
        "..owwwwwwwwo..o.",
        "..owwwwwwwwoooo.",
        "..owwwwwwwwo....",
        "...owwwwwwo.....",
        "....oooooo......",
        ".oooooooooooooo.",
        "................",
      ],
    },
    "icon-mail": {
      size: [12, 12], colors: { o: O, y: "#f5bc65", b: "#af7c3d" },
      rows: [
        "............",
        "............",
        "oooooooooooo",
        "oyyyyyyyyyyo",
        "obyyyyyyyybo",
        "oybyyyyyybyo",
        "oyybyyyybyyo",
        "oyyybbbbyyyo",
        "oyyyyyyyyyyo",
        "oooooooooooo",
        "............",
        "............",
      ],
    },
    "icon-coin": {
      size: [12, 12], colors: { o: O, y: "#f5bc65", l: "#ffe7a3", d: "#af7c3d" },
      rows: [
        "............",
        "....oooo....",
        "..oollllyo..",
        ".olllyyyyyo.",
        ".ollyddyyyo.",
        "olyyydyyyyyo",
        "oyyyydyyyydo",
        ".oyyydyyydo.",
        ".oyyddddydo.",
        "..oyyyyddo..",
        "....oooo....",
        "............",
      ],
    },
    "icon-log": {
      size: [12, 12], colors: { o: O, p: "#fbfbf6", l: "#80dbd5", y: "#f5bc65" },
      rows: [
        "..oooooooo..",
        "..oppppppo..",
        "..opllllpo..",
        "..oppppppo..",
        "..opllllpo..",
        "..oppppppo..",
        "..opllllpo..",
        "..oppppppo..",
        "..opllyypo..",
        "..oppyyppo..",
        "..oppppppo..",
        "..oooooooo..",
      ],
    },
    // 잠긴 일차 칸의 자물쇠(12×12)
    "icon-lock": {
      size: [12, 12], colors: { o: O, g: "#9aa3a8", y: "#f5bc65", d: "#af7c3d" },
      rows: [
        "....oooo....",
        "...ogggo....",
        "..og..go....",
        "..og..go....",
        ".oooooooo...",
        ".oyyyyyyo...",
        ".oyyddyyo...",
        ".oyyddyyo...",
        ".oyyyyyyo...",
        ".oooooooo...",
        "............",
        "............",
      ],
    },
    "icon-menu": {
      size: [12, 12], colors: { w: "#d9edf0" },
      rows: [
        "............",
        "............",
        ".wwwwwwwwww.",
        ".wwwwwwwwww.",
        "............",
        ".wwwwwwwwww.",
        ".wwwwwwwwww.",
        "............",
        ".wwwwwwwwww.",
        ".wwwwwwwwww.",
        "............",
        "............",
      ],
    },
  };

  // scale: 도트 1칸을 기기 픽셀 몇 개로 그릴지(정수가 아니어도 됨). 칸 경계를 기기 픽셀에 맞춰
  // 반올림해 그리므로 CSS로 늘리지 않아도 되고, 지도 배율에 맞춘 임의의 크기에서도 번지지 않는다.
  function pen(canvas, w, h, scale = 1) {
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const c = canvas.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    return (x, y, fw, fh, color) => {
      const X0 = Math.round(x * scale), Y0 = Math.round(y * scale);
      const X1 = Math.max(X0 + 1, Math.round((x + fw) * scale)), Y1 = Math.max(Y0 + 1, Math.round((y + fh) * scale));
      c.fillStyle = color; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    };
  }

  // ── 걷기 프레임(step): 0 서기 → 1 왼발 → 2 서기 → 3 오른발 ──
  // 앞·뒷모습 다리: 화면 왼쪽(a, x4~7)·오른쪽(b, x8~11) 반쪽씩 그린다. 뒤로 간 발은 1칸 들려 짧아진다.
  // raise = { a: 0|1, b: 0|1 }. 둘 다 0이면 기존 서 있는 그림과 픽셀 단위로 같다.
  function legsFront(fill, look, raise) {
    if (look.skirt) {
      fill(4, 18, 8, 3, O); fill(5, 18, 6, 2, look.skirt);
      fill(5, 21, 2, 2 - raise.a, SKIN); fill(9, 21, 2, 2 - raise.b, SKIN);
      fill(4, 23 - raise.a, 3, 1, O); fill(9, 23 - raise.b, 3, 1, O);
      return;
    }
    fill(4, 18, 4, 6 - raise.a, O); fill(8, 18, 4, 6 - raise.b, O);
    fill(5, 18, 2, 4 - raise.a, "#20303a"); fill(9, 18, 2, 4 - raise.b, "#20303a");
    fill(4, 22 - raise.a, 3, 2, "#121d28"); fill(9, 22 - raise.b, 3, 2, "#121d28");
  }
  // 손: 발과 반대쪽 팔이 앞으로 나오며 1칸 내려온다(앞으로 간 발 쪽 손은 그대로)
  function handsFront(fill, raise) {
    fill(3, 16 - raise.b, 1, 2, SKIN); fill(12, 16 - raise.a, 1, 2, SKIN);
  }
  // 걷기 프레임 → 들리는 발. 앞모습은 캐릭터의 오른발이 화면 왼쪽(a), 뒷모습은 화면 오른쪽(b)
  function raiseFor(step, facing) {
    if (step !== 1 && step !== 3) return { a: 0, b: 0 };
    const rightFootBack = step === 1; // 왼발이 나가면 오른발이 뒤에서 들린다
    const sideA = facing === "up" ? !rightFootBack : rightFootBack;
    return sideA ? { a: 1, b: 0 } : { a: 0, b: 1 };
  }

  // 뒷모습(위쪽으로 걸을 때): 얼굴 대신 뒷머리, 셔츠·넥타이 없는 재킷 등판
  function personBack(fill, look, step = 0) {
    const raise = raiseFor(step, "up");
    legsFront(fill, look, raise);
    fill(2, 10, 12, 9, O);
    fill(3, 11, 10, 7, look.jacket);
    fill(7, 12, 2, 5, O);
    handsFront(fill, raise);
    fill(4, 0, 8, 10, O);
    fill(5, 1, 6, 8, look.hair);
    if (look.long) { fill(4, 9, 8, 5, O); fill(5, 9, 6, 4, look.hair); }
    if (look.bob) { fill(3, 2, 10, 7, O); fill(4, 3, 8, 5, look.hair); }
  }

  // 옆모습(오른쪽): 왼쪽을 볼 때는 이 그림을 좌우로 뒤집어 그린다
  // 걸을 때(step 1·3)는 두 다리를 앞뒤로 벌리고, 팔은 1칸 앞(1)·뒤(3)로 흔든다
  function personSide(fill, look, step = 0) {
    const stride = step === 1 || step === 3;
    if (look.long) { fill(3, 2, 5, 11, O); fill(4, 3, 3, 10, look.hair); }
    if (look.skirt) {
      fill(5, 18, 6, 3, O); fill(6, 18, 4, 2, look.skirt);
      if (stride) { fill(5, 21, 1, 2, SKIN); fill(10, 21, 1, 2, SKIN); fill(4, 23, 3, 1, O); fill(9, 23, 3, 1, O); }
      else { fill(7, 21, 2, 2, SKIN); fill(6, 23, 4, 1, O); }
    } else if (stride) {
      fill(5, 18, 6, 2, O); fill(6, 18, 4, 2, "#20303a");
      fill(4, 20, 3, 2, O); fill(9, 20, 3, 2, O); // 뒷다리·앞다리(사이 2칸은 비움)
      fill(3, 22, 4, 2, "#121d28"); fill(9, 22, 4, 2, "#121d28");
    } else {
      fill(5, 18, 6, 6, O); fill(6, 18, 4, 4, "#20303a"); fill(6, 22, 6, 2, "#121d28");
    }
    const arm = step === 1 ? 8 : step === 3 ? 6 : 7;
    fill(4, 10, 8, 9, O);
    fill(5, 11, 6, 7, look.jacket);
    fill(10, 10, 1, 4, look.shirt);
    fill(arm, 12, 2, 5, O); fill(arm, 17, 2, 1, SKIN);
    if (look.lanyard || look.badge) fill(10, 11, 1, 3, "#80dbd5");
    fill(4, 1, 8, 9, O);
    fill(5, 2, 6, 7, SKIN);
    fill(5, 1, 6, 2, look.hair);
    fill(5, 3, 2, 5, look.hair);
    fill(7, 5, 1, 1, "#d99d7a");
    fill(9, 5, 1, 2, O);
    fill(9, 7, 1, 1, "#f0a090");
    fill(10, 8, 1, 1, "#b5716a");
    if (look.bob) { fill(3, 2, 2, 6, O); fill(4, 3, 1, 4, look.hair); }
    if (look.glasses) { fill(8, 5, 3, 1, O); }
  }

  function person(fill, look, facing = "down", step = 0) {
    if (facing === "up") return personBack(fill, look, step);
    if (facing === "right") return personSide(fill, look, step);
    if (facing === "left") return personSide((x, y, w, h, color) => fill(16 - x - w, y, w, h, color), look, step);
    const raise = raiseFor(step, "down");
    // 긴 머리는 몸·얼굴 뒤에 먼저
    if (look.long) { fill(3, 2, 10, 11, O); fill(4, 3, 8, 10, look.hair); }
    // 다리·하의
    legsFront(fill, look, raise);
    // 몸통·팔
    fill(2, 10, 12, 9, O);
    fill(3, 11, 10, 7, look.jacket);
    fill(7, 10, 2, 5, look.shirt);
    if (look.tie) fill(7, 11, 2, 4, look.tie);
    handsFront(fill, raise);
    if (look.lanyard || look.badge) {
      fill(6, 11, 1, 3, "#80dbd5"); fill(9, 11, 1, 3, "#80dbd5");
      fill(6, 14, 4, 3, O); fill(7, 15, 2, 1, "#ffffff");
    }
    if (look.laptop) { fill(2, 14, 12, 4, O); fill(3, 15, 10, 2, "#9aa3a8"); fill(7, 15, 2, 1, "#cfeef0"); }
    // 얼굴
    fill(4, 1, 8, 9, O);
    fill(5, 2, 6, 7, SKIN);
    fill(6, 5, 1, 2, O); fill(9, 5, 1, 2, O);
    fill(5, 7, 1, 1, "#f0a090"); fill(10, 7, 1, 1, "#f0a090");
    if (look.beard) fill(6, 8, 4, 1, "#47616e");
    else fill(7, 8, 2, 1, "#b5716a");
    // 머리카락
    fill(4, 0, 8, 2, O);
    fill(5, 1, 6, 2, look.hair);
    fill(5, 3, 1, 2, look.hair); fill(10, 3, 1, 1, look.hair);
    if (look.bob) { fill(3, 2, 2, 6, O); fill(11, 2, 2, 6, O); fill(4, 3, 1, 4, look.hair); fill(11, 3, 1, 4, look.hair); }
    if (look.temple) { fill(5, 4, 1, 2, look.temple); fill(10, 4, 1, 2, look.temple); }
    if (look.glasses) { fill(5, 5, 3, 1, O); fill(8, 5, 3, 1, O); fill(5, 5, 1, 2, O); fill(10, 5, 1, 2, O); }
  }

  function robot(fill) {
    fill(7, 0, 2, 1, "#f5bc65"); fill(7, 1, 2, 2, "#47616e");
    fill(2, 3, 12, 10, O); fill(3, 4, 10, 8, "#cfe3e8");
    fill(4, 5, 8, 6, "#1d3040");
    fill(5, 6, 2, 2, "#80dbd5"); fill(9, 6, 2, 2, "#80dbd5");
    fill(6, 9, 4, 1, "#80dbd5");
    fill(1, 6, 1, 3, "#9fb8c0"); fill(14, 6, 1, 3, "#9fb8c0");
    fill(6, 13, 4, 1, "#9fb8c0");
    fill(3, 14, 10, 7, O); fill(4, 15, 8, 5, "#9fb8c0"); fill(7, 16, 2, 2, "#f5bc65");
    fill(4, 21, 3, 3, O); fill(9, 21, 3, 3, O);
  }

  // facing: "down"(기본, 앞모습) | "up" | "left" | "right" — 사람 스프라이트에만 적용된다
  // scale: 도트 1칸당 기기 픽셀 수. 생략하면 원본 크기(1칸=1px)로 그려 CSS가 정수배로 키운다(헤더·메뉴 아이콘).
  // pose(지도 위 움직이는 사람만): { step: 0~3 걷기 프레임, bob: 몸 전체 1칸 위로, breathe: 상체(허리 위)만 1칸 위로 }
  //   pose를 주면 캔버스 위쪽에 1칸 여유(16×25)를 두어 위로 움직여도 머리가 잘리지 않는다. 발 위치는 그대로.
  window.drawOfficeSprite = function (canvas, kind, facing = "down", scale = 1, pose = null) {
    if (!canvas) return;
    if (kind === "ai" || PEOPLE[kind]) {
      const base = pen(canvas, 16, pose ? 25 : 24, scale);
      // 허리: 사람은 다리가 시작하는 18행, 로봇은 바퀴(발)가 시작하는 21행
      const top = pose ? 1 - (pose.bob ? 1 : 0) : 0, waist = kind === "ai" ? 21 : 18;
      const fill = pose ? (x, y, w, h, color) => base(x, y + top - (pose.breathe && y < waist ? 1 : 0), w, h, color) : base;
      if (kind === "ai") robot(fill);
      else person(fill, PEOPLE[kind], facing, pose?.step || 0);
      return;
    }
    const art = ART[kind];
    if (!art) return;
    const fill = pen(canvas, art.size[0], art.size[1], scale);
    art.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (art.colors[row[x]]) fill(x, y, 1, 1, art.colors[row[x]]);
    });
  };

  // 대화창 초상화: 지도 스프라이트(앞모습)의 머리~가슴(위 15행)을 16×16 정사각형에 크게 그린다.
  // 지도에서 보던 그 사람과 같은 그림이라 누가 말하는지 바로 알 수 있다. 바탕은 밝은 판.
  window.drawOfficePortrait = function (canvas, kind, scale = 10) {
    if (!canvas || !(kind === "ai" || PEOPLE[kind])) return;
    const fill = pen(canvas, 16, 16, scale);
    fill(0, 0, 16, 16, "#d9edf0");
    fill(0, 13, 16, 3, "#b9d6dc");
    const clip = (x, y, w, h, color) => { if (y < 15) fill(x, y + 1, w, Math.min(h, 15 - y), color); };
    if (kind === "ai") robot(clip);
    else person(clip, PEOPLE[kind], "down", 0);
  };

  // 페이지의 [data-sprite] 캔버스를 한 번에 그립니다.
  window.drawOfficeSprites = function (scope = document) {
    scope.querySelectorAll("canvas[data-sprite]").forEach((canvas) => window.drawOfficeSprite(canvas, canvas.dataset.sprite));
  };
})();
