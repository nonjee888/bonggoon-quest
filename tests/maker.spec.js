// @ts-check
// 임보자 전용 홍보물 만들기 (?maker): 웹에서만 열림, 토스 dist·메뉴엔 없음, 통계 안 보냄, 틀 3가지 캔버스 크기와 캡션
const { test, expect } = require("@playwright/test");

const gc = (page) => page.addInitScript(() => { window.__trackTest = true; window.__ev = [];
  window.goatcounter = { count: (o) => window.__ev.push(o.path) }; });

// 캔버스에 쓴 글자를 기록하면서 틀 하나를 그려요 → { w, h, texts, png, qr: 그리는 동안 QR을 만든 횟수, right: 가장 오른쪽 글자 끝, font: 글자별 px }
// (홍보물은 폰 화면으로 보니 QR을 넣지 않아요 → 늘 0이어야 해요)
const render = (page, kind, k) => page.evaluate(async ([kind, k]) => {
  const seen = []; const f = CanvasRenderingContext2D.prototype.fillText, Q = window.QRCode; let qr = 0, right = 0; const font = {};
  // right: 가장 오른쪽 글자 끝 (사진 오른쪽 끝 1000px을 넘으면 글자가 넘친 거예요)
  CanvasRenderingContext2D.prototype.fillText = function (t, X, ...r) { seen.push(t); font[t] = parseInt(this.font.match(/(\d+)px/)[1]); right = Math.max(right, X + this.measureText(t).width); return f.call(this, t, X, ...r); };
  window.QRCode = function (...a) { qr++; return Q && new Q(...a); };
  try { const c = await buildPromo(kind, k);
    return { w: c.width, h: c.height, texts: seen, png: c.toDataURL("image/png").length, qr, right, font }; }
  finally { CanvasRenderingContext2D.prototype.fillText = f; window.QRCode = Q; }
}, [kind, k]);

test("?maker: 웹에서 열리고 다른 화면은 숨김, 통계는 보내지 않음", async ({ page }) => {
  await gc(page);
  await page.goto("./?maker");
  await expect(page.locator("#maker")).toBeVisible();
  for (const id of ["start", "profile", "faq", "quiz", "result", "bond"]) await expect(page.locator("#" + id)).toBeHidden();
  await expect(page.locator(".hero")).toBeHidden();
  await expect(page.locator("#mGrid button")).toHaveCount(await page.evaluate(() => DIARY.length)); // 잠금 없이 전부
  await expect(page.locator("#mGrid button")).toHaveCount(34);
  await page.locator("#mGrid button").first().click();
  await expect(page.locator("#mPick")).toHaveText("Day 1 · 봉군이 임시보호 시작 🐕");
  expect(await page.evaluate(() => [TRACK_ON, window.__ev.length, !!document.querySelector('script[src*="goatcounter"],script[src*="gc.zgo.at"]')])).toEqual([false, 0, false]);
});

test("?maker: 토스 dist에선 열리지 않고 첫 화면", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await page.goto("./dist/?maker");
  await expect(page.locator("#maker")).toBeHidden();
  await expect(page.locator("#start")).toBeVisible();
  await expect(page.locator("#profile")).toBeVisible();
});

test("첫 화면: 홍보물 만들기는 숨김, 어디에도 링크 없음", async ({ page }) => {
  for (const url of ["./", "./dist/"]) {
    if (url === "./dist/" && process.env.BASE_URL) continue;
    await page.goto(url);
    await expect(page.locator("#maker")).toBeHidden();
    await expect(page.locator("#start")).toBeVisible();
    await expect(page.locator('a[href*="maker"]')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.innerText)).not.toContain("홍보물");
  }
});

