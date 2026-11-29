// 토스 미니앱 번들(dist/)에만 들어가요. GitHub Pages 사이트에는 이 파일이 없어서 아무 영향이 없어요.
import { openURL, getTossShareLink, share, graniteEvent, loadFullScreenAd, showFullScreenAd } from "@apps-in-toss/web-framework";

// 보상형 광고 그룹 ID. 지금은 문서의 테스트용 ID예요. 오너가 앱인토스 콘솔에서 보상형 광고 그룹을 만든 뒤 그 ID로 바꿔 주세요.
// 문서: "개발 단계에서는 반드시 테스트용 광고 ID", "운영 ID로 테스트하면 제재" (테스트 ID는 실제 광고·수익이 없어요)
const AD_GROUP_ID = "ait-ad-test-rewarded-id";
const AD_BONUS_PER_DAY = 1; // 광고로 늘릴 수 있는 친해지기 횟수, 하루 최대

// GoatCounter 유입 꼬리표: 미니앱 방문은 "toss"로 집계돼요 (?ref=kakao·qr·story 와 같은 자리)
window.goatcounter = { referrer: "toss" };
// 임보 일기 사진의 인스타 게시물 링크를 만들지 않게 해요 (본문 스크립트보다 먼저 실행돼요)
window.__toss = true;

// 앱인토스 정책: 공유 링크가 자사 웹사이트로 가면 안 되고(카톡·QR·스토리 링크 모두 github.io로 감),
// 자사 채널 이동 유도도 막혀 있어요 → 공유 묶음과 인스타 링크만 숨겨요. 문구는 그대로예요.
// 대신 결과 화면에 토스 공유(미니앱 링크) 버튼을 따로 붙여요 (아래).
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("kakao")?.closest(".sign")?.setAttribute("hidden", "");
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
    form.closest(".sign").append(instaText()); // 카드 맨 아래 (예전 인스타 버튼 자리)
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

// 웹뷰가 숫자·주소를 자동 링크로 바꾸지 않게 (위 안내 글자가 눌리지 않도록)
document.head.insertAdjacentHTML("beforeend", '<meta name="format-detection" content="telephone=no,email=no,address=no">');

// 새 창 링크(입양 신청서)는 미니앱 웹뷰 밖, 기기 브라우저로 열어요
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[target="_blank"]');
  if (!a || !window.ReactNativeWebView) return; // 토스 밖(로컬 브라우저)에선 평소처럼 새 창
  e.preventDefault();
  openURL(a.href).catch(() => {});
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
    } catch (e) {} // 공유 창을 닫거나 실패해도 조용히
  };
  document.querySelector("#result .license")?.after(b);
});

// 봉군이랑 친해지기 엔딩의 '친구에게 자랑하기': 웹(카카오톡) 대신 토스 공유 링크로. 토스 밖(로컬 브라우저)에선 숨겨요.
document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("bShare");
  if (!b) return;
  if (!window.ReactNativeWebView) { b.hidden = true; return; }
  const en = document.documentElement.lang === "en";
  b.onclick = async () => {
    window.track?.("친해지기-엔딩공유"); window.trackOnce?.("3-공유-사람");
    try {
      const link = await getTossShareLink("intoss://bonggoon-quest");
      await share({ message: (en
        ? "I got close to Bonggoon, an 8-year-old dog waiting for a family. Give it a try too!"
        : "가족을 기다리는 8살 봉군이와 친해졌어요. 봉군이랑 친해지기, 같이 해 봐요!") + "\n" + link });
    } catch (e) {}
  };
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

