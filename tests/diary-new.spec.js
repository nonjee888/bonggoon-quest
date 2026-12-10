// @ts-check
// 새 일기 배지 (모든 방문자 자동, 예전 '따라가기' 자리): 첫 방문은 배지 없음, 그 뒤 올라온 일기 수만큼 '새 일기 N',
// 바로 열림, 열면 읽음, 예전 따라가기 저장값("follow") 이어 쓰기, 저장소 막혀도 OK, 영어, GoatCounter '새일기-배지'
const { test, expect } = require("@playwright/test");

// 일기 개수는 페이지의 DIARY에서 읽어요. 한 번 열어 개수를 알아낸 뒤 저장값을 넣고 다시 열어요.
// nw의 base/seen, diary의 n 음수 = 끝에서 몇 개 앞 (예: -3 → 일기 수 - 3, 즉 처음 온 뒤 3편이 새로 올라온 상황)
async function go(page, nw, diary = { n: 1, last: "2000-01-01" }, url = "./", key = "diaryNew") {
  await page.goto(url);
  const t = await page.evaluate(() => DIARY.length);
  const r = (v) => (typeof v === "number" && v < 0 ? t + v : v);
  await page.evaluate(([f, d, key]) => {
    localStorage.clear(); localStorage.setItem("diary", JSON.stringify(d));
    if (f) localStorage.setItem(key, JSON.stringify(f));
  }, [nw && { ...nw, base: r(nw.base), seen: r(nw.seen) }, { ...diary, n: r(diary.n) }, key]);
  await page.goto(url);
  return t;
}
const stored = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), k);
const gc = (page) => page.addInitScript(() => { window.__trackTest = true; window.__ev = [];
  window.goatcounter = { count: (o) => { if (!o.path.startsWith("event/0-")) window.__ev.push(o.path); } /* 채널 이벤트(0-)는 quest.spec에서 따로 */ }; });

test("첫 방문: 배지 없음, 지금 일기 수를 기억, 따라가기 버튼 없음", async ({ page }) => {
  await gc(page);
  await page.goto("./");
  const t = await page.evaluate(() => DIARY.length);
  await expect(page.locator("#dNews")).toBeHidden();
  await expect(page.locator("#dNew")).toBeVisible(); // 첫날 '새 일기가 열렸어요'는 그대로
  await expect(page.locator("#dGrid button")).toHaveCount(1);
  expect(await stored(page, "diaryNew")).toEqual({ base: t, seen: t });
  await expect(page.locator("#dFollow")).toHaveCount(0);
  expect(await page.evaluate(() => window.__ev)).toEqual([]);
});

test("처음 온 뒤 올라온 일기 수만큼 '새 일기 N', 바로 열리고 누르면 읽음", async ({ page }) => {
  const t = await go(page, { base: -3, seen: -3 }, { n: 2, last: "2000-01-01" });
  const badge = page.locator("#dNews");
  await expect(badge).toHaveText("새 일기 3");
  await expect(badge).toHaveAttribute("aria-label", "새 일기 3편 보기");
  await expect(page.locator("#dNew")).toBeHidden(); // 배지가 있으면 '새 일기가 열렸어요'는 그 자리를 내줘요
  // 하루 1편(오늘 3편째) + 새 일기 3편 = 6편 열림
  await expect(page.locator("#dGrid button")).toHaveCount(6);
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 6 / ${t}`);
  await badge.click();
  await expect(page.locator("#dMeta")).toHaveText(new RegExp(`^Day ${t - 2} · `)); // 새 일기 중 첫 편
  await expect(page.locator("#dGrid").getByRole("button", { name: `Day ${t - 2} 일기 보기` })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dGrid [aria-pressed=true]")).toHaveCount(1);
  await expect(badge).toBeHidden();
  await expect(page.locator("#dNew")).toBeVisible(); // 읽고 나면 오늘 열린 일기 표시가 돌아와요
  expect(await stored(page, "diaryNew")).toEqual({ base: t - 3, seen: t });
  await page.reload();
  await expect(badge).toBeHidden();
  await expect(page.locator("#dGrid button")).toHaveCount(6); // 읽은 뒤에도 새 일기는 계속 열려 있어요
});

test("새 썸네일을 눌러 열어도 읽음, 옛 일기는 아님", async ({ page }) => {
  const t = await go(page, { base: -1, seen: -1 }, { n: 2, last: "2000-01-01" });
  await expect(page.locator("#dNews")).toHaveText("새 일기 1");
  await page.locator("#dGrid").getByRole("button", { name: "Day 1 일기 보기" }).click(); // 옛 일기: 읽음 아님
  await expect(page.locator("#dNews")).toBeVisible();
  await page.locator("#dGrid").getByRole("button", { name: `Day ${t} 일기 보기` }).click();
  await expect(page.locator("#dNews")).toBeHidden();
});

test("하루 1편이 처음 온 지점(base)까지 오면 전부 모은 것으로 (저장값은 하루 1편 숫자만)", async ({ page }) => {
  const t = await go(page, { base: -3, seen: 0 }, { n: -4, last: "2000-01-01" }); // 오늘 1편 더 → t-3 = base
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 ${t} / ${t}`);
  await expect(page.locator("#dDone")).toBeVisible();
  expect((await stored(page, "diary")).n).toBe(t - 3);
});

