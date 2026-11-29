// @ts-check
// 임보 일기 큰 사진 → 그 날짜 인스타 게시물 (새 탭). 게시물을 모르는 일기는 링크 없음, 토스 미니앱도 링크 없음.
const { test, expect } = require("@playwright/test");

const D1 = "https://www.instagram.com/p/DeEJnxuTKGf/"; // Day 1 (10-04 '봉군이 임시보호 시작')

// 인스타에 실제로 접속하지 않게 막고, 열린 주소만 기록해요
async function fakeInsta(context) {
  const opened = [];
  await context.route("**://www.instagram.com/**", (r) => { opened.push(r.request().url()); r.fulfill({ body: "ok" }); });
  return opened;
}

test("Day 1: 사진 아래 '인스타에서 보기 →', 사진·글자 모두 그 게시물을 새 탭으로 + 통계", async ({ page, context }) => {
  const opened = await fakeInsta(context);
  await page.addInitScript(() => { window.__trackTest = true; window.__ev = []; window.goatcounter = { count: (o) => window.__ev.push(o.path) }; });
  await page.goto("./");
  const ln = page.locator("#dInsta");
  await expect(ln).toHaveText("인스타에서 보기 →");
  await expect(ln).toHaveAttribute("href", D1);
  await expect(ln).toHaveAttribute("target", "_blank");
  const [p1] = await Promise.all([page.waitForEvent("popup"), page.locator("#dImg").click()]);
  await p1.close();
  const [p2] = await Promise.all([page.waitForEvent("popup"), ln.click()]);
  await p2.close();
  expect(opened).toEqual([D1, D1]);
  // 일기 게시물 이벤트만 (입양관심 사람 수는 이번 범위 밖이라 안 보내요)
  expect(await page.evaluate(() => window.__ev)).toEqual(["event/4-일기인스타게시물", "event/4-일기인스타게시물"]);
});

test("게시물을 모르는 일기(캡션 없는 Day 4)는 링크 없음, 사진 눌러도 아무 일 없음", async ({ page, context }) => {
  const opened = await fakeInsta(context);
  await page.addInitScript(() => localStorage.setItem("diary", JSON.stringify({ n: 99, last: "2000-01-01" })));
  await page.goto("./");
  await page.locator("#dGrid").getByRole("button", { name: "Day 4 일기 보기" }).click();
  await expect(page.locator("#dInsta")).toBeHidden();
  await expect(page.locator("#dInsta")).not.toHaveAttribute("href", /./);
  await page.locator("#dImg").click();
  await page.locator("#dGrid").getByRole("button", { name: "Day 5 일기 보기" }).click(); // 다른 일기로 가면 다시 링크
  await expect(page.locator("#dInsta")).toHaveAttribute("href", "https://www.instagram.com/p/DeZL-PIk6Jo/");
  expect(opened).toEqual([]);
});

test("영어 화면 문구, 링크 위아래 간격 24px (375px)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./?lang=en");
  await expect(page.locator("#dInsta")).toHaveText("See it on Instagram →");
  await page.locator("#dImg").evaluate((im) => im.decode?.().catch(() => {}));
  await expect.poll(() => page.locator("#dImg").evaluate((im) => im.complete)).toBe(true);
  const g = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return [Math.round(r("#dInsta").top - r("#dImg").bottom), Math.round(r("#dMeta").top - r("#dInsta").bottom)];
  });
  expect(g).toEqual([24, 24]);
});

test("토스 빌드(dist): 일기 인스타 링크를 만들지 않음", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await page.goto("./dist/");
  await expect(page.locator("#dImg")).toBeVisible();
  await expect(page.locator("#dInsta")).toBeHidden();
  await expect(page.locator('a[href*="instagram.com/p/"]')).toHaveCount(0);
  await expect(page.locator("#dImg")).not.toHaveClass(/link/);
});
