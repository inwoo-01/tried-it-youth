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
  let sendRequestId = null;
  let busy = false;
  let placing = null; // 소품 자리 고르는 중: { item, slot(고른 자리 ID), fresh(방금 샀는지) }
  let sceneIndex = 0;
  let lockedModal = false;
  let confirmation = null;
  let previousFocus = null;
  let toastTimer;
  const chatDrafts = new Map();
  let draft = { mission: null, recipient: "", cc: [], attachmentId: null, subject: "", body: "" };
  let saveTimer;
  let checkoutShownDay = null;
  const taskDrafts = new Map();
  const stage = $("office-stage");
  const movement = createOfficeMovement({
    viewport: stage, world: $("office-world"), player: root.querySelector(".office-hotspot.player"),
    hint: $("office-movement-hint"),
    canMove: () => Boolean(data?.state.character && !data.state.intro_pending && !data.state.day_finished && !busy && !document.hidden
      && overlay.classList.contains("is-hidden") && workspace.classList.contains("is-hidden") && talk.classList.contains("is-hidden")
      && $("office-menu").classList.contains("is-hidden") && !placing),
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

  const aiPeer = { id: "ai", name: "AI 선배", emoji: "🤖", description: "회사어 상담" };
  const person = (id) => id === "me"
    ? (data.state.character || { name: "신입사원", address: "newbie@munhae.example", emoji: "🙋" })
    : id === "ai" ? aiPeer : data.contacts.find((item) => item.id === id) || { name: id, address: "", emoji: "👤" };
  const taskMessage = () => data.mail.find((item) => item.id === `task-${data.mission.id}` && item.folder === "messenger");
  const chatDraftKey = () => `${data.mission.id}:${messengerPeer}`;

  // 검토가 필요한 업무에만 팀장 검토 단계를 표시한다.
  const WORK_STEPS = ["결과물 작성", "팀장 검토", "부서 전달", "정상 수신 확인", "노티 완료 보고"];
  const workSteps = () => WORK_STEPS.filter((_, i) =>
    (i !== 1 || data.workflow.approval_required) && (i !== 4 || data.workflow.report_required));
  const PHASE_STEP = {
    not_started: [1, "결과물 작성"], revision_required: [1, "결과물 보완"], needs_information: [1, "결과물 보완"],
    draft: [2, "팀장 검토"], review_error: [2, "팀장 검토 재요청"], approval_required: [2, "팀장 재검토"],
    approved: [3, "부서 전달"], wrong_recipient: [3, "수신처 다시 선택"], missing_cc: [3, "참조 추가 후 재발송"],
    attachment_required: [1, "첨부파일 다시 확인"],
    error: [4, "부서 회신 재요청"], accepted: [5, "노티 완료 보고"],
  };
  function currentStep() {
    const s = data.state;
    if (!s.character) return { index: null, done: false, line: "출근 준비" };
    if (s.complete) return { index: null, done: true, line: "7일 과정 수료" };
    if (s.day_finished) return { index: null, done: true, line: s.day === 7 ? "7일 퇴근 정산 완료" : "오늘 퇴근 정산 완료" };
    const total = workSteps().length;
    const phase = data.workflow?.phase;
    if (phase === "completed") return { index: total, done: true, name: "완료", line: `${total}/${total} · 완료` };
    const [baseIndex, baseName] = PHASE_STEP[phase] || PHASE_STEP.not_started;
    const hasReview = data.workflow.approval_required;
    const index = !hasReview && baseIndex > 1 ? baseIndex - 1 : baseIndex;
    const name = !hasReview && baseIndex === 2 ? WORK_STEPS[0] : baseName;
    return { index, done: false, name, line: `${index}/${total} · ${name}` };
  }
  const sentMail = () => data.mail.filter((item) => item.folder === "sent");
  const deliveryMail = () => sentMail().filter((item) => (item.purpose || "delivery") === "delivery");
  const currentActive = () => !data.state.complete && !data.state.day_finished;

  function toast(message) {
    $("office-toast").textContent = say(message);
    $("office-toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("office-toast").classList.remove("visible"), 4000);
  }

  // 장소 상호작용 결과: 토스트 한 줄 + 주인공 머리 위로 떠오르는 효과 글자(-100G 등).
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
  }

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
    hidePlacement();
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
    // 퇴근 정산 중(하루를 마쳤고 아직 다음 날 전)에 사용자가 창을 닫으면 정산 창으로 돌아간다
    if (!force && data?.state.day_finished && !data.state.complete) return showDayEnd();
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
    $("daily-difficulty").textContent = `DAY ${s.day} · ${s.day_difficulty}`;
    $("daily-focus").textContent = s.day_description;
    $("daily-tasks").innerHTML = data.daily_tasks.map(t => `<button type="button" class="daily-task" data-select-task="${html(t.id)}" aria-pressed="${t.selected}">
      <b>${t.completed ? "✅ " : ""}${html(t.task)}</b>
      <span class="daily-task-conditions">
        <span class="daily-task-route">${t.approval_required ? "팀장 검토 후 발송" : "바로 발송"}</span>
        ${t.cc_count ? `<span>참조 ${t.cc_count}명</span>` : ""}
        ${t.attachment_required ? "<span>첨부 필요</span>" : ""}
      </span>
      <small>${html(t.deadline.time)}까지 ${t.deadline.milestone === "request_review" ? "검토 요청" : "발송"}${t.completed ? " · 완료" : t.timing.late ? " · 지연 제출" : ""}</small>
    </button>`).join("");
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
    const messengerUnread = $("office-messenger-unread");
    messengerUnread.textContent = s.messenger_unread_count;
    messengerUnread.hidden = !s.messenger_unread_count;
    $("office-messenger-btn").setAttribute("aria-label", `사내 메신저 열기 · 안 읽은 메시지 ${s.messenger_unread_count}개`);
    $("office-mission-name").textContent = s.complete ? "🎓 7일 회사어 적응 수료" : `DAY ${s.day} · ${s.day_difficulty}`;
    // 업무 단계는 드로어에만 보여 준다. 맨 위 설명도 같은 단계 이름("1단계 결과물 작성 · 업무")으로 써서
    // 아래 단계 목록과 어긋나지 않게 한다.
    const step = currentStep();
    $("office-mission-goal").textContent = say(s.complete
      ? "AI 선배의 마지막 인사와 성장 기록을 확인해 보세요."
      : s.day_finished ? "오늘 퇴근 정산을 마쳤어요. 기록을 확인하고 다음 출근을 준비해요."
        : step.index === null ? `업무 지시 확인 · 메신저에서 "${data.mission.task}" 메시지를 읽어 보세요.`
          : `${step.index}단계 ${step.name} · ${data.mission.task}`);
    $("office-steps").innerHTML = workSteps().map((name, i) => {
      const state = step.index === null ? "" : i + 1 < step.index || step.done ? "done" : i + 1 === step.index ? "now" : "";
      return `<li class="${state}"${state === "now" ? ' aria-current="step"' : ""}><b>${i + 1}</b>${html(name)}</li>`;
    }).join("");
    // 아직 열리지 않은 날은 자물쇠 + "DAY N 완료 후 열림" 말풍선(마우스·키보드 초점 모두)
    $("office-week-progress").innerHTML = s.days.map((day, i) => {
      const n = i + 1, done = s.complete || s.rewarded_days.includes(n), now = s.day === n;
      const locked = !done && !now && n > s.day;
      const tip = `DAY ${n} · ${day.difficulty}${locked ? ` · DAY ${n - 1} 이후 열림` : ""}`;
      return `<span class="day-cell ${done ? "done" : now ? "now" : locked ? "locked" : ""}"${locked ? ' tabindex="0"' : ""} data-tip="${html(tip)}">`
        + `${locked ? '<canvas data-sprite="icon-lock" aria-hidden="true"></canvas>' : ""}${n}일<span class="visually-hidden"> · ${html(locked ? `잠김, ${tip}` : day.title)}</span></span>`;
    }).join("");
    window.drawOfficeSprites?.($("office-week-progress"));
    const passed = new Set(deliveryMail().filter((item) => item.success && item.reported).map((item) => item.mission_id));
    $("office-progress").innerHTML = Array.from({ length: s.missions_in_day }, (_, i) =>
      `<i class="${passed.has(`d${s.day}-m${i + 1}`) ? "done" : i === s.mission_index ? "now" : ""}" title="오늘의 미션 ${i + 1}"></i>`).join("");
    $("office-logs").innerHTML = s.log.slice(-7).reverse().map((line) => `<div>${html(line)}</div>`).join("");
    // 드로어가 닫혀 있는 동안 새 기록(메일 도착 포함)이 쌓이면 드로어 버튼에 개수 배지
    if (seenLog === null || drawerOpen()) seenLog = s.log.length;
    const fresh = Math.max(0, s.log.length - seenLog), badge = $("office-log-badge");
    badge.textContent = fresh; badge.hidden = !fresh;
    $("office-drawer-btn").setAttribute("aria-label", `진행·성장 기록 ${drawerOpen() ? "닫기" : "열기"} (Tab·J)${fresh ? ` · 새 기록 ${fresh}개` : ""}`);
    $("office-ai-spot").classList.toggle("senior-gone", s.complete);
    // 처음 배치는 fitMap이 그리고, 이후에는 상태(구매 소품·DAY 등)가 바뀔 때 지도만 다시 그린다
    if (mapFit === null) { renderPlates(); fitMap(); }
    else drawOfficeScene($("office-canvas"), s, data.office_map);
    if (placing) previewPlacement(); // 자리 고르는 중에 상태가 바뀌어 다시 그려도 미리보기를 유지한다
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
  // 걷기: 서기 → 왼발 → 서기 → 오른발, 왼발·오른발 장면에서 몸 전체 1칸 위로.
  // 보폭은 200px/s에서 초당 9장이던 것과 같게 두고 이동 속도에 비례해 장수를 늘린다(빨라져도 발이 미끄러져 보이지 않게).
  // 멈추면 서기 프레임으로 돌아온다. 좌/우는 같은 옆모습을 좌우 반전해 쓴다(office_sprites.js).
  const WALK_FPS = 9 * movement.speed / 200;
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
      <p>메신저에서 업무를 받고, 메일로 결과물을 보내세요. 수신 확인과 완료 보고는 메신저에서 진행해요.</p>
      <div class="office-note">모르는 회사어는 AI 선배에게 물어보세요. 뜻과 업무 문맥을 알려 줘요.</div>
      <h3>게임 시간과 퇴근 정산</h3>
      <p>${html(data.clock.start)}부터 ${html(data.clock.end)}까지 업무 행동에 따라 시간이 흐릅니다. 새 업무 지시 확인은 ${data.clock.action_minutes.read}분, 결과물 저장은 ${data.clock.action_minutes.save_work}분이에요. 상단에서 세 업무의 마감을 확인하고 순서를 고를 수 있어요.</p>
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
    // 화면 비율에 따라 업무 안내를 지도 오른쪽 또는 아래쪽 여백에 둔다.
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
    if (placing) previewPlacement();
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
          <span class="select-hint">카드를 눌러 함께할 신입사원을 고르세요<span class="keys"> · ← → 로 고르고 Space로 결정</span></span>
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
    if (slide.art === "mail") {
      let text = html(slide.text);
      (slide.highlight || []).forEach((word) => { text = text.split(html(word)).join(`<mark>${html(word)}</mark>`); });
      return `<canvas class="story-art" data-art="office"></canvas>
        <div class="story-messenger">
          <div class="story-messenger-bar"><b>사내 메신저</b><span>업무 지시</span></div>
          <div class="story-messenger-row">
            ${slide.portrait ? `<canvas class="story-avatar" data-portrait="${html(slide.portrait)}"></canvas>` : ""}
            <div><b>${html(slide.speaker)}</b><p>${text}</p><small>오전 9:00 · 업무 지시</small></div>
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
    const intro = talkScript?.intro;
    closeTalk();
    if (intro) return openDailyTasks();
  }

  // 첫날은 속마음 대화 뒤 메신저를 연다. 다음 날부터는 출근 스토리 직후 메신저를 연다.
  function afterStory() {
    if (data.state.day === 1) return showTalk();
    enterOffice();
    return openDailyTasks();
  }

  function showTalk() {
    const s = data.state;
    openTalk({ name: `${s.character?.name || "신입사원"} (속마음)`, portrait: s.character?.gender === "male" ? "player-male" : "player-female",
      lines: ["업무가 도착했네. 지시와 마감을 읽고 어떤 일부터 할지 골라 보자."],
      last: "업무 시작", intro: true });
  }

  // 스토리(와 1일차 대화창)가 끝나 지도에 들어온 순간: 지도에 키보드 초점, 조작법 잠깐 보여 주기.
  // 스토리 동안 쌓인 기록(입사·출근 이야기)은 본 것으로 치고 배지를 띄우지 않는다.
  function enterOffice() {
    stage.focus({ preventScroll: true });
    showKeyGuide();
    if (data) { seenLog = data.state.log.length; renderOffice(); }
  }

  function closeTalk() {
    stopTyping();
    talk.classList.add("is-hidden");
    $("office-talk-choices").innerHTML = "";
    stage.focus({ preventScroll: true });
    const intro = talkScript?.intro;
    talkScript = null;
    if (intro) enterOffice();
  }

  // NPC 대화: 지금 업무 단계에 맞는 대사를 고르고, 업무 확인이 필요할 때만 마지막에 선택지를 붙인다.
  // 정답(누구에게 보낼지)을 대사로 알려 주지 않는다. 승인 뒤에는 어느 직원에게 가도 "이 사람에게 전달하기"를 고를 수 있다.
  const NPC_CHAT = {
    director: [["보고는 결론부터, 짧게.", "그게 회사 말의 기본이에요."], ["결재 올릴 때는 무엇을, 언제까지 해 달라는 건지 먼저 써 주세요."]],
    assistant: [["저도 처음엔 회사어가 외계어 같았어요.", "모르는 건 AI 선배한테 물어보면 금방 알려 줘요."], ["메일은 보내기 전에 받는 사람을 한 번 더 확인해요."]],
    marketing: [["마케팅팀은 오늘도 캠페인 준비로 바빠요!", "협업할 일이 생기면 메신저로 말을 걸어 주세요."], ["유관부서라는 말, 우리처럼 같이 일하는 부서를 말하는 거예요."]],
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
    const messenger = { label: "메신저 열기", action: () => openMail("messenger", null, place) };
    let lines, choices = [];
    if (place === "ai") {
      if (s.complete) lines = ["7일 동안 정말 수고했어요.", "마지막 인사는 메신저에 남겨 뒀어요."];
      else lines = ["모르는 회사어가 있으면 메신저로 물어봐요.", "이번 업무에서 어떤 뜻으로 쓰였는지 같이 볼까요?"];
      choices = [messenger];
    } else if (s.complete) {
      lines = ["7일 동안 수고했어요!", "앞으로도 낯선 표현을 만나면 꼭 확인해 보세요."];
    } else if (s.day_finished) {
      lines = place === "manager" ? ["오늘 업무 다 끝났네요. 수고했어요!", "일급으로 사무실도 꾸며 보고, 내일 또 봐요."] : ["오늘도 고생 많았어요. 내일 봐요!"];
      if (place === "manager") choices = [{ label: "오늘 마무리 보기", action: () => showDayEnd() }];
    } else if (place === "manager") {
      const task = taskMessage();
      lines = task && !task.read ? [`${me} 씨, 출근했어요?`, "오늘 할 일은 메신저로 보냈어요. 먼저 확인해 줘요."]
        : MANAGER_LINES[data.workflow?.phase] || MANAGER_LINES.not_started;
      choices = [messenger];
    } else {
      const delivered = data.workflow?.delivery?.recipient === place;
      const canDeliver = ["approved", "wrong_recipient"].includes(data.workflow?.phase);
      const chat = NPC_CHAT[place] || [["안녕하세요!"]];
      lines = delivered ? ["보내 준 결과물 받았어요.", "회신은 메신저에 남겨 뒀어요."] : chat[(s.day - 1) % chat.length];
      choices = [messenger];
      if (canDeliver) choices.push({ label: `${name}에게 결과물 전달하기`, action: () => openMail("compose", null, place) });
    }
    openTalk({ name, portrait: place, lines, choices });
  }

  function clearGameDrafts() {
    taskDrafts.clear();
    draft = { mission: null, recipient: "", cc: [], attachmentId: null, subject: "", body: "" };
    chatDrafts.clear();
    sendRequestId = null;
    checkoutShownDay = null;
  }

  function ensureDraft(recipient) {
    if (draft.mission !== data.mission.id) {
      if (draft.mission) taskDrafts.set(draft.mission, { ...draft });
      const saved = data.workflow.current;
      const editing = !["accepted", "completed"].includes(data.workflow.phase);
      const sharing = data.workflow.approval_required && data.workflow.approved_version
        && saved?.attachment_id && data.workflow.phase !== "attachment_required";
      draft = taskDrafts.get(data.mission.id) || {
        mission: data.mission.id, workVersion: saved?.version || 0,
        recipient: sharing || !data.workflow.approval_required ? data.mission.to : data.workflow.reviewer.id,
        cc: data.workflow.delivery?.cc || [],
        attachmentId: saved?.attachment_id || null,
        subject: editing && !sharing ? saved?.subject || "" : "",
        body: editing && !sharing ? saved?.body || "" : "",
      };
      sendRequestId = null;
    }
    if (recipient && draft.recipient !== recipient) {
      draft.recipient = recipient;
      draft.cc = draft.cc.filter(id => id !== recipient);
      sendRequestId = null;
    }
  }

  async function openDailyTasks() {
    await openMail("messenger", null, null);
    $("daily-tasks").focus();
  }

  async function openMail(targetSection = "inbox", itemId = null, recipient) {
    movement.pause();
    closeDrawer();
    hidePlacement();
    talk.classList.add("is-hidden");
    closeModal(true);
    section = targetSection;
    if (section === "messenger") messengerPeer = recipient === undefined ? data.mission.from : recipient;
    ensureDraft(section === "compose" ? recipient : null);
    selection = itemId;
    root.classList.add("is-mail-open");
    document.body.classList.add("office-mail-open");
    workspace.classList.remove("is-hidden");
    if (section === "inbox" && selection) {
      const item = data.mail.find((mail) => mail.id === selection && mail.folder === "inbox");
      if (item && !item.read) await action("read", { mail_id: item.id });
    } else if (section === "messenger") {
      if (messengerPeer && data.messenger.some(m => m.read === false && m.sender?.id === messengerPeer)) {
        await action("read_receipts", { peer: messengerPeer });
      }
    } else if (section === "sent" && !selection) selection = sentMail().at(-1)?.id;
    renderMail();
    const focusTarget = section === "compose" ? $("mail-recipient")
      : section === "messenger" ? workspace.querySelector('[data-thread][aria-current="true"]') : null;
    (focusTarget || workspace.querySelector(`[data-mail="${section}"]`))?.focus();
  }

  function closeMail() {
    workspace.classList.add("is-hidden");
    root.classList.remove("is-mail-open");
    document.body.classList.remove("office-mail-open");
    stage.focus({ preventScroll: true });
  }

  function mailStatus() {
    const s = data.state;
    if (s.complete) return "🎓 7일 회사어 적응 수료";
    if (s.day_finished) return "🕕 오늘 퇴근 정산 완료";
    if (section === "messenger" && !messengerPeer) {
      const done = data.daily_tasks.filter(task => task.completed).length;
      return `오늘 업무 ${done} / ${s.missions_in_day} 완료`;
    }
    return `📨 오늘 업무 ${s.mission_index + 1} / ${s.missions_in_day} · ${workStatus(data.workflow.phase)}`;
  }

  function renderMessengerActions() {
    if (data.state.day_finished) return '<button type="button" class="office-btn" data-mail="day-end">퇴근 정산 보기</button>';
    if (data.workflow.allowed_actions.includes("next"))
      return '<button type="button" class="office-btn" data-mail="choose-task">다른 업무 고르기</button>';
    if (data.workflow.allowed_actions.includes("report_sent"))
      return '<button type="button" class="office-btn" data-mail="report-complete">팀장에게 완료 보고</button>';
    if (data.workflow.allowed_actions.includes("retry_delivery"))
      return '<button type="button" class="office-btn" data-mail="retry-feedback">회신 다시 요청</button>';
    if (data.workflow.phase === "attachment_required")
      return '<button type="button" class="office-btn" data-mail="files">자료함에서 파일 다시 고르기</button>';
    const canDeliver = !data.workflow.approval_required || data.workflow.approved_version;
    if (canDeliver && data.mission.to === "marketing") return "";
    const label = canDeliver ? `${html(person(data.mission.to).name)}에게 보내기` : "팀장에게 검토 요청";
    return `<button type="button" class="office-btn" data-mail="compose">${label}</button>`;
  }

  function inboxMail() {
    return data.mail.filter((mail) => mail.folder === "inbox").reverse();
  }

  function renderMail() {
    if (workspace.classList.contains("is-hidden")) return;
    const s = data.state;
    workspace.dataset.section = section;
    const choosing = section === "messenger" && !messengerPeer;
    $("daily-tasks").querySelectorAll("[data-select-task]").forEach(button => {
      button.setAttribute("aria-pressed", String(!choosing && button.dataset.selectTask === data.mission.id));
    });
    const isMessenger = section === "messenger";
    $("mail-heading").querySelector("strong").textContent = isMessenger ? "사내 메신저" : "문해메일";
    $("mail-heading").querySelector(".mail-title-icon").textContent = isMessenger ? "💬" : "✉️";
    $("mail-account").textContent = isMessenger ? `${s.character.name} · 문해전자` : `${s.character.name} · ${s.character.address}`;
    $("mail-day").textContent = `DAY ${s.day} / 7`;
    $("mail-status").textContent = mailStatus();
    $("mail-unread").textContent = s.unread_count;
    $("mail-unread").classList.toggle("is-hidden", !s.unread_count);
    $("messenger-unread").textContent = s.messenger_unread_count;
    $("messenger-unread").classList.toggle("is-hidden", !s.messenger_unread_count);
    workspace.querySelectorAll(".mail-nav [data-mail]").forEach((button) => {
      button.classList.toggle("active", button.dataset.mail === section);
      if (button.dataset.mail === section) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    const titles = { messenger: "사내 메신저", inbox: "받은편지함", sent: "보낸편지함", compose: "메일쓰기", files: "자료함", contacts: "사내 주소록", logs: "학습 기록" };
    $("mail-list-title").textContent = titles[section];
    // 가운데 칸: 탭마다 안내·목록·빈 목록 문구를 따로 둔다(결과물 작성·주소록·학습 기록 탭은 가운데 칸을 숨김)
    const LIST = {
      inbox: ["받은 메일을 확인하세요.", "받은 메일이 없어요."],
      sent: ["다시 작성해도 보낸 메일은 그대로 남아요.", "아직 보낸 메일이 없어요."],
      messenger: ["대화 상대를 선택하세요.", ""],
    }[section] || ["", ""];
    $("mail-list-help").textContent = LIST[0];
    const items = section === "sent" ? [...sentMail()].reverse() : section === "inbox" ? inboxMail() : [];
    $("mail-list-items").innerHTML = items.map((item) => `
      <button type="button" class="mail-item ${!item.read ? "unread" : ""} ${item.id === selection ? "selected" : ""}"
        ${item.id === selection ? 'aria-current="true"' : ""} data-mail-item="${html(item.id)}">
        <span class="mail-sender"><b>${html(person(item.from).name)}</b><span>DAY ${item.day}</span></span>
        <span class="mail-subject">${html(item.subject)}</span><span class="mail-snippet">${html(item.body.slice(0, 80))}</span>
      </button>`).join("") || `<p class="mail-empty">${html(LIST[1])}</p>`;
    if (section === "messenger") {
      const messages = [...data.messenger_history, ...data.messenger];
      const coaching = data.questions.map(q => ({ mission_id: q.mission_id, sender: aiPeer, text: q.question, reply: q.reply, at: q.at }));
      const threadOf = id => id === "ai" ? coaching : messages.filter(m => m.sender?.id === id);
      const todayInstructions = data.mail.filter(item => item.folder === "messenger" && item.kind === "task" && item.day === s.day);
      const instructionsFrom = id => todayInstructions.filter(item => item.from === id);
      $("mail-list-items").innerHTML = (choosing ? "" : `<div class="mail-list-task"><b>지금 업무</b>${html(data.mission.task)}</div>`)
        + [...data.contacts, aiPeer].map(p => {
          const last = threadOf(p.id).at(-1);
          const instructions = instructionsFrom(p.id);
          const unread = instructions.filter(item => !item.read).length
            + data.messenger.filter(m => m.sender?.id === p.id && m.read === false).length;
          const snippet = instructions.find(item => !item.read)?.body || last?.reply || instructions.at(-1)?.body || "대화 시작하기";
          return `<button type="button" class="mail-item mail-thread ${messengerPeer === p.id ? "selected" : ""} ${unread ? "unread" : ""}" data-thread="${html(p.id)}"${messengerPeer === p.id ? ' aria-current="true"' : ""}>
            <span class="mail-sender"><b>${html(npcName(p.id))}</b><span>${unread ? `${unread}개 안 읽음` : html(p.description)}</span></span>
            <span class="mail-snippet">${html(snippet.slice(0, 60))}</span>
          </button>`;
        }).join("");
      if (choosing) {
        reader.innerHTML = "<h2>오늘의 업무</h2><p>상단에서 진행할 업무를 고르거나, 대화 상대를 선택해 지시를 확인하세요.</p>";
        return;
      }
      const thread = threadOf(messengerPeer);
      const instructions = instructionsFrom(messengerPeer).map(item => {
        const confirmation = !item.read
          ? `<button type="button" class="office-btn" data-read-instruction="${html(item.id)}">업무 지시 확인</button>` : "";
        const select = currentActive() && item.mission_id !== data.mission.id
          ? `<button type="button" class="office-btn muted" data-select-task="${html(item.mission_id)}">이 업무 선택</button>` : "";
        return `<div class="mail-bubble"><b>${html(person(item.from).name)}</b><div>${html(item.body)}</div>
          ${confirmation || select ? `<div class="mail-actions">${confirmation}${select}</div>` : ""}</div>`;
      }).join("");
      const bubble = m => {
        const receipt = m.kind === "review" || m.kind === "recipient_feedback";
        const received = receipt && m.status !== "error" ? "보내주신 메일을 확인했어요.\n" : "";
        const outgoing = receipt ? "" : `<div class="mail-bubble mine"><b>나</b>${html(m.text)}</div>`;
        const time = m.at ? `<time>${html(m.at)}</time>` : "";
        return `${outgoing}<div class="mail-bubble"><b>${html(m.sender.name)}${m.status ? " · " + html(workStatus(m.status)) : ""}</b>${html(received + m.reply)}${time}</div>`;
      };
      const older = thread.filter(m => m.mission_id !== data.mission.id).map(bubble).join("");
      const recent = thread.filter(m => m.mission_id === data.mission.id).map(bubble).join("");
      const farewell = messengerPeer === "ai" && s.complete ? '<div class="mail-bubble"><b>AI 선배</b>7일 동안 수고했어요! 앞으로도 궁금한 표현이 있으면 직접 질문해 보세요.</div>' : "";
      reader.innerHTML = `<div class="messenger-heading"><h2>${html(person(messengerPeer).emoji)} ${html(npcName(messengerPeer))}</h2>
        ${renderMessengerActions()}</div>
        <div class="mail-chat" id="messenger-chat" role="log" aria-label="대화 내역">${older}${instructions}${recent}${farewell}</div>
        ${currentActive() ? `<form id="messenger-form" class="messenger-form">
          <input id="messenger-text" aria-label="${html(person(messengerPeer).name)}에게 보낼 메시지" maxlength="220" required
            value="${html(chatDrafts.get(chatDraftKey()) || "")}" placeholder="${messengerPeer === "ai" ? "궁금한 회사어를 물어보세요" : "메시지 입력"}">
          <button type="submit" class="office-btn">보내기</button>
        </form>` : ""}`;
      const chat = $("messenger-chat");
      const firstUnread = chat.querySelector("[data-read-instruction]")?.closest(".mail-bubble");
      chat.scrollTop = firstUnread
        ? firstUnread.getBoundingClientRect().top - chat.getBoundingClientRect().top
        : chat.scrollHeight;
    } else if (section === "compose") reader.innerHTML = renderComposer();
    else if (section === "files") reader.innerHTML = renderFiles();
    else if (section === "contacts") reader.innerHTML = renderContacts();
    else if (section === "logs") reader.innerHTML = `<h2>나의 회사어 학습 기록</h2>${s.log.slice().reverse().map((line) => `<div class="mail-card">${html(line)}</div>`).join("")}<button type="button" class="office-btn" data-mail="report">성장 기록과 메일 비교</button>`;
    else {
      const item = data.mail.find((mail) => mail.id === selection && mail.folder === section);
      reader.innerHTML = item ? renderMessage(item)
        : items.length ? "<h2>읽을 메일을 선택하세요.</h2>" : "<h2>아직 메일이 없어요.</h2>";
    }
  }

  function renderMessage(item) {
    const from = person(item.from);
    const to = person(item.to);
    const initial = [...from.name][0] || "✉";
    const cc = (item.cc || []).map(id => {
      const contact = person(id);
      return `${html(contact.name)} &lt;${html(contact.address)}&gt;`;
    }).join(", ");
    let content = `<h2>${html(item.subject)}</h2>
      <div class="mail-meta">
        <span class="mail-avatar" aria-hidden="true">${html(initial)}</span>
        <div class="mail-people">
          <div class="mail-from"><span class="mail-meta-label">보낸 사람</span><strong>${html(from.name)}</strong><span>&lt;${html(from.address)}&gt;</span></div>
          <div><span class="mail-meta-label">받는 사람</span> ${html(to.name)} &lt;${html(to.address)}&gt;</div>
          ${cc ? `<div><span class="mail-meta-label">참조(CC)</span> ${cc}</div>` : ""}
        </div>
        <span class="mail-meta-date">DAY ${html(item.day)}${item.at ? ` · ${html(item.at)}` : ""}</span>
      </div>
      <div class="mail-body">${html(item.body)}</div>
      ${item.attachment ? `<h3>첨부파일</h3>${renderFile(item.attachment)}` : ""}`;
    const current = currentActive() && item.mission_id === data.mission.id;
    if (item.kind === "sent") {
      const status = item.status || item.delivery_status || (item.success ? "accepted" : "needs_information");
      const purpose = { review: "검토 요청", delivery: "업무 메일", report: "완료 보고" }[item.purpose] || "업무 메일";
      content += `<p class="mail-helper">${purpose} · ${html(workStatus(status))}</p>
        ${current ? `<button type="button" class="office-btn muted" data-thread="${html(item.to)}">메신저에서 회신 보기</button>` : ""}`;
      if (current && status === "error" && data.workflow.delivery?.id === item.id)
        content += '<button type="button" class="office-btn" data-mail="retry-feedback">회신 다시 요청</button>';
      return content;
    }
    return content;
  }

  function workStatus(status) {
    return ({not_started:"결과물 작성 전",draft:"검토 요청 전",approved:"현재 버전 승인",needs_revision:"보완 요청",
      uncertain:"추가 확인 필요",revision_required:"내용 보완 필요",needs_information:"추가 정보 필요",
      review_error:"팀장 답변 지연",error:"부서 회신 지연 · 다시 요청 가능",accepted:"부서 정상 수신",wrong_recipient:"수신처 오류",
      approval_required:"현재 버전 승인 필요",missing_cc:"필수 참조 누락",attachment_required:"첨부파일 확인 필요",completed:"노티 완료 보고 확인"})[status] || status;
  }

  function renderFile(file, allowAttach = false) {
    const url = `data:text/plain;charset=utf-8,${encodeURIComponent(file.body)}`;
    return `<details class="mail-file">
      <summary><b>${html(file.name)}</b><span>${html(file.updated)}</span></summary>
      <p>${html(file.note)}</p>
      <pre>${html(file.body)}</pre>
      <div class="mail-actions">
        <a class="office-btn muted" href="${html(url)}" download="${html(file.name)}">다운로드</a>
        ${allowAttach ? `<button type="button" class="office-btn" data-attach-file="${html(file.id)}">메일에 첨부</button>` : ""}
      </div>
    </details>`;
  }

  function renderFiles() {
    const canAttach = currentActive() && !["accepted", "completed"].includes(data.workflow.phase);
    return `<h2>📁 자료함</h2>${data.work_files.length
      ? data.work_files.map(file => renderFile(file, canAttach)).join("")
      : "<p>현재 업무에 받은 자료가 없어요.</p>"}`;
  }

  function renderComposer() {
    if (!currentActive()) return `<h2>오늘의 업무를 마쳤어요.</h2><button type="button" class="office-btn" data-mail="day-end">학습 마무리</button>`;
    const w = data.workflow;
    if (["accepted", "completed"].includes(w.phase)) return '<h2>메일쓰기</h2><p>현재 업무의 다음 단계는 메신저에서 진행해 주세요.</p><button type="button" class="office-btn" data-mail="messenger">메신저 열기</button>';
    const options = '<option value="">받는 사람을 선택하세요</option>' + data.contacts.map(item =>
      `<option value="${html(item.id)}" ${draft.recipient === item.id ? "selected" : ""}>${html(item.name)} · ${html(item.address)}</option>`).join("");
    const ccOptions = data.contacts.map(item => `<label>
      <input type="checkbox" name="cc" value="${html(item.id)}"
        ${draft.recipient === item.id ? "disabled" : draft.cc.includes(item.id) ? "checked" : ""}>
      ${html(item.name)}
    </label>`).join("");
    const reviewer = html(w.reviewer.name);
    const versionChanged = draft.workVersion !== (w.current?.version || 0);
    const attachment = data.work_files.find(file => file.id === draft.attachmentId);
    const attachmentChanged = w.approval_required && w.approved_version && (w.current?.attachment_id || null) !== draft.attachmentId;
    const direct = !w.approval_required;
    const sharing = direct || (w.approved_version && !attachmentChanged && w.phase !== "attachment_required");
    const guidance = direct ? "팀장 검토 없이 바로 보낼 수 있어요. 업무 지시에 나온 수신인과 필요한 조건을 확인하세요."
      : attachmentChanged ? `첨부파일이 바뀌었어요. ${reviewer}에게 다시 검토를 요청하세요.`
      : sharing ? "승인받은 파일은 그대로 두고, 받을 사람에게 맞게 제목과 본문을 작성하세요. 업무 지시에 나온 참조도 확인해 주세요."
        : `자료함에서 파일을 골라 ${reviewer}에게 검토를 요청하세요.`;
    const title = direct ? "업무 메일 보내기" : sharing ? "승인 자료 보내기" : "팀장 검토 요청";
    return `<h2>✏️ ${title}</h2><p class="mail-helper">${guidance}</p>
      <form id="mail-compose-form" class="mail-compose-form">
        <label for="mail-recipient">받는 사람</label><select id="mail-recipient" required>${options}</select>
        ${data.state.day > 1 || data.mission.needs_cc
          ? `<fieldset class="mail-cc"><legend>참조(CC)${data.mission.needs_cc ? "" : " · 선택"}</legend><div>${ccOptions}</div></fieldset>` : ""}
        <label for="mail-subject">제목</label><input id="mail-subject" maxlength="100" required value="${html(draft.subject)}" placeholder="${direct ? "업무 내용 공유드립니다" : sharing ? "승인받은 자료 공유드립니다" : "자료 검토 부탁드립니다"}">
        <label for="mail-body">본문</label><textarea id="mail-body" maxlength="4000" minlength="8" required placeholder="${direct ? "무엇을 공유하거나 확인할지 간단히 적어 주세요." : sharing ? "팀장님 검토를 받은 자료를 공유드립니다." : "자료를 첨부했습니다. 검토 부탁드립니다."}">${html(draft.body)}</textarea>
        ${data.work_files.length ? `<div class="mail-actions mail-attachment">
          ${attachment ? `<span>${html(attachment.name)}</span><button type="button" class="office-btn muted" data-mail="remove-attachment">첨부 제거</button>` : ""}
          <button type="button" class="office-btn muted" data-mail="files">자료함에서 첨부${data.mission.needs_attachment ? "" : " (선택)"}</button>
        </div>` : ""}
        ${versionChanged ? '<p class="mail-helper">다른 화면에서 같은 업무의 메일이 변경됐어요. 저장된 내용을 불러와 확인해 주세요.</p>' : ""}
        <div class="mail-actions">${versionChanged
          ? '<button type="button" class="office-btn" data-mail="reload-draft">저장된 내용 불러오기</button>'
          : '<button type="submit" class="office-btn">보내기</button>'}</div>
      </form>`;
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
        ${shopSpotLine(item)}
        <div class="office-shop-actions">
          <button type="button" class="office-btn" data-buy="${html(item.id)}" ${owned || need > 0 ? "disabled" : ""} aria-label="${html(`${item.name} · ${label}`)}">${label}</button>
          ${owned && item.slots?.length > 1 ? `<button type="button" class="office-btn muted" data-move="${html(item.id)}" aria-label="${html(`${item.name} 자리 옮기기`)}">자리 옮기기</button>` : ""}
        </div>
      </div>`;
    }).join("")}</div>`);
    window.drawOfficeSprites?.(modalBody);
  }

  // 상점 카드의 위치 줄: 산 소품은 지금 놓인 자리, 아직 안 산 소품은 놓을 수 있는 방들
  function shopSpotLine(item) {
    if (!item.slots?.length) return "";
    const placed = data.state.placements?.[item.id];
    if (placed) return `<p class="office-shop-spot">📍 지금 자리: <b>${html(placed.label)}</b>${placed.facing ? ` · ${FACING_LABEL[placed.facing]}을 봄` : ""}</p>`;
    const rooms = [...new Set(item.slots.map((slot) => slot.label.split(" · ")[0]))];
    return `<p class="office-shop-spot">📍 놓을 수 있는 곳 ${item.slots.length}군데 · ${rooms.map((room) => `<span class="nowrap">${html(room)}</span>`).join(", ")}</p>`;
  }

  // ── 꾸미기 소품 자리 고르기: 상점에서 산 직후나 '자리 옮기기'에서 연다 ──
  // 지도 위에 자리 번호를 띄우고, 고른 자리에 소품을 미리 그린다. '이 자리에 두기'를 눌러야 서버에 저장한다.
  const placer = $("office-placer");
  const placeSlots = $("office-placer-slots");
  const slotPos = (slot) => ({ left: `${slot.x / data.office_map.width * 100}%`, top: `${slot.y / data.office_map.height * 100}%` });

  function openPlacement(itemId, fresh = false) {
    const item = data.shop.find((entry) => entry.id === itemId);
    if (!item?.slots?.length) return;
    closeModal(true);
    if (!workspace.classList.contains("is-hidden")) closeMail();
    talk.classList.add("is-hidden");
    closeDrawer();
    movement.pause();
    const current = data.state.placements?.[itemId]?.slot || item.slots[0].id;
    placing = { item, slot: current, fresh, facing: data.state.placements?.[itemId]?.facing || "down" };
    $("office-placer-rotate").hidden = !item.rotatable;
    $("office-placer-facing").hidden = !item.rotatable;
    showFacing();
    $("office-placer-title").textContent = fresh ? `${item.name} 구매 완료 · 놓을 자리를 고르세요` : `${item.name} · 옮길 자리를 고르세요`;
    placeSlots.innerHTML = item.slots.map((slot, i) => `<button type="button" class="office-placer-slot" role="radio" aria-checked="false" data-slot="${html(slot.id)}">
        <b>${i + 1}</b><span>${html(slot.label)}</span>${slot.id === current ? "<small>지금 자리</small>" : ""}</button>`).join("");
    const world = $("office-world");
    world.querySelectorAll(".office-slot-marker").forEach((marker) => marker.remove());
    item.slots.forEach((slot, i) => {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "office-slot-marker";
      marker.dataset.slot = slot.id;
      marker.tabIndex = -1; // 키보드로는 아래 목록에서 고른다(같은 자리를 두 번 읽지 않게)
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = String(i + 1);
      Object.assign(marker.style, slotPos(slot));
      world.appendChild(marker);
    });
    liftMarkers();
    placer.classList.remove("is-hidden");
    root.classList.add("is-placing");
    selectSlot(current, true);
  }

  function selectSlot(slotId, focus = false) {
    if (!placing) return;
    const slot = placing.item.slots.find((entry) => entry.id === slotId);
    if (!slot) return;
    placing.slot = slot.id;
    // 패널은 지도 아래쪽에 둔다. 고른 자리가 패널에 가려질 때만 위로 올린다(탕비실 등 아래쪽 자리).
    placer.classList.remove("is-top");
    const mapRect = mapBox.getBoundingClientRect(), stageRect = stage.getBoundingClientRect();
    const slotY = mapRect.top + slot.y / data.office_map.height * mapRect.height;
    placer.classList.toggle("is-top", slotY > stageRect.bottom - placer.offsetHeight - 70);
    root.querySelectorAll(".office-placer-slot, .office-slot-marker").forEach((el) => {
      const on = el.dataset.slot === slot.id;
      el.classList.toggle("is-selected", on);
      if (el.classList.contains("office-placer-slot")) { el.setAttribute("aria-checked", String(on)); el.tabIndex = on ? 0 : -1; }
    });
    previewPlacement();
    if (focus) placeSlots.querySelector(`[data-slot="${CSS.escape(slot.id)}"]`)?.focus({ preventScroll: true });
  }

  // 아직 저장하지 않은 자리에 소품을 미리 그린다(산 직후라 목록에 없어도 그린다)
  function previewPlacement() {
    if (!placing) return;
    const s = data.state, { item } = placing;
    const slot = item.slots.find((entry) => entry.id === placing.slot);
    const purchased = s.purchased.includes(item.id) ? s.purchased : [...s.purchased, item.id];
    const placed = { ...slot, slot: slot.id, ...(item.rotatable ? { facing: placing.facing } : {}) };
    drawOfficeScene($("office-canvas"), { ...s, purchased, placements: { ...s.placements, [item.id]: placed } }, data.office_map);
  }

  // 돌릴 수 있는 소품(소파): 정면 → 오른쪽 → 뒤쪽 → 왼쪽 순서로 돌린다
  const FACINGS = ["down", "right", "up", "left"];
  const FACING_LABEL = { down: "정면", right: "오른쪽", up: "뒤쪽", left: "왼쪽" };
  function showFacing() {
    if (placing?.item.rotatable) $("office-placer-facing").textContent = `방향: ${FACING_LABEL[placing.facing]}을 봄`;
  }
  function rotatePlacement() {
    if (!placing?.item.rotatable) return;
    placing.facing = FACINGS[(FACINGS.indexOf(placing.facing) + 1) % FACINGS.length];
    showFacing();
    liftMarkers();
    previewPlacement();
  }
  // 자리 번호는 소품 그림 바로 위에 띄운다(소품 높이의 절반만큼 올림). 옆으로 돌린 소파처럼 키가 크면 더 올린다.
  const HALF_HEIGHT = { plant: 20, lamp: 30, "desk-clock": 10, rug: 48, art: 28 };
  function liftMarkers() {
    if (!placing) return;
    const id = placing.item.id;
    const half = id === "sofa" ? (["left", "right"].includes(placing.facing) ? 42 : 28) : HALF_HEIGHT[id] || 20;
    $("office-world").querySelectorAll(".office-slot-marker").forEach((marker) => { marker.style.marginTop = `${-half * (mapK || 1)}px`; });
  }

  // 자리 고르기 화면만 접는다(다른 창이 열릴 때). 지도는 저장된 상태로 다시 그린다.
  function hidePlacement() {
    if (!placing) return;
    placing = null;
    placer.classList.add("is-hidden");
    root.classList.remove("is-placing");
    $("office-world").querySelectorAll(".office-slot-marker").forEach((marker) => marker.remove());
    if (data) drawOfficeScene($("office-canvas"), data.state, data.office_map);
  }

  // 자리를 정했거나 미뤘을 때: 퇴근 정산 중이면 정산 창으로 돌아가고, 아니면 지도에서 바로 움직일 수 있게 한다
  function finishPlacement(slot, message) {
    hidePlacement();
    if (data.state.day_finished && !data.state.complete) showDayEnd();
    else stage.focus({ preventScroll: true });
    flashSlot(slot);
    toast(message);
  }

  async function confirmPlacement() {
    if (!placing) return;
    const { item, facing } = placing, slot = item.slots.find((entry) => entry.id === placing.slot);
    const saved = data.state.placements?.[item.id];
    if (saved?.slot !== slot.id || (item.rotatable && saved?.facing !== facing))
      await action("place", { item_id: item.id, slot_id: slot.id, ...(item.rotatable ? { facing } : {}) });
    const where = item.rotatable ? `${slot.label}에 ${FACING_LABEL[facing]}을 보게` : `${slot.label}에`;
    finishPlacement(slot, `${item.name}을(를) ${where} 두었어요. 상점에서 언제든 옮길 수 있어요.`);
  }

  function cancelPlacement() {
    if (!placing) return;
    const { item, fresh } = placing;
    const saved = data.state.placements?.[item.id]?.slot || item.slots[0].id;
    const slot = item.slots.find((entry) => entry.id === saved);
    finishPlacement(slot, fresh ? `${item.name}은(는) 기본 자리(${slot.label})에 두었어요. 상점에서 언제든 옮길 수 있어요.`
      : `${item.name}은(는) 원래 자리(${slot.label})에 그대로 있어요.`);
  }

  // 놓은 자리를 잠깐 깜빡여 어디에 생겼는지 보여 준다
  function flashSlot(slot) {
    if (!slot) return;
    const mark = document.createElement("span");
    mark.className = "office-slot-flash";
    mark.setAttribute("aria-hidden", "true");
    Object.assign(mark.style, slotPos(slot));
    $("office-world").appendChild(mark);
    mark.addEventListener("animationend", () => mark.remove());
    setTimeout(() => mark.remove(), 3500); // 움직임 줄이기(애니메이션 없음)일 때도 지운다
  }

  function showReport() {
    const sent = deliveryMail();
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
      if (w.report) lines.push(`노티 완료 보고 v${w.report.version}${w.report.at ? ` · ${w.report.at}` : ""}`);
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
      ${summary.tasks.map(t => `<p><b>${html(t.task)}</b><br>마감 ${html(t.deadline.time)} · ${t.completed ? "완료" : "미완료"} · ${t.deadline_status === "on_time" ? "정시 접수" : t.late ? "지연 제출" : "미제출"}${t.system_delayed ? " · AI 응답 오류" : ""}</p>`).join("")}</div>`;
  }

  // 퇴근 정산 창. 잠긴 창이라 '다음 날 출근하기'로만 넘어간다(닫고 지도에 남아 다음 날로 못 넘어가는 일이 없게).
  // 이 창에서 연 상점·성장 기록을 닫으면 다시 이 창으로 돌아온다(closeModal).
  function showDayEnd() {
    if (data.state.complete) return showGraduation();
    checkoutShownDay = data.state.day;
    closeMail();
    openModal(`🌇 DAY ${data.state.day} 퇴근!`, `<div class="office-day-result"><strong>오늘도 수고했어요!</strong><p>${html(data.state.day_description)}</p></div>${renderTimeSummary(data.clock.summary)}<div class="office-shop-balance">오늘의 가상 일급 <b>100G</b> · 현재 ${data.state.coins}G</div><div class="office-action-row"><button type="button" class="office-btn" data-task="next-day">${data.state.day === 7 ? "AI 선배와 졸업식" : "다음 날 출근하기"}</button><button type="button" class="office-btn muted" data-task="shop">꾸미기 상점</button><button type="button" class="office-btn muted" data-task="report">성장 기록</button></div>`, true);
  }

  function showGraduation() {
    openModal("🎓 AI 선배와의 졸업식", `<div class="office-certificate"><div class="office-scene-emoji">🤖 🎓 ${html(data.state.character.emoji)}</div><h3>7일간의 성장 수료장</h3><p><b>${html(data.state.character.name)}</b> 님은 문해전자에서 낯선 회사어를 이해하고 직원에게 전달하는 과정을 완주했습니다.</p><small>게임 내 기념 수료장 · 공인 자격이나 직무 능력 인증이 아닙니다.</small></div><div class="office-speech"><b>🤖 AI 선배</b><p>처음에는 많이 어려워했는데, 이제 모르는 표현도 스스로 확인할 수 있게 되었네요.</p><p>저는 여기서 떠날게요. 앞으로는 저 없이도 잘해낼 수 있을 거예요. 혼자서도 잘할 수 있죠? 응원할게요!</p></div><div class="office-paper">처음엔 한국어인데도 모르겠다고 했지. 이제는 모르겠으면 물어볼 수 있어. 내 진짜 회사 생활은 이제부터 시작이야!</div><div class="office-action-row"><button type="button" class="office-btn" data-task="report">7일 성장 기록 보기</button><button type="button" class="office-btn muted" data-task="close">사무실로 돌아가기</button></div>`);
  }

  // 퇴근 정산 창의 '다음 날 출근하기'(DAY 7은 '졸업식'). DAY 1~6은 다음 날로 넘기고 그날 스토리를 바로 연다.
  async function nextDay() {
    if (data.state.day === 7) {
      await action("graduate");
      closeMail();
      showGraduation();
    } else {
      await action("next_day");
      closeMail();
      chatDrafts.clear();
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
    if (place === "desk") return openMail();
    if (place === "meeting") return openModal("🪑 회의실", '<p>회의 자료와 자리가 준비되어 있어요. 회의 요청을 받으면 일정·참석 대상·준비할 자료를 확인해 보세요.</p><div class="office-action-row"><button type="button" class="office-btn" data-task="meeting-look">회의 자료 훑어보기</button><button type="button" class="office-btn muted" data-task="close">사무실로 돌아가기</button></div>');
    if (place === "shop") return showShop();
    if (place === "report") return showReport();
    if (place === "guide") return showGuide();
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
    if (name === "ai") return openMail("messenger", null, "ai");
    if (["messenger", "inbox", "sent", "compose", "files", "contacts", "logs"].includes(name)) return openMail(name);
    if (name === "remove-attachment") {
      draft.attachmentId = null;
      sendRequestId = null;
      return openMail("compose");
    }
    if (name === "report-complete") {
      await action("report_sent", { work_version: data.workflow.current.version });
      return openMail("messenger", null, data.workflow.reviewer.id);
    }
    if (name === "end-day") {
      if (data.state.day_finished) return showDayEnd();
      return confirmInFrame("18:00에 퇴근할까요?", "남은 시간을 보내고 미완료 업무를 정산합니다. 미완료 업무는 다음 날로 자동 이월되지 않아요.", async () => {
        await action("end_day");
        showDayEnd();
      });
    }
    if (name === "reload-draft") {
      taskDrafts.delete(data.mission.id);
      draft.mission = null;
      return openMail("compose");
    }
    if (name === "retry-feedback") {
      const result = await action("retry_delivery", {
        work_version: data.workflow.current.version, delivery_id: data.workflow.delivery.id,
      });
      if (result.operation_error) {
        renderMail();
        toast(result.operation_error);
        return;
      }
      await openMail("messenger", null, data.workflow.delivery.recipient);
      return;
    }
    if (name === "choose-task") return openDailyTasks();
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
      else { await action("finish_intro"); closeModal(true); await afterStory(); }
    } else if (name === "close-talk") {
      return talkNext();
    } else if (name === "place-confirm") await confirmPlacement();
    else if (name === "place-rotate") rotatePlacement();
    else if (name === "place-cancel") cancelPlacement();
    else if (name === "next-day") await nextDay();
    else if (name === "shop") showShop();
    else if (name === "report") showReport();
    else if (name === "download") downloadRecord();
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
      if (!workspace.classList.contains("is-hidden")) $("mail-status").textContent = mailStatus();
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
    // 지도 위 장소는 상호작용 범위 안에 있을 때만 클릭으로 연다. 멀면 걸어가서 Space를 누르라고 알려 준다
    // (주인공 자신을 누르면 바로 성장 기록).
    const place = button.dataset.place;
    if (place && place !== "report" && button.closest(".office-world") && data?.state.character && !data.state.intro_pending) {
      if (movement.isNear(place)) { run(() => openPlace(place), button); return; }
      const name = data.office_map.places[place]?.name || button.querySelector("b")?.textContent || button.getAttribute("aria-label");
      toast(`${name} 가까이 가서 스페이스 바를 눌러 주세요.`);
      stage.focus({ preventScroll: true });
      return;
    }
    if (button.dataset.slot && placing) {
      // 지도 번호나 아래 목록: 누르면 그 자리를 미리 보여 주고, 이미 고른 자리를 한 번 더 누르면(또는 Space) 둔다.
      if (placing.slot === button.dataset.slot) return run(() => confirmPlacement());
      return selectSlot(button.dataset.slot, true);
    }
    if (button.dataset.pick) {
      // 이미 고른 캐릭터를 한 번 더 누르면(또는 Space) 바로 결정합니다.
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
        await action("select_task", { target_mission_id: button.dataset.selectTask });
        return openMail("messenger");
      }
      if (button.dataset.readInstruction) {
        await action("read", { mail_id: button.dataset.readInstruction });
        return openMail("messenger", null, messengerPeer);
      }
      if (button.dataset.attachFile) {
        ensureDraft();
        draft.attachmentId = button.dataset.attachFile;
        if (data.workflow.approval_required && data.workflow.approved_version && data.workflow.current?.attachment_id !== draft.attachmentId) {
          draft.recipient = data.workflow.reviewer.id;
          draft.cc = draft.cc.filter(id => id !== draft.recipient);
        }
        sendRequestId = null;
        return openMail("compose");
      }
      if (button.dataset.thread) return openMail("messenger", null, button.dataset.thread);
      if (button.dataset.choose) await startWithCharacter(button.dataset.choose);
      else if (button.dataset.place) await openPlace(button.dataset.place);
      else if (button.dataset.mailTo) await openMail("compose", null, button.dataset.mailTo);
      else if (button.dataset.mailItem) await openMail(section, button.dataset.mailItem);
      else if (button.dataset.mail) await handleMail(button.dataset.mail);
      else if (button.dataset.task) await handleTask(button.dataset.task);
      else if (button.dataset.buy) {
        const item = data.shop.find((entry) => entry.id === button.dataset.buy);
        await action("buy", { item_id: item.id });
        // 산 직후 놓을 자리를 고른다. 자리가 정해져 있지 않은 소품이면 예전처럼 상점으로 돌아간다.
        if (item.slots?.length) openPlacement(item.id, true);
        else { showShop(); feedback(`🛍️ ${item.name} 설치 완료 · -${item.price}G (남은 일급 ${data.state.coins}G)`, [{ text: `-${item.price}G`, tone: "cost" }]); }
      }
      else if (button.dataset.move) {
        openPlacement(button.dataset.move);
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
      sendRequestId = null;
    }
    if (event.target.id === "mail-recipient" || event.target.name === "cc") {
      const choices = [...$("mail-compose-form").querySelectorAll('input[name="cc"]')];
      for (const choice of choices) {
        choice.disabled = choice.value === draft.recipient;
        if (choice.disabled) choice.checked = false;
      }
      draft.cc = choices.filter(choice => choice.checked).map(choice => choice.value);
      sendRequestId = null;
    }
    if (event.target.id === "messenger-text") chatDrafts.set(chatDraftKey(), event.target.value);
  });
  root.addEventListener("submit", (event) => {
    if (!["mail-compose-form", "messenger-form"].includes(event.target.id)) return;
    event.preventDefault();
    run(async () => {
      if (event.target.id === "mail-compose-form") {
        draft.recipient = $("mail-recipient").value;
        draft.subject = $("mail-subject").value;
        draft.body = $("mail-body").value;
        draft.cc = new FormData(event.target).getAll("cc");
        sendRequestId ||= crypto.randomUUID();
        let result;
        try {
          result = await action("send_mail", {
            mission_id: draft.mission, work_version: draft.workVersion,
            recipient: draft.recipient, cc: draft.cc, subject: draft.subject, body: draft.body, request_id: sendRequestId,
            attachment_id: draft.attachmentId,
          });
        } catch (error) {
          const sent = sentMail().find(item => item.request_id === sendRequestId);
          if (!sent) {
            if (draft.mission === data.mission.id && draft.workVersion !== (data.workflow.current?.version || 0)) renderMail();
            throw error;
          }
          result = { sent_id: sent.id };
        }
        if (result.action_incomplete) return toast(result.operation_error);
        taskDrafts.delete(draft.mission);
        draft.mission = null;
        const sent = sentMail().find(item => item.id === result.sent_id);
        if (result.operation_error) {
          await openMail("sent", result.sent_id);
          toast(result.operation_error);
        } else {
          await openMail("messenger", null, sent?.to);
        }
        return;
      }
      const input = $("messenger-text"), text = input.value.trim(), key = chatDraftKey();
      if (!text) { input.focus(); return; }
      const chat = $("messenger-chat");
      const pending = document.createElement("div");
      pending.className = "mail-bubble mine";
      pending.textContent = text;
      chat.append(pending);
      const waiting = document.createElement("p");
      waiting.className = "mail-helper";
      waiting.textContent = "답장을 기다리는 중…";
      chat.append(waiting);
      chat.scrollTop = chat.scrollHeight;
      input.disabled = true;
      try {
        if (messengerPeer === "ai") await action("ask", { question: text });
        else await action("chat", { peer: messengerPeer, text });
        chatDrafts.delete(key);
        renderMail();
      } finally {
        pending.remove();
        waiting.remove();
        input.disabled = false;
        $("messenger-text")?.focus();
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
    if (placing && menu.classList.contains("is-hidden") && overlay.classList.contains("is-hidden")) {
      const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
      if (arrows[event.key]) {
        event.preventDefault();
        const slots = placing.item.slots, now = slots.findIndex((slot) => slot.id === placing.slot);
        selectSlot(slots[(now + arrows[event.key] + slots.length) % slots.length].id, true);
        return;
      }
      if (event.key === "Escape") { event.preventDefault(); run(async () => cancelPlacement()); return; }
      if (event.code === "KeyR" && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); rotatePlacement(); return; }
      if (event.code === "KeyJ" || event.key === "Tab") return; // 자리 고르는 동안 드로어는 열지 않고 Tab은 원래대로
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
