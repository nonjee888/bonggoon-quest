// @ts-check
// 봉군이 따라가기: 켜기/끄기, 새로 올라온 일기 '새 소식 N' 배지, 열면 읽음, 저장소 막혀도 OK, 영어
const { test, expect } = require("@playwright/test");

const TOTAL = 34; // 지금 DIARY 개수
// 따라가기 켠 때 일기가 base개였다고 저장 → 그 뒤 올라온 TOTAL-base개가 새 소식
const seed = (page, follow, diary = { n: 1, last: "2000-01-01" }) => page.addInitScript(([f, d]) => {
  if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1");
  localStorage.setItem("diary", JSON.stringify(d)); if (f) localStorage.setItem("follow", JSON.stringify(f));
}, [follow, diary]);

test("따라가기 누르면 따라가는 중, 다시 누르면 해제 (새로고침해도 유지)", async ({ page }) => {
  await page.goto("./");
  const b = page.locator("#dFollow");
  await expect(b).toHaveText("🔔 봉군이 따라가기");
  await expect(b).toHaveAttribute("aria-pressed", "false");
  await b.click();
  await expect(b).toHaveText("✓ 봉군이 따라가는 중");
  await expect(b).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dNews")).toBeHidden(); // 방금 따라가기 → 새 소식 없음
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem("follow")))).toEqual({ base: TOTAL, seen: TOTAL });
  await page.reload();
  await expect(b).toHaveText("✓ 봉군이 따라가는 중");
  await b.click();
  await expect(b).toHaveText("🔔 봉군이 따라가기");
  expect(await page.evaluate(() => localStorage.getItem("follow"))).toBeNull();
});

test("따라간 뒤 올라온 일기 수만큼 '새 소식 N', 바로 열리고 누르면 읽음", async ({ page }) => {
  await seed(page, { base: 31, seen: 31 }, { n: 2, last: "2000-01-01" }); // 3편이 새로 올라온 상황
  await page.goto("./");
  const badge = page.locator("#dNews");
  await expect(badge).toHaveText("새 소식 3");
  // 하루 1편(오늘 3편째) + 따라가기로 새 3편 = 6편 열림
  await expect(page.locator("#dGrid button")).toHaveCount(6);
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 6 / ${TOTAL}`);
  await badge.click();
  await expect(page.locator("#dMeta")).toHaveText(/^Day 32 · /); // 새 일기 중 첫 편
  await expect(page.locator("#dGrid").getByRole("button", { name: "Day 32 일기 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dGrid [aria-pressed=true]")).toHaveCount(1);
  await expect(badge).toBeHidden();
  await page.reload();
  await expect(badge).toBeHidden();
  await expect(page.locator("#dGrid button")).toHaveCount(6);
});

test("새 썸네일을 눌러 열어도 읽음, 안 따라가면 배지 없음", async ({ page }) => {
  await seed(page, { base: 33, seen: 33 }, { n: 2, last: "2000-01-01" });
  await page.goto("./");
  await expect(page.locator("#dNews")).toHaveText("새 소식 1");
  await page.locator("#dGrid").getByRole("button", { name: "Day 1 일기 보기" }).click(); // 옛 일기: 읽음 아님
  await expect(page.locator("#dNews")).toBeVisible();
  await page.locator("#dGrid").getByRole("button", { name: "Day 34 일기 보기" }).click();
  await expect(page.locator("#dNews")).toBeHidden();
  await page.locator("#dFollow").click(); // 해제
  await expect(page.locator("#dNews")).toBeHidden();
});

test("하루 1편이 따라가기 지점까지 오면 전부 모은 것으로", async ({ page }) => {
  await seed(page, { base: 31, seen: TOTAL }, { n: 30, last: "2000-01-01" });
  await page.goto("./");
  await expect(page.locator("#dCount")).toHaveText(`모은 일기 ${TOTAL} / ${TOTAL}`);
  await expect(page.locator("#dDone")).toBeVisible();
});

test("영어 화면", async ({ page }) => {
  await seed(page, { base: 32, seen: 32 });
  await page.goto("./?lang=en");
  await expect(page.locator("#dFollow")).toHaveText("✓ Following Bonggoon");
  await expect(page.locator("#dNews")).toHaveText("2 new");
  await page.locator("#dFollow").click();
  await expect(page.locator("#dFollow")).toHaveText("🔔 Follow Bonggoon");
});

test("localStorage가 막혀도 에러 없이 이번 방문 동안 따라가기", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); });
  await page.goto("./");
  await page.locator("#dFollow").click();
  await expect(page.locator("#dFollow")).toHaveText("✓ 봉군이 따라가는 중");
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
});