test("틀 3가지: 캔버스 크기, 고른 일기의 캡션·날짜, 프로필 사실·상태 배지, 저장 가능(오염 없음)", async ({ page }) => {
  await page.goto("./?maker");
  const card = await render(page, "card", 0);
  expect([card.w, card.h]).toEqual([1080, 1350]);
  expect(card.texts).toContain("봉군이 임시보호 시작 🐕");
  expect(card.texts).toEqual(expect.arrayContaining(["임보 일기 · Day 1", "10월 4일"])); // 주황 점 라벨 + 오른쪽 날짜
  expect(card.png).toBeGreaterThan(1000); // toDataURL이 막히지 않음 = 캔버스 오염 없음
  expect(card.qr).toBe(0); // QR 대신 글자 두 줄 (오너가 정한 문구)
  expect(card.texts).toEqual(expect.arrayContaining(["낯가리는 봉군이와 친해져 볼래요?", "프로필 링크에서 앱을 열어 보세요", "@im.bonggoon"]));
  expect(card.right).toBeLessThanOrEqual(1001);
  // 캡션은 하단 큰 줄보다 확실히 작게 (오너 의견)
  expect(card.font["봉군이 임시보호 시작 🐕"]).toBeLessThanOrEqual(card.font["낯가리는 봉군이와 친해져 볼래요?"] - 16);

  const story = await render(page, "story", 33);
  expect([story.w, story.h]).toEqual([1080, 1920]);
  expect(story.texts).toContain("운동많이된다");
  expect(story.qr).toBe(0); // 스토리는 QR·안내 없이 아래 링크 스티커 자리만
  expect(story.texts.join("")).not.toContain("프로필 링크");
  expect(story.texts).toEqual(expect.arrayContaining(["임보 일기 · Day 34", "11월 26일"]));
  expect(story.right).toBeLessThanOrEqual(1001);

  const prof = await render(page, "profile", 33);
  expect([prof.w, prof.h]).toEqual([1080, 1350]);
  // 흰 바탕 깔끔형 표지(pfc-1): 라벨 '입양 가족 모집', 제목 두 줄, 정보 줄(기존 사실 그대로) + @im.bonggoon
  for (const t of ["입양 가족 모집", "봉군이의", "평생 가족을 찾아요", "8살", "남아", "9.3kg", "중성화 완료", "@im.bonggoon"])
    expect(prof.texts).toContain(t);
  expect(prof.texts.indexOf("8살")).toBeLessThan(prof.texts.indexOf("남아")); // 나이 · 성별 · 몸무게 순
  expect(prof.texts.indexOf("남아")).toBeLessThan(prof.texts.indexOf("9.3kg"));
  expect(prof.qr).toBe(0);
  expect(prof.right).toBeLessThanOrEqual(1001);

  // 긴 캡션은 두 줄까지, 넘치면 말줄임
  const long = await render(page, "card", await page.evaluate(() => DIARY.findIndex((d) => d[0] === "d11")));
  const full = "미안해 널 데리고 들어갈순없었어 봉구나 · 근데 너무 하찮아서 구ㅏ엽다...";
  const caps = long.texts.filter((t) => t.length > 1 && full.includes(t.replace(/…$/, "")));
  expect(caps.join(" ")).toBe(full); // 두 줄에 캡션 전체
  expect(long.right).toBeLessThanOrEqual(1001);
  // 그보다 길면 두 줄까지만, 끝은 말줄임
  const cut = await page.evaluate(() => { const x = document.createElement("canvas").getContext("2d"); x.font = "700 50px 'Gothic A1'";
    return wrapText(x, "가나다라마바사 ".repeat(30).trim(), 888, 2); });
  expect(cut.length).toBe(2);
  expect(cut[1].endsWith("…")).toBe(true);
  // 캡션 없는 일기는 일기 카드와 같은 '○월 ○일의 봉군이'
  const empty = await render(page, "card", await page.evaluate(() => DIARY.findIndex((d) => d[0] === "d04")));
  expect(empty.texts).toContain("10월 11일의 봉군이");
});

test("3단계 흐름: 틀 고르고 만들기 → 저장(PC 다운로드), 스토리 버튼은 스토리 틀에서만", async ({ page, isMobile }) => {
  await page.goto("./?maker");
  await page.locator("#mGrid button").nth(33).click();
  await page.locator("#mNext").click();
  await expect(page.locator("#mStep2")).toBeVisible();
  await expect(page.locator("#mPrev canvas")).toHaveCount(1);
  expect(await page.locator("#mPrev canvas").evaluate((c) => [c.width, c.height])).toEqual([1080, 1350]);
  await page.getByRole("button", { name: "스토리" }).click();
  await expect.poll(() => page.locator("#mPrev canvas").evaluate((c) => c.height)).toBe(1920);
  await page.locator("#mMake").click();
  await expect(page.locator("#mStep3")).toBeVisible();
  await expect(page.locator("#mStory")).toBeVisible();
  await expect.poll(() => page.locator("#mImg").evaluate((i) => i.naturalHeight)).toBe(1920);
  await page.locator("#mBack2").click();
  await page.getByRole("button", { name: "카드뉴스" }).click();
  await page.locator("#mMake").click();
  await expect(page.locator("#mStory")).toBeHidden();
  await page.locator("#mSave").click();
  await expect(page.locator("#loader")).toBeVisible();
  if (!isMobile) {
    await expect(page.locator("#openExternal")).toHaveAttribute("download", "bonggoon-promo.jpg");
    await expect(page.locator("#loaderMsg")).toHaveText("이미지가 완성됐어요! 아래 버튼을 눌러 저장해 주세요.");
  } else await expect(page.locator("#loaderMsg")).toContainText("이미지가 완성됐어요!");
});

test("?maker 방문 전후로 localStorage가 그대로 (일기 열림 수·새 일기 기준값·예전 follow·gc1:)", async ({ page }) => {
  await gc(page);
  await page.goto("./");
  const before = { diary: JSON.stringify({ n: 3, last: "2000-01-01" }), diaryNew: JSON.stringify({ base: 30, seen: 31 }),
    follow: JSON.stringify({ base: 20, seen: 20 }), bond: "{\"x\":1}" };
  await page.evaluate((b) => { localStorage.clear(); for (const [k, v] of Object.entries(b)) localStorage.setItem(k, v); }, before);
  await page.goto("./?maker");
  await expect(page.locator("#maker")).toBeVisible();
  await page.evaluate(() => trackOnce("3-공유-사람")); // 통계가 꺼져 있으니 gc1: 키도 안 써요
  const after = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  expect(after).toEqual(before);
  expect(await page.evaluate(() => window.__ev)).toEqual([]);
});

