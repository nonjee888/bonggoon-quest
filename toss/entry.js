// 토스 미니앱 번들(dist/)에만 들어가요. GitHub Pages 사이트에는 이 파일이 없어서 아무 영향이 없어요.
import { openURL, getTossShareLink, share, graniteEvent, Analytics } from "@apps-in-toss/web-framework";

// 앱인토스 콘솔 '핵심 지표 > 전환 지표'에서 고를 이벤트 (GoatCounter와 별개). 토스 밖(브리지 없음)에선 보내지 않아요.
// 이름: bond_ending_view(대표) · share_send · adopt_form_open. 이름을 바꾸면 콘솔 전환 지표도 다시 골라야 해요.
// 문서: developers-apps-in-toss.toss.im/guide/analytics/logging , /documentation/sdk/domains-api/analytics/analytics.log
function tossLog(name) {
  if (!window.ReactNativeWebView) return;
  try { Analytics.log({ log_name: name, log_type: "event", params: {} }).catch(() => {}); } catch (e) {}
}

// GoatCounter 유입 꼬리표: 미니앱 방문은 "toss"로 집계돼요 (?ref=kakao·qr·story 와 같은 자리)
window.goatcounter = { referrer: "toss" };
// 임보 일기 사진의 인스타 게시물 링크를 만들지 않게 해요 (본문 스크립트보다 먼저 실행돼요)
window.__toss = true;

// 앱인토스 정책: 공유 링크가 자사 웹사이트로 가면 안 되고(카톡·QR·스토리 링크 모두 github.io로 감),
// 자사 채널 이동 유도도 막혀 있어요 → 공유 묶음과 인스타 링크만 숨겨요. 문구는 그대로예요.
// 대신 결과 화면에 토스 공유(미니앱 링크) 버튼을 따로 붙여요 (아래).
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("kakao")?.closest(".sign")?.setAttribute("hidden", "");
  // 자주 묻는 질문: 'DM'·인스타 링크 대신 누를 수 없는 '봉군이의 인스타그램 @im.bonggoon' 글자로 (맨 아래 안내는 링크를 풀어 글자만)
  const more = document.querySelector("#faqMore a");
  if (more) more.replaceWith(...more.childNodes);
  document.querySelectorAll("#faq .dm").forEach((s) => s.replaceWith(instaAsk()));
  document.querySelectorAll('a[href*="instagram.com"]').forEach((a) => a.setAttribute("hidden", ""));
  // 결과 카드·친해지기 엔딩엔 누를 수 없는 안내 글자만 남겨요 (링크·버튼 금지). 언어 전환은 새로고침이라 지금 언어로 한 번만 넣으면 돼요
  // MEET 카드: 웹은 인스타 DM 문의가 주 버튼이지만, 토스는 인스타를 숨기니 입양 신청서를 주 버튼으로, 설명도 신청서 쪽으로
  const form = document.getElementById("meetForm");
  if (form) {
    form.classList.remove("alt");
    const en = document.documentElement.lang === "en";
    document.getElementById("meetDesc").textContent = en
      ? "Please take the match score just for fun. The real connection starts with the adoption form."
      : "궁합은 재미로 봐 주세요. 진짜 인연은 입양 신청서에서 시작돼요.";
    form.parentElement.append(instaText()); // 카드 맨 아래 (예전 인스타 버튼 자리). #meetAsk 안이라 adopted면 같이 숨어요
  }
  document.getElementById("bInsta")?.replaceWith(instaText()); // 엔딩 링크는 아예 빼요
  // 임보 일기 카드 맨 아래에도 같은 안내 글자 (웹은 사진이 게시물 링크라 필요 없어요). 카드 간격 10px + 14px = 위 24px
  const d = instaText(); d.style.marginTop = "14px";
  document.getElementById("diary")?.append(d);
});
function instaText(){
  const p = document.createElement("p");
  p.className = "small";
  // '@im.bonggoon'은 중간에서 끊기지 않게 묶어 둬요 (토스 검수가 어색한 줄바꿈에 민감)
  const [before, tag] = document.documentElement.lang === "en"
    ? ["Bonggoon's Instagram ", "@im.bonggoon"]
    : ["봉군이의 인스타그램 ", "@im.bonggoon"];
  const nb = document.createElement("span");
  nb.style.whiteSpace = "nowrap";
  nb.textContent = tag;
  p.append(before, nb);
  return p;
}
// '인스타 DM으로 물어봐 주세요' 자리에 들어가는 글자 (문장 안에 그대로 끼워요)
function instaAsk(){
  const en = document.documentElement.lang === "en";
  const nb = document.createElement("span");
  nb.style.whiteSpace = "nowrap";
  nb.textContent = en ? "@im.bonggoon" : "@im.bonggoon으로";
  const f = document.createDocumentFragment();
  f.append(en ? "ask us on Bonggoon's Instagram " : "봉군이의 인스타그램 ", nb, en ? "" : " 물어봐 주세요");
  return f;
}

// 웹뷰가 숫자·주소를 자동 링크로 바꾸지 않게 (위 안내 글자가 눌리지 않도록)
document.head.insertAdjacentHTML("beforeend", '<meta name="format-detection" content="telephone=no,email=no,address=no">');

// 새 창 링크(입양 신청서)는 미니앱 웹뷰 밖, 기기 브라우저로 열어요
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[target="_blank"]');
  if (!a || !window.ReactNativeWebView) return; // 토스 밖(로컬 브라우저)에선 평소처럼 새 창
  e.preventDefault();
  const form = a.href.includes("docs.google.com/forms");
  openURL(a.href).then(() => { if (form) tossLog("adopt_form_open"); }).catch(() => {});
}, true);

