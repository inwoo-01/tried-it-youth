/**
 * 한국어 조사 고르기. 이름처럼 바뀌는 말 뒤에 "이(가)" 같은 병기 대신 맞는 조사를 붙인다.
 *   josa("영자", "이/가") → "영자가",  josa("영철", "으로/로") → "영철로"(ㄹ 받침은 '로')
 *   fixJosa("영자이(가) 입사했습니다.") → "영자가 입사했습니다."  (서버 문구 등 이미 병기된 글을 고친다)
 * 받침 판단: 한글은 음절 코드, 숫자는 읽는 소리(1·7·8은 ㄹ 받침), 영어는 끝 글자 소리를 대략으로 본다.
 */
(function (global) {
  "use strict";
  // 0 받침 없음, 1 받침 있음, 2 ㄹ 받침
  const DIGIT = { 0: 1, 1: 2, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 2, 8: 2, 9: 0 };
  function finalSound(word) {
    const chars = [...String(word ?? "")].reverse();
    const ch = chars.find((c) => /[가-힣A-Za-z0-9]/.test(c));
    if (!ch) return 0;
    if (/[가-힣]/.test(ch)) {
      const jong = (ch.charCodeAt(0) - 0xac00) % 28;
      return jong === 0 ? 0 : jong === 8 ? 2 : 1;
    }
    if (/[0-9]/.test(ch)) return DIGIT[ch];
    return /[lL]/.test(ch) ? 2 : /[mnMN]/.test(ch) ? 1 : 0;
  }
  // 받침 있을 때 / 없을 때. '으로/로'는 ㄹ 받침이면 '로'
  const PAIRS = { "이/가": ["이", "가"], "을/를": ["을", "를"], "은/는": ["은", "는"], "와/과": ["과", "와"],
    "과/와": ["과", "와"], "으로/로": ["으로", "로"], "이에요/예요": ["이에요", "예요"], "이랑/랑": ["이랑", "랑"], "아/야": ["아", "야"] };
  function particle(word, pair) {
    const [withFinal, without] = PAIRS[pair] || pair.split("/");
    const sound = finalSound(word);
    if (pair === "으로/로" && sound === 2) return without;
    return sound ? withFinal : without;
  }
  const josa = (word, pair) => `${word}${particle(word, pair)}`;

  // 병기 표기 → 조사 쌍. 앞 글자(한글·영문·숫자)를 보고 하나로 고른다.
  const MARKS = [
    ["이(가)", "이/가"], ["가(이)", "이/가"], ["을(를)", "을/를"], ["를(을)", "을/를"], ["은(는)", "은/는"], ["는(은)", "은/는"],
    ["와(과)", "와/과"], ["과(와)", "와/과"], ["(으)로", "으로/로"], ["으로(로)", "으로/로"], ["(이)에요", "이에요/예요"], ["(이)랑", "이랑/랑"],
  ];
  const escape = (s) => s.replace(/[()]/g, "\\$&");
  // 「노티」은(는)처럼 닫는 따옴표·괄호가 사이에 있어도 그 앞 글자로 판단한다
  const MARK_RE = new RegExp(`([가-힣A-Za-z0-9])([」』"'”’\\])]*)(${MARKS.map(([m]) => escape(m)).join("|")})`, "g");
  const MARK_PAIR = Object.fromEntries(MARKS);
  function fixJosa(text) {
    if (typeof text !== "string" || !text.includes("(")) return text;
    return text.replace(MARK_RE, (_, last, close, mark) => last + close + particle(last, MARK_PAIR[mark]));
  }

  const api = { josa, particle, fixJosa, finalSound };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  Object.assign(global, api);
})(typeof window !== "undefined" ? window : globalThis);
