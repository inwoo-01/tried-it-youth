// 공용 API 함수. 화면에서 서버로 데이터를 보낼 때는 apiPost()를 쓴다.

// 쿠키 값 읽기 (Django 공식 문서 방식)
function getCookie(name) {
  if (!document.cookie) return null;
  for (const cookie of document.cookie.split(";")) {
    const trimmed = cookie.trim();
    if (trimmed.startsWith(name + "=")) {
      return decodeURIComponent(trimmed.substring(name.length + 1));
    }
  }
  return null;
}

// JSON POST 요청. 성공하면 응답 JSON을 돌려주고, 실패하면 body.error 메시지로 throw 한다.
async function apiPost(url, data) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": getCookie("csrftoken"),
    },
    body: JSON.stringify(data),
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null; // JSON이 아닌 응답 (예: 500 에러 HTML)
  }

  if (!response.ok) {
    throw new Error((body && body.error) || `요청 실패 (${response.status})`);
  }
  return body;
}
