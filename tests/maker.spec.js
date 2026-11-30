// @ts-check
// 임보자 전용 홍보물 만들기 (?maker): 웹에서만 열림, 토스 dist·메뉴엔 없음, 통계 안 보냄, 틀 3가지 캔버스 크기와 캡션
const { test, expect } = require("@playwright/test");

const gc = (page) => page.addInitScript(() => { window.__trackTest = true; window.__ev = [];
  window.goatcounter = { count: (o) => window.__ev.push(o.path) }; });

// 캔버스에 쓴 글자를 기록하면서 틀 하나를 그려요 → { w, h, texts, png }
const render = (page, kind, k) => page.evaluate(async ([kind, k]) => {
  const seen = []; const f = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { seen.push(t); return f.call(this, t, ...r); };
  try { const c = await buildPromo(kind, k); return { w: c.width, h: c.height, texts: seen, png: c.toDataURL("image/png").length }; }
  finally { CanvasRenderingContext2D.prototype.fillText = f; }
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
  expect(card.texts).toContain("Day 1 · 10월 4일");
  expect(card.texts).toContain("봉군이랑 친해지기");
  expect(card.png).toBeGreaterThan(1000); // toDataURL이 막히지 않음 = 캔버스 오염 없음

  const story = await render(page, "story", 33);
  expect([story.w, story.h]).toEqual([1080, 1920]);
  expect(story.texts).toContain("운동많이된다");

  const prof = await render(page, "profile", 33);
  expect([prof.w, prof.h]).toEqual([1080, 1350]);
  for (const t of ["가족을 기다려요", "안녕하세요, 저는 봉군이예요.", "8살", "9.3kg", "남아", "중성화를 마쳤고, 기본 케어가 가능해요.", "봉군이랑 친해지기"])
    expect(prof.texts).toContain(t);

  // 긴 캡션은 두 줄까지, 넘치면 말줄임
  const long = await render(page, "card", await page.evaluate(() => DIARY.findIndex((d) => d[0] === "d11")));
  const full = "미안해 널 데리고 들어갈순없었어 봉구나 · 근데 너무 하찮아서 구ㅏ엽다...";
  const caps = long.texts.filter((t) => t.length > 1 && full.includes(t.replace(/…$/, "")));
  expect(caps.join(" ")).toBe(full); // 두 줄에 캡션 전체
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