test("?maker&result=… : 결과 화면 코드는 돌지 않고 홍보물 만들기만", async ({ page }) => {
  for (const url of ["./?maker&result=w-94", "./?maker#result-s-97", "./?maker#bond", "./?maker#licenses"]) {
    await page.goto(url);
    await expect(page.locator("#maker")).toBeVisible();
    for (const id of ["result", "bond", "preview", "start"]) await expect(page.locator("#" + id)).toBeHidden();
    expect(await page.evaluate(() => [lastResult, $("rType").textContent, $("preview").innerHTML])).toEqual(["", "", ""]);
  }
});

test("?maker&lang=en: 영어 화면과 영어 캡션·날짜", async ({ page }) => {
  await page.goto("./?maker&lang=en");
  await expect(page.locator("#maker h2")).toHaveText("Make a promo image");
  await page.locator("#mGrid button").first().click();
  await expect(page.locator("#mPick")).toHaveText("Day 1 · Day one of fostering Bonggoon 🐕");
  await page.locator("#mNext").click();
  await expect(page.getByRole("button", { name: "Profile" })).toBeVisible();
  const card = await render(page, "card", 0);
  expect(card.texts).toEqual(expect.arrayContaining(["Day one of fostering Bonggoon 🐕", "Foster diary · Day 1", "Oct 4", "Want to make friends with shy Bonggoon?", "Open the app via the link in bio"]));
  expect(card.right).toBeLessThanOrEqual(1001);
  const prof = await render(page, "profile", 0);
  expect(prof.texts).toEqual(expect.arrayContaining(["Looking for a family", "Bonggoon is looking", "for a forever family", "8 yrs", "Male", "Neutered"]));
  expect(prof.right).toBeLessThanOrEqual(1001);
});

test("토스 dist: MAKER가 빌드에서 false로 고정 (toss.js가 안 떠도 ?maker 안 열림)", async ({ page, request }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  const html = await (await request.get("./dist/index.html")).text();
  expect(html).toContain("const MAKER = false;");
  expect(html).not.toContain('has("maker")');
  await page.route(/\/dist\/toss\.js$/, (r) => r.abort());
  await page.goto("./dist/?maker");
  await expect(page.locator("#maker")).toBeHidden();
  await expect(page.locator("#start")).toBeVisible();
});

test("QR 라이브러리를 못 불러와도 홍보물은 그대로 만들어져요 (QR을 쓰지 않음)", async ({ page }) => {
  await page.route(/qrcode\.min\.js/, (r) => r.abort());
  await page.goto("./?maker");
  await page.locator("#mNext").click();
  await page.locator("#mMake").click();
  await expect(page.locator("#mStep3")).toBeVisible();
  await expect.poll(() => page.locator("#mImg").evaluate((i) => i.naturalHeight)).toBe(1350);
});

test("일반 페이지 trackOnce: 두 번 불러도 이벤트 1번, gc1: 키 기록", async ({ page }) => {
  await gc(page);
  await page.goto("./");
  await page.evaluate(() => { localStorage.removeItem("gc1:테스트-사람"); window.__ev.length = 0; trackOnce("테스트-사람"); trackOnce("테스트-사람"); });
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/테스트-사람"]);
  expect(await page.evaluate(() => localStorage.getItem("gc1:테스트-사람"))).toBe("1");
});

test("일반 페이지 trackOnce: 저장소가 막혀도 페이지에서 한 번만", async ({ page }) => {
  await gc(page);
  await page.addInitScript(() => {
    const no = () => { throw new DOMException("blocked", "SecurityError"); };
    Storage.prototype.getItem = no; Storage.prototype.setItem = no; Storage.prototype.removeItem = no;
  });
  await page.goto("./");
  await page.evaluate(() => { window.__ev.length = 0; trackOnce("테스트-사람"); trackOnce("테스트-사람"); });
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/테스트-사람"]);
});

test("입양 프로필 라벨·제목은 ADOPT_STATUS를 따라요", async ({ page }) => {
  const want = { waiting: ["입양 가족 모집", "봉군이의", "평생 가족을 찾아요"], talking: ["지금 상담 중이에요", "봉군이의", "평생 가족을 찾아요"],
    adopted: ["가족을 만났어요", "봉군이가", "가족을 만났어요"] };
  for (const st of Object.keys(want)) {
    await page.unrouteAll();
    await page.route(/\/(index\.html)?\?maker$/, async (route) => {
      const res = await route.fetch(); const body = await res.text();
      await route.fulfill({ response: res, body: body.replace('const ADOPT_STATUS = "waiting";', `const ADOPT_STATUS = "${st}";`) });
    });
    await page.goto("./?maker");
    const prof = await render(page, "profile", 33);
    expect(prof.texts).toEqual(expect.arrayContaining(want[st]));
    if (st === "adopted") expect(prof.texts).not.toContain("평생 가족을 찾아요");
  }
});