// 친해지기 '하루 5번'(BOND.DAY)을 다 쓰면 '광고 보고 1번 더 만나기' (토스에서만, 하루 AD_BONUS_PER_DAY번).
// 문서: developers-apps-in-toss.toss.im/documentation/common/monetization/iaa/interstitial-rewarded-ad.md
// - loadFullScreenAd로 미리 불러 두고('loaded' 받은 뒤에만 버튼), 누르면 showFullScreenAd
//   미리 불러오기는 오늘 2번 남았을 때부터 (AD_PRELOAD_LEFT). 친해지기만 잠깐 보고 나가는 방문마다 광고를 요청하지 않게,
//   그래도 남은 2번을 하는 동안 불러올 시간(토스 애즈 1~2초, 애드몹 5~20초)은 있게요. 늦게 오면 그때 버튼이 나와요
// - 보상은 'userEarnedReward' 이벤트에서만 (누르기만 하거나 'dismissed'로는 주지 않아요). 누른 날과 같은 날일 때만 1번 추가
// - 'dismissed' 뒤에 보상이 올 수도 있어서 2초 더 듣고 정리해요
// - 실패: '광고를 불러오지 못했어요', 끝까지 안 보고 닫기: '광고를 끝까지 보지 않았어요'. 버튼은 숨기고, 날짜가 바뀌면 다시 시도해요
// - 뒤로가기는 막지 않아요 (위 backEvent 처리 그대로). 사운드: 이 미니앱엔 소리가 없어서 멈췄다 재개할 게 없어요
// B·BOND·bLoad·bRender·bSave·track은 index.html 전역이에요. 하루 보상 횟수는 B.adDay·B.adN에 같이 저장돼요.
const AD_PRELOAD_LEFT = 2;
const AD_LATE_MS = 2000;
const AD_LOAD_TIMEOUT_MS = 60000;
document.addEventListener("DOMContentLoaded", () => {
  const render = window.bRender;
  if (!window.ReactNativeWebView || typeof render !== "function") return;
  let ok = false;
  try { ok = loadFullScreenAd.isSupported() && showFullScreenAd.isSupported(); } catch (e) {} // 옛 토스 앱엔 상수가 없어요
  if (!ok) return;
  const $ = (id) => document.getElementById(id);
  const en = document.documentElement.lang === "en";
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn alt"; b.id = "bAd"; b.hidden = true;
  b.style.marginTop = "10px"; // 카드 안 간격 14px + 10px = 행동 버튼과 24px 떨어져요
  b.textContent = en ? "Watch an ad for one more visit" : "광고 보고 1번 더 만나기";
  $("bActs").after(b);
  // "" → loading → ready → showing → done. done·showing은 정한 날(stDay)이 지나면 풀어요
  // (백그라운드로 날짜를 넘긴 경우, 'dismissed'가 안 오는 안드로이드 5.255.0)
  let st = "", stDay = "";
  const set = (s) => { st = s; stDay = B.day; };
  const used = () => (B.adDay === B.day ? B.adN | 0 : 0);
  const sync = () => {
    if ((st === "done" || st === "showing") && stDay !== B.day) st = "";
    const can = !$("bond").hidden && used() < AD_BONUS_PER_DAY;
    if (can && !st && BOND.DAY - B.n <= AD_PRELOAD_LEFT) {
      set("loading");
      let off = null;
      const end = (s) => { if (st !== "loading") return; clearTimeout(t); off?.(); set(s); sync(); };
      // 응답이 없으면 문서의 최대 네트워크 타임아웃(60초) 뒤 포기해요. done은 날짜가 바뀌면 풀려요
      const t = setTimeout(() => end("done"), AD_LOAD_TIMEOUT_MS);
      const u = loadFullScreenAd({ options: { adGroupId: AD_GROUP_ID },
        onEvent: (e) => { if (e.type === "loaded") end("ready"); },
        onError: () => end("done") });
      off = typeof u === "function" ? u : null;
      if (st !== "loading") off?.(); // 이벤트가 동기로 와서 이미 끝났으면 바로 해제
    }
    b.hidden = !(can && st === "ready" && B.n >= BOND.DAY && $("bChoice").hidden);
  };
  window.bRender = (msg) => { render(msg); sync(); };
  b.onclick = () => {
    if (st !== "ready") return;
    set("showing"); b.hidden = true;
    track("친해지기-광고버튼");
    const day = B.day;
    let got = false, off = () => {};
    const fail = (msg) => { if (got || st !== "showing") return; set("done"); render(msg); sync(); };
    const failShow = () => { off(); fail(en ? "Couldn't load the ad. See you tomorrow" : "광고를 불러오지 못했어요. 내일 또 만나요"); };
    off = showFullScreenAd({ options: { adGroupId: AD_GROUP_ID },
      onEvent: (e) => {
        if (e.type === "userEarnedReward") {
          if (got) return;
          got = true; track("친해지기-광고보상");
          if (st === "showing") set("done"); // bLoad 전에: 보는 중 날짜가 바뀌었으면 stDay가 어제로 남아 새 날엔 다시 불러와요
          setTimeout(() => off(), AD_LATE_MS); // 'dismissed'가 안 오는 안드로이드 5.255.0도 정리돼요
          bLoad(); // 오늘 날짜로 맞춰요. 보는 중에 날짜가 바뀌었으면 새 날 보너스는 건드리지 않아요
          if (B.day === day) { B.adN = used() + 1; B.adDay = day; B.n = Math.max(0, B.n - 1); bSave(); }
          render(B.day === day ? (en ? "You can see Bonggoon one more time today" : "오늘 봉군이를 1번 더 만날 수 있어요") : undefined);
          sync();
        } else if (e.type === "dismissed") {
          setTimeout(() => { off(); fail(en ? "The ad didn't finish. See you tomorrow" : "광고를 끝까지 보지 않았어요. 내일 또 만나요"); }, AD_LATE_MS);
        } else if (e.type === "failedToShow") failShow();
      },
      onError: failShow });
    if (st !== "showing" && !got) off(); // 실패가 동기로 와서 이미 끝났으면 바로 해제
  };
});