test("예전 따라가기 저장값(follow)은 이어 쓰고 키는 정리", async ({ page }) => {
  const t = await go(page, { base: -2, seen: -2 }, undefined, "./", "follow");
  await expect(page.locator("#dNews")).toHaveText("새 일기 2");
  expect(await stored(page, "diaryNew")).toEqual({ base: t - 2, seen: t - 2 });
  expect(await stored(page, "follow")).toBeNull();
});

test("둘 다 있으면 diaryNew 우선, diaryNew만 깨졌으면 follow 이어 쓰기", async ({ page }) => {
  await page.goto("./");
  const t = await page.evaluate(() => DIARY.length);
  const put = (v) => page.evaluate((v) => { localStorage.clear(); for (const k in v) localStorage.setItem(k, v[k]); }, v);
  await put({ diaryNew: JSON.stringify({ base: t - 1, seen: t - 1 }), follow: JSON.stringify({ base: t - 3, seen: t - 3 }) });
  await page.reload();
  await expect(page.locator("#dNews")).toHaveText("새 일기 1");
  expect(await stored(page, "follow")).toBeNull();
  for (const broken of ["{oops", JSON.stringify({ base: "x", seen: 1 })]) {
    await put({ diaryNew: broken, follow: JSON.stringify({ base: t - 3, seen: t - 3 }) });
    await page.reload();
    await expect(page.locator("#dNews")).toHaveText("새 일기 3");
    expect(await stored(page, "diaryNew")).toEqual({ base: t - 3, seen: t - 3 });
    expect(await stored(page, "follow")).toBeNull();
  }
});

for (const bad of[{ base: "3", seen: 3 }, { base: 1.5, seen: 1 }, { base: -1, seen: 0 }, { base: 1e9, seen: 1e9 }, { base: 2 }, [1, 2], "x"]) {
  test(`손상된 저장값은 첫 방문처럼: ${JSON.stringify(bad)}`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./");
    const t = await page.evaluate(() => DIARY.length);
    await page.evaluate((v) => localStorage.setItem("diaryNew", JSON.stringify(v)), bad);
    await page.reload();
    await expect(page.locator("#dNews")).toBeHidden();
    await expect(page.locator("#dGrid button")).toHaveCount(1); // 하루 1편 규칙대로 (같은 날 다시 와서 Day 1 그대로)
    expect(await stored(page, "diaryNew")).toEqual({ base: t, seen: t });
    expect(errors).toEqual([]);
  });
}

test("영어 화면 (1개면 단수)", async ({ page }) => {
  await go(page, { base: -2, seen: -2 }, undefined, "./?lang=en");
  await expect(page.locator("#dNews")).toHaveText("2 new");
  await expect(page.locator("#dNews")).toHaveAttribute("aria-label", "See 2 new entries");
  await go(page, { base: -1, seen: -1 }, undefined, "./?lang=en");
  await expect(page.locator("#dNews")).toHaveAttribute("aria-label", "See 1 new entry");
});

test("배지 위아래 간격 24px (375px)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await go(page, { base: -3, seen: -3 });
  const g = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return [Math.round(r("#dNews").top - r("#diary .th").bottom), Math.round(r("#dImg").top - r("#dNews").bottom)];
  });
  expect(g).toEqual([24, 24]);
});

test("localStorage가 막혀도 에러 없이, 배지 없음", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
  });
  await page.goto("./");
  await expect(page.locator("#dImg")).toBeVisible();
  await expect(page.locator("#dNews")).toBeHidden();
  expect(errors).toEqual([]);
});

test("GoatCounter: 배지가 보이면 '새일기-배지' 페이지당 한 번, 다 읽으면 안 보냄, 따라가기 이벤트 없음", async ({ page }) => {
  await gc(page);
  await go(page, { base: -2, seen: -2 });
  await page.locator("#dGrid").getByRole("button", { name: "Day 1 일기 보기" }).click(); // 배지를 다시 그려도 한 번
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/새일기-배지"]);
  await page.locator("#dNews").click(); // 읽음 → 배지 사라짐
  await page.reload();
  expect(await page.evaluate(() => window.__ev)).toEqual([]);
  await go(page, { base: -1, seen: -1 }); // 새 페이지에서 다시 보이면 또 한 번
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/새일기-배지"]);
});
