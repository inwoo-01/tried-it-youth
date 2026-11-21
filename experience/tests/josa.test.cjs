const test = require("node:test");
const assert = require("node:assert/strict");
const { josa, fixJosa } = require("../../static/js/josa.js");

test("이름 뒤 조사를 받침에 맞게 고른다", () => {
  assert.equal(josa("영자", "이/가"), "영자가");
  assert.equal(josa("영철", "이/가"), "영철이");
  assert.equal(josa("영자", "을/를"), "영자를");
  assert.equal(josa("김 팀장", "은/는"), "김 팀장은");
  assert.equal(josa("AI 선배", "와/과"), "AI 선배와");
  assert.equal(josa("한 주임", "와/과"), "한 주임과");
});

test("'으로/로'는 ㄹ 받침이면 '로'", () => {
  assert.equal(josa("영자", "으로/로"), "영자로");
  assert.equal(josa("영철", "으로/로"), "영철로");
  assert.equal(josa("회의실", "으로/로"), "회의실로");
  assert.equal(josa("탕비실 앞", "으로/로"), "탕비실 앞으로");
});

test("숫자·영문 끝도 읽는 소리로 판단한다", () => {
  assert.equal(josa("DAY 1", "이/가"), "DAY 1이");
  assert.equal(josa("DAY 2", "이/가"), "DAY 2가");
  assert.equal(josa("DAY 7", "으로/로"), "DAY 7로");
  assert.equal(josa("100G", "을/를"), "100G를");
});

test("서버 문구의 병기 표기를 하나로 고친다", () => {
  assert.equal(fixJosa("영자이(가) 문해전자에 입사했습니다."), "영자가 문해전자에 입사했습니다.");
  assert.equal(fixJosa("영철이(가) 문해전자에 입사했습니다."), "영철이 문해전자에 입사했습니다.");
  assert.equal(fixJosa("상점에서 화분을(를) 구매했어요."), "상점에서 화분을 구매했어요.");
  assert.equal(fixJosa("「노티」은(는) 알린다는 뜻"), "「노티」는 알린다는 뜻");
  assert.equal(fixJosa("팀장(으)로 보내기"), "팀장으로 보내기");
  assert.equal(fixJosa("괄호(설명) 그대로"), "괄호(설명) 그대로");
});