// 마지막 답 → 결과 사이에 봉군이 산책 로딩을 잠깐 보여줘요 (미니앱에서만. finish·loaderOpen·loaderClose는 index.html 전역 함수)
// 3초(상한): 걷기(~1.6초) → 볼일(~0.7초) → 다시 걷기(~2.7초)까지 보이는 시간 (60fps 기준, 느린 기기 여유 포함)
document.addEventListener("DOMContentLoaded", () => {
  const done = window.finish;
  if (typeof done !== "function") return;
  window.finish = () => {
    const close = document.getElementById("loaderClose");
    loaderOpen(); close.hidden = true; // 이미지 저장용 요소는 loaderOpen이 이미 숨겨요
    setTimeout(() => { loaderClose(); close.hidden = false; done(); }, 3000);
  };
});

// 친구랑 궁합 비교: 토스 공유 링크(intoss://, 미니앱 첫 화면)를 공유 시트로 보내요. 외부(github.io) 링크는 쓰지 않아요.
// 문서: developers-apps-in-toss.toss.im/documentation/common/growth/share/miniapp-share-link.md
// 'bonggoon-quest'는 apps-in-toss.config.ts의 appName과 같아야 해요.
// 토스 밖(로컬 브라우저)엔 브리지가 없어 버튼을 만들지 않아요.
document.addEventListener("DOMContentLoaded", () => {
  if (!window.ReactNativeWebView) return;
  const en = document.documentElement.lang === "en";
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn"; b.id = "tossShare";
  b.textContent = en ? "What's your friend's type? Send the match test" : "친구는 무슨 유형일까? 궁합 보내기";
  b.onclick = async () => {
    window.track?.("3-공유-토스"); window.trackOnce?.("3-공유-사람");
    const type = document.getElementById("rType").textContent;
    try {
      const link = await getTossShareLink("intoss://bonggoon-quest");
      await share({ message: (en
        ? `I'm a '${type}' with Bonggoon! What's your type? Try the walk match test in Shy Bonggoon`
        : `나는 봉군이와 '${type}'! 너는 무슨 유형일까? '봉군이랑 친해지기'에서 산책 궁합 보기`) + "\n" + link });
      tossLog("share_send"); // 공유 시트가 오류 없이 끝났을 때만 (SDK가 '보냄/닫음'을 따로 알려주지 않아요)
    } catch (e) {} // 공유 창을 닫거나 실패해도 조용히
  };
  document.querySelector("#result .license")?.after(b);
});

// 봉군이랑 친해지기 엔딩의 '친구에게 자랑하기': 웹(카카오톡) 대신 토스 공유 링크로. 토스 밖(로컬 브라우저)에선 숨겨요.
document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("bShare");
  if (!b) return;
  if (!window.ReactNativeWebView) { b.hidden = true; return; }
  b.onclick = async () => {
    window.track?.("친해지기-엔딩공유"); window.trackOnce?.("3-공유-사람");
    try {
      const link = await getTossShareLink("intoss://bonggoon-quest");
      await share({ message: window.bondShareMsg() + "\n" + link }); // 문구는 index.html과 같이 (입양 상태 반영)
      tossLog("share_send");
    } catch (e) {}
  };
});

// 친해지기 엔딩(#bEnd)이 화면에 나타날 때마다 한 번 (index.html이 5단계에서 hidden을 풀어요)
document.addEventListener("DOMContentLoaded", () => {
  const end = document.getElementById("bEnd");
  if (!end) return;
  let shown = !end.hidden;
  new MutationObserver(() => { if (!end.hidden && !shown) tossLog("bond_ending_view"); shown = !end.hidden; })
    .observe(end, { attributes: true, attributeFilter: ["hidden"] });
});

// 앱인토스 심사: 토스 내비게이션 바 뒤로가기와 미니앱 자체 '← 처음 화면으로'가 겹치면 반려돼요 → 자체 버튼은 숨기고 토스 뒤로가기로 대신해요.
// 친해지기·질문·결과 화면에선 뒤로가기 = 첫 화면으로. 첫 화면에선 구독을 풀어 기본 동작(미니앱 닫기)으로 둬요.
// 문서: developers-apps-in-toss.toss.im/documentation/common/screen/event.md ("onEvent … 기본 뒤로가기는 차단돼요", unsubscription()으로 해제)
//       developers-apps-in-toss.toss.im/documentation/sdk/events/graniteevent.md
document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  $("bBack")?.setAttribute("hidden", "");
  $("home")?.setAttribute("hidden", "");
  if (!window.ReactNativeWebView) return; // 토스 밖엔 브리지가 없어요
  const back = () => {
    if (!$("loader").hidden) return; // 결과 만드는 중(산책 로딩)엔 무시해요
    if (!$("bond").hidden) $("bBack").click(); // 숨겨도 click()은 원래 동작 그대로
    else { $("quiz").hidden = true; $("home").click(); } // 질문 중이어도 첫 화면으로 (home이 궁합을 1번부터로 되돌려요)
  };
  let off = null;
  const sync = () => {
    const home = !$("start").hidden;
    if (home && off) { off(); off = null; }
    else if (!home && !off) off = graniteEvent.addEventListener("backEvent", { onEvent: back, onError: () => {} });
  };
  new MutationObserver(sync).observe($("start"), { attributes: true, attributeFilter: ["hidden"] });
  sync(); // 공유 링크(#result-…)로 들어오면 처음부터 결과 화면이에요
  addEventListener("pagehide", () => off?.());
});
