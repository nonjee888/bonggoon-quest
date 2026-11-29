// @ts-check
// 봉군이 따라가기: 켜기/끄기, 새로 올라온 일기 '새 소식 N' 배지, 열면 읽음, 저장소 막혀도 OK, 영어
const { test, expect } = require("@playwright/test");

// 일기 개수는 페이지의 DIARY에서 읽어요. 한 번 열어 개수를 알아낸 뒤 저장값을 넣고 다시 열어요.
// follow의 base/seen, diary의 n 음수 = 끝에서 몇 개 앞 (예: -3 → 일기 수 - 3, 즉 따라간 뒤 3편이 새로 올라온 상황)
async function go(page, follow, diary = { n: 1, last: "2000-01-01" }, url = "./") {
  await page.goto(url);
  const t = await page.evaluate(() => DIARY.length);
  const r = (v) => (typeof v === "number" && v < 0 ? t + v : v);
  await page.evaluate(([f, d]) => {
    localStorage.clear(); localStorage.setItem("diary", JSON.stringify(d));
    if (f) localStorage.setItem("follow", JSON.stringify(f));
  }, [follow && { ...follow, base: r(follow.base), seen: r(follow.seen) }, { ...diary, n: r(diary.n) }]);
  await page.goto(url);
  return t;
}
const stored = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), k);

test("따라가기 누르면 따라가는 중, 다시 누르면 해제 (새로고침해도 유지)", async ({ page }) => {
  const t = await go(page, null);
  const b = page.locator("#dFollow");
  await expect(b).toHaveText("봉군이 따라가기");
  await expect(b).toHaveAttribute("aria-pressed", "false");
  await b.click();
  await expect(b).toHaveText("✓ 봉군이 따라가는 중");
  await expect(b).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dNews")).toBeHidden(); // 방금 따라가기 → 새 소식 없음
  expect(await stored(page, "follow")).toEqual({ base: t, seen: t });
  await page.reload();
  await expect(b).toHaveText("✓ 봉군이 따라가는 중");
  await b.click();
  await expect(b).toHaveText("봉군이 따라가기");
  expect(await stored(page, "follow")).toBeNull();
});

test("따라간 뒤 올라온 일기 수만큼 '새 소식 N', 바로 열리고 누르면 읽음", async ({ page }) => {
  const t = await go(page, { base: -3, seen: -3 }, { n: 2, last: "2000-01-01" });
  const badge = page.locator("#dNews");
  await expect(badge).toHaveText("새 소식 3");
  await expect(page.locator("#dNew")).toBeHidden(); // 배지가 있으면 '새 일기가 열렸어요'는 그 자리를 내줘요
  // 하루 1편(오늘 3편째) + 따라가기로 새 3편 = 6편 열림
  await expect(page.locator("#dGrid button")).toHaveCount(6);
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 6 / ${t}`);
  await badge.click();
  await expect(page.locator("#dMeta")).toHaveText(new RegExp(`^Day ${t - 2} · `)); // 새 일기 중 첫 편
  await expect(page.locator("#dGrid").getByRole("button", { name: `Day ${t - 2} 일기 보기` })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dGrid [aria-pressed=true]")).toHaveCount(1);
  await expect(badge).toBeHidden();
  await expect(page.locator("#dNew")).toBeVisible(); // 읽고 나면 오늘 열린 일기 표시가 돌아와요
  await page.reload();
  await expect(badge).toBeHidden();
  await expect(page.locator("#dGrid button")).toHaveCount(6);
});

test("새 썸네일을 눌러 열어도 읽음, 해제하면 그 자리에서 다시 그려짐", async ({ page }) => {
  const t = await go(page, { base: -1, seen: -1 }, { n: 2, last: "2000-01-01" });
  await expect(page.locator("#dNews")).toHaveText("새 소식 1");
  await page.locator("#dGrid").getByRole("button", { name: "Day 1 일기 보기" }).click(); // 옛 일기: 읽음 아님
  await expect(page.locator("#dNews")).toBeVisible();
  await page.locator("#dGrid").getByRole("button", { name: `Day ${t} 일기 보기` }).click();
  await expect(page.locator("#dNews")).toBeHidden();
  await page.locator("#dFollow").click(); // 해제 → 따라가기로 열린 칸은 바로 잠겨요
  await expect(page.locator("#dGrid button")).toHaveCount(3);
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 3 / ${t}`);
  await expect(page.locator("#dMeta")).toHaveText(/^Day 3 · /); // 보던 일기가 잠기면 열린 것 중 마지막
  await page.locator("#dFollow").click(); // 다시 켜면 그 시점부터 새로 (새 소식 없음, 그리드 그대로)
  await expect(page.locator("#dGrid button")).toHaveCount(3);
  await expect(page.locator("#dNews")).toBeHidden();
});

