/**
 * 출근 스토리 모달용 도트 그림.
 * - drawStoryBuilding(canvas): 아침, 문해전자 사옥 앞에 선 신입사원(200×100 논리 픽셀)
 * - drawStoryPortrait(canvas, kind, gender): 대화창 초상화(32×32 논리 픽셀)
 *   kind: "me"(주인공) | "manager"(김 팀장) | "ai"(AI 선배)
 * - drawStoryCharacter(canvas, gender): 캐릭터 선택 화면 전신(32×48 논리 픽셀)
 * - drawStoryOffice(canvas, variant): 사무실 내부(200×100 논리 픽셀). 장면마다 모니터·벽 그림이 다름
 */
(function () {
  "use strict";

  // scale: 논리 픽셀 1칸을 실제 몇 px로 그릴지. 글자를 함께 쓰는 그림은 3배로 그립니다.
  function pen(canvas, w, h, scale = 1) {
    canvas.width = w * scale;
    canvas.height = h * scale;
    const c = canvas.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    const fill = (x, y, fw, fh, color) => { c.fillStyle = color; c.fillRect(x * scale, y * scale, fw * scale, fh * scale); };
    return { c, fill };
  }

  // Galmuri11은 12px 격자의 픽셀 폰트라 36px(3배)로 쓰면 그림의 3px 픽셀과 크기가 맞습니다.
  const SIGN_FONT = '36px "Galmuri11"';

  window.drawStoryBuilding = function (canvas, fontRetried = false) {
    const W = 200, H = 100, S = 3;
    const { c, fill } = pen(canvas, W, H, S);
    const horizon = 82;

    // 아침 하늘(계단식 띠)
    ["#7ec8e3", "#8dd0e6", "#9dd7e8", "#addeea", "#bfe5ec", "#d0ebec", "#e2efe6", "#f2efd8"]
      .forEach((color, i) => fill(0, i * 11, W, 11, color));
    // 해와 구름
    for (let y = -6; y <= 6; y++) {
      const half = Math.floor(Math.sqrt(36 - y * y));
      fill(24 - half, 18 + y, half * 2 + 1, 1, y > 2 ? "#ffd98a" : "#ffe7a3");
    }
    [[52, 12, 18], [150, 20, 22]].forEach(([x, y, w]) => {
      fill(x + 3, y - 2, w - 8, 2, "#fff"); fill(x, y, w, 3, "#fff"); fill(x + 1, y + 3, w - 2, 1, "#d6eaf0");
    });

    // 양옆 빌딩
    [[0, 30, "#b4d2db"], [26, 22, "#b4d2db"], [150, 28, "#b4d2db"], [176, 36, "#b4d2db"]]
      .forEach(([x, h, color]) => fill(x, horizon - h, 24, h, color));
    [[6, 40, 22, "#5e7f8f"], [32, 30, 18, "#6b8a7f"], [146, 34, 20, "#47616e"], [170, 46, 30, "#8a7a6e"]]
      .forEach(([x, h, w, color]) => {
        fill(x, horizon - h, w, h, color);
        for (let y = horizon - h + 3; y < horizon - 3; y += 4) {
          for (let wx = x + 2; wx < x + w - 2; wx += 3) fill(wx, y, 2, 2, "#9fd8e0");
        }
      });

    // 문해전자 사옥(가운데)
    const cx = 67, cw = 66, ct = 12, mid = cx + cw / 2;
    fill(cx - 1, ct - 1, cw + 2, horizon - ct + 1, "#1d3040");
    fill(cx, ct, cw, horizon - ct, "#2f4a5c");
    fill(mid - 1, ct - 8, 2, 7, "#47616e");
    fill(mid - 1, ct - 9, 2, 1, "#ff6b5e");
    // 간판: 테두리 → 민트 바탕 → "문해전자"
    fill(cx + 4, ct + 3, cw - 8, 17, "#1d3040");
    fill(cx + 5, ct + 4, cw - 10, 15, "#80dbd5");
    fill(cx + 5, ct + 18, cw - 10, 1, "#5fbdb6");
    c.font = SIGN_FONT;
    c.fillStyle = "#1d3040";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("문해전자", mid * S, (ct + 11.5) * S);
    for (let y = ct + 23; y < horizon - 18; y += 6) {
      for (let x = cx + 4; x < cx + cw - 4; x += 6) fill(x, y, 4, 4, (x + y) % 5 ? "#9fd8e0" : "#cfeef0");
    }
    fill(mid - 14, horizon - 14, 28, 2, "#80dbd5");
    fill(mid - 10, horizon - 12, 20, 12, "#faf3e6");
    fill(mid, horizon - 12, 1, 12, "#47616e");

    // 폰트가 아직 내려받아지지 않았으면 받은 뒤 한 번만 다시 그립니다.
    if (!fontRetried && document.fonts && !document.fonts.check(SIGN_FONT)) {
      document.fonts.load(SIGN_FONT).then(() => { if (canvas.isConnected) window.drawStoryBuilding(canvas, true); });
    }

    // 인도·도로
    fill(0, horizon, W, 12, "#d9cfbd");
    for (let x = 0; x < W; x += 8) fill(x, horizon, 1, 12, "#c4b8a3");
    fill(0, horizon + 12, W, 2, "#8a8f92");
    fill(0, horizon + 14, W, H - horizon - 14, "#4a5560");

    // 가로수
    [[54, horizon], [140, horizon]].forEach(([x, y]) => {
      fill(x + 3, y - 6, 2, 6, "#784935");
      fill(x, y - 14, 8, 8, "#4caf82");
      fill(x + 1, y - 9, 6, 2, "#2c926c");
    });

    // 사옥을 올려다보는 신입사원(뒷모습)
    const px = 96, feet = horizon + 9;
    fill(px + 1, feet - 15, 6, 4, "#3a2a24");
    fill(px + 1, feet - 11, 6, 6, "#3c5a73");
    fill(px, feet - 10, 1, 4, "#3c5a73");
    fill(px + 7, feet - 10, 1, 4, "#3c5a73");
    fill(px - 2, feet - 7, 3, 4, "#af7c3d");
    fill(px + 2, feet - 5, 1, 5, "#20303a");
    fill(px + 5, feet - 5, 1, 5, "#20303a");
    fill(px, feet, 9, 1, "#c4b8a3");
  };

  /**
   * 출근 스토리용 사무실 내부(옆에서 본 장면, 200×100 논리 픽셀).
   * variant
   *  - "office"  : 내 자리(모니터에 메일 화면). DAY 스토리·메신저 장면 배경
   *  - "confused": 내 자리(모니터 가득 회사어에 형광펜). "한국어인데 왜 모르겠지?"
   *  - "manager" : 화이트보드 "모르면 질문!" + 꺼진 AI 선배 자리. "김 팀장의 깜짝 소개"
   *  - "ai"      : AI 선배 자리 모니터가 켜지며 로봇 얼굴·인사 말풍선. "AI 선배 등장"
   * 오른쪽 아래는 대화창 초상화가 겹치는 자리라 중요한 그림을 두지 않습니다.
   */
  const BOARD_FONT = '24px "Galmuri11"'; // 12px 격자 폰트의 2배 → 그림 픽셀(3px)과 어긋나지 않음

  window.drawStoryOffice = function (canvas, variant = "office", fontRetried = false) {
    const W = 200, H = 100, S = 3;
    const { c, fill } = pen(canvas, W, H, S);
    const floorY = 74;
    const text = (str, x, y, color) => {
      c.font = BOARD_FONT; c.fillStyle = color; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(str, x * S, y * S);
    };

    // 벽·천장 조명
    fill(0, 0, W, floorY, "#e6dfcf");
    fill(0, 0, W, 5, "#cfc6b2");
    fill(0, 5, W, 1, "#b9af98");
    [26, 90, 154].forEach((x) => { fill(x, 5, 20, 2, "#fffbe8"); fill(x + 3, 7, 14, 1, "#f1ead3"); });

    // 창문 두 개: 바깥으로 아침 하늘과 빌딩(시작 화면 거리와 같은 색)
    const windowAt = (x, y, w, h) => {
      fill(x - 2, y - 2, w + 4, h + 4, "#47616e");
      const sky = ["#9dd7e8", "#addeea", "#bfe5ec", "#d0ebec"];
      sky.forEach((col, i) => {
        const top = y + Math.floor((i * h) / sky.length), bottom = y + Math.floor(((i + 1) * h) / sky.length);
        fill(x, top, w, bottom - top, col);
      });
      for (let bx = x; bx < x + w; bx += 7) {
        const bh = 7 + ((bx * 7) % 9);
        fill(bx, y + h - bh, Math.min(6, x + w - bx), bh, "#b4d2db");
      }
      for (let bx = x + 3; bx < x + w; bx += 12) {
        const bh = 4 + ((bx * 5) % 8);
        fill(bx, y + h - bh, Math.min(7, x + w - bx), bh, "#8fb3c0");
        for (let wy = y + h - bh + 2; wy < y + h - 1; wy += 3) fill(bx + 2, wy, Math.min(3, x + w - bx - 2), 1, "#cfeef0");
      }
      fill(x + Math.floor(w / 2) - 1, y, 2, h, "#47616e");
      fill(x, y + Math.floor(h / 2), w, 1, "#5f7a86");
      fill(x - 4, y + h + 2, w + 8, 2, "#cfc6b2");
      fill(x - 4, y + h + 4, w + 8, 1, "#b9af98");
    };
    windowAt(12, 14, 58, 32);
    windowAt(130, 14, 58, 32);

    // 허리벽·바닥(카펫 타일)
    fill(0, 56, W, floorY - 56, "#d6ccb6");
    fill(0, 56, W, 1, "#b3a88f");
    fill(0, floorY - 1, W, 1, "#6f7c7c");
    fill(0, floorY, W, H - floorY, "#8f9b9a");
    for (let y = floorY + 6; y < H; y += 7) fill(0, y, W, 1, "#83908f");
    for (let x = 0; x < W; x += 16) fill(x, floorY, 1, H - floorY, "#83908f");

    // 벽 가운데: 시계(9시) 또는 화이트보드
    if (variant === "manager") {
      fill(76, 10, 48, 36, "#47616e");
      fill(78, 12, 44, 30, "#fbfbf6");
      fill(80, 42, 40, 2, "#9aa3a8");
      fill(84, 43, 4, 1, "#ff6b5e"); fill(90, 43, 4, 1, "#3c8fb0");
    } else {
      const cx = 100, cy = 24;
      for (let y = -7; y <= 7; y++) {
        const half = Math.floor(Math.sqrt(49 - y * y));
        fill(cx - half, cy + y, half * 2 + 1, 1, "#47616e");
      }
      for (let y = -6; y <= 6; y++) {
        const half = Math.floor(Math.sqrt(36 - y * y));
        fill(cx - half, cy + y, half * 2 + 1, 1, "#fbfbf6");
      }
      fill(cx, cy - 5, 1, 6, "#20303a"); // 분침(12)
      fill(cx - 4, cy, 5, 1, "#20303a"); // 시침(9)
      fill(cx, cy, 1, 1, "#ff6b5e");
    }

    // 뒷줄 동료 자리(창가): 책상·모니터·뒷모습
    const backDesk = (x, w, hair, jacket) => {
      fill(x, 58, w, 3, "#c49d73"); fill(x, 61, w, 1, "#826851");
      fill(x + 1, 62, 2, floorY - 62, "#826851"); fill(x + w - 3, 62, 2, floorY - 62, "#826851");
      fill(x + 4, 47, 14, 10, "#2f4a5c"); fill(x + 5, 48, 12, 8, "#9fd8e0"); fill(x + 10, 57, 2, 1, "#47616e");
      fill(x + 20, 57, 6, 1, "#9aa3a8");
      // 의자에 앉은 동료(뒷모습)
      fill(x + 6, 52, 8, 6, hair); fill(x + 4, 57, 12, 7, jacket); fill(x + 5, 64, 10, 3, "#47616e");
    };
    backDesk(8, 44, "#3a2a24", "#5e7f8f");
    backDesk(146, 46, "#20303a", "#8a7a6e");
    // 화분
    const plant = (x) => {
      fill(x, 66, 7, 8, "#c78c65"); fill(x, 66, 7, 1, "#805d49");
      fill(x - 1, 57, 9, 9, "#4caf82"); fill(x + 1, 54, 5, 3, "#6bc99a"); fill(x + 1, 63, 5, 2, "#2c926c");
    };
    plant(60);
    plant(132);

    // 앞줄 가운데 책상(장면마다 모니터 화면이 다름)
    const deskX = 56, deskW = 88, deskTop = 80;
    const monX = 76, monY = 50, monW = 48, monH = 28;
    fill(deskX + 2, deskTop + 1, deskW, 3, "#5e534e55");
    fill(deskX, deskTop, deskW, 4, "#cfaa80"); fill(deskX, deskTop + 4, deskW, 1, "#826851");
    fill(deskX + 2, deskTop + 5, deskW - 4, H - deskTop - 5, "#b58e66");
    for (let y = deskTop + 9; y < H; y += 6) fill(deskX + 4, y, deskW - 8, 1, "#a07c58");
    fill(monX - 1, monY - 1, monW + 2, monH + 2, "#20303a");
    fill(monX + monW / 2 - 3, monY + monH + 1, 6, deskTop - monY - monH - 1, "#47616e");
    fill(monX + monW / 2 - 8, deskTop - 1, 16, 1, "#47616e");
    fill(monX + 6, deskTop - 2, 30, 2, "#9aa3a8"); // 키보드

    if (variant === "ai") {
      // 켜진 AI 선배 모니터: 민트 빛 번짐 + 로봇 얼굴
      [[6, "#80dbd522"], [4, "#80dbd533"], [2, "#80dbd555"]].forEach(([g, col]) => fill(monX - g, monY - g, monW + g * 2, monH + g * 2, col));
      fill(monX, monY, monW, monH, "#1d3040");
      fill(monX + 14, monY + 8, 4, 6, "#80dbd5"); fill(monX + 30, monY + 8, 4, 6, "#80dbd5");
      fill(monX + 18, monY + 19, 12, 2, "#80dbd5"); fill(monX + 16, monY + 17, 2, 2, "#80dbd5"); fill(monX + 30, monY + 17, 2, 2, "#80dbd5");
      // 반짝임
      [[66, 44], [134, 40], [70, 70], [128, 66]].forEach(([x, y]) => {
        fill(x, y - 2, 1, 5, "#ffe7a3"); fill(x - 2, y, 5, 1, "#ffe7a3");
      });
      // 인사 말풍선
      fill(128, 26, 46, 16, "#20303a"); fill(129, 27, 44, 14, "#ffffff");
      fill(130, 42, 4, 2, "#20303a"); fill(130, 44, 2, 2, "#20303a");
      text("반가워요!", 151, 34.5, "#20303a");
    } else if (variant === "manager") {
      // 아직 꺼진 AI 선배 모니터 + 이름표
      fill(monX, monY, monW, monH, "#2f4a5c");
      fill(monX + 4, monY + 3, 10, 1, "#47616e"); fill(monX + 4, monY + 4, 5, 1, "#47616e");
      fill(monX + monW - 6, monY + monH - 4, 2, 2, "#ff6b5e");
      fill(deskX + deskW - 30, deskTop - 6, 24, 6, "#20303a"); fill(deskX + deskW - 29, deskTop - 5, 22, 4, "#f5bc65");
      text("모르면", 100, 21, "#20303a");
      text("질문!", 100, 33, "#3c8fb0");
    } else {
      // 내 모니터: 메신저·메일 화면
      fill(monX, monY, monW, monH, "#fbfbf6");
      fill(monX, monY, monW, 4, "#3c8fb0");
      fill(monX + 2, monY + 1, 2, 2, "#80dbd5");
      if (variant === "confused") {
        // 회사어마다 형광펜이 칠해진 메시지 줄
        [[7, 30, [[4, 6], [16, 8]]], [12, 36, [[10, 7]]], [17, 26, [[2, 6], [18, 6]]], [22, 32, [[12, 8]]]]
          .forEach(([dy, len, marks]) => {
            fill(monX + 4, monY + dy, len, 2, "#9aa3a8");
            marks.forEach(([mx, mw]) => fill(monX + 4 + mx, monY + dy - 1, mw, 4, "#f5bc65"));
          });
        // 책상 위 흩어진 메모지
        fill(deskX + 6, deskTop - 3, 10, 3, "#ffe7a3"); fill(deskX + 8, deskTop - 5, 9, 2, "#e8bde5");
      } else {
        // 메일 화면: 왼쪽 목록 + 봉투
        fill(monX + 2, monY + 6, 12, monH - 8, "#e2efe6");
        [8, 13, 18].forEach((dy) => fill(monX + 4, monY + dy, 8, 2, "#9aa3a8"));
        fill(monX + 22, monY + 9, 16, 11, "#af7c3d"); fill(monX + 23, monY + 10, 14, 9, "#f5bc65");
        for (let i = 0; i < 7; i++) {
          fill(monX + 23 + i, monY + 10 + i, 1, 1, "#af7c3d");
          fill(monX + 36 - i, monY + 10 + i, 1, 1, "#af7c3d");
        }
      }
      // 커피 잔
      fill(deskX + deskW - 18, deskTop - 6, 6, 6, "#faf3e6"); fill(deskX + deskW - 18, deskTop - 6, 6, 1, "#80dbd5");
      fill(deskX + deskW - 12, deskTop - 5, 2, 3, "#faf3e6");
    }

    if ((variant === "ai" || variant === "manager") && !fontRetried && document.fonts && !document.fonts.check(BOARD_FONT)) {
      document.fonts.load(BOARD_FONT).then(() => { if (canvas.isConnected) window.drawStoryOffice(canvas, variant, true); });
    }
  };

  const OUTLINE = "#20303a";
  const SKIN = "#f2c7a0";

  function lookOf(kind, gender) {
    return {
      me: gender === "female"
        ? { hair: "#3a2a24", jacket: "#5a7d9a", shirt: "#faf3e6", tie: null, long: true }
        : { hair: "#3a2a24", jacket: "#3c5a73", shirt: "#faf3e6", tie: "#f5bc65", long: false },
      manager: { hair: "#4a4a52", jacket: "#2b3440", shirt: "#e8eef0", tie: "#b5574f", long: false, glasses: true },
    }[kind] || { hair: "#3a2a24", jacket: "#3c5a73", shirt: "#faf3e6", tie: null, long: false };
  }

  window.drawStoryPortrait = function (canvas, kind, gender) {
    const { c, fill } = pen(canvas, 32, 32);
    bust(c, fill, kind, gender);
  };

  /**
   * 캐릭터 선택 화면용 전신 도트(32×48 논리 픽셀). 주인공(영자/영철)만 그립니다.
   * 사원증을 목에 걸고, 영자는 다이어리, 영철은 서류가방을 들고 있습니다.
   */
  window.drawStoryCharacter = function (canvas, gender) {
    const { c, fill } = pen(canvas, 32, 48);
    const look = lookOf("me", gender);
    const female = gender === "female";

    // 다리·하의·신발
    if (female) {
      fill(7, 36, 18, 6, OUTLINE); fill(8, 36, 16, 5, "#2f4a5c");
      fill(10, 41, 3, 4, SKIN); fill(19, 41, 3, 4, SKIN);
      fill(9, 45, 5, 2, OUTLINE); fill(18, 45, 5, 2, OUTLINE);
    } else {
      fill(8, 36, 16, 9, OUTLINE); fill(9, 36, 6, 8, "#20303a"); fill(17, 36, 6, 8, "#20303a");
      fill(15, 37, 2, 7, OUTLINE);
      fill(8, 44, 7, 3, "#121d28"); fill(17, 44, 7, 3, "#121d28");
    }
    // 몸통(재킷 아랫단)
    fill(5, 28, 22, 10, OUTLINE); fill(6, 28, 20, 9, look.jacket);
    fill(12, 28, 8, 6, look.shirt); fill(12, 28, 1, 6, look.jacket); fill(19, 28, 1, 6, look.jacket);
    if (look.tie) fill(15, 28, 2, 6, look.tie);
    fill(6, 36, 20, 1, "#2b4458");

    bust(c, fill, "me", gender);

    // 사원증 목걸이
    fill(13, 25, 1, 7, "#80dbd5"); fill(18, 25, 1, 7, "#80dbd5");
    fill(12, 31, 8, 6, OUTLINE); fill(13, 32, 6, 4, "#ffffff"); fill(14, 33, 4, 1, "#3c8fb0"); fill(14, 34, 2, 1, "#b4d2db");

    // 팔과 손
    fill(2, 25, 4, 13, OUTLINE); fill(3, 26, 2, 10, look.jacket); fill(3, 36, 2, 2, SKIN);
    fill(26, 25, 4, 13, OUTLINE); fill(27, 26, 2, 10, look.jacket); fill(27, 36, 2, 2, SKIN);

    if (female) {
      // 왼팔에 낀 다이어리
      fill(0, 29, 6, 8, OUTLINE); fill(1, 30, 4, 6, "#f5bc65"); fill(1, 30, 1, 6, "#af7c3d");
    } else {
      // 오른손 서류가방
      fill(26, 38, 6, 6, OUTLINE); fill(27, 39, 4, 4, "#af7c3d"); fill(27, 40, 4, 1, "#7a5530");
    }
  };

  function bust(c, fill, kind, gender) {
    const outline = OUTLINE;

    if (kind === "ai") {
      // AI 선배: 화면 얼굴을 가진 로봇
      fill(14, 1, 4, 2, "#f5bc65");
      fill(15, 3, 2, 3, "#47616e");
      fill(7, 6, 18, 16, outline);
      fill(8, 7, 16, 14, "#cfe3e8");
      fill(10, 9, 12, 9, "#1d3040");
      fill(12, 11, 2, 3, "#80dbd5");
      fill(18, 11, 2, 3, "#80dbd5");
      fill(14, 15, 4, 1, "#80dbd5");
      fill(13, 14, 1, 1, "#80dbd5");
      fill(18, 14, 1, 1, "#80dbd5");
      fill(5, 11, 2, 5, "#9fb8c0");
      fill(25, 11, 2, 5, "#9fb8c0");
      fill(13, 22, 6, 2, "#9fb8c0");
      fill(5, 24, 22, 8, outline);
      fill(6, 25, 20, 7, "#9fb8c0");
      fill(14, 27, 4, 3, "#f5bc65");
      return;
    }

    const look = lookOf(kind, gender);

    // 긴 머리는 얼굴 뒤에 먼저 그립니다.
    if (look.long) { fill(6, 8, 20, 18, outline); fill(7, 9, 18, 17, look.hair); }

    // 몸(재킷·셔츠·넥타이)
    fill(4, 24, 24, 8, outline);
    fill(5, 25, 22, 7, look.jacket);
    fill(12, 24, 8, 8, look.shirt);
    fill(12, 24, 1, 8, look.jacket); fill(19, 24, 1, 8, look.jacket);
    if (look.tie) { fill(15, 25, 2, 7, look.tie); }
    else { fill(14, 25, 4, 1, "#d9cfbd"); }
    fill(13, 21, 6, 4, "#d9a682");

    // 얼굴
    fill(8, 7, 16, 16, outline);
    fill(9, 8, 14, 14, "#f2c7a0");
    c.clearRect(8, 7, 1, 1); c.clearRect(23, 7, 1, 1); c.clearRect(8, 22, 1, 1); c.clearRect(23, 22, 1, 1);
    fill(9, 21, 14, 1, "#d9a682");
    fill(11, 14, 2, 3, "#20303a"); fill(19, 14, 2, 3, "#20303a");
    fill(11, 14, 1, 1, "#ffffff"); fill(19, 14, 1, 1, "#ffffff");
    fill(10, 18, 2, 1, "#f0a090"); fill(20, 18, 2, 1, "#f0a090");
    fill(15, 19, 2, 1, "#b5716a");

    // 머리카락
    fill(8, 4, 16, 6, outline);
    fill(9, 5, 14, 5, look.hair);
    if (look.long) {
      fill(9, 9, 6, 3, look.hair); fill(17, 9, 6, 2, look.hair);
      fill(7, 10, 3, 14, look.hair); fill(22, 10, 3, 14, look.hair);
    } else {
      fill(9, 9, 5, 2, look.hair); fill(16, 9, 7, 1, look.hair);
      fill(8, 9, 2, 5, look.hair); fill(22, 9, 2, 5, look.hair);
    }
    if (kind === "manager") { fill(8, 9, 2, 4, "#9aa0a6"); fill(22, 9, 2, 4, "#9aa0a6"); }

    // 김 팀장 안경
    if (look.glasses) {
      fill(10, 13, 4, 1, outline); fill(10, 17, 4, 1, outline); fill(10, 13, 1, 5, outline); fill(13, 13, 1, 5, outline);
      fill(18, 13, 4, 1, outline); fill(18, 17, 4, 1, outline); fill(18, 13, 1, 5, outline); fill(21, 13, 1, 5, outline);
      fill(14, 14, 4, 1, outline);
    }
  }
})();
