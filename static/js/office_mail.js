/**
 * 문해메일 화면. 기존 사무실 배경과 공용 apiPost()를 사용합니다.
 * 브라우저에는 작성 중인 초안만 두고, 메일·판정·진도·보상은 Django에 저장합니다.
 * 실제 AI 구현은 서버의 교체 가능한 어댑터가 담당합니다.
 */
(() => {
  "use strict";
  const root = document.getElementById("office-rpg");
  if (!root?.dataset.mailStateUrl) return;
  const $ = (id) => document.getElementById(id);
  const workspace = $("mail-workspace");
  const overlay = $("office-overlay");
  const modalBody = $("office-modal-body");
  const talk = $("office-talk");
  const reader = $("mail-reader");
  const drawer = $("office-drawer");
  // 화면에 넣는 동적 글은 모두 여기를 거친다: 서버 문구의 "이(가)" 같은 병기를 맞는 조사로 고친 뒤 이스케이프(josa.js)
  const say = (value) => (window.fixJosa ? window.fixJosa(String(value ?? "")) : String(value ?? ""));
  const html = (value) => say(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
  const josa = (word, pair) => (window.josa ? window.josa(word, pair) : word);
  let data = null;
  let section = "inbox";
  let selection = null;
  let messengerPeer = null;
  let deliveryRequestId = null;
  let busy = false;
  let sceneIndex = 0;
  let lockedModal = false;
  let confirmation = null;
  let previousFocus = null;
  let toastTimer;
  let questionDraft = "";
  let draft = { mission: null, recipient: "", subject: "", body: "" };
  let saveTimer;
  let checkoutShownDay = null;
  const taskDrafts = new Map();
  const stage = $("office-stage");
  const movement = createOfficeMovement({
    viewport: stage, world: $("office-world"), player: root.querySelector(".office-hotspot.player"),
    hint: $("office-movement-hint"),
    canMove: () => Boolean(data?.state.character && !data.state.intro_pending && !data.state.day_finished && !busy && !document.hidden
      && overlay.classList.contains("is-hidden") && workspace.classList.contains("is-hidden") && talk.classList.contains("is-hidden")
      && $("office-menu").classList.contains("is-hidden")),
    onInteract: (place) => run(() => openPlace(place)),
    onFacing: () => drawPlayer(true),
    onIdle: () => {
      clearTimeout(saveTimer);
      // 멈춘 뒤 경로 저장은 뒤에서 조용히 한다. 저장하는 동안에도 다시 걸을 수 있다(예전에는 저장이 이동을 멈춰 끊겼다).
      saveTimer = setTimeout(() => { if (!busy && movement.trail.length) saveMovement().catch((error) => toast(error.message)); }, 200);
    },
  });

  // 매 프레임 요청하지 않고 128점씩 보냅니다. 확인된 경로만 세션에 남습니다.
  // 저장이 이미 진행 중이면 끝날 때까지 기다렸다가 남은 경로만 이어서 보냅니다(같은 점을 두 번 보내지 않음).
  let savingNow = null;
  async function saveMovement() {
    while (savingNow) await savingNow.catch(() => {});
    savingNow = (async () => {
      try {
        while (movement.trail.length) {
          const path = movement.trail.slice(0,128);
          await action("move", { path });
          movement.trail.splice(0,path.length);
        }
      } catch (error) {
        movement.reset(data.state.position);
        throw error;
      }
    })();
    try { await savingNow; } finally { savingNow = null; }
  }

  const person = (id) => id === "me"
    ? (data.state.character || { name: "신입사원", address: "newbie@munhae.example", emoji: "🙋" })
    : data.contacts.find((item) => item.id === id) || { name: id, address: "", emoji: "👤" };
  const taskMail = () => data.mail.find((item) => item.id === `task-${data.mission.id}`);

  // ── 업무 5단계(develop 흐름). 서버가 계산한 workflow.phase를 '지금 해야 할 단계'로 바꾼다 ──
  const WORK_STEPS = ["결과물 작성", "팀장 검토", "부서 전달", "정상 수신 확인", "노티 완료 보고"];
  const PHASE_STEP = {
    not_started: [1, "결과물 작성"], revision_required: [1, "결과물 보완"], needs_information: [1, "결과물 보완"],
    draft: [2, "팀장 검토"], review_error: [2, "팀장 검토 재요청"], approval_required: [2, "팀장 재검토"],
    approved: [3, "부서 전달"], wrong_recipient: [3, "수신처 다시 선택"],
    error: [4, "부서 회신 재요청"], accepted: [5, "노티 완료 보고"],
  };
  // 반환: { index: 1~5 또는 null(단계 밖), done: 오늘 업무 단계를 모두 마침, line: 트래커 한 줄 }
  function currentStep() {
    const s = data.state;
    if (!s.character) return { index: null, done: false, line: "출근 준비" };
    if (s.complete) return { index: null, done: true, line: "7일 과정 수료" };
    if (s.day_finished) return { index: null, done: true, line: s.day === 7 ? "7일 퇴근 정산 완료" : "오늘 퇴근 정산 완료" };
    const task = taskMail();
    if (task && !task.read) return { index: null, done: false, line: "0/5 · 업무 지시 확인" };
    const phase = data.workflow?.phase;
    if (phase === "completed") return { index: 5, done: true, name: "완료", line: "5/5 · 완료" };
    const [index, name] = PHASE_STEP[phase] || PHASE_STEP.not_started;
    return { index, done: false, name, line: `${index}/5 · ${name}` };
  }
  const sentMail = () => data.mail.filter((item) => item.kind === "sent");
  const currentActive = () => !data.state.complete && !data.state.day_finished;

  function toast(message) {
    $("office-toast").textContent = say(message);
    $("office-toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("office-toast").classList.remove("visible"), 4000);
  }

  // 장소 상호작용 결과: 토스트 한 줄 + 주인공 머리 위로 떠오르는 효과 글자(스트레스 -2, -100G 등).
  // effects: [{ text, tone: "good"|"cost"|"none" }]. 효과가 없으면 "변화 없음"을 회색으로 띄운다.
  function feedback(message, effects = []) {
    toast(message);
    const player = root.querySelector(".office-world .office-hotspot.player");
    if (!player || workspace.classList.contains("is-hidden") === false) return;
    (effects.length ? effects : [{ text: "변화 없음", tone: "none" }]).forEach((effect, i) => {
      const float = document.createElement("span");
      float.className = `office-float is-${effect.tone}`;
      float.textContent = effect.text;
      float.setAttribute("aria-hidden", "true"); // 내용은 토스트(role=status)가 읽어 준다
      float.style.left = player.style.left;
      float.style.top = player.style.top;
      float.style.animationDelay = `${i * 180}ms`;
      $("office-world").appendChild(float);
      float.addEventListener("animationend", () => float.remove());
      setTimeout(() => float.remove(), 2500); // 움직임 줄이기(애니메이션 없음)일 때도 지운다
    });
    if (effects.some((effect) => effect.stress)) {
      const hud = root.querySelector(".office-hud-stress");
      hud?.classList.remove("is-changed"); void hud?.offsetWidth; hud?.classList.add("is-changed");
    }
  }
  const stressEffect = (delta) => delta ? { text: `스트레스 ${delta > 0 ? "+" : ""}${delta}`, tone: delta < 0 ? "good" : "cost", stress: true } : null;

  async function refresh() {
    const response = await fetch(root.dataset.mailStateUrl, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error(`상태 조회에 실패했습니다 (${response.status}).`);
    data = await response.json();
    renderOffice();
  }

  async function action(name, payload = {}) {
    try {
      data = await apiPost(root.dataset.mailActionUrl, {
        action: name, revision: data.state.revision, mission_id: data.mission.id, ...payload,
      });
      renderOffice();
      if (data.action_incomplete) throw new Error(data.operation_error);
      return data;
    } catch (error) {
      // 다른 탭에서 진행했거나 응답을 잃은 경우 서버 상태만 다시 가져옵니다.
      // 전송을 자동 재실행하지 않으며 작성 중인 초안은 유지합니다.
      try { await refresh(); } catch { /* 처음 오류 메시지를 유지합니다. */ }
      throw error;
    }
  }

  function openModal(title, body, locked = false) {
    movement.pause();
    closeDrawer();
    talk.classList.add("is-hidden"); // 대화창이 열린 채 다른 장소를 눌렀으면 대화창은 닫는다
    confirmation = null;
    if (overlay.classList.contains("is-hidden")) previousFocus = document.activeElement;
    lockedModal = locked;
    stopTyping();
    overlay.querySelector(".office-modal").classList.remove("is-story");
    $("office-modal-title").textContent = title;
    $("office-modal-close").classList.toggle("is-hidden", locked);
    modalBody.innerHTML = body;
    overlay.classList.remove("is-hidden");
    modalBody.scrollTop = 0;
    (locked ? modalBody : overlay).querySelector("button:not([disabled])")?.focus();
  }

  function closeModal(force = false) {
    if (lockedModal && !force) return;
    if (confirmation && !force) {
      if (modalBody.querySelector('[data-task="confirm-frame"]').disabled) return;
      if (confirmation.onCancel) return confirmation.onCancel();
    }
    stopTyping();
    overlay.classList.add("is-hidden");
    lockedModal = false;
    confirmation = null;
    if (!workspace.classList.contains("is-hidden")) workspace.querySelector("button")?.focus();
    else if (previousFocus?.isConnected) previousFocus.focus();
    else stage.focus({ preventScroll: true });
  }

  function confirmInFrame(title, message, work, {
    destructive = false, confirmLabel = destructive ? "초기화하기" : "진행하기", onCancel,
  } = {}) {
    openModal(title, `<p>${html(message)}</p><div class="office-action-row"><button type="button" class="office-btn ${destructive ? "danger" : ""}" data-task="confirm-frame">${html(confirmLabel)}</button><button type="button" class="office-btn muted" data-task="close">취소</button></div>`);
    confirmation = { work, onCancel };
    if (destructive) modalBody.querySelector('[data-task="close"]').focus();
  }

  function renderOffice() {
    const s = data.state;
    $("office-clock").textContent = data.clock.now + " / " + data.clock.end;
    $("mail-clock").textContent = data.clock.now + " / " + data.clock.end;
    $("daily-tasks").innerHTML = data.daily_tasks.map(t => `<button type="button" class="daily-task" data-select-task="${html(t.id)}" aria-pressed="${t.selected}">
      <b>${t.completed ? "✅ " : ""}${html(t.task)}</b><small>${html(t.deadline.time)}까지 ${t.deadline.milestone === "request_review" ? "팀장 검토 요청" : "부서 최종 전달"} · ${t.completed ? "완료" : t.timing.late ? "지연 제출" : "진행 가능"}</small></button>`).join("");
    const ordinal = ["첫", "두 번째", "세 번째", "네 번째", "다섯 번째", "여섯 번째", "일곱 번째"][s.day - 1];
    $("office-heading").textContent = `🏢 문해전자 · 신입사원 ${ordinal} 출근`;
    $("office-player").textContent = s.character ? `${s.character.name} · 문해전자 신입사원` : "입사 전";
    drawPlayer();
    $("office-player-name").textContent = s.character?.name || "신입사원";
    $("office-wallet").textContent = `${s.coins}G`;
    const unread = $("office-unread");
    unread.textContent = s.unread_count;
    unread.hidden = !s.unread_count;
    $("office-mail-btn").setAttribute("aria-label", `문해메일 열기 · 안 읽은 메일 ${s.unread_count}통`);
    $("office-mission-name").textContent = s.complete ? "🎓 7일 회사어 적응 수료" : `DAY ${s.day} · ${s.day_title}`;
    // 트래커: 지금 단계 한 줄("2/5 · 팀장 검토"), 전체 단계 목록은 드로어.
    // 드로어 맨 위 설명도 같은 단계 이름("1단계 결과물 작성 · 업무")으로 써서 아래 단계 목록과 어긋나지 않게 한다.
    const step = currentStep();
    $("office-mission-goal").textContent = say(s.complete
      ? "AI 선배의 마지막 인사와 성장 기록을 확인해 보세요."
      : s.day_finished ? "오늘 퇴근 정산을 마쳤어요. 기록을 확인하고 다음 출근을 준비해요."
        : step.index === null ? `업무 지시 확인 · 김 팀장 메신저에서 "${data.mission.task}" 지시를 확인해요.`
          : `${step.index}단계 ${step.name} · ${data.mission.task}`);
    $("office-next-action").textContent = step.line;
    $("office-steps").innerHTML = WORK_STEPS.map((name, i) => {
      const state = step.index === null ? "" : i + 1 < step.index || step.done ? "done" : i + 1 === step.index ? "now" : "";
      return `<li class="${state}"${state === "now" ? ' aria-current="step"' : ""}><b>${i + 1}</b>${html(name)}</li>`;
    }).join("");
    // 아직 열리지 않은 날은 자물쇠 + "DAY N 완료 후 열림" 말풍선(마우스·키보드 초점 모두)
    $("office-week-progress").innerHTML = s.days.map((day, i) => {
      const n = i + 1, done = s.complete || s.rewarded_days.includes(n), now = s.day === n;
      const locked = !done && !now && n > s.day;
      const tip = locked ? `DAY ${n - 1} 완료 후 열림` : `DAY ${n}: ${day.title}`;
      return `<span class="day-cell ${done ? "done" : now ? "now" : locked ? "locked" : ""}"${locked ? ' tabindex="0"' : ""} data-tip="${html(tip)}">`
        + `${locked ? '<canvas data-sprite="icon-lock" aria-hidden="true"></canvas>' : ""}${n}일<span class="visually-hidden"> · ${html(locked ? `잠김, ${tip}` : day.title)}</span></span>`;
    }).join("");
    window.drawOfficeSprites?.($("office-week-progress"));
    const passed = new Set(sentMail().filter((item) => item.success && item.reported).map((item) => item.mission_id));
    $("office-progress").innerHTML = Array.from({ length: s.missions_in_day }, (_, i) =>
      `<i class="${passed.has(`d${s.day}-m${i + 1}`) ? "done" : i === s.mission_index ? "now" : ""}" title="오늘의 미션 ${i + 1}"></i>`).join("");
    const next = $("office-next-day-btn");
    const dayDone = s.day_finished && !s.complete;
    next.classList.toggle("is-hidden", !dayDone);
    next.textContent = s.day === 7 ? "🎓 AI 선배와 졸업식 ▶" : "☀️ 다음 날 출근하기 ▶";
    $("office-logs").innerHTML = s.log.slice(-7).reverse().map((line) => `<div>${html(line)}</div>`).join("");
    // 드로어가 닫혀 있는 동안 새 기록(메일 도착 포함)이 쌓이면 드로어 버튼에 개수 배지
    if (seenLog === null || drawerOpen()) seenLog = s.log.length;
    const fresh = Math.max(0, s.log.length - seenLog), badge = $("office-log-badge");
    badge.textContent = fresh; badge.hidden = !fresh;
    $("office-drawer-btn").setAttribute("aria-label", `진행·성장 기록 ${drawerOpen() ? "닫기" : "열기"} (Tab·J)${fresh ? ` · 새 기록 ${fresh}개` : ""}`);
    $("office-ai-spot").classList.toggle("senior-gone", s.complete);
    const stressFace = s.stress >= 10 ? "😵" : s.stress >= 7 ? "😣" : s.stress >= 3 ? "😐" : "😌";
    const stressLabel = `${stressFace} 스트레스 ${s.stress} / 10`;
    $("office-stress").textContent = stressLabel;
    $("mail-stress").textContent = stressLabel;
    $("office-modal-stress").textContent = stressLabel;
    $("office-stress-gauge").value = s.stress;
    $("office-stress-help").textContent = s.stress === 0 ? "지금은 마음이 편안한 상태예요."
      : s.stress === 10 ? "많이 긴장했네요. 잠깐 휴식을 취해보세요." : "업무 사이 화장실·탕비실에서 잠깐 쉬어가도 좋아요.";
    // 처음 배치는 fitMap이 그리고, 이후에는 상태(구매 소품·DAY 등)가 바뀔 때 지도만 다시 그린다
    if (mapFit === null) { renderPlates(); fitMap(); }
    else drawOfficeScene($("office-canvas"), s, data.office_map);
    movement.sync(data.office_map, s.position);
  }

  // ── 지도 위 스프라이트는 가구와 같은 배율 하나로 그린다 ──
  // 도트 1칸 = 월드 80/24px(사람 24칸 → 월드 80px, 소품 16칸 → 약 53px). 화면에서는 여기에 지도 배율 k를 곱한다.
  // 그래서 해상도가 달라도 캐릭터·소품·가구의 상대 크기가 같다. 기기 픽셀 크기로 직접 그려 번지지 않는다.
  const SPRITE_WORLD_PX = 80 / 24;
  // pose는 사람(주인공·NPC)에게만 준다: 걷기 프레임·숨쉬기 때문에 위쪽 1칸 여유가 있는 16×25 캔버스가 된다.
  function paintSprite(canvas, kind, facing = "down", pose = null) {
    const dpr = window.devicePixelRatio || 1;
    window.drawOfficeSprite?.(canvas, kind, facing, SPRITE_WORLD_PX * (mapK || 1) * dpr, pose);
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    canvas.dataset.k = String(mapK);
  }
  const npcCanvases = () => [...root.querySelectorAll(".office-world .office-hotspot:not(.is-object):not(.player) canvas[data-sprite]")];
  function paintMapSprites() {
    root.querySelectorAll(".office-world .office-hotspot.is-object canvas[data-sprite]").forEach((canvas) => paintSprite(canvas, canvas.dataset.sprite));
    npcCanvases().forEach((canvas) => paintSprite(canvas, canvas.dataset.sprite, "down", { breathe: Number(canvas.dataset.breathe || 0) }));
    $("office-world").style.setProperty("--sprite-px", `${SPRITE_WORLD_PX * mapK}px`);
    drawPlayer(true);
  }

  // 주인공 스프라이트: 고른 캐릭터, 바라보는 방향(WASD), 걷기 프레임에 맞춰 그린다.
  // 걷기: 서기 → 왼발 → 서기 → 오른발을 초당 9장(이동 속도 200px/s에 맞춘 보폭), 왼발·오른발 장면에서 몸 전체 1칸 위로.
  // 멈추면 서기 프레임으로 돌아온다. 좌/우는 같은 옆모습을 좌우 반전해 쓴다(office_sprites.js).
  const WALK_FPS = 9;
  let walkStep = 0, walkSince = null;
  function drawPlayer(force = false) {
    const canvas = $("office-player-sprite");
    const sprite = data?.state.character?.gender === "male" ? "player-male" : "player-female";
    const facing = movement.facing();
    if (!force && canvas.dataset.sprite === sprite && canvas.dataset.facing === facing && canvas.dataset.k === String(mapK)
      && canvas.dataset.step === String(walkStep)) return;
    canvas.dataset.sprite = sprite;
    canvas.dataset.facing = facing;
    canvas.dataset.step = String(walkStep);
    paintSprite(canvas, sprite, facing, { step: walkStep, bob: walkStep % 2 === 1 });
  }

  // NPC 숨쉬기: 상체 1칸 위·아래 2프레임, 1.1~1.5초 주기. NPC마다 주기와 시작 시점을 무작위로 해 동시에 움직이지 않는다.
  // 움직임 줄이기 설정이면 숨쉬기는 하지 않는다.
  const reduceIdle = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const breath = new Map();
  function animateSprites(now) {
    const walking = $("office-player-sprite").closest(".player")?.classList.contains("is-walking");
    if (walking && walkSince === null) walkSince = now;
    if (!walking) walkSince = null;
    // 걷기 시작하자마자 첫 발이 나가도록 1(왼발)부터
    walkStep = walking ? (Math.floor((now - walkSince) / (1000 / WALK_FPS)) + 1) % 4 : 0;
    if (mapK) drawPlayer();
    if (mapK && !reduceIdle) npcCanvases().forEach((canvas) => {
      if (!breath.has(canvas)) breath.set(canvas, { period: 1100 + Math.random() * 400, offset: Math.random() * 1500 });
      const { period, offset } = breath.get(canvas);
      const up = ((now + offset) % period) < period / 2 ? 0 : 1;
      if (canvas.dataset.breathe === String(up) && canvas.dataset.k === String(mapK)) return;
      canvas.dataset.breathe = String(up);
      paintSprite(canvas, canvas.dataset.sprite, "down", { breathe: up });
    });
    requestAnimationFrame(animateSprites);
  }
  requestAnimationFrame(animateSprites);

  // ── 진행·성장 기록 드로어(기본 닫힘). 지도 위에 겹쳐 열리고 지도 크기는 그대로 ──
  let seenLog = null;
  const drawerOpen = () => drawer.classList.contains("is-open");
  function toggleDrawer(open = !drawerOpen()) {
    drawer.classList.toggle("is-open", open);
    drawer.inert = !open;
    $("office-drawer-btn").setAttribute("aria-expanded", String(open));
    if (open && data) seenLog = data.state.log.length;
    if (data) renderOffice();
  }
  // 메일·모달·대화창으로 화면이 바뀌면 드로어는 닫는다. 돌아와도 기본은 닫힘(다시 열려면 Tab·J·버튼)
  function closeDrawer() {
    if (!drawerOpen()) return;
    drawer.classList.remove("is-open");
    drawer.inert = true;
    $("office-drawer-btn").setAttribute("aria-expanded", "false");
  }

  // 키 가이드: 사무실에 들어오면 잠깐 보였다가 서서히 사라진다. 메뉴의 '조작·게임 안내'로 다시 볼 수 있다.
  function showKeyGuide() {
    const guide = $("office-keyguide");
    guide.classList.remove("is-shown"); void guide.offsetWidth; guide.classList.add("is-shown");
  }
  // 팀원용 DAY 바로 이동 버튼은 주소에 ?dev 가 있을 때만 보입니다.
  const DEV_TOOLS = new URLSearchParams(window.location.search).has("dev");
  function showGuide() {
    showKeyGuide();
    openModal("🎮 조작·게임 안내", `<div class="office-guide-keys">${$("office-keyguide").innerHTML}</div>
      <p class="mail-helper">입력 중이 아닐 때는 J 키로, 지도에 초점이 있을 때는 Tab 키로 진행 기록을 열고 닫을 수 있어요.</p>
      <h3>업무 진행 방법</h3>
      <p>캐릭터 선택 → 출근 이야기 → 업무 확인·질문 → 결과물 저장 → 팀장 검토 → 부서 전달 → 정상 수신 확인 → 노티 완료 보고 → 다음 업무</p>
      <p>메신저에서 업무를 확인하고 결과물을 작성하세요. 팀장 검토를 받은 뒤 알맞은 부서에 전달하면 됩니다.</p>
      <div class="office-note">모르는 회사어는 AI 선배에게 물어보세요. 뜻과 업무 문맥을 알려 줘요.</div>
      <h3>게임 시간과 퇴근 정산</h3>
      <p>${html(data.clock.start)}부터 ${html(data.clock.end)}까지 업무 행동에 따라 시간이 흐릅니다. 새 메일 확인은 ${data.clock.action_minutes.read}분, 결과물 저장은 ${data.clock.action_minutes.save_work}분, 휴식은 ${data.clock.action_minutes.rest}분이에요. 메일 화면에서 세 업무의 마감을 확인하고 순서를 고를 수 있어요.</p>
      <p>퇴근 정산을 마치면 다음 날로 넘어갈 수 있어요.</p>
      ${$("office-notes").innerHTML}
      ${DEV_TOOLS ? `<p>DAY 바로 이동(개발용) · 이전 기록·구매·일급은 남아 있어요.</p>
        <div class="office-action-row">${data.state.days.map((_, i) => `<button type="button" class="office-btn muted small" data-preview="${i + 1}">DAY ${i + 1}</button>`).join("")}</div>` : ""}`);
  }

  // ── 지도 배치: 원본 비율을 지키며 가로·세로 같은 배율(k)로 무대 가운데에 놓고, 남는 여백은 바깥 타일로 ──
  const mapBox = $("office-map");
  let mapK = null, mapFit = null;
  function fitMap() {
    if (!data) return;
    const W = stage.clientWidth, H = stage.clientHeight, MW = data.office_map.width, MH = data.office_map.height;
    if (!W || !H) return;
    // 여백이 좌우로 생기면(무대가 지도보다 납작) HUD를 좌우에, 위아래로 생기면 위아래에 둔다.
    // 여백이 HUD 자리보다 좁으면 그만큼만 지도를 줄여 HUD가 지도를 가리지 않게 한다.
    const sides = W / H >= MW / MH;
    const HUD_SIDE = 186, HUD_TOP = 48, HUD_BOTTOM = 72;
    const k = sides ? Math.min((W - HUD_SIDE * 2) / MW, H / MH) : Math.min(W / MW, (H - HUD_TOP - HUD_BOTTOM) / MH);
    const w = Math.round(MW * k), h = Math.round(MH * k);
    const left = Math.floor((W - w) / 2), top = sides ? Math.floor((H - h) / 2) : HUD_TOP + Math.floor((H - HUD_TOP - HUD_BOTTOM - h) / 2);
    const key = [W, H, w, h].join();
    if (key === mapFit) return;
    const scaleChanged = k !== mapK;
    mapFit = key; mapK = k;
    Object.assign(mapBox.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
    const panel = stage.parentElement, wall = Math.max(6, 14 * k);
    panel.dataset.layout = sides ? "sides" : "stack";
    [["--map-l", left], ["--map-t", top], ["--map-w", w], ["--map-h", h], ["--map-wall", Math.ceil(wall)]]
      .forEach(([name, value]) => panel.style.setProperty(name, `${value}px`));
    drawOfficeScene($("office-canvas"), data.state, data.office_map);
    if (scaleChanged) paintMapSprites();
    window.drawOfficeExterior?.($("office-exterior"), { left, top, width: w, height: h }, k);
  }
  // 팀 명패: 맵 JSON rooms[].team({name, x})을 그 방 윗벽 앞면 가운데 높이에 붙인다(한 번만 만듦).
  // 사람 머리 위 이름표와 구분되는 밝은 명패이고, 누를 수 없는 표시다.
  function renderPlates() {
    const world = $("office-world");
    if (world.querySelector(".office-room-plate")) return;
    const map = data.office_map;
    map.rooms.filter((room) => room.team).forEach((room) => {
      const plate = document.createElement("span");
      plate.className = "office-room-plate";
      plate.textContent = room.team.name;
      plate.style.left = `${room.team.x / map.width * 100}%`;
      plate.style.top = `${(room.rect[1] + 14) / map.height * 100}%`; // 윗벽(8px) 아래 앞면(12px)의 가운데
      world.appendChild(plate);
    });
  }
  // 지도 칸 크기가 바뀌면 배율을 다시 계산해 지도·바깥 타일을 그 크기로 다시 그린다.
  let sceneFrame = null;
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => {
    if (!data || sceneFrame) return;
    sceneFrame = requestAnimationFrame(() => { sceneFrame = null; fitMap(); });
  }).observe(stage);

  // ── 캐릭터 선택: 사옥 앞 배경 + 전신 도트 캐릭터 카드. 고른 뒤 '첫 출근하기'로 확정합니다. ──
  const CHARACTER_PROFILES = {
    female: { name: "영자", line: "잘 부탁드립니다! 모르면 꼭 물어볼게요!", rows: [["성격", "긴장되지만 적극적"], ["각오", "낯선 말은 바로 확인하기"], ["준비물", "사원증 · 다이어리"]] },
    male: { name: "영철", line: "새로운 도전, 제대로 해보겠습니다!", rows: [["성격", "차분하고 꼼꼼함"], ["각오", "한 번 배운 말은 내 것으로"], ["준비물", "사원증 · 서류가방"]] },
  };
  let pickedCharacter = null;

  function chooseCharacter(selected = null) {
    pickedCharacter = null;
    const cards = Object.entries(CHARACTER_PROFILES).map(([gender, p]) => `
      <button type="button" class="select-card" role="radio" aria-checked="false" data-pick="${gender}"
              aria-label="${p.name}: ${p.rows.map((r) => r.join(" ")).join(", ")}">
        <span class="select-bubble" aria-hidden="true">${html(p.line)}</span>
        <span class="select-figure"><canvas data-character="${gender}"></canvas></span>
        <b class="select-name">${html(p.name)}</b>
        <span class="select-stats" aria-hidden="true">${p.rows.map(([k, v]) => `<span><i>${html(k)}</i>${html(v)}</span>`).join("")}</span>
      </button>`).join("");
    openModal("EP. 0 · 함께 첫 출근할 신입사원을 선택하세요", `
      <div class="select">
        <canvas class="select-bg" data-art="building" aria-hidden="true"></canvas>
        <div class="select-head">
          <span class="select-ep">EP. 0</span>
          <h3>함께 첫 출근할 신입사원을 선택하세요</h3>
          <p>두 캐릭터의 학습 조건은 동일합니다.</p>
        </div>
        <div class="select-cards" role="radiogroup" aria-label="주인공 선택" tabindex="-1">${cards}</div>
        <div class="select-foot">
          <div class="select-actions">
            <button type="button" class="select-confirm" disabled>캐릭터를 선택하세요</button>
            ${data.state.character ? '<button type="button" class="office-btn muted small" data-task="continue-game">이어하기</button>' : ""}
          </div>
          <span class="select-hint">카드를 눌러 함께할 신입사원을 고르세요<span class="keys"> · ← → 로 고르고 Enter로 결정</span></span>
        </div>
      </div>`, true);
    overlay.querySelector(".office-modal").classList.add("is-story");
    modalBody.querySelectorAll("canvas[data-character]").forEach((canvas) => {
      if (window.drawStoryCharacter) drawStoryCharacter(canvas, canvas.dataset.character);
    });
    const bg = modalBody.querySelector(".select-bg");
    if (window.drawStoryBuilding) drawStoryBuilding(bg);
    // 첫 카드에 포커스를 주면 고르기 전인데 이미 고른 것처럼 강조되므로, 카드 묶음에 포커스를 둔다(← → 는 그대로 동작).
    if (selected) {
      pickCharacter(selected);
      modalBody.querySelector(".select-confirm").focus();
    } else modalBody.querySelector(".select-cards")?.focus();
  }

  function pickCharacter(gender) {
    pickedCharacter = gender;
    modalBody.querySelectorAll(".select-card").forEach((card) => {
      const on = card.dataset.pick === gender;
      card.classList.toggle("is-picked", on);
      card.setAttribute("aria-checked", String(on));
    });
    modalBody.querySelector(".select").classList.add("has-pick");
    const confirm = modalBody.querySelector(".select-confirm");
    confirm.disabled = false;
    confirm.dataset.choose = gender;
    confirm.textContent = `${josa(CHARACTER_PROFILES[gender].name, "으로/로")} 첫 출근하기 ▶`;
  }

  function clearStartEntry() {
    const url = new URL(window.location.href);
    if (url.searchParams.get("start") !== "1") return;
    url.searchParams.delete("start");
    window.history.replaceState(window.history.state, "", url);
  }

  function enterGame() {
    sceneIndex = 0;
    if (data.state.intro_pending) showScene();
    else if (data.state.day_finished && !data.state.complete) showDayEnd();
    else showKeyGuide();
  }

  async function startWithCharacter(gender) {
    if (!data.state.character) {
      await action("choose_character", { gender });
      clearStartEntry();
      enterGame();
      return;
    }
    confirmInFrame("새 게임 시작",
      "새 캐릭터로 첫 출근하면 이전 진행과 메일, 골드와 구매 기록이 지워집니다. 새 게임을 시작할까요?",
      async () => {
        await action("start_new_game", { gender });
        clearGameDrafts();
        clearStartEntry();
        enterGame();
      },
      { destructive: true, confirmLabel: "새 게임 시작", onCancel: () => chooseCharacter(gender) });
  }

  // ── 출근 스토리: 위쪽은 장면 그림/UI, 아래쪽은 대화창(초상화·이름표·대사) ──
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let typing = null; // { timer, finish }

  // 사무실 장면 그림 종류: 말하는 사람·말풍선으로 고릅니다(story_scene.js의 drawStoryOffice variant).
  function officeVariant(slide) {
    if (slide.portrait === "ai") return "ai";
    if (slide.portrait === "manager") return "manager";
    if (slide.bubbles?.length) return "confused";
    return "office";
  }

  function storyArt(slide) {
    if (slide.art === "messenger") {
      let text = html(slide.text);
      (slide.highlight || []).forEach((word) => { text = text.split(html(word)).join(`<mark>${html(word)}</mark>`); });
      return `<canvas class="story-art" data-art="office"></canvas>
        <div class="story-messenger">
          <div class="story-messenger-bar"><b>문해톡</b><span>사내 메신저</span></div>
          <div class="story-messenger-row">
            <canvas class="story-avatar" data-portrait="manager"></canvas>
            <div><b>김 팀장</b><p>${text}</p><small>오전 9:02 · 읽음</small></div>
          </div>
        </div>`;
    }
    const bubbles = (slide.bubbles || []).map((word) => `<span>${html(word)}</span>`).join("");
    return `<canvas class="story-art" data-art="${slide.art === "building" ? "building" : officeVariant(slide)}"></canvas>
      ${bubbles ? `<div class="story-bubbles" aria-hidden="true">${bubbles}</div>` : ""}`;
  }

  function typeText(target, text) {
    stopTyping();
    text = say(text);
    if (reduceMotion) { target.textContent = text; return; }
    let shown = 0;
    const finish = () => { stopTyping(); target.textContent = text; };
    const timer = setInterval(() => {
      shown += 1;
      target.textContent = text.slice(0, shown);
      if (shown >= text.length) stopTyping();
    }, 35);
    typing = { timer, finish };
  }

  function stopTyping() {
    if (typing) clearInterval(typing.timer);
    typing = null;
  }

  function showScene() {
    const slide = data.scenes[sceneIndex];
    const last = sceneIndex + 1 === data.scenes.length;
    const speaker = slide.speaker ?? "";
    openModal(`해봤음청년 · DAY ${data.state.day} 스토리 · ${slide.title}`, `
      <div class="story">
        <div class="story-stage">
          ${storyArt(slide)}
          <span class="story-caption">${html(slide.title)}</span>
          <span class="story-count">${sceneIndex + 1} / ${data.scenes.length}</span>
        </div>
        <div class="story-dialog${slide.portrait ? "" : " is-narration"}">
          ${slide.portrait ? `<div class="story-portrait"><canvas data-portrait="${html(slide.portrait)}"></canvas></div>` : ""}
          ${speaker ? `<b class="story-name">${html(speaker)}</b>` : ""}
          <p class="story-text"><span class="visually-hidden">${html(slide.text)}</span><span class="story-typed" aria-hidden="true"></span></p>
          <button type="button" class="story-next" data-task="next-scene">${last ? "사무실로 출근하기" : "다음"} ▶</button>
        </div>
      </div>`, true);
    overlay.querySelector(".office-modal").classList.add("is-story");

    const gender = data.state.character?.gender;
    modalBody.querySelectorAll("canvas[data-portrait]").forEach((canvas) => {
      if (window.drawStoryPortrait) drawStoryPortrait(canvas, canvas.dataset.portrait, gender);
    });
    modalBody.querySelectorAll("canvas[data-art]").forEach((canvas) => {
      // 사무실 지도 그림(drawOfficeScene)은 지도 데이터가 있어야 그려져서, 스토리에는 전용 사무실 장면을 씁니다.
      if (canvas.dataset.art === "building") window.drawStoryBuilding?.(canvas);
      else window.drawStoryOffice?.(canvas, canvas.dataset.art);
    });
    typeText(modalBody.querySelector(".story-typed"), slide.text);
  }

  // ── 인트로 직후: 사무실 지도 위 아래쪽 대화창에서 주인공이 각오를 말하고, 닫으면 바로 이동 ──
  // ── 지도 위 대화창: 초상화(지도 스프라이트 기반) + 이름 + 대사 1~3줄 + 다음/닫기, 마지막 줄에 선택지 ──
  // script = { name, portrait(스프라이트 종류), lines: [...], choices: [{ label, action }], last: 마지막 버튼 글자, intro }
  let talkScript = null;
  function openTalk(script) {
    talkScript = { choices: [], last: "닫기", ...script, index: 0 };
    $("office-talk-name").textContent = say(script.name);
    window.drawOfficePortrait?.($("office-talk-portrait"), script.portrait, 10);
    movement.pause();
    closeDrawer();
    talk.classList.remove("is-hidden");
    showTalkLine();
  }
  function showTalkLine() {
    const { lines, index, choices } = talkScript;
    const last = index + 1 >= lines.length;
    const next = talk.querySelector(".story-next");
    next.textContent = `${last ? talkScript.last : "다음"} ▶`;
    $("office-talk-full").textContent = say(lines[index]);
    $("office-talk-choices").innerHTML = last ? choices.map((choice, i) =>
      `<button type="button" class="office-talk-choice" data-talk-choice="${i}">${html(choice.label)}</button>`).join("") : "";
    (last && choices.length ? $("office-talk-choices").querySelector("button") : next).focus({ preventScroll: true });
    typeText($("office-talk-typed"), lines[index]);
  }
  // 다음 ▶: 대사가 나오는 중이면 끝까지 보여 주고, 다음 줄이 있으면 넘기고, 마지막이면 닫는다
  function talkNext() {
    if (typing) return typing.finish();
    if (talkScript && talkScript.index + 1 < talkScript.lines.length) { talkScript.index++; showTalkLine(); return; }
    closeTalk();
  }

  function showTalk() {
    const s = data.state;
    const text = s.day === 1
      ? "좋아, 오늘부터 여기가 내 자리야! 모르는 말은 물어보면서 하나씩 해보자. 먼저 팀장님 메신저부터 확인해야지."
      : `DAY ${s.day}, 오늘도 잘해보자! 먼저 팀장님 메신저부터 확인해야지.`;
    openTalk({ name: `${s.character?.name || "신입사원"} (속마음)`, portrait: s.character?.gender === "male" ? "player-male" : "player-female",
      lines: [text], last: "업무 시작", intro: true });
  }

  function closeTalk() {
    stopTyping();
    talk.classList.add("is-hidden");
    $("office-talk-choices").innerHTML = "";
    stage.focus({ preventScroll: true });
    const intro = talkScript?.intro;
    talkScript = null;
    if (!intro) return;
    showKeyGuide(); // 첫 출근 인트로가 끝나 지도에 처음 들어온 순간 조작법을 잠깐 보여 준다
    // 인트로 동안 쌓인 기록(입사·출근 이야기)은 본 것으로 치고 배지를 띄우지 않는다
    if (data) { seenLog = data.state.log.length; renderOffice(); }
  }

  // NPC 대화: 지금 업무 단계에 맞는 대사를 고르고, 업무 확인이 필요할 때만 마지막에 선택지를 붙인다.
  // 정답(누구에게 보낼지)을 대사로 알려 주지 않는다. 승인 뒤에는 어느 직원에게 가도 "이 사람에게 전달하기"를 고를 수 있다.
  const NPC_CHAT = {
    director: [["보고는 결론부터, 짧게.", "그게 회사 말의 기본이에요."], ["결재 올릴 때는 무엇을, 언제까지 해 달라는 건지 먼저 써 주세요."]],
    assistant: [["저도 처음엔 회사어가 외계어 같았어요.", "모르는 건 AI 선배한테 물어보면 금방 알려 줘요."], ["메일은 보내기 전에 받는 사람을 한 번 더 확인해요."]],
    marketing: [["마케팅팀은 오늘도 캠페인 준비로 바빠요!", "협업할 일이 생기면 메일로 알려 주세요."], ["유관부서라는 말, 우리처럼 같이 일하는 부서를 말하는 거예요."]],
    hr: [["휴가·비품 신청 같은 사내 절차는 저희 팀 담당이에요.", "회사 생활 적응은 잘 되고 있어요?"], ["사내 규정이 헷갈리면 언제든 물어보세요."]],
  };
  const MANAGER_LINES = {
    not_started: ["업무 지시는 확인했죠?", "결과물을 내 말로 정리해서 저장한 다음 검토 요청해 줘요."],
    revision_required: ["검토 의견 봤어요?", "부족한 부분을 보완해서 다시 저장해 줘요."],
    needs_information: ["검토 의견 봤어요?", "빠진 정보를 채워서 다시 저장해 줘요."],
    draft: ["저장했으면 검토 요청을 보내요.", "메신저에서 확인할게요."],
    review_error: ["지금 버전은 아직 내가 못 봤어요.", "검토 요청을 다시 보내 줘요."],
    approval_required: ["고친 버전은 아직 승인 전이에요.", "검토를 다시 받고 전달해 줘요."],
    approved: ["승인했어요. 이제 맞는 부서에 전달해요.", "누구에게 보내야 하는지는 업무 지시에 답이 있어요."],
    wrong_recipient: ["다른 곳으로 갔다던데요?", "업무 지시에서 받을 사람을 다시 확인해 봐요."],
    error: ["부서 회신이 아직 없어요?", "메신저에서 다시 요청해 봐요."],
    accepted: ["부서에서 잘 받았대요?", "그럼 나한테 노티 완료 보고해 줘요."],
    completed: ["보고 잘 받았어요.", "다음 업무로 넘어가요."],
  };
  function npcName(place) {
    return root.querySelector(`.office-world [data-place="${place}"] > b`)?.textContent || person(place).name;
  }
  function npcTalk(place) {
    const s = data.state, name = npcName(place), me = s.character?.name || "신입";
    const messenger = { label: "메신저 열기", action: () => openMail("messenger", null, place === "manager" ? null : place) };
    let lines, choices = [];
    if (place === "ai") {
      if (s.complete) { lines = ["7일 동안 정말 수고했어요.", "마지막 편지는 AI 선배 상담에 남겨 뒀어요."]; choices = [{ label: "마지막 편지 보기", action: () => openMail("ai") }]; }
      else { lines = ["모르는 회사어가 있으면 물어봐요.", "뜻이랑 지금 메일에서 어떻게 쓰였는지 같이 알려 줄게요."]; choices = [{ label: "AI 선배에게 질문하기", action: () => openMail("ai") }]; }
    } else if (s.complete) {
      lines = ["7일 동안 수고했어요!", "앞으로도 낯선 표현을 만나면 꼭 확인해 보세요."];
    } else if (s.day_finished) {
      lines = place === "manager" ? ["오늘 업무 다 끝났네요. 수고했어요!", "일급으로 사무실도 꾸며 보고, 내일 또 봐요."] : ["오늘도 고생 많았어요. 내일 봐요!"];
      if (place === "manager") choices = [{ label: "오늘 마무리 보기", action: () => showDayEnd() }];
    } else if (place === "manager") {
      const task = taskMail();
      lines = task && !task.read ? [`${me} 씨, 출근했어요?`, "오늘 할 일은 메신저로 보냈어요. 먼저 확인해 줘요."]
        : MANAGER_LINES[data.workflow?.phase] || MANAGER_LINES.not_started;
      choices = [messenger];
    } else {
      const delivered = data.workflow?.delivery?.recipient === place;
      const canDeliver = ["approved", "wrong_recipient"].includes(data.workflow?.phase);
      const chat = NPC_CHAT[place] || [["안녕하세요!"]];
      lines = delivered ? ["보내 준 결과물 받았어요.", "회신은 메신저에 남겨 뒀어요."] : chat[(s.day - 1) % chat.length];
      if (delivered) choices = [messenger];
      if (canDeliver) choices.push({ label: `${name}에게 결과물 전달하기`, action: () => openMail("compose", null, place) });
    }
    openTalk({ name, portrait: place, lines, choices });
  }

  function clearGameDrafts() {
    taskDrafts.clear();
    draft = { mission: null, recipient: "", subject: "", body: "" };
    questionDraft = "";
    deliveryRequestId = null;
    checkoutShownDay = null;
  }

  function ensureDraft(recipient) {
    if (draft.mission !== data.mission.id) {
      if (draft.mission) taskDrafts.set(draft.mission, { ...draft });
      const saved = data.workflow.current;
      draft = taskDrafts.get(data.mission.id) || { mission: data.mission.id, workVersion: saved?.version || 0, recipient: "",
        subject: saved?.subject || data.mission.task, body: saved?.body || "" };
    }
    if (recipient) draft.recipient = recipient;
  }

  async function openMail(targetSection = "inbox", itemId = null, recipient = null) {
    movement.pause();
    closeDrawer();
    talk.classList.add("is-hidden");
    closeModal(true);
    section = targetSection;
    if (section === "messenger") messengerPeer = recipient;
    ensureDraft(section === "compose" ? recipient : null);
    selection = itemId;
    root.classList.add("is-mail-open");
    document.body.classList.add("office-mail-open");
    workspace.classList.remove("is-hidden");
    if (section === "inbox") {
      const item = data.mail.find((mail) => mail.id === selection && mail.folder === "inbox")
        || [...data.mail].reverse().find((mail) => mail.folder === "inbox");
      selection = item?.id;
      if (item && !item.read) await action("read", { mail_id: item.id });
    } else if (section === "messenger" && taskMail() && !taskMail().read) {
      await action("read", { mail_id: taskMail().id });
    } else if (section === "sent" && !selection) selection = sentMail().at(-1)?.id;
    renderMail();
    const focusTarget = section === "compose" ? $("mail-recipient") : section === "ai" ? $("mail-question") : null;
    (focusTarget || workspace.querySelector(`[data-mail="${section}"]`))?.focus();
  }

  function closeMail() {
    workspace.classList.add("is-hidden");
    root.classList.remove("is-mail-open");
    document.body.classList.remove("office-mail-open");
    stage.focus({ preventScroll: true });
  }

  function renderMail() {
    if (workspace.classList.contains("is-hidden")) return;
    const s = data.state;
    workspace.dataset.section = section;
    $("mail-account").textContent = `${s.character.name} · ${s.character.address}`;
    $("mail-day").textContent = `DAY ${s.day} / 7`;
    $("mail-status").textContent = s.complete ? "🎓 7일 회사어 적응 수료"
      : s.day_finished ? "🕕 오늘 퇴근 정산 완료 · 성장 기록과 다음 출근을 확인하세요."
        : `📨 업무 메일 ${s.mission_index + 1} / ${s.missions_in_day} · 직접 내용을 작성해 보내세요.`;
    $("mail-unread").textContent = s.unread_count;
    $("mail-unread").classList.toggle("is-hidden", !s.unread_count);
    workspace.querySelectorAll(".mail-nav [data-mail]").forEach((button) => {
      button.classList.toggle("active", button.dataset.mail === section);
      if (button.dataset.mail === section) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    const titles = { messenger: "사내 메신저", inbox: "받은편지함", sent: "보낸편지함", compose: "결과물 작성·전달", ai: "AI 선배 상담", contacts: "사내 주소록", logs: "학습 기록" };
    $("mail-list-title").textContent = titles[section];
    // 가운데 칸: 탭마다 안내·목록·빈 목록 문구를 따로 둔다(결과물 작성·주소록·학습 기록 탭은 가운데 칸을 숨김)
    const LIST = {
      inbox: ["업무 지시와 받은 답장을 확인하세요.", "받은 메일이 없어요."],
      sent: ["다시 작성해도 보낸 메일은 그대로 남아요.", "아직 보낸 메일이 없어요."],
      ai: ["지금까지 AI 선배에게 물어본 질문이에요.", "아직 물어본 질문이 없어요. 오른쪽에서 궁금한 회사어를 물어보세요."],
      messenger: ["대화 상대를 고르면 그 사람과 나눈 대화만 보여요.", ""],
    }[section] || ["", ""];
    $("mail-list-help").textContent = LIST[0];
    const items = section === "sent" ? [...sentMail()].reverse()
      : section === "ai" ? [...data.questions].reverse().map((q, i) => ({ id: `question-${i}`, from: "ai", day: q.day, subject: q.question, body: q.reply, read: true }))
        : section === "inbox" ? data.mail.filter((mail) => mail.folder === "inbox").reverse() : [];
    $("mail-list-items").innerHTML = items.map((item) => `
      <button type="button" class="mail-item ${!item.read ? "unread" : ""} ${item.id === selection ? "selected" : ""}"
        ${section === "ai" ? 'data-mail="ai"' : `data-mail-item="${html(item.id)}"`}>
        <span class="mail-sender"><b>${html(item.from === "ai" ? "AI 선배" : person(item.from).name)}</b><span>DAY ${item.day}</span></span>
        <span class="mail-subject">${html(item.subject)}</span><span class="mail-snippet">${html(item.body.slice(0, 80))}</span>
      </button>`).join("") || `<p class="mail-empty">${html(LIST[1])}</p>`;
    if (section === "messenger") {
      // 메신저 가운데 칸: 지금 업무 카드 + 대화 상대 목록(사람별 마지막 메시지). 누르면 그 사람과의 대화만 보인다
      const threadOf = (id) => data.messenger.filter((m) => (m.sender?.id || "manager") === id);
      const peerItem = (id, name, team, snippet) => `
        <button type="button" class="mail-item mail-thread ${(messengerPeer || "all") === id ? "selected" : ""}" data-thread="${html(id)}"${(messengerPeer || "all") === id ? ' aria-current="true"' : ""}>
          <span class="mail-sender"><b>${html(name)}</b>${team ? `<span>${html(team)}</span>` : ""}</span>
          <span class="mail-snippet">${html(snippet)}</span>
        </button>`;
      $("mail-list-items").innerHTML = `<div class="mail-list-task"><b>지금 업무</b>${html(data.mission.task)}</div>`
        + peerItem("all", "전체 대화", "", "모든 사람과 나눈 대화")
        + data.contacts.map((p) => {
          const last = threadOf(p.id).at(-1);
          const mapName = root.querySelector(`.office-world [data-place="${p.id}"] > b`)?.textContent || p.name;
          const snippet = last ? last.reply : p.id === "manager" ? (taskMail()?.body || data.mission.task) : "아직 나눈 대화가 없어요.";
          return peerItem(p.id, mapName, mapName === p.name ? p.description : p.name, String(snippet).slice(0, 60));
        }).join("");
      const messages = data.messenger.filter(m => !messengerPeer || (m.sender?.id || "manager") === messengerPeer);
      const chat = messages.map(m => `<div class="mail-bubble mine"><b>나 · ${html(({review:"검토 요청",recipient_feedback:"부서 전달",report:"노티 완료 보고",chat:"질문",deadline:"마감 안내"})[m.kind] || "질문")}${m.version ? " · v" + html(m.version) : ""}</b>${html(m.text)}</div><div class="mail-bubble"><b>${html(m.sender?.name || person("manager").name)}${m.status ? " · " + html(workStatus(m.status)) : ""}</b>${html(m.reply)}</div>`).join("");
      const peers = [{ id: "all", name: "전체" }, ...data.contacts].map(({ id, name }) => `
        <button type="button" class="office-btn muted small" data-thread="${html(id)}" aria-pressed="${id === (messengerPeer ?? "all")}">${html(name)}</button>`).join("");
      const peerTitle = messengerPeer
        ? (root.querySelector(`.office-world [data-place="${messengerPeer}"] > b`)?.textContent || person(messengerPeer).name)
        : "사내 메신저";
      reader.innerHTML = `<h2>💬 ${html(peerTitle)}</h2><div class="mail-actions mail-thread-filters" role="group" aria-label="대화 상대 필터">${peers}</div>
        ${renderWorkStatus()}<div class="mail-chat"><div class="mail-bubble"><b>김 팀장 · 업무 요청</b>${html(taskMail()?.body || data.mission.task)}</div>${chat}</div>`;
      if (currentActive()) reader.insertAdjacentHTML("beforeend", `
        ${!messengerPeer || messengerPeer === data.mission.reviewer ? '<form id="manager-chat-form"><label for="manager-text">팀장에게 질문</label><input id="manager-text" required maxlength="220"><button class="office-btn" type="submit">질문 보내기</button></form>' : '<p>부서 회신은 결과물을 전달한 뒤 이 대화에서 확인할 수 있어요.</p>'}
        <div class="mail-actions"><button class="office-btn muted" data-mail="compose">결과물 작성·수정</button>
        ${data.workflow.allowed_actions.includes("report_sent") ? '<button class="office-btn" data-mail="report-sent">팀장에게 노티 완료 보고</button>' : ""}
        ${data.workflow.allowed_actions.includes("next") ? '<button class="office-btn" data-mail="next">다음 업무</button>' : ""}</div>`);
      const thread = reader.querySelector(".mail-chat");
      thread.scrollTop = thread.scrollHeight;
    } else if (section === "compose") reader.innerHTML = renderComposer();
    else if (section === "ai") {
      reader.innerHTML = renderAI();
      const chat = $("mail-chat");
      if (chat) chat.scrollTop = chat.scrollHeight;
    } else if (section === "contacts") reader.innerHTML = renderContacts();
    else if (section === "logs") reader.innerHTML = `<h2>나의 회사어 학습 기록</h2>${s.log.slice().reverse().map((line) => `<div class="mail-card">${html(line)}</div>`).join("")}<button type="button" class="office-btn" data-mail="report">성장 기록과 메일 비교</button>`;
    else {
      const item = data.mail.find((mail) => mail.id === selection && mail.folder === section);
      reader.innerHTML = item ? renderMessage(item) : '<h2>아직 메일이 없어요.</h2><p>사무실에서 출근 이야기를 시작해 보세요.</p>';
    }
  }

  function renderMessage(item) {
    const from = person(item.from);
    const to = person(item.to);
    let content = `<h2>${html(item.subject)}</h2><div class="mail-meta"><b>보낸 사람</b> ${html(from.name)} &lt;${html(from.address)}&gt;<br>
      <b>받는 사람</b> ${html(to.name)} &lt;${html(to.address)}&gt;<br>DAY ${item.day} · ${html(item.at)}</div><div class="mail-body">${html(item.body)}</div>`;
    if (item.kind === "sent") return content + `<p class="mail-helper">결과물 v${html(item.work_version || "이전 기록")} · ${html(workStatus(item.delivery_status || (item.success ? "accepted" : "needs_information")))}</p>${item.feedback ? `<div class="mail-card"><b>${html(to.name)}의 회신</b><p>${html(item.feedback)}</p></div>` : ""}<p>다시 작성해도 보낸 메일과 회신은 지워지지 않아요.</p>`;
    if (item.kind === "reply") {
      const latest = currentActive() && item.mission_id === data.mission.id && item.in_reply_to === data.last_attempt?.id;
      content += `<p class="mail-helper"><span class="mail-result ${item.success ? "" : "retry"}">${item.success ? "✅ 의사소통 성공" : "⚠️ 업무 표현 또는 수신인 재확인"}</span></p>`;
      content += '<div class="mail-actions">';
      if (latest) content += item.success ? '<button type="button" class="office-btn" data-mail="messenger">팀장 메신저 열기</button>' : '<button type="button" class="office-btn" data-mail="retry">↩ 메일 다시 작성하기</button>';
      if (!item.success && !data.state.complete) content += '<button type="button" class="office-btn muted" data-mail="ai">AI 선배에게 물어보기</button>';
      content += '<button type="button" class="office-btn muted" data-mail="sent">보낸 편지 확인</button></div>';
      return content;
    }
    if (currentActive() && item.mission_id === data.mission.id) {
      content += `<p class="mail-helper">이번 업무에서는 <b>${html(person(data.mission.to).name)}</b>에게 메일을 보내야 합니다. 내용을 자신의 말로 작성해 보세요.</p>
        <div class="mail-actions"><button type="button" class="office-btn" data-mail-to="${html(data.mission.to)}">직원에게 메일 쓰기</button>
        <button type="button" class="office-btn muted" data-mail="ai">AI 선배에게 질문하기</button><button type="button" class="office-btn muted" data-mail="contacts">주소록에서 선택</button></div>`;
    } else if (data.state.day_finished && !data.state.complete) content += '<div class="mail-actions"><button type="button" class="office-btn" data-mail="day-end">오늘의 학습 마무리</button></div>';
    else content += '<p class="mail-helper">이전 업무 지시 기록입니다. 학습을 마친 뒤에도 계속 볼 수 있습니다.</p>';
    return content;
  }

  function workStatus(status) {
    return ({not_started:"결과물 작성 전",draft:"검토 요청 전",approved:"현재 버전 승인",needs_revision:"보완 요청",
      uncertain:"추가 확인 필요",revision_required:"내용 보완 필요",needs_information:"추가 정보 필요",
      review_error:"팀장 답변 지연",error:"부서 회신 지연 · 다시 요청 가능",accepted:"부서 정상 수신",wrong_recipient:"수신처 오류",
      approval_required:"현재 버전 승인 필요",completed:"노티 완료 보고 확인"})[status] || status;
  }

  function renderWorkStatus() {
    const w = data.workflow, d = w.delivery;
    const guidance = {wrong_recipient:"업무 지시에서 전달 대상을 확인하고 수신처를 다시 선택해 주세요.",
      revision_required:"보완 의견에 따라 수정·저장한 뒤 현재 버전을 다시 검토받고 전달해 주세요.",
      approval_required:"현재 버전을 팀장에게 검토받은 뒤 다시 전달해 주세요.",
      needs_information:"부족한 정보를 확인하고 결과물을 보완해 주세요.",
      accepted:"정상 수신을 확인했습니다. 팀장에게 노티 완료를 보고해 주세요."}[w.phase];
    return `<div class="mail-card workflow-status" role="status"><b>${html(workStatus(w.phase))}</b>
      <p>마감: ${html(data.mission.deadline.time)}까지 ${data.mission.deadline.milestone === "request_review" ? "팀장 검토 요청" : "부서 최종 전달"}</p>
      <p>결과물 ${w.current ? "v" + html(w.current.version) : "미작성"} · 승인 ${w.approved_version ? "v" + html(w.approved_version) : "없음"} · 검토 담당 ${html(w.reviewer.name)}</p>
      ${w.review ? `<p>검토: ${html(w.review.reply)}</p>` : ""}
      ${d ? `<p>${html(person(d.recipient).name)} · v${html(d.version)} · ${html(workStatus(d.status))}<br>${html(d.reply || "")}</p>` : ""}
      ${guidance ? `<p>${html(guidance)}</p>` : ""}</div>`;
  }

  function renderComposer() {
    if (!currentActive()) return `<h2>오늘의 업무를 마쳤어요.</h2><button type="button" class="office-btn" data-mail="day-end">학습 마무리</button>`;
    const w = data.workflow, allowed = w.allowed_actions;
    const options = '<option value="">수신 부서를 선택하세요</option>' + data.contacts.map(item => `<option value="${html(item.id)}" ${draft.recipient === item.id ? "selected" : ""}>${html(item.name)} · ${html(item.address)}</option>`).join("");
    const history = w.versions.map(v => `<details class="mail-card"><summary>결과물 v${html(v.version)} · ${html(v.at)}</summary><p>${html(v.subject)}</p><div class="mail-body">${html(v.body)}</div></details>`).join("");
    return `<h2>✏️ 결과물 작성·검토·전달</h2>${renderWorkStatus()}
      <p class="mail-helper">새 버전 저장 ${data.clock.action_minutes.save_work}분 · 검토 요청 ${data.clock.action_minutes.request_review}분 · 부서 전달 ${data.clock.action_minutes.send}분 · 완료 보고 ${data.clock.action_minutes.report_sent}분</p>
      <p class="mail-helper">저장 후 팀장에게 검토를 요청하세요. 수정하면 새 버전이 되며 이전 승인은 사용할 수 없습니다.</p>
      <form id="mail-compose-form">
      <label for="mail-subject">결과물 제목</label><input id="mail-subject" maxlength="100" required value="${html(draft.subject)}">
      <label for="mail-body">결과물 본문</label><textarea id="mail-body" maxlength="4000" minlength="8" required placeholder="업무 지시를 이해하고 결과물을 작성해 보세요.">${html(draft.body)}</textarea>
      <p id="work-draft-note" class="mail-helper">${draft.workVersion ? `저장한 ${html(josa(`v${draft.workVersion}`, "을/를"))} 고치는 중이에요.` : "아직 저장하지 않은 새 결과물이에요."} 검토와 전달은 마지막으로 저장한 내용으로 진행돼요.</p>
      <div class="mail-actions">${allowed.includes("save_work") ? '<button type="submit" class="office-btn">결과물 저장</button>' : ""}
      ${allowed.includes("request_review") ? '<button type="button" class="office-btn" data-work="request_review">팀장에게 현재 버전 검토 요청</button>' : ""}
      <button type="button" class="office-btn muted" data-work="restore">마지막 저장본 다시 불러오기</button></div></form>
      <section class="mail-card"><h3>부서에 최종 전달</h3><p>업무 지시와 승인 버전을 확인하고 전달 대상을 직접 선택하세요.</p>
      <label for="mail-recipient">받는 사람</label><select id="mail-recipient">${options}</select>
      <div class="mail-actions">${allowed.includes("send") ? '<button type="button" class="office-btn" data-work="send">저장된 버전 전달하기</button>' : ""}
      ${allowed.includes("retry_delivery") ? '<button type="button" class="office-btn" data-work="retry_delivery">실패한 회신 다시 요청</button>' : ""}
      <button type="button" class="office-btn muted" data-mail="messenger">부서 회신·팀장 메신저</button>
      ${allowed.includes("report_sent") ? '<button type="button" class="office-btn" data-mail="report-sent">팀장에게 노티 완료 보고</button>' : ""}
      ${allowed.includes("next") ? '<button type="button" class="office-btn" data-mail="next">다음 업무</button>' : ""}</div></section>
      <details><summary>저장된 버전 기록 (${w.versions.length})</summary>${history || "<p>아직 저장된 결과물이 없어요.</p>"}</details>
      `;
  }

  async function workAction(name) {
    if (name === "restore") {
      taskDrafts.delete(data.mission.id); draft.mission = null; ensureDraft(); deliveryRequestId = null; renderMail(); return;
    }
    const saved = data.workflow.current;
    if (!saved || draft.subject !== saved.subject || draft.body !== saved.body || draft.workVersion !== saved.version)
      throw new Error("먼저 결과물을 저장해 주세요. 저장한 내용은 '마지막 저장본 다시 불러오기'로 확인할 수 있어요.");
    const payload = { work_version: draft.workVersion };
    if (name === "send") {
      if (!draft.recipient) throw new Error("주소록에서 수신 부서를 선택해 주세요.");
      deliveryRequestId ||= crypto.randomUUID();
      payload.recipient = draft.recipient; payload.request_id = deliveryRequestId;
    }
    if (name === "retry_delivery") payload.delivery_id = data.workflow.delivery.id;
    const result = await action(name, payload);
    deliveryRequestId = null;
    if (result.operation_error) toast(result.operation_error);
    await openMail(result.operation_error ? "compose" : "messenger");
  }

  function renderContacts() {
    return `<h2>회사 직원 주소록</h2>
      <ul class="mail-contact-list" role="list">${data.contacts.map((item) => `
        <li class="mail-contact">
          <b><span aria-hidden="true">${html(item.emoji)}</span> ${html(item.name)}</b>
          <span class="mail-contact-role">${html(item.description)}</span>
          <span class="mail-contact-address" title="${html(item.address)}">${html(item.address)}</span>
          <button type="button" class="office-btn muted small" data-mail-to="${html(item.id)}" aria-label="${html(item.name)}에게 메일 쓰기">메일 쓰기</button>
        </li>`).join("")}</ul>`;
  }

  function renderAI() {
    const history = data.questions.filter((q) => q.day === data.state.day);
    const messages = history.map((q) => `<div class="mail-bubble mine"><b>${html(data.state.character.name)}</b>${html(q.question)}</div><div class="mail-bubble"><b>🤖 AI 선배</b>${html(q.reply)}</div>`).join("");
    const farewell = data.state.complete ? '<div class="mail-body">7일 동안 수고했어요! 저는 여기서 떠나지만, 배운 표현과 이전 상담은 기록에 남아 있어요. 앞으로도 스스로 질문하고 소통할 수 있을 거예요. 응원할게요!</div>' : "";
    return `<h2>🤖 AI 선배${data.state.complete ? "의 마지막 편지" : "에게 물어보기"}</h2>${farewell}<p class="mail-helper">회사어 뜻과 현재 업무 문맥을 질문해 보세요. 완성된 답장 대신 이해를 도와드려요.</p>
      <div class="mail-chat" id="mail-chat">${messages || '<div class="mail-bubble"><b>🤖 AI 선배</b>오늘 받은 메일에서 헷갈리는 단어를 물어보세요. 예: 펜딩이 무슨 뜻이에요?</div>'}</div>
      ${data.state.complete ? "" : `<form id="mail-question-form"><label for="mail-question">AI 선배에게 보낼 질문</label><input type="text" id="mail-question" maxlength="220" required value="${html(questionDraft)}" placeholder="예: EOD는 몇 시까지인가요?">
      <div class="mail-actions"><button type="submit" class="office-btn">질문 보내기</button><button type="button" class="office-btn muted" data-mail="compose">직원에게 메일 쓰기</button></div></form>`}
      `;
  }

  function showShop() {
    openModal("🛍️ 문해전자 꾸미기 상점", `<div class="office-shop-balance">가상 포인트 <b>${data.state.coins}G</b> · 하루 학습을 마치면 100G</div><div class="office-shop-grid">${data.shop.map((item) => {
      const owned = data.state.purchased.includes(item.id);
      const need = item.price - data.state.coins;
      const label = owned ? "구매 완료" : need > 0 ? `${need}G 더 필요` : `${item.price}G 구매`;

      return `<div class="office-shop-item${owned ? " is-owned" : need > 0 ? " is-short" : ""}">
        <div class="office-shop-item-name">
          <canvas data-sprite="shop-${html(item.id)}" aria-hidden="true"></canvas>
          <b>${html(item.name)}</b>
        </div>
        <span class="office-shop-price">가격 ${item.price}G</span>
        <p>${html(item.description)}</p>
        <button type="button" class="office-btn" data-buy="${html(item.id)}" ${owned || need > 0 ? "disabled" : ""} aria-label="${html(`${item.name} · ${label}`)}">${label}</button>
      </div>`;
    }).join("")}</div>`);
    window.drawOfficeSprites?.(modalBody);
  }

  function showReport() {
    const sent = sentMail();
    const grouped = data.state.days.map((day, index) => {
      const records = sent.filter((item) => item.day === index + 1);
      const questions = data.questions.filter((q) => q.day === index + 1);
      const workHistory = (data.workflow_history || []).filter(w => w.day === index + 1).map(w => `<details><summary>${html(w.task)} · 결과물·검토 이력</summary>${w.versions.map(v => `<div class="office-paper"><b>v${html(v.version)} · ${html(v.subject)}</b><p class="office-history-text">${html(v.body)}</p>${w.reviews.filter(r => r.version === v.version).map(r => `<p>검토: ${html(workStatus(r.status))}<br>${html(r.reply)}</p>`).join("")}</div>`).join("")}</details>`).join("");
      const missionIds = [...new Set(records.map((item) => item.mission_id))];
      const comparisons = missionIds.map((id) => {
        const tries = records.filter((item) => item.mission_id === id);
        return `<details><summary>${html(tries[0].subject)} · 시도 ${tries.length}회</summary>${tries.map((item, i) => {
          const reply = data.mail.find((mail) => mail.in_reply_to === item.id);
          return `<div class="office-paper"><b>${i + 1}차 · ${html(person(item.to).name)}에게 · ${item.success ? "전달 성공" : "재확인"}</b><p class="office-history-text">${html(item.body)}</p><p class="office-history-text"><b>직원의 회신</b><br>${html(item.feedback || reply?.body || "")}</p><small>${item.assisted ? "AI 선배 상담 후 시도" : "AI 선배 상담 없이 시도"}</small></div>`;
        }).join("")}</details>`;
      }).join("");
      return `<div class="office-paper"><b>DAY ${index + 1} · ${html(day.title)}</b><p>미션 ${data.state.day_progress[index]}/${day.mission_count} · 메일 ${records.length}회 · 선배 질문 ${questions.length}회</p>${renderTimeSummary(data.clock.day_summaries[String(index + 1)])}${workHistory}${comparisons}${questions.length ? `<details><summary>AI 선배 상담 기록</summary>${questions.map((q) => `<p class="office-history-text"><b>${html(q.question)}</b><br>${html(q.reply)}</p>`).join("")}</details>` : ""}</div>`;
    }).join("");
    openModal("📊 나의 7일 회사어 적응 기록", `<p><b>${html(data.state.character.name)}</b> · 메일 ${sent.length}회 · AI 선배 질문 ${data.questions.length}회 · 알아본 회사어 ${data.state.learned_terms.length}개</p><p>질문과 재도전은 학습 과정이에요. 이 기록은 공인된 문해력 검사나 직무 역량 인증이 아닙니다.</p>${grouped}<div class="office-action-row"><button type="button" class="office-btn" data-task="download">텍스트 기록 저장</button></div>`);
  }

  function downloadRecord() {
    const lines = ["해봤음청년 · 문해전자 7일 회사어 학습 기록", data.state.character.name, ""];
    data.mail.forEach((mail) => lines.push(`[DAY ${mail.day}] ${person(mail.from).name} → ${person(mail.to).name}`, mail.subject, mail.body, ""));
    Object.values(data.clock.day_summaries).forEach(day => {
      lines.push(`DAY ${day.day}: ${day.checkout_time} 퇴근 · 완료 ${day.completed} · 미완료 ${day.incomplete} · 지연 ${day.late}`);
      day.tasks.forEach(t => lines.push(`${t.task}: 마감 ${t.deadline.time} · ${t.completed ? "완료" : "미완료"} · ${t.deadline_status === "on_time" ? "정시 접수" : t.late ? "지연" : "미제출"}`));
    });
    data.clock.events.filter(e => e.status === "incomplete").forEach(e => lines.push(`DAY ${e.day} · ${e.start}~${e.end} · 시간 부족으로 미완료`, e.attempted_work?.body || ""));
    lines.push("[AI 선배 상담]");
    data.questions.forEach((q) => lines.push(`DAY ${q.day} · 질문: ${q.question}`, `답변: ${q.reply}`, ""));
    (data.workflow_history || []).forEach(w => {
      lines.push(`[DAY ${w.day}] ${w.task} · 결과물·검토·부서 회신`);
      w.versions.forEach(v => lines.push(`v${v.version}: ${v.subject}`, v.body));
      w.reviews.forEach(r => lines.push(`검토 v${r.version}: ${workStatus(r.status)}`, r.reply));
      w.deliveries.forEach(d => lines.push(`${person(d.recipient).name} v${d.version}: ${workStatus(d.status)}`, d.reply || ""));
      if (w.report) lines.push(`노티 완료 보고 v${w.report.version} · ${w.report.at}`);
    });
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `해봤음청년_${data.state.character.name}_회사어_학습기록.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderTimeSummary(summary) {
    if (!summary) return "";
    return `<div class="office-paper"><b>${html(summary.checkout_time)} ${summary.early ? "조기 퇴근" : "퇴근 정산"} · 완료 ${summary.completed}/3 · 미완료 ${summary.incomplete} · 지연 ${summary.late}</b>
      <p>미완료 업무는 기록에 남고 다음 날로 자동 이월되지 않습니다.</p>
      ${data.clock.events.filter(e => e.day === summary.day && e.status === "incomplete").map(e => `<p>시간 부족으로 시작한 행동을 완료하지 못했어요. ${html(e.start)}~${html(e.end)}</p>${e.attempted_work ? `<details><summary>끝내지 못한 작성 내용</summary><p class="office-history-text">${html(e.attempted_work.body)}</p></details>` : ""}`).join("")}
      ${summary.tasks.map(t => `<p><b>${html(t.task)}</b><br>마감 ${html(t.deadline.time)} · ${t.completed ? "완료" : "미완료"} · ${t.deadline_status === "on_time" ? "정시 접수" : t.late ? "지연 제출 +1" : "미제출"}${t.system_delayed ? " · AI 응답 오류로 미완료 불이익 제외" : ""}</p>`).join("")}</div>`;
  }

  function showDayEnd() {
    if (data.state.complete) return showGraduation();
    checkoutShownDay = data.state.day;
    closeMail();
    openModal(`🌇 DAY ${data.state.day} 퇴근!`, `<div class="office-day-result"><strong>오늘도 수고했어요!</strong><p>${html(data.state.day_description)}</p></div>${renderTimeSummary(data.clock.summary)}<div class="office-shop-balance">오늘의 가상 일급 <b>100G</b> · 현재 ${data.state.coins}G</div><div class="office-action-row"><button type="button" class="office-btn" data-task="next-day">${data.state.day === 7 ? "AI 선배와 졸업식" : "다음 날 출근하기"}</button><button type="button" class="office-btn muted" data-task="shop">꾸미기 상점</button><button type="button" class="office-btn muted" data-task="report">성장 기록</button></div>`);
  }

  function showGraduation() {
    openModal("🎓 AI 선배와의 졸업식", `<div class="office-certificate"><div class="office-scene-emoji">🤖 🎓 ${html(data.state.character.emoji)}</div><h3>7일간의 성장 수료장</h3><p><b>${html(data.state.character.name)}</b> 님은 문해전자에서 낯선 회사어를 이해하고 직원에게 전달하는 과정을 완주했습니다.</p><small>게임 내 기념 수료장 · 공인 자격이나 직무 능력 인증이 아닙니다.</small></div><div class="office-speech"><b>🤖 AI 선배</b><p>처음에는 많이 어려워했는데, 이제 모르는 표현도 스스로 확인할 수 있게 되었네요.</p><p>저는 여기서 떠날게요. 앞으로는 저 없이도 잘해낼 수 있을 거예요. 혼자서도 잘할 수 있죠? 응원할게요!</p></div><div class="office-paper">처음엔 한국어인데도 모르겠다고 했지. 이제는 모르겠으면 물어볼 수 있어. 내 진짜 회사 생활은 이제부터 시작이야!</div><div class="office-action-row"><button type="button" class="office-btn" data-task="report">7일 성장 기록 보기</button><button type="button" class="office-btn muted" data-task="close">사무실로 돌아가기</button></div>`);
  }

  async function nextDay() {
    if (data.state.day === 7) {
      await action("graduate");
      closeMail();
      showGraduation();
    } else {
      await action("next_day");
      closeMail();
      questionDraft = "";
      sceneIndex = 0;
      showScene();
    }
  }

  async function openPlace(place) {
    if (!data.state.character) return chooseCharacter();
    if (data.state.intro_pending) { sceneIndex = 0; showScene(); return; }
    if (place === "messenger") return openMail("messenger");
    // 사람(직원·AI 선배)은 지도 위 대화창부터 연다. 메신저는 대화 끝 선택지로만
    if (place === "ai" || data.contacts.some(p => p.id === place)) return npcTalk(place);
    if (["toilet", "pantry"].includes(place)) {
      if (!movement.isNear(place)) { toast("해당 장소까지 걸어가 주세요."); return; }
      await action("visit", { place });
      const target = data.office_map.places[place];
      const prompt = place === "toilet" ? "잠깐 화장실에서 쉬어가시겠어요?" : "따뜻한 차 한 잔 마시며 잠깐 쉬어갈까요?";
      const available = data.state.rest_available[place];
      const relief = data.state.rest_relief[place];
      openModal(`${target.icon} ${target.name}`, `<div class="office-rest-scene"><span class="office-rest-icon">${target.icon}</span><p>${prompt}</p></div>
        <p class="office-rest-note">${available ? `이번 미션에서 스트레스 -${relief} · 최저 0` : "이번 미션의 휴식 효과는 이미 사용했어요. 방문은 언제든 가능해요."}</p>
        <div class="office-action-row"><button type="button" class="office-btn" data-rest="${place}" ${available ? "" : "disabled"}>잠깐 쉬기</button><button type="button" class="office-btn muted" data-task="close">사무실로 돌아가기</button></div>`);
      return;
    }
    if (place === "desk") return openMail();
    if (place === "meeting") return openModal("🪑 회의실", '<p>회의 자료와 자리가 준비되어 있어요. 회의 요청을 받으면 일정·참석 대상·준비할 자료를 확인해 보세요.</p><div class="office-action-row"><button type="button" class="office-btn" data-task="meeting-look">회의 자료 훑어보기</button><button type="button" class="office-btn muted" data-task="close">사무실로 돌아가기</button></div>');
    if (place === "shop") return showShop();
    if (place === "report") return showReport();
    if (place === "guide") return showGuide();
    if (place === "nextday") return nextDay();
    if (place === "reset") {
      // 가장 파괴적인 동작이라 메뉴 맨 아래에 두고, 게임 안 확인창을 반드시 거칩니다.
      confirmInFrame("처음부터 다시 하기",
        "캐릭터, DAY 진행, 메일, AI 선배 상담, 골드와 구매 기록이 모두 지워집니다. 초기화하면 시작 화면으로 돌아가며 진행을 되돌릴 수 없어요.",
        async () => {
          await action("reset");
          movement.reset(data.state.position);
          clearGameDrafts();
          closeModal(true);
          closeMail();
          // 초기화 후에는 시작 화면으로 돌아갑니다. 다시 '게임 시작'을 누르면 캐릭터 선택부터 시작합니다.
          if (root.dataset.homeUrl) { window.location.href = root.dataset.homeUrl; return; }
          chooseCharacter();
        }, { destructive: true });
      return;
    }
  }

  async function handleMail(name) {
    if (["exit", "office"].includes(name)) return closeMail();
    if (["messenger", "inbox", "sent", "compose", "ai", "contacts", "logs"].includes(name)) return openMail(name);
    if (name === "end-day") {
      if (data.state.day_finished) return showDayEnd();
      return confirmInFrame("18:00에 퇴근할까요?", "남은 시간을 보내고 미완료 업무를 정산합니다. 업무별 스트레스가 증가할 수 있으며 다음 날로 자동 이월되지 않아요.", async () => {
        await action("end_day"); showDayEnd();
      });
    }
    if (name === "report-sent") {
      await action("report_sent", { work_version: data.workflow.current.version });
      return openMail("messenger");
    }
    if (name === "retry") {
      await action("undo");
      return openMail("compose");
    }
    if (name === "next") {
      await action("next");
      if (data.state.day_finished) return showDayEnd();
      return openMail("messenger");
    }
    if (name === "day-end") return data.state.day_finished || data.state.complete ? showDayEnd() : openMail();
    if (name === "report") return showReport();
  }

  async function handleTask(name) {
    if (name === "close") return closeModal();
    if (name === "meeting-look") {
      closeModal();
      return feedback("🪑 회의실 자료를 훑어봤어요 · 회의 요청이 오면 일정·참석자·자료부터 확인해요");
    }
    if (name === "confirm-frame") return confirmation?.work();
    if (name === "continue-game") {
      clearStartEntry();
      closeModal(true);
      return enterGame();
    }
    if (name === "next-scene") {
      // 대사가 아직 나오는 중이면 첫 클릭은 대사를 끝까지 보여주기만 합니다.
      if (typing) return typing.finish();
      if (sceneIndex + 1 < data.scenes.length) { sceneIndex++; showScene(); }
      else { await action("finish_intro"); closeModal(true); showTalk(); }
    } else if (name === "close-talk") {
      talkNext();
    } else if (name === "next-day") await nextDay();
    else if (name === "shop") showShop();
    else if (name === "report") showReport();
    else if (name === "download") downloadRecord();
    else if (name === "compose") await openMail("compose");
    else if (name === "ai") await openMail("ai");
  }

  async function run(work, button = null) {
    if (busy || !data) return;
    busy = true;
    movement.pause();
    clearTimeout(saveTimer);
    root.setAttribute("aria-busy", "true");
    $("mail-status").textContent = "처리 중입니다. 잠시 기다려 주세요.";
    if (button) button.disabled = true;
    try { await saveMovement(); await work(); }
    catch (error) { toast(error.message); }
    finally {
      busy = false;
      root.setAttribute("aria-busy", "false");
      if (button?.isConnected) button.disabled = false;
      movement.sync(data.office_map, data.state.position);
      if (!workspace.classList.contains("is-hidden")) $("mail-status").textContent = workStatus(data.workflow.phase);
      if (data.state.day_finished && !data.state.complete && checkoutShownDay !== data.state.day) showDayEnd();
    }
  }

  // ── 상단 메뉴(☰): 조작·게임 안내, 사무실 사람들, 처음부터 ──
  const menu = $("office-menu");
  const menuButton = $("office-menu-btn");
  function toggleMenu(open = menu.classList.contains("is-hidden")) {
    menu.classList.toggle("is-hidden", !open);
    menuButton.setAttribute("aria-expanded", String(open));
    if (open) { movement.pause(); menu.querySelector("button")?.focus(); }
  }
  document.addEventListener("click", (event) => {
    if (!menu.classList.contains("is-hidden") && !menu.contains(event.target) && !menuButton.contains(event.target)) toggleMenu(false);
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled || (button.type === "submit" && button.form)) return;
    if (button === menuButton) return toggleMenu();
    if (button.id === "office-drawer-btn") return toggleDrawer();
    if (menu.contains(button)) {
      toggleMenu(false);
      menuButton.focus();
    }
    if (button.id === "office-modal-close") return closeModal();
    // 지도 위 장소는 상호작용 범위 안에 있을 때만 클릭으로 연다. 멀면 걸어가서 Enter를 누르라고 알려 준다
    // (주인공 자신을 누르면 바로 성장 기록).
    const place = button.dataset.place;
    if (place && place !== "report" && button.closest(".office-world") && data?.state.character && !data.state.intro_pending) {
      if (movement.isNear(place)) { run(() => openPlace(place), button); return; }
      const name = data.office_map.places[place]?.name || button.querySelector("b")?.textContent || button.getAttribute("aria-label");
      toast(`${name} 가까이 가서 Enter를 눌러 주세요.`);
      stage.focus({ preventScroll: true });
      return;
    }
    if (button.dataset.pick) {
      // 이미 고른 캐릭터를 한 번 더 누르면(또는 Enter) 바로 결정합니다.
      if (pickedCharacter === button.dataset.pick) return modalBody.querySelector(".select-confirm")?.click();
      return pickCharacter(button.dataset.pick);
    }
    run(async () => {
      if (button.dataset.talkChoice) {
        const choice = talkScript?.choices[Number(button.dataset.talkChoice)];
        closeTalk();
        return choice?.action();
      }
      if (button.dataset.selectTask) {
        if (draft.mission) taskDrafts.set(draft.mission, { ...draft });
        await action("select_task", { target_mission_id: button.dataset.selectTask });
        return openMail("messenger");
      }
      if (button.dataset.work) return workAction(button.dataset.work);
      if (button.dataset.thread) {
        await openMail("messenger", null, button.dataset.thread === "all" ? null : button.dataset.thread);
        reader.querySelector('[data-thread][aria-pressed="true"]')?.focus();
        return;
      }
      if (button.dataset.rest) {
        const place = button.dataset.rest, target = data.office_map.places[place], before = data.state.stress;
        const result = await action("rest", { place });
        const { delta, applied } = result.rest_result;
        // 결과는 지도 위에서 바로 보이게: 창을 닫고 토스트 + 머리 위 효과
        closeModal(true);
        feedback(delta < 0 ? `${target.icon} ${result.rest_result.message} · 스트레스 ${before} → ${data.state.stress}`
          : applied ? `${target.icon} ${target.name}에서 쉬었어요 · 이미 마음이 편안해요(스트레스 0)`
            : `${target.icon} 이번 업무에서는 ${target.name} 휴식을 이미 했어요 · 스트레스 변화 없음`,
          [stressEffect(delta)].filter(Boolean));
      } else if (button.dataset.choose) await startWithCharacter(button.dataset.choose);
      else if (button.dataset.place) await openPlace(button.dataset.place);
      else if (button.dataset.mailTo) await openMail("compose", null, button.dataset.mailTo);
      else if (button.dataset.mailItem) await openMail(section, button.dataset.mailItem);
      else if (button.dataset.mail) await handleMail(button.dataset.mail);
      else if (button.dataset.task) await handleTask(button.dataset.task);
      else if (button.dataset.buy) {
        const item = data.shop.find((entry) => entry.id === button.dataset.buy);
        await action("buy", { item_id: item.id });
        showShop();
        feedback(`🛍️ ${item.name} 설치 완료 · -${item.price}G (남은 일급 ${data.state.coins}G)`, [{ text: `-${item.price}G`, tone: "cost" }]);
      }
      else if (button.dataset.preview) {
        const day = Number(button.dataset.preview);
        confirmInFrame("DAY 이동 확인", "선택한 DAY로 이동합니다. 현재 날짜와 미션이 바뀌고 이전 기록은 남아 있어요. 이동할까요?", async () => {
          await action("preview_day", { day });
          closeMail();
          sceneIndex = 0;
          showScene();
        });
      }
    }, button);
  });

  root.addEventListener("input", (event) => {
    const fields = { "mail-recipient": "recipient", "mail-subject": "subject", "mail-body": "body" };
    if (fields[event.target.id]) {
      draft[fields[event.target.id]] = event.target.value;
      deliveryRequestId = null;
      if ($("work-draft-note") && event.target.id !== "mail-recipient")
        $("work-draft-note").textContent = "편집 중 · 변경한 내용을 저장한 뒤 검토·전달해 주세요.";
    }
    if (event.target.id === "mail-question") questionDraft = event.target.value;
  });
  root.addEventListener("change", (event) => {
    if (event.target.id === "mail-recipient") draft.recipient = event.target.value;
  });
  root.addEventListener("submit", (event) => {
    if (!["mail-compose-form", "mail-question-form", "manager-chat-form"].includes(event.target.id)) return;
    event.preventDefault();
    run(async () => {
      if (event.target.id === "manager-chat-form") {
        await action("chat", { text: $("manager-text").value });
        await openMail("messenger");
      } else if (event.target.id === "mail-compose-form") {
        draft.recipient = $("mail-recipient").value;
        draft.subject = $("mail-subject").value;
        draft.body = $("mail-body").value;
        await action("save_work", { mission_id: draft.mission, work_version: draft.workVersion || 0, subject: draft.subject, body: draft.body });
        draft.workVersion = data.workflow.current.version;
        deliveryRequestId = null;
        renderMail();
        toast("결과물을 저장했습니다. 현재 버전을 검토받아 주세요.");
      } else {
        questionDraft = $("mail-question").value;
        await action("ask", { question: questionDraft });
        questionDraft = "";
        renderMail();
        $("mail-question")?.focus();
      }
    }, event.submitter);
  });

  overlay.addEventListener("click", (event) => { if (event.target === overlay) closeModal(); });
  document.addEventListener("keydown", (event) => {
    // 캐릭터 선택 화면: ←/→ 로 다른 캐릭터 고르기
    const pickCards = [...modalBody.querySelectorAll(".select-card")];
    if (pickCards.length && !overlay.classList.contains("is-hidden") && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      const now = pickCards.findIndex((card) => card.dataset.pick === pickedCharacter);
      const next = now < 0 ? (event.key === "ArrowLeft" ? 0 : pickCards.length - 1)
        : (now + (event.key === "ArrowLeft" ? -1 : 1) + pickCards.length) % pickCards.length;
      pickCharacter(pickCards[next].dataset.pick);
      pickCards[next].focus();
      return;
    }
    if (event.key === "Escape") {
      if (!menu.classList.contains("is-hidden")) { toggleMenu(false); menuButton.focus(); }
      else if (!talk.classList.contains("is-hidden")) closeTalk();
      else if (!overlay.classList.contains("is-hidden")) closeModal();
      else if (!workspace.classList.contains("is-hidden")) closeMail();
      else if (drawerOpen()) { toggleDrawer(false); stage.focus({ preventScroll: true }); }
    }
    const dialog = !overlay.classList.contains("is-hidden") ? overlay : !workspace.classList.contains("is-hidden") ? workspace : null;
    // J: 초점 위치와 상관없이 진행 기록 드로어를 열고 닫는다(물리 키 기준이라 한글 입력 상태에서도 같은 키).
    // 글자를 입력하는 칸이나 대화창·메일·메뉴가 열려 있을 때만 제외한다.
    if (event.code === "KeyJ" && !event.ctrlKey && !event.altKey && !event.metaKey && !event.repeat && !dialog
      && menu.classList.contains("is-hidden") && talk.classList.contains("is-hidden")
      && !event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) {
      event.preventDefault();
      toggleDrawer();
      return;
    }
    // Tab: 대화창·메일·메뉴가 없고 지도(또는 페이지 바탕)에 초점이 있으면 진행 기록 드로어를 열고 닫는다.
    // 헤더 버튼·드로어 안 등 다른 곳에 초점이 있으면 원래대로 초점을 옮긴다.
    if (event.key === "Tab" && !dialog && !event.shiftKey && menu.classList.contains("is-hidden") && talk.classList.contains("is-hidden")
      && [stage, document.body, null].includes(document.activeElement)) {
      event.preventDefault();
      toggleDrawer();
      return;
    }
    if (event.key !== "Tab" || !dialog) return;
    const focusable = [...dialog.querySelectorAll('button:not([disabled]), input, textarea, select, summary, a[href]')].filter((el) => el.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  });

  window.drawOfficeSprites?.(root);
  refresh().then(() => {
    const startFromHome = new URLSearchParams(window.location.search).get("start") === "1";
    if (startFromHome || !data.state.character) chooseCharacter();
    else enterGame();
  }).catch((error) => {
    toast(`게임을 불러오지 못했습니다: ${error.message}`);
    $("office-mission-goal").textContent = "연결에 실패했습니다. 페이지를 새로고침해 다시 시도해 주세요.";
  });
})();