test("하루 1편이 따라가기 지점까지 오면 전부 모은 것으로, 해제하면 하루 1편 상태로 (저장값은 안 바뀜)", async ({ page }) => {
  const t = await go(page, { base: -3, seen: 0 }, { n: -4, last: "2000-01-01" }); // 오늘 1편 더 → t-3 = base
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 ${t} / ${t}`);
  await expect(page.locator("#dDone")).toBeVisible();
  expect((await stored(page, "diary")).n).toBe(t - 3); // 하루 1편 숫자만 저장, 따라잡은 '전부'는 저장 안 해요
  await page.locator("#dFollow").click();
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 ${t - 3} / ${t}`);
  await expect(page.locator("#dDone")).toBeHidden();
  await expect(page.locator("#dGrid span")).toHaveCount(3);
});

for (const bad of [{ base: "3", seen: 3 }, { base: 1.5, seen: 1 }, { base: -1, seen: 0 }, { base: 1e9, seen: 1e9 }, { base: 2 }, [1, 2], "x"]) {
  test(`손상된 follow 저장값은 무시: ${JSON.stringify(bad)}`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./");
    await page.evaluate((v) => localStorage.setItem("follow", JSON.stringify(v)), bad);
    await page.reload();
    await expect(page.locator("#dFollow")).toHaveText("봉군이 따라가기");
    await expect(page.locator("#dNews")).toBeHidden();
    await expect(page.locator("#dGrid button")).toHaveCount(1); // 하루 1편 규칙대로 (같은 날 다시 와서 Day 1 그대로)
    expect(errors).toEqual([]);
  });
}

test("영어 화면 (1개면 단수)", async ({ page }) => {
  await go(page, { base: -2, seen: -2 }, undefined, "./?lang=en");
  await expect(page.locator("#dFollow")).toHaveText("✓ Following Bonggoon");
  await expect(page.locator("#dNews")).toHaveText("2 new");
  await expect(page.locator("#dNews")).toHaveAttribute("aria-label", "See 2 new entries");
  await go(page, { base: -1, seen: -1 }, undefined, "./?lang=en");
  await expect(page.locator("#dNews")).toHaveAttribute("aria-label", "See 1 new entry");
  await page.locator("#dFollow").click();
  await expect(page.locator("#dFollow")).toHaveText("Follow Bonggoon");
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

test("localStorage가 막혀도 에러 없이 이번 방문 동안 따라가기, 사람 수는 한 번만", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
    window.__trackTest = true; window.__ev = []; window.goatcounter = { count: (o) => window.__ev.push(o.path) };
  });
  await page.goto("./");
  const b = page.locator("#dFollow");
  await b.click();
  await expect(b).toHaveText("✓ 봉군이 따라가는 중");
  await b.click(); await b.click(); await b.click();
  expect(await page.evaluate(() => window.__ev.filter((p) => p.includes("따라가기-사람")))).toEqual(["event/따라가기-사람"]);
  expect(errors).toEqual([]);
});

test("GoatCounter: 켜기 이벤트 + 사람 수는 기기당 한 번", async ({ page }) => {
  await page.addInitScript(() => { window.__trackTest = true; window.__ev = [];
    window.goatcounter = { count: (o) => window.__ev.push(o.path) }; });
  await page.goto("./");
  const b = page.locator("#dFollow");
  await b.click(); await b.click(); await b.click();
  expect(await page.evaluate(() => window.__ev.filter((p) => p.includes("따라가기"))))
    .toEqual(["event/따라가기-켜기", "event/따라가기-사람", "event/따라가기-끄기", "event/따라가기-켜기"]);
  await page.reload(); // 새로고침해도 사람 수는 다시 안 나가요 (기기 저장)
  await b.click();
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/따라가기-끄기"]);
});
