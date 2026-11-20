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
  const reader = $("mail-reader");
  const frameNotes = root.querySelector(".office-frame-notes");
  const html = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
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
    canMove: () => Boolean(data?.state.character && !data.state.intro_pending && !data.state.day_finished && !busy && !document.hidden && !frameNotes?.open
      && overlay.classList.contains("is-hidden") && workspace.classList.contains("is-hidden")),
    onInteract: (place) => run(() => openPlace(place)),
    onIdle: () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { if (!busy && movement.trail.length) run(async () => {}); }, 200);
    },
  });

  async function saveMovement() {
    // 매 프레임 요청하지 않고 128점씩 보냅니다. 확인된 경로만 세션에 남습니다.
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
  }

  const person = (id) => id === "me"
    ? (data.state.character || { name: "신입사원", address: "newbie@munhae.example", emoji: "🙋" })
    : data.contacts.find((item) => item.id === id) || { name: id, address: "", emoji: "👤" };
  const taskMail = () => data.mail.find((item) => item.id === `task-${data.mission.id}`);
  const sentMail = () => data.mail.filter((item) => item.kind === "sent");
  const currentActive = () => !data.state.complete && !data.state.day_finished;

  function toast(message) {
    $("office-toast").textContent = message;
    $("office-toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("office-toast").classList.remove("visible"), 4000);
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
    confirmation = null;
    if (frameNotes) frameNotes.open = false;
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
    stopTyping();
    overlay.classList.add("is-hidden");
    lockedModal = false;
    confirmation = null;
    if (!workspace.classList.contains("is-hidden")) workspace.querySelector("button")?.focus();
    else if (previousFocus?.isConnected) previousFocus.focus();
    else stage.focus({ preventScroll: true });
  }

  function confirmInFrame(title, message, work) {
    openModal(title, `<p>${html(message)}</p><div class="office-action-row"><button type="button" class="office-btn" data-task="confirm-frame">진행하기</button><button type="button" class="office-btn muted" data-task="close">취소</button></div>`);
    confirmation = work;
  }

  function renderOffice() {
    const s = data.state;
    $("office-clock").textContent = data.clock.now + " / " + data.clock.end;
    $("mail-clock").textContent = data.clock.now + " / " + data.clock.end;
    $("daily-tasks").innerHTML = data.daily_tasks.map(t => `<button type="button" class="daily-task" data-select-task="${html(t.id)}" aria-pressed="${t.selected}">
      <b>${t.completed ? "✅ " : ""}${html(t.task)}</b><small>${html(t.deadline.time)}까지 ${t.deadline.milestone === "request_review" ? "팀장 검토 요청" : "부서 최종 전달"} · ${t.completed ? "완료" : t.timing.late ? "지연 제출" : "진행 가능"}</small></button>`).join("");
    const ordinal = ["첫", "두 번째", "세 번째", "네 번째", "다섯 번째", "여섯 번째", "일곱 번째"][s.day - 1];
    $("office-heading").textContent = `🏢 문해전자 · 신입사원 ${ordinal} 출근`;
    $("office-day").textContent = `DAY ${s.day} / 7 · ${s.complete ? "과정 완료" : s.day_title}`;
    $("office-player").textContent = s.character ? `${s.character.emoji} ${s.character.name} · 신입` : "👤 입사 전";
    $("office-player-emoji").textContent = !s.character ? "🙋" : s.character.gender === "male" ? "🚶🏻‍♂️" : "🚶🏻‍♀️";
    $("office-player-name").textContent = s.character?.name || "신입사원";
    $("office-wallet").textContent = `🪙 ${s.coins}G`;
    $("office-unread").textContent = s.unread_count;
    $("office-mission-name").textContent = s.complete ? "🎓 7일 회사어 적응 수료" : `DAY ${s.day} · ${s.day_title}`;
    $("office-mission-goal").textContent = s.complete
      ? "AI 선배의 마지막 인사와 성장 기록을 확인해 보세요."
      : s.day_finished ? "오늘의 퇴근 정산을 마쳤어요. 기록을 확인하고 다음 출근을 준비해요."
        : `김 팀장의 업무 메시지 · ${data.mission.task}`;
    $("office-next-action").textContent = !s.character ? "주인공을 선택하고 첫 출근을 시작하세요."
      : s.complete ? "회사어 도감과 이전 메일·상담 기록은 계속 볼 수 있어요."
        : s.day_finished ? (s.day === 7 ? "마지막 학습을 마쳤어요. AI 선배와 졸업식에 참여하세요." : "오늘 퇴근 정산 완료! 다음 날로 출근할 수 있어요.")
          : "결과물 작성 → 팀장 검토 → 부서 전달 → 정상 수신 확인 → 노티 완료 보고";
    $("office-week-progress").innerHTML = s.days.map((day, i) =>
      `<span class="day-cell ${s.complete || s.rewarded_days.includes(i + 1) ? "done" : s.day === i + 1 ? "now" : ""}" title="DAY ${i + 1}: ${html(day.title)}">${i + 1}일</span>`).join("");
    const passed = new Set(sentMail().filter((item) => item.success && item.reported).map((item) => item.mission_id));
    $("office-progress").innerHTML = Array.from({ length: s.missions_in_day }, (_, i) =>
      `<i class="${passed.has(`d${s.day}-m${i + 1}`) ? "done" : i === s.mission_index ? "now" : ""}" title="오늘의 미션 ${i + 1}"></i>`).join("");
    const next = $("office-next-day-btn");
    next.classList.toggle("is-hidden", !s.day_finished || s.complete);
    next.textContent = s.day === 7 ? "🎓 AI 선배와 졸업식" : "☀️ 다음 날 출근하기";
    $("office-logs").innerHTML = s.log.slice(-7).reverse().map((line) => `<div>${html(line)}</div>`).join("");
    $("office-ai-spot").classList.toggle("senior-gone", s.complete);
    $("office-ai-label").textContent = data.ai.label;
    const stressFace = s.stress >= 10 ? "😵" : s.stress >= 7 ? "😣" : s.stress >= 3 ? "😐" : "😌";
    const stressLabel = `${stressFace} 스트레스 ${s.stress} / 10`;
    $("office-stress").textContent = stressLabel;
    $("mail-stress").textContent = stressLabel;
    $("office-modal-stress").textContent = stressLabel;
    $("office-stress-gauge").value = s.stress;
    $("office-stress-help").textContent = s.stress === 0 ? "지금은 마음이 편안한 상태예요."
      : s.stress === 10 ? "많이 긴장했네요. 잠깐 휴식을 취해보세요." : "업무 사이 화장실·탕비실에서 잠깐 쉬어가도 좋아요.";
    drawOfficeScene($("office-canvas"), s, data.office_map);
    movement.sync(data.office_map, s.position);
  }

  // ── 캐릭터 선택: 사옥 앞 배경 + 전신 도트 캐릭터 카드. 고른 뒤 '첫 출근하기'로 확정합니다. ──
  const CHARACTER_PROFILES = {
    female: { name: "영자", line: "잘 부탁드립니다! 모르면 꼭 물어볼게요!", rows: [["성격", "긴장되지만 적극적"], ["각오", "낯선 말은 바로 확인하기"], ["준비물", "사원증 · 다이어리"]] },
    male: { name: "영철", line: "새로운 도전, 제대로 해보겠습니다!", rows: [["성격", "차분하고 꼼꼼함"], ["각오", "한 번 배운 말은 내 것으로"], ["준비물", "사원증 · 서류가방"]] },
  };
  let pickedCharacter = null;

  function chooseCharacter() {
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
        <div class="select-cards" role="radiogroup" aria-label="주인공 선택">${cards}</div>
        <div class="select-foot">
          <span class="select-hint">← → 로 고르고 Enter로 결정</span>
          <button type="button" class="select-confirm" disabled>캐릭터를 선택하세요</button>
        </div>
      </div>`, true);
    overlay.querySelector(".office-modal").classList.add("is-story");
    modalBody.querySelectorAll("canvas[data-character]").forEach((canvas) => {
      if (window.drawStoryCharacter) drawStoryCharacter(canvas, canvas.dataset.character);
    });
    const bg = modalBody.querySelector(".select-bg");
    if (window.drawStoryBuilding) drawStoryBuilding(bg);
    modalBody.querySelector(".select-card")?.focus();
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
    confirm.textContent = `${CHARACTER_PROFILES[gender].name}로 첫 출근하기 ▶`;
  }

  // ── 출근 스토리: 위쪽은 장면 그림/UI, 아래쪽은 대화창(초상화·이름표·대사) ──
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let typing = null; // { timer, finish }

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
    return `<canvas class="story-art" data-art="${slide.art === "building" ? "building" : "office"}"></canvas>
      ${bubbles ? `<div class="story-bubbles" aria-hidden="true">${bubbles}</div>` : ""}`;
  }

  function typeText(target, text) {
    stopTyping();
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
      if (canvas.dataset.art === "building" && window.drawStoryBuilding) drawStoryBuilding(canvas);
      else { canvas.width = 1000; canvas.height = 600; drawOfficeScene(canvas, data.state); }
    });
    typeText(modalBody.querySelector(".story-typed"), slide.text);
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
    if (frameNotes) frameNotes.open = false;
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
    $("mail-account").textContent = `${s.character.name} · ${s.character.address} · 가상 사내 메일`;
    $("mail-day").textContent = `DAY ${s.day} / 7 · 외부 전송 없는 사내 메일 시뮬레이션`;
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
    $("mail-list-help").textContent = section === "sent" ? "UNDO 이후에도 보낸 내용이 남습니다." : "업무 지시와 받은 답장을 확인하세요.";
    const items = section === "sent" ? [...sentMail()].reverse()
      : section === "ai" ? [...data.questions].reverse().map((q, i) => ({ id: `question-${i}`, from: "ai", day: q.day, subject: q.question, body: q.reply, read: true }))
        : section === "inbox" ? data.mail.filter((mail) => mail.folder === "inbox").reverse() : [];
    $("mail-list-items").innerHTML = items.map((item) => `
      <button type="button" class="mail-item ${!item.read ? "unread" : ""} ${item.id === selection ? "selected" : ""}"
        ${section === "ai" ? 'data-mail="ai"' : `data-mail-item="${html(item.id)}"`}>
        <span class="mail-sender"><b>${html(item.from === "ai" ? "AI 선배" : person(item.from).name)}</b><span>DAY ${item.day}</span></span>
        <span class="mail-subject">${html(item.subject)}</span><span class="mail-snippet">${html(item.body.slice(0, 80))}</span>
      </button>`).join("") || '<p class="mail-empty">해당 메일이 없습니다.</p>';
    if (section === "messenger") {
      $("mail-list-help").textContent = "현재 업무";
      $("mail-list-items").textContent = data.mission.task;
      const messages = data.messenger.filter(m => !messengerPeer || (m.sender?.id || "manager") === messengerPeer);
      const chat = messages.map(m => `<div class="mail-bubble mine"><b>나 · ${html(({review:"검토 요청",recipient_feedback:"부서 전달",report:"노티 완료 보고",chat:"질문",deadline:"마감 안내"})[m.kind] || "질문")}${m.version ? " · v" + html(m.version) : ""}</b>${html(m.text)}</div><div class="mail-bubble"><b>${html(m.sender?.name || person("manager").name)}${m.status ? " · " + html(workStatus(m.status)) : ""}</b>${html(m.reply)}</div>`).join("");
      const peers = [`<button class="office-btn muted small" data-thread="all">전체</button>`, ...data.contacts.map(p => `<button class="office-btn muted small" data-thread="${html(p.id)}">${html(p.name)}</button>`)].join("");
      reader.innerHTML = `<h2>💬 ${html(messengerPeer ? person(messengerPeer).name : "사내 메신저")}</h2><div class="mail-actions">${peers}</div>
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
    if (item.kind === "sent") return content + `<p class="mail-helper">결과물 v${html(item.work_version || "이전 기록")} · ${html(workStatus(item.delivery_status || (item.success ? "accepted" : "needs_information")))}</p>${item.feedback ? `<div class="mail-card"><b>${html(to.name)}의 회신</b><p>${html(item.feedback)}</p></div>` : ""}<p>UNDO를 사용해도 보낸 내용과 회신은 삭제되지 않습니다.</p>`;
    if (item.kind === "reply") {
      const latest = currentActive() && item.mission_id === data.mission.id && item.in_reply_to === data.last_attempt?.id;
      content += `<p class="mail-helper"><span class="mail-result ${item.success ? "" : "retry"}">${item.success ? "✅ 의사소통 성공" : "⚠️ 업무 표현 또는 수신인 재확인"}</span><br>${html(data.ai.label)}</p>`;
      content += '<div class="mail-actions">';
      if (latest) content += item.success ? '<button type="button" class="office-btn" data-mail="messenger">팀장 메신저 열기</button>' : '<button type="button" class="office-btn" data-mail="retry">↩ UNDO · 메일 다시 보내기</button>';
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
      review_error:"검토 응답 오류",error:"응답 오류 · 재시도 가능",accepted:"부서 정상 수신",wrong_recipient:"수신처 오류",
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
      <p id="work-draft-note" class="mail-helper">편집 기준: v${html(draft.workVersion || 0)} · 검토와 전달은 저장된 버전을 사용합니다.</p>
      <div class="mail-actions">${allowed.includes("save_work") ? '<button type="submit" class="office-btn">결과물 저장</button>' : ""}
      ${allowed.includes("request_review") ? '<button type="button" class="office-btn" data-work="request_review">팀장에게 현재 버전 검토 요청</button>' : ""}
      <button type="button" class="office-btn muted" data-work="restore">서버의 저장본 불러오기</button></div></form>
      <section class="mail-card"><h3>부서에 최종 전달</h3><p>업무 지시와 승인 버전을 확인하고 전달 대상을 직접 선택하세요.</p>
      <label for="mail-recipient">받는 사람</label><select id="mail-recipient">${options}</select>
      <div class="mail-actions">${allowed.includes("send") ? '<button type="button" class="office-btn" data-work="send">저장된 버전 전달하기</button>' : ""}
      ${allowed.includes("retry_delivery") ? '<button type="button" class="office-btn" data-work="retry_delivery">실패한 회신 다시 요청</button>' : ""}
      <button type="button" class="office-btn muted" data-mail="messenger">부서 회신·팀장 메신저</button>
      ${allowed.includes("report_sent") ? '<button type="button" class="office-btn" data-mail="report-sent">팀장에게 노티 완료 보고</button>' : ""}
      ${allowed.includes("next") ? '<button type="button" class="office-btn" data-mail="next">다음 업무</button>' : ""}</div></section>
      <details><summary>저장된 버전 기록 (${w.versions.length})</summary>${history || "<p>아직 저장된 결과물이 없어요.</p>"}</details>
      <p class="mail-helper">${html(data.workflow_ai.label)} · 외부 전송 없는 사내 학습입니다.</p>`;
  }

  async function workAction(name) {
    if (name === "restore") {
      taskDrafts.delete(data.mission.id); draft.mission = null; ensureDraft(); deliveryRequestId = null; renderMail(); return;
    }
    const saved = data.workflow.current;
    if (!saved || draft.subject !== saved.subject || draft.body !== saved.body || draft.workVersion !== saved.version)
      throw new Error("먼저 결과물을 저장해 주세요. 다른 화면에서 수정했다면 저장본을 불러와 비교해 주세요.");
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
    return `<h2>회사 직원 주소록</h2><p>수신인을 선택하면 새 메일을 작성할 수 있어요.</p>${data.contacts.map((item) => `<div class="mail-card"><b>${html(item.emoji)} ${html(item.name)}</b><p>${html(item.description)}<br>${html(item.address)}</p><button type="button" class="office-btn muted small" data-mail-to="${html(item.id)}">메일 쓰기</button></div>`).join("")}`;
  }

  function renderAI() {
    const history = data.questions.filter((q) => q.day === data.state.day);
    const messages = history.map((q) => `<div class="mail-bubble mine"><b>${html(data.state.character.name)}</b>${html(q.question)}</div><div class="mail-bubble"><b>🤖 AI 선배</b>${html(q.reply)}</div>`).join("");
    const farewell = data.state.complete ? '<div class="mail-body">7일 동안 수고했어요! 저는 여기서 떠나지만, 배운 표현과 이전 상담은 기록에 남아 있어요. 앞으로도 스스로 질문하고 소통할 수 있을 거예요. 응원할게요!</div>' : "";
    return `<h2>🤖 AI 선배${data.state.complete ? "의 마지막 편지" : "에게 물어보기"}</h2>${farewell}<p class="mail-helper">회사어 뜻과 현재 업무 문맥을 질문해 보세요. 완성된 답장 대신 이해를 도와드려요.</p>
      <div class="mail-chat" id="mail-chat">${messages || '<div class="mail-bubble"><b>🤖 AI 선배</b>오늘 받은 메일에서 헷갈리는 단어를 물어보세요. 예: 펜딩이 무슨 뜻이에요?</div>'}</div>
      ${data.state.complete ? "" : `<form id="mail-question-form"><label for="mail-question">AI 선배에게 보낼 질문</label><input type="text" id="mail-question" maxlength="220" required value="${html(questionDraft)}" placeholder="예: EOD는 몇 시까지인가요?">
      <div class="mail-actions"><button type="submit" class="office-btn">질문 보내기</button><button type="button" class="office-btn muted" data-mail="compose">직원에게 메일 쓰기</button></div></form>`}
      <p class="mail-helper">${html(data.ai.label)}</p>`;
  }

  function showGlossary() {
    openModal("📚 문해전자 회사어 도감", `<p>지금까지 만난 회사어를 복습하세요. AI 선배에게 질문한 표현은 ⭐로 표시돼요.</p><div class="office-glossary">${Object.entries(data.state.definitions).map(([term, definition]) => `<div><b>${html(term)} ${data.state.learned_terms.includes(term) ? "⭐" : ""}</b><p>${html(definition)}</p></div>`).join("")}</div>`);
  }

  function showShop() {
    openModal("🛍️ 문해전자 꾸미기 상점", `<div class="office-shop-balance">가상 포인트 <b>${data.state.coins}G</b> · 하루 학습을 마치면 100G</div><div class="office-shop-grid">${data.shop.map((item) => {
      const owned = data.state.purchased.includes(item.id);
      return `<div class="office-shop-item"><b>${html(item.name)}</b><p>${html(item.description)}</p><button type="button" class="office-btn" data-buy="${html(item.id)}" ${owned || data.state.coins < item.price ? "disabled" : ""}>${owned ? "구매 완료" : `${item.price}G 구매`}</button></div>`;
    }).join("")}</div>`);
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
    const lines = ["해봤음청년 · 문해전자 7일 회사어 학습 기록", data.state.character.name, data.ai.label, ""];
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

  function showHelp() {
    openModal("📖 문해메일 이용 방법", `<p>캐릭터 선택 → 출근 이야기 → 업무 확인·질문 → 결과물 저장 → 팀장 검토 → 현재 버전 승인 → 부서 전달 → 정상 수신 → 노티 완료 보고 → 다음 업무</p><p>09:00~18:00 행동 기반 시계: 새 메일 확인 ${data.clock.action_minutes.read}분, AI 선배 질문·직원 대화 ${data.clock.action_minutes.ask}분, 결과물 저장·검토 요청·발송 각각 ${data.clock.action_minutes.save_work}분, ${data.clock.walk_tiles}칸 이동 ${data.clock.walk_minutes}분, 휴식 ${data.clock.action_minutes.rest}분. AI 대기와 화면 열람에는 시간이 흐르지 않아요.</p><p>주소록에서 수신인을 고르고 제목과 내용을 직접 작성하세요. 받은 메일과 보낸 메일은 새로고침 후에도 현재 브라우저의 세션에서 복원됩니다.</p><div class="office-note">${html(data.ai.label)}. 현재 시연 판정은 키워드 검사이므로 실제 의미 이해도 평가와 차이가 있습니다.</div><p>팀원용 빠른 체험: 아래 DAY 이동은 학습을 건너뛰는 시연 기능입니다. 현재 날짜와 미션이 바뀌며 이전 기록·구매·지급한 일급은 보존됩니다.</p><div class="office-action-row">${data.state.days.map((_, i) => `<button type="button" class="office-btn muted small" data-preview="${i + 1}">DAY ${i + 1}</button>`).join("")}</div>`);
  }

  async function openPlace(place) {
    if (!data.state.character) return chooseCharacter();
    if (data.state.intro_pending) { sceneIndex = 0; showScene(); return; }
    if (place === "messenger") return openMail("messenger");
    if (data.contacts.some(p => p.id === place)) return openMail("messenger", null, place);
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
    if (place === "meeting") return openModal("회의실", '<p>회의 자료와 자리가 준비되어 있어요. 회의 요청을 받으면 일정·참석 대상·준비할 자료를 확인해 보세요.</p><div class="office-action-row"><button type="button" class="office-btn" data-task="close">사무실로 돌아가기</button></div>');
    if (place === "ai") return openMail("ai");
    if (place === "board") return showGlossary();
    if (place === "shop") return showShop();
    if (place === "report") return showReport();
    if (place === "help") return showHelp();
    if (place === "nextday") return nextDay();
    if (place === "reset") {
      if (!window.confirm("문해메일의 캐릭터·진행·메일·포인트를 모두 초기화할까요? 이전 버전 게임 기록은 유지됩니다.")) return;
      await action("reset");
      movement.reset(data.state.position);
      taskDrafts.clear();
      draft = { mission: null, recipient: "", subject: "", body: "" };
      questionDraft = "";
      closeMail();
      // 초기화 후에는 시작 화면으로 돌아갑니다. 다시 '게임 시작'을 누르면 캐릭터 선택부터 시작합니다.
      if (root.dataset.homeUrl) { window.location.href = root.dataset.homeUrl; return; }
      chooseCharacter();
      return;
    }
    if (data.state.complete) return openModal(`${person(place).emoji} ${person(place).name}`, '<p>7일 동안 수고했어요! 앞으로도 낯선 표현을 만나면 확인해 보세요.</p>');
    if (data.state.day_finished) return showDayEnd();
    if (place === data.mission.to) return openMail("compose", null, place);
    if (place === data.mission.from) return openMail();
    openModal(`${person(place).emoji} ${person(place).name}`, `<p>처음에는 낯설어도 한 표현씩 알아가면 됩니다. 현재 업무 메일을 확인해 보세요.</p><p>이번 업무에서 소통할 상대는 <b>${html(person(data.mission.to).name)}</b>입니다.</p><div class="office-action-row"><button type="button" class="office-btn" data-task="compose">현재 상대에게 메일 쓰기</button><button type="button" class="office-btn muted" data-task="ai">AI 선배에게 질문</button></div>`);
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
    if (name === "confirm-frame") { if (confirmation) await confirmation(); return; }
    if (name === "next-scene") {
      // 대사가 아직 나오는 중이면 첫 클릭은 대사를 끝까지 보여주기만 합니다.
      if (typing) return typing.finish();
      if (sceneIndex + 1 < data.scenes.length) { sceneIndex++; showScene(); }
      else { await action("finish_intro"); closeModal(true); await openMail("messenger"); }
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

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled || (button.type === "submit" && button.form)) return;
    if (button.id === "office-modal-close") return closeModal();
    if (button.dataset.pick) {
      // 이미 고른 캐릭터를 한 번 더 누르면(또는 Enter) 바로 결정합니다.
      if (pickedCharacter === button.dataset.pick) return modalBody.querySelector(".select-confirm")?.click();
      return pickCharacter(button.dataset.pick);
    }
    run(async () => {
      if (button.dataset.selectTask) {
        if (draft.mission) taskDrafts.set(draft.mission, { ...draft });
        await action("select_task", { target_mission_id: button.dataset.selectTask });
        return openMail("messenger");
      }
      if (button.dataset.work) return workAction(button.dataset.work);
      if (button.dataset.thread) return openMail("messenger", null, button.dataset.thread === "all" ? null : button.dataset.thread);
      if (button.dataset.rest) {
        const result = await action("rest", { place: button.dataset.rest });
        const delta = result.rest_result.delta;
        openModal("잠깐 쉬어가기", `<div class="office-rest-scene"><span class="office-rest-icon">${button.dataset.rest === "toilet" ? "🌿" : "☕"}</span><p>${html(result.rest_result.message)}</p><b>스트레스 ${data.state.stress} / 10</b></div><div class="office-action-row"><button type="button" class="office-btn" data-task="close">업무로 돌아가기</button></div>`);
        toast(delta < 0 ? `☕ 잠시 휴식했습니다. 스트레스 ${delta}` : result.rest_result.message);
      } else if (button.dataset.choose) {
        await action("choose_character", { gender: button.dataset.choose });
        sceneIndex = 0;
        showScene();
      } else if (button.dataset.place) await openPlace(button.dataset.place);
      else if (button.dataset.mailTo) await openMail("compose", null, button.dataset.mailTo);
      else if (button.dataset.mailItem) await openMail(section, button.dataset.mailItem);
      else if (button.dataset.mail) await handleMail(button.dataset.mail);
      else if (button.dataset.task) await handleTask(button.dataset.task);
      else if (button.dataset.buy) { await action("buy", { item_id: button.dataset.buy }); showShop(); toast("사무실에 소품을 설치했어요."); }
      else if (button.dataset.preview) {
        const day = Number(button.dataset.preview);
        confirmInFrame("DAY 이동 확인", "시연용 DAY 이동입니다. 현재 날짜와 미션이 바뀌고 이전 기록은 보존됩니다. 이동할까요?", async () => {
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
      if (!overlay.classList.contains("is-hidden")) closeModal();
      else if (!workspace.classList.contains("is-hidden")) closeMail();
      else if (frameNotes?.open) { frameNotes.open = false; frameNotes.querySelector("summary")?.focus(); }
    }
    const dialog = !overlay.classList.contains("is-hidden") ? overlay : !workspace.classList.contains("is-hidden") ? workspace : null;
    if (event.key !== "Tab" || !dialog) return;
    const focusable = [...dialog.querySelectorAll('button:not([disabled]), input, textarea, select, summary, a[href]')].filter((el) => el.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  });

  refresh().then(() => {
    if (!data.state.character) chooseCharacter();
    else if (data.state.intro_pending) showScene();
    else if (data.state.day_finished && !data.state.complete) showDayEnd();
  }).catch((error) => {
    toast(`게임을 불러오지 못했습니다: ${error.message}`);
    $("office-mission-goal").textContent = "연결에 실패했습니다. 페이지를 새로고침해 다시 시도해 주세요.";
  });
})();
