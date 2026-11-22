/**
 * 해봤음청년 - 문해전자 7일 회사어 학습 게임 (Django 프론트엔드)
 * ============================================================
 * [이 파일로 공부할 개념]
 *  1. DOM: HTML에 있는 버튼과 입력창을 JavaScript로 찾아 조작합니다.
 *  2. fetch/API: 서버(Django)에 '질문/제출/상점 구매/다음 날' 행동을 보냅니다.
 *  3. Canvas: 사무실 배경을 그림으로 그립니다. 실제 클릭은 HTML 버튼입니다.
 *  4. State: 브라우저 새로고침 후 기록은 Django 세션에서 다시 읽어옵니다.
 *  5. XSS: 사용자 입력을 화면에 표시할 때 HTML 특수문자를 변환합니다.
 *
 * JavaScript가 정답, 포인트, DAY 진도를 결정하지 않는 것이 중요합니다.
 * 이 세 가지는 반드시 서버의 experience/services/office_game.py가 판단합니다.
 * 실제 AI 팀장은 아직 없고, 서버에서 제공하는 규칙 기반 NPC 응답입니다.
 */
(() => {
  "use strict";

  // 즉시 실행 함수(IIFE)로 변수 이름이 다른 페이지 JS와 충돌하지 않게 합니다.
  const root = document.getElementById("office-rpg");
  if (!root) return;
  // 개발자 도구(F12)에서 버전 확인: 과거 화면이 보이면 브라우저 캐시를 점검하세요.
  console.info("[해봤음청년] 화면 스크립트 20261119-fix4 로드됨");
  const $ = (id) => document.getElementById(id);
  const overlay = $("office-overlay");
  const modalBody = $("office-modal-body");
  const modalTitle = $("office-modal-title");
  const toast = $("office-toast");

  // data는 서버가 내려준 '현재 사용자' 기록입니다. 실제 저장소는 Django Session입니다.
  let data = null;
  let toastTimeout = null;

  // 제출 전까지 작성 중인 내용을 임시 보관합니다.
  // 서버로 최종 제출한 답안은 뒤로 가기·UNDO 후에도 절대로 덮어쓰지 않습니다.
  const draft = { interpretation: "", reason: "", choice: null, unsure: new Set() };
  const ordinalDays = ["첫", "두 번째", "세 번째", "네 번째", "다섯 번째", "여섯 번째", "일곱 번째"];

  /** HTML에 사용자 입력이 들어갈 때 script 태그로 실행되지 않도록 변환합니다. */
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char]));
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  function openModal(title, safeHtml) {
    modalTitle.textContent = title;
    // 주의: 화면에서 만든 고정 마크업만 innerHTML로 사용합니다.
    // 사용자가 입력한 부분은 항상 escapeHtml()을 통해 삽입합니다.
    modalBody.innerHTML = safeHtml;
    overlay.classList.remove("is-hidden");
    modalBody.scrollTop = 0;
    modalBody.querySelector("#office-question")?.focus();
  }
  function closeModal() { overlay.classList.add("is-hidden"); }
  function clearDraft() {
    draft.interpretation = "";
    draft.reason = "";
    draft.choice = null;
    draft.unsure.clear();
  }

  /** GET 요청: 페이지를 새로고침해도 서버에서 현재 DAY와 답안을 복원합니다. */
  async function reloadState() {
    const response = await fetch(root.dataset.stateUrl, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`상태 조회에 실패했습니다 (${response.status}).`);
    data = await response.json();
    renderSidebar();
  }

  /** POST 요청: 팀의 공용 JS 함수 apiPost()를 그대로 재사용합니다. */
  async function sendAction(action, payload = {}) {
    if (typeof apiPost !== "function") throw new Error("팀 공용 apiPost() 함수를 찾지 못했습니다.");
    // 서버는 요청의 action을 기준으로 '허용된 행동'인지 판단합니다.
    // 쿠키의 Django 세션은 요청 시 same-origin 정책에 따라 함께 전송됩니다.
    data = await apiPost(root.dataset.actionUrl, { action, ...payload });
    renderSidebar();
    return data;
  }

  /** 오늘의 미션, 7일 진도, 현재 가상 포인트, 다음 날 버튼을 모두 갱신합니다. */
  function renderSidebar() {
    if (!data) return;
    const s = data.state;
    const day = s.day;
    const completedDay = s.awaiting_next_day || s.complete;
    const ordinal = ordinalDays[Math.min(day - 1, ordinalDays.length - 1)];

    // 요청 4번: '첫 출근' 문구를 DAY에 맞춰 바꿉니다.
    $("office-heading").textContent = `🏢 문해전자 · 신입사원 ${ordinal} 출근`;
    $("office-day").textContent = s.complete
      ? `DAY ${day} / 7 · 과정 완료`
      : `DAY ${day} / 7 · ${s.day_title}`;
    $("office-wallet").textContent = `🪙 ${s.coins}G`;
    $("office-mission-name").textContent = s.complete
      ? "7일 적응 과정 완료!"
      : completedDay ? `DAY ${day} 완료!` : `${s.day_title} · ${data.mission.title}`;
    $("office-mission-goal").textContent = s.complete
      ? "7일간 학습한 회사어와 자신의 해석 변화를 기록으로 확인해 보세요."
      : completedDay ? "오늘의 학습을 마쳤어요. 일급으로 회사도 꾸미고 다음 출근을 준비해요."
        : data.mission.goal;

    // 7칸은 날짜 선택 버튼이 아니라 현재 어느 학습 단계인지 보여주는 진행표입니다.
    // 아직 열리지 않은 DAY를 누른다고 서버 기록을 건너뛰지 않습니다.
    $("office-week-progress").innerHTML = s.days.map((d, i) => {
      const cls = (i + 1 < day || (s.complete && i + 1 === day)) ? "done" :
        (i + 1 === day ? "now" : "");
      return `<span class="day-cell ${cls}" title="DAY ${i + 1}: ${escapeHtml(d.title)}">${i + 1}일</span>`;
    }).join("");

    // 오늘의 미션 3개 상태 표시. 21개 전부 표시하지 않으므로 UI가 복잡해지지 않습니다.
    const offset = s.index - s.day_mission_index;
    $("office-progress").innerHTML = Array.from({ length: s.missions_in_day }, (_, i) => {
      const done = Boolean(s.attempt_counts[offset + i]);
      const cls = done ? "done" : (i === s.day_mission_index ? "now" : "");
      return `<i class="${cls}" title="오늘의 미션 ${i + 1} : ${done ? "제출 완료" : "진행 전"}"></i>`;
    }).join("");

    $("office-next-action").textContent = s.complete
      ? "🎉 모든 DAY를 완료했습니다. 성장 리포트를 확인해 보세요."
      : s.awaiting_next_day ? `🎁 DAY ${day}를 마쳤어요. 다음 출근날로 넘어갈 수 있습니다.`
        : !s.briefed ? "⭐ 김 팀장을 클릭해 오늘의 회사어 메시지를 받으세요."
          : s.redo_pending ? "🔁 기존 답안은 보존되어 있어요. 다시 해석해 보세요."
            : data.last_result ? "✅ 선택 이후 상황을 보거나 UNDO로 다시 도전하세요."
              : "💻 NPC에게 질문한 후 내 자리에서 메시지를 내 말로 풀어보세요.";

    $("office-next-day-btn").classList.toggle("is-hidden", !s.awaiting_next_day);
    $("office-logs").innerHTML = s.log.slice(-7).reverse()
      .map((line) => `<div>${escapeHtml(line)}</div>`).join("");

    // 요청 5번: 완료한 DAY에 따라 회사가 성장하고 구매한 소품이 바로 화면에 나타납니다.
    drawOffice();
  }

  /** 김 팀장: 시나리오의 업무 문장과 모호한 조건을 질문할 수 있습니다. */
  async function showManager() {
    if (data.state.complete) { showReport(); return; }
    if (data.state.awaiting_next_day) { showDayComplete(); return; }
    if (!data.state.briefed) await sendAction("brief");
    const m = data.mission;
    openModal("🧑‍💼 김 팀장 · 회사어 메시지", `
      <div class="office-step-banner"><b>DAY ${data.state.day} / 7</b>
        <span>미션 ${data.state.day_mission_index + 1} / ${data.state.missions_in_day}</span></div>
      <div class="office-paper"><small>${escapeHtml(m.speaker)}님의 메시지</small>
        <p style="font-weight:800;font-size:17px;margin:9px 0 0">“${escapeHtml(m.message)}”</p></div>
      <div class="office-speech">낯선 표현이나 정확한 마감·대상을 물어봐도 좋아요.
        대신 제가 답안 전체를 대신 쓰지는 않을 거예요.</div>
      <label for="office-question">팀장에게 질문하기</label>
      <input type="text" maxlength="180" id="office-question" placeholder="예: 정확한 마감은 언제인가요?">
      <div class="office-action-row">
        <button class="office-btn" data-task="ask-manager">질문하기</button>
        <button class="office-btn muted" data-task="desk">💻 내 자리에서 해석</button>
      </div><div id="office-npc-answer" aria-live="polite"></div>
      <small>※ AI API가 아닌 사전에 검수한 규칙 기반 NPC입니다.</small>`);
  }

  /** 동료 NPC는 업무 정답 대신 현재 미션의 회사어 뜻을 설명합니다. */
  function showCoworker() {
    if (data.state.awaiting_next_day) { showDayComplete(); return; }
    if (data.state.complete) { showReport(); return; }
    if (!data.state.briefed) { showToast("먼저 김 팀장에게 업무 메시지를 받아주세요."); return; }
    openModal("👩‍💻 정 사원 · 회사어 도움", `
      <div class="office-speech">모르는 표현을 물어보세요. 함께 문장 속 의미를 찾아봐요.</div>
      <label for="office-question">궁금한 회사어 입력</label>
      <input type="text" maxlength="180" id="office-question" placeholder="예: 펜딩이 무슨 뜻이에요?">
      <div class="office-action-row"><button class="office-btn" data-task="ask-coworker">질문하기</button>
      <button class="office-btn muted" data-task="glossary">📚 회사어 도감</button></div>
      <div id="office-npc-answer" aria-live="polite"></div>
      <small>모르는 자료가 있으면 지어내지 않고 제공되지 않았다고 안내합니다.</small>`);
  }

  async function askNpc(role) {
    const question = $("office-question")?.value.trim() ?? "";
    if (!question) { showToast("질문을 입력해 주세요."); return; }
    const reply = await sendAction("ask", { role, question });
    const answerBox = $("office-npc-answer");
    // NPC가 제공한 문구도 textContent로 넣어 HTML 실행을 방지합니다.
    answerBox.innerHTML = '<div class="office-speech"><b>💬 NPC 응답</b><p id="office-npc-text"></p></div>';
    $("office-npc-text").textContent = reply.reply;
    $("office-question").value = "";
    $("office-question").focus();
  }

  /** 회사어 도감: 이전 DAY까지 배운 표현도 누적되어 나타납니다. */
  function showGlossary() {
    const s = data.state;
    const known = s.learned_definitions;
    const terms = data.mission.terms;
    const total = Object.keys(known).length;
    openModal("📚 문해전자 회사어 도감", `
      <p>이번 메시지의 용어를 NPC에게 물어보면 뜻이 열려요.
        이전 출근날에 배운 표현도 아래에 남아 있습니다.</p>
      <div class="office-paper"><b>이번 미션의 회사어</b>
        <div class="office-glossary">${terms.map((word) => `<div><b>${escapeHtml(word)} ${known[word] ? "⭐" : "🔒"}</b>
          <br><small>${escapeHtml(known[word] || "NPC에게 질문하면 뜻이 열려요.")}</small></div>`).join("")}</div></div>
      <h4 style="font-size:15px">📖 지금까지 알아본 회사어 ${total}개</h4>
      <div class="office-glossary">${Object.entries(known).map(([word, def]) => `<div><b>${escapeHtml(word)}</b>
        <br><small>${escapeHtml(def)}</small></div>`).join("") || "아직 학습한 회사어가 없어요."}</div>
      <div class="office-action-row"><button class="office-btn muted" data-task="close">사무실로</button></div>`);
  }

  /** 내 자리: 해당 미션을 먼저 듣지 않았다면 제출을 막습니다. */
  function openDesk() {
    if (data.state.complete) { showReport(); return; }
    if (data.state.awaiting_next_day) { showDayComplete(); return; }
    if (!data.state.briefed) { showToast("먼저 김 팀장에게 이번 미션의 메시지를 받아주세요."); return; }
    if (data.last_result && !data.state.redo_pending) { showResult(); return; }
    showInterpretation();
  }

  function showInterpretation() {
    const m = data.mission;
    openModal("💻 내 자리 · STEP 1: 메시지 해독", `
      <div class="office-step-banner"><b>DAY ${data.state.day}: ${escapeHtml(data.state.day_title)}</b>
        <span>미션 ${data.state.day_mission_index + 1} / ${data.state.missions_in_day}</span></div>
      <div class="office-paper"><small>${escapeHtml(m.speaker)}님의 메시지</small>
        <p style="font-weight:800">“${escapeHtml(m.message)}”</p></div>
      <label>① 이해하기 어려운 표현을 표시하세요 (선택 사항)</label>
      <div class="office-term-buttons">${m.terms.map((word) => `
        <button type="button" data-term="${escapeHtml(word)}" class="${draft.unsure.has(word) ? "active" : ""}">
          ${escapeHtml(word)}</button>`).join("")}</div>
      <label for="office-interpretation">② 팀장의 말을 자신의 말로 풀어 적어보세요.</label>
      <textarea id="office-interpretation" maxlength="700"
        placeholder="누가, 언제까지, 어떤 순서로 해야 하는지 10자 이상 작성">${escapeHtml(draft.interpretation)}</textarea>
      <div class="office-action-row"><button class="office-btn" data-task="next-step">다음: 문맥에 적용하기 →</button>
      <button class="office-btn muted" data-task="coworker">NPC에게 질문하기</button></div>
      <small>직접 해석하기 전에는 정답이나 모범답안을 보여주지 않아요.</small>`);
  }

  function showChoice() {
    const m = data.mission;
    openModal("💻 내 자리 · STEP 2: 의미 적용", `
      <div class="office-paper"><b>내가 이해한 내용</b><p>${escapeHtml(draft.interpretation)}</p></div>
      <label>③ 이 메시지를 이해했다면 어떤 행동이 적절할까요?</label>
      ${m.choices.map((label, idx) => `<label class="office-check"><input type="radio" name="office-choice" value="${idx}"
        ${draft.choice === idx ? "checked" : ""}>${escapeHtml(label)}</label>`).join("")}
      <label for="office-reason">④ 왜 그렇게 생각했나요?</label>
      <textarea id="office-reason" maxlength="600"
        placeholder="내가 이해한 용어와 문장 속 단서를 근거로 작성">${escapeHtml(draft.reason)}</textarea>
      <div class="office-action-row"><button class="office-btn" data-task="submit">내 판단 제출 · 후속 상황 보기</button>
      <button class="office-btn muted" data-task="back-step">← 해석 수정</button></div>`);
  }

  /** 제출한 뒤에만 후속 상황과 학습 피드백을 공개합니다. */
  function showResult() {
    const r = data.last_result;
    if (!r) { openDesk(); return; }
    const s = data.state;
    const hist = data.history[s.index];
    const before = hist.length > 1 ? hist[hist.length - 2] : null;
    const isLastOfDay = s.day_mission_index + 1 === s.missions_in_day;
    const nextLabel = isLastOfDay ? `DAY ${s.day} 완료 · 100G 받기` : "다음 미션 →";
    openModal("📨 내 판단 이후 벌어진 상황", `
      <div class="office-step-banner"><b>DAY ${s.day} · ${escapeHtml(s.day_title)}</b>
        <span>시도 ${hist.length}회</span></div>
      <div class="office-paper"><b>나의 해석</b><p>${escapeHtml(r.interpretation)}</p>
        <b>선택한 행동</b><p>${escapeHtml(r.choice_text)}</p>
        <b>판단 이유</b><p>${escapeHtml(r.reason)}</p></div>
      <div class="office-speech"><b>📢 가상의 후속 상황</b><p>${escapeHtml(r.follow_up)}</p></div>
      <div class="office-note"><b>${r.recommended ? "🟢 시나리오의 권장 해석과 맞았어요." : "🟠 놓친 지시 조건이 있을 수 있어요."}</b>
        <p>해석 문장에는 확인용 표현 ${r.keyword_total}개 묶음 중 ${r.keyword_hits}개가 나타났습니다.
          이는 <b>단순 키워드 검사</b>이며 실제 AI 이해도 평가는 아닙니다.</p></div>
      ${before ? `<div class="office-paper"><b>🔁 이전 시도와 비교</b>
        <p>이전 선택: ${escapeHtml(before.choice_text)}</p><p>이번 선택: ${escapeHtml(r.choice_text)}</p></div>` : ""}
      <div class="office-action-row"><button class="office-btn muted" data-task="undo">↩ UNDO · 다시 해석</button>
        <button class="office-btn" data-task="next-mission">${nextLabel}</button></div>
      <small>다른 행동을 선택해도 오답으로 낙인찍지 않아요. 질문·해석·재시도를 통해 학습합니다.</small>`);
  }

  /** DAY의 3개 미션을 마쳤을 때, 다음 DAY로 넘어가기 전 보여주는 화면. */
  function showDayComplete() {
    const s = data.state;
    if (s.complete) { showReport(); return; }
    openModal(`🎁 DAY ${s.day} 학습 완료`, `
      <div class="office-day-result"><div style="font-size:34px">🎉</div>
        <strong>DAY ${s.day} 완료!</strong>
        <p>${escapeHtml(s.day_title)}에 관한 회사어 미션을 모두 마쳤어요.</p></div>
      <div class="office-shop-balance">가상의 일급 <b>100G</b>를 지급받았어요.<br>
        현재 보유 포인트 <b>${s.coins}G</b> · 사무실 꾸미기에 사용할 수 있어요.</div>
      ${s.day === 3 || s.day === 6 ? '<div class="office-speech"><b>🏢 회사 성장 예정!</b> 다음 DAY부터 사무실 인테리어가 업그레이드됩니다.</div>' : ""}
      <div class="office-action-row"><button class="office-btn" data-task="next-day">☀️ DAY ${s.day + 1} 출근하기</button>
        <button class="office-btn muted" data-task="shop">🛍️ 상점 둘러보기</button></div>
      <small>DAY는 실제 달력 날짜가 아니라 학습 단계입니다. 바로 이어서 공부할 수 있습니다.</small>`);
  }

  /** 서버의 구매 가능 목록을 보여줍니다. 포인트 계산은 서버에서만 합니다. */
  function showShop() {
    // 상점 화면 자체는 서버 호출 없이 즉시 열립니다.
    // 가격·잔액·구매 여부는 서버에서 받은 스냅샷을 그대로 표시합니다.
    // 구매할 때만 POST /office/api/action/ (buy)를 호출합니다.
    if (!data || !Array.isArray(data.shop)) {
      showToast("상점 정보를 아직 불러오지 못했습니다. 새로고침해 주세요.");
      return;
    }
    const s = data.state;
    openModal("🛍️ 문해전자 인테리어 상점", `
      <p>회사를 배워가는 나만의 공간! 하루 미션 3개를 완료하면 가상 일급 <b>100G</b>를 받아요.</p>
      <div class="office-shop-balance">내 포인트: <b>${s.coins}G</b> · 구매한 소품: <b>${s.purchased.length}개</b></div>
      <div class="office-shop-grid">${data.shop.map((item) => {
        const owned = s.purchased.includes(item.id);
        const affordable = s.coins >= item.price;
        return `<div class="office-shop-item"><b>${escapeHtml(item.name)}</b>
          <small>${escapeHtml(item.description)}</small><b>🪙 ${item.price}G</b>
          <button class="office-btn ${owned ? "muted" : ""}" data-task="buy" data-item="${escapeHtml(item.id)}"
            ${owned || !affordable ? "disabled" : ""}>${owned ? "설치 완료 ✓" : affordable ? "구매·설치" : "포인트 부족"}</button>
        </div>`;
      }).join("")}</div>
      <div class="office-note">DAY 4와 DAY 7에는 구매 여부와 상관없이 회사 인테리어가 자동 성장합니다.
        게임 포인트는 실제 금전 가치가 없고 게임 내 꾸미기에만 사용할 수 있어요.</div>`);
  }

  /** 전체 7일 성장 리포트. 실제 표준화된 역량 측정이 아니라 학습 기록입니다. */
  function showReport() {
    const s = data.state;
    const days = s.days.map((day, i) => {
      const count = s.day_progress[i];
      return `<div><b>${count}/${day.mission_count}</b>DAY ${i + 1}</div>`;
    }).join("");
    const lines = data.history.map((list, i) => list.length ? `
      <div class="office-paper"><b>DAY ${Math.floor(i / 3) + 1} · 미션 ${(i % 3) + 1} · 시도 ${list.length}회</b>
        <p>첫 해석: ${escapeHtml(list[0].interpretation)}</p>
        <p>첫 선택: ${escapeHtml(list[0].choice_text)}</p>
        ${list.length > 1 ? `<p>최종 해석: ${escapeHtml(list[list.length - 1].interpretation)}</p>
          <p>최종 선택: ${escapeHtml(list[list.length - 1].choice_text)}</p>` : ""}</div>` : "").join("");
    openModal("📊 해봤음청년 · 7일 학습 리포트", `
      <h3 style="font-weight:900">${s.complete ? "🎓 7일 적응 과정 완료!" : `DAY ${s.day} 학습 기록`}</h3>
      <div class="office-week-report">${days}</div>
      <div class="office-speech">NPC 질문 <b>${s.questions_count}회</b> · 질문해 배운 회사어
        <b>${s.learned_terms.length}개</b> · 누적 보상 <b>${s.rewarded_days.length * 100}G</b>
        <br>사무실 구매 소품 <b>${s.purchased.length}개</b></div>
      <p><b>새로 만난 표현:</b> ${s.learned_terms.length ? s.learned_terms.map(escapeHtml).join(", ") : "아직 없음"}</p>
      <h4 style="font-size:16px;font-weight:900">📝 처음과 재도전 비교</h4>${lines || "아직 제출한 해석이 없어요."}
      <div class="office-note">이 기록은 학습 활동의 흔적이며 공인된 문해력 검사나 직무 역량 인증이 아닙니다.
        AI 모델을 통한 개인별 이해도 진단은 아직 연결되지 않았습니다.</div>
      <div class="office-action-row"><button class="office-btn" data-task="download">⬇ 텍스트 기록 저장</button>
        ${s.awaiting_next_day ? `<button class="office-btn muted" data-task="next-day">다음 날 출근</button>` : ""}
        <button class="office-btn muted" data-task="close">사무실로</button></div>`);
  }

  /** 전체 기록은 필요할 때만 사용자가 직접 파일로 저장합니다. */
  function downloadReport() {
    const s = data.state;
    const lines = ["해봤음청년 · 문해전자 7일 회사어 학습 기록", "학습용 가상 회사 · AI Agent 미연동", "",
      `현재 DAY: ${s.day}`, `보유 포인트: ${s.coins}G`, `구매 소품: ${s.purchased.join(", ") || "없음"}`, ""];
    data.history.forEach((items, idx) => {
      if (!items.length) return;
      lines.push(`[DAY ${Math.floor(idx / 3) + 1} · 미션 ${(idx % 3) + 1}]`);
      items.forEach((item, i) => lines.push(`${i + 1}차 해석: ${item.interpretation}\n행동: ${item.choice_text}\n이유: ${item.reason}`));
      lines.push("");
    });
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "해봤음청년_7일_회사어_학습기록.txt";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showHelp() {
    openModal("📖 해봤음청년 · 이용 방법", `
      <div class="office-paper"><b>클릭형 회사어 적응 게임입니다.</b>
        <p>사무실의 <b>김 팀장, 정 사원, 내 자리, 회사어 도감, 상점</b> 버튼을 클릭하세요.</p>
        <p>① 업무 메시지 받기 → ② 낯선 표현 질문 → ③ 내 말로 문장 해석 →
          ④ 문맥에 맞는 선택과 이유 작성 → ⑤ 후속 상황 확인 → ⑥ UNDO 재도전</p></div>
      <p>하루에 미션 3개, 총 7일의 회사어 적응 과정을 제공합니다. 같은 날 바로 다음 DAY로 넘어갈 수 있습니다.</p>
      <p>하루 완료 시 가상 일급 100G를 받고, 상점에서 가구·소품을 살 수 있어요.
        회사 배경은 DAY 4와 DAY 7에 자동으로 업그레이드됩니다.</p>
      <div class="office-note">학습 목표는 실무 능력을 측정하는 것이 아니라,
        <b>사회초년생이 낯선 회사 언어를 질문하고 문맥 속에서 이해하도록 돕는 것</b>입니다.</div>
      <small>NPC는 AI API가 아닌 규칙 기반 예시이며, 기록은 Django 익명 세션에 저장됩니다.</small>`);
  }

  function welcome() {
    openModal("🏢 문해전자 · 해봤음청년에 오신 걸 환영합니다!", `
      <div class="office-step-banner"><b>7일 회사어 적응 프로젝트</b><span>DAY 1 / 7</span></div>
      <h3 style="font-weight:900">낯선 회사 말, 직접 물어보고 이해해요!</h3>
      <p>가상 회사 <b>문해전자</b>에 첫 출근했어요. AI가 정답을 대신 주는 방식이 아니라,
        내가 이해한 내용을 직접 작성하고 모르는 회사어를 질문하며 성장하는 학습 게임입니다.</p>
      <div class="office-paper"><b>오늘의 학습</b><p>한 DAY에 3개의 메시지를 해독하고,
        UNDO로 다시 생각해볼 수 있어요. DAY 7까지 완료하는 것이 목표입니다.</p></div>
      <div class="office-shop-balance">🎁 매일 출근 학습을 완료하면 가상 일급 100G!
        소품을 구매하거나 DAY 4/7의 회사 성장을 감상해 보세요.</div>
      <button class="office-btn" data-task="begin">🚀 첫 출근 시작하기</button>`);
  }

  /**
   * 2D 배경을 Canvas에 그리는 함수. 캐릭터 이동이 아니라 오피스 공간만 보여줍니다.
   * 좌표 단위는 가로 1000 × 세로 600 픽셀(실제 화면에서는 CSS가 자동 축소).
   *
   * tier=1 DAY1~3 : 입사 초기의 소박한 사무실
   * tier=2 DAY4~6 : 회사가 성장해서 색과 설비 개선
   * tier=3 DAY7   : 밝아진 벽/스크린/회의실 인테리어
   *
   * 인테리어 상점의 구매 목록(state.purchased)은 별도 소품만 추가하는 방식이라
   * 회사 기본 디자인 성장과 유저 선택 모두 실제 화면에 반영됩니다.
   */
  function drawOffice() {
    const canvas = $("office-canvas");
    const c = canvas.getContext("2d");
    if (!c) return;
    c.imageSmoothingEnabled = false;
    const state = data?.state || {};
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
  }

  /** 버튼의 data-place 속성만 읽으면 모든 사무실 장소를 한 곳에서 처리합니다. */
  async function openPlace(place) {
    if (!data && place !== "help") { showToast("서버 상태를 불러오고 있어요."); return; }
    try {
      if (place === "manager") await showManager();
      else if (place === "coworker") showCoworker();
      else if (place === "board") showGlossary();
      else if (place === "desk") openDesk();
      else if (place === "shop") showShop();
      else if (place === "report") showReport();
      else if (place === "help") showHelp();
      else if (place === "nextday") await startNextDay();
      else if (place === "reset") {
        if (window.confirm("7일 학습 기록과 구매 소품·포인트를 모두 초기화할까요?")) {
          await sendAction("reset");
          clearDraft();
          welcome();
        }
      }
    } catch (error) {
      console.error("[해봤음청년] 장소 열기 실패:", place, error);
      showToast(error.message);
    }
  }

  /**
   * DAY 전환은 Python 서버가 허용하는 경우에만 실행합니다.
   * 주의: 이전에 브라우저에 캐시된 office_rpg.js는 nextday/shop 버튼이 없는 버전일 수 있습니다.
   * 이 파일의 새 버전은 템플릿에서 ?v=...를 붙여 확실하게 불러오도록 했습니다.
   */
  async function startNextDay() {
    const beforeDay = data.state.day;
    // 서버에 day 변경 요청을 보냅니다. 같은 브라우저 쿠키로 사용자 기록이 유지됩니다.
    const response = await sendAction("next_day");
    if (response.state.day <= beforeDay) {
      // 반환값을 검사하므로 서버 처리 실패를 사용자에게 숨기지 않습니다.
      throw new Error("DAY 변경이 확인되지 않았습니다. 새로고침 후 다시 시도해 주세요.");
    }
    clearDraft();
    const s = data.state;
    showToast(`DAY ${s.day}가 시작되었습니다!`);
    openModal(`☀️ DAY ${s.day} 출근!`, `
      <div class="office-day-result"><strong>DAY ${s.day} · ${escapeHtml(s.day_title)}</strong></div>
      <p>${escapeHtml(s.day_description)}</p>
      ${s.day===4||s.day===7?'<div class="office-speech">🏢 회사 인테리어가 성장했어요! 새 모습의 사무실을 확인해 보세요.</div>':""}
      <div class="office-action-row"><button class="office-btn" data-task="begin">사무실 살펴보기 →</button>
        <button class="office-btn muted" data-task="shop">🏪 상점</button></div>`);
  }

  /** 아래 두 이벤트 리스너는 Django가 렌더링한 버튼·JS 팝업 버튼을 모두 지원합니다. */
  document.addEventListener("click", async (event) => {
    // 캔버스 위 배치된 HTML 버튼, 상단 상점 버튼, 우측 다음 날 버튼을 모두 받습니다.
    // 버튼의 자식 span/b/small을 클릭해도 closest()가 부모 버튼을 찾습니다.
    const target = event.target.closest("[data-place]");
    if (!target || !root.contains(target)) return;
    event.preventDefault();
    if (target.disabled) return;
    target.disabled = true; // 연속 클릭으로 날짜가 이중으로 바뀌는 것을 방지
    try { await openPlace(target.dataset.place); }
    finally { if (target.isConnected) target.disabled = false; }
  });

  modalBody.addEventListener("click", async (event) => {
    const termButton = event.target.closest("[data-term]");
    if (termButton) {
      const word = termButton.dataset.term;
      if (draft.unsure.has(word)) draft.unsure.delete(word);
      else draft.unsure.add(word);
      termButton.classList.toggle("active");
      return;
    }
    const button = event.target.closest("[data-task]");
    if (!button) return;
    const task = button.dataset.task;
    try {
      button.disabled = true; // 더블클릭으로 중복 제출·중복 구매가 발생하지 않도록 합니다.
      if (task === "begin" || task === "close") closeModal();
      else if (task === "ask-manager") await askNpc("manager");
      else if (task === "ask-coworker") await askNpc("coworker");
      else if (task === "coworker") showCoworker();
      else if (task === "glossary") showGlossary();
      else if (task === "desk") openDesk();
      else if (task === "shop") showShop();
      else if (task === "next-step") {
        draft.interpretation = $("office-interpretation")?.value.trim() || "";
        if (draft.interpretation.length < 10) showToast("자신의 말로 10자 이상 해석해 주세요.");
        else showChoice();
      } else if (task === "back-step") {
        draft.reason = $("office-reason")?.value.trim() || "";
        draft.choice = getSelectedChoice();
        showInterpretation();
      } else if (task === "submit") {
        draft.reason = $("office-reason")?.value.trim() || "";
        draft.choice = getSelectedChoice();
        if (draft.choice === null) { showToast("행동을 하나 선택해 주세요."); return; }
        if (draft.reason.length < 6) { showToast("선택한 이유를 6자 이상 적어주세요."); return; }
        await sendAction("submit", { interpretation: draft.interpretation, reason: draft.reason, choice: draft.choice });
        showResult();
      } else if (task === "undo") {
        await sendAction("undo");
        clearDraft();
        showInterpretation();
      } else if (task === "next-mission") {
        await sendAction("next");
        clearDraft();
        if (data.state.complete) showReport();
        else if (data.state.awaiting_next_day) showDayComplete();
        else await showManager();
      } else if (task === "next-day") await startNextDay();
      else if (task === "buy") {
        const itemId = button.dataset.item;
        const reply = await sendAction("buy", { item_id: itemId });
        showShop();
        showToast(reply.purchase_message);
      } else if (task === "download") downloadReport();
    } catch (error) { showToast(error.message); }
    finally { if (button.isConnected) button.disabled = false; }
  });

  function getSelectedChoice() {
    const chosen = modalBody.querySelector('input[name="office-choice"]:checked');
    return chosen ? Number(chosen.value) : null;
  }

  $("office-modal-close").addEventListener("click", closeModal);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) closeModal(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
    if (event.key === "Enter" && event.target.id === "office-question") {
      event.preventDefault();
      modalBody.querySelector('[data-task^="ask-"]')?.click();
    }
  });

  // 새로고침 시 Django 세션을 다시 읽습니다. 첫 방문일 때만 시작 안내를 띄웁니다.
  reloadState().then(() => {
    const s = data.state;
    if (s.awaiting_next_day) showDayComplete();
    else if (s.complete) showReport();
    else if (s.index === 0 && s.attempt_counts.every((x) => x === 0) && !s.briefed) welcome();
  }).catch((error) => showToast(`서버에 연결하지 못했습니다: ${error.message}`));
})();
