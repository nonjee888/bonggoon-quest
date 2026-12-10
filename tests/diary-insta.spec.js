// @ts-check
// 임보 일기 큰 사진 → 그 날짜 인스타 게시물 (새 탭). 글자 링크는 없음. 게시물을 모르는 일기는 링크 없음, 토스 미니앱도 링크 없음.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");

const D1 = "https://www.instagram.com/p/DeEJnxuTKGf/"; // Day 1 (10-04 '봉군이 임시보호 시작')

// 인스타에 실제로 접속하지 않게 막고, 열린 주소만 기록해요
async function fakeInsta(context) {
  const opened = [];
  await context.route("**://www.instagram.com/**", (r) => { opened.push(r.request().url()); r.fulfill({ body: "ok" }); });
  return opened;
}

test("Day 1: 큰 사진이 그 게시물을 새 탭으로 + 통계, '인스타에서 보기' 글자 링크는 없음", async ({ page, context }) => {
  const opened = await fakeInsta(context);
  await page.addInitScript(() => { window.__trackTest = true; window.__ev = []; window.goatcounter = { count: (o) => { if (!o.path.startsWith("event/0-")) window.__ev.push(o.path); } /* 채널 이벤트(0-)는 quest.spec에서 따로 */ }; });
  await page.goto("./");
  await expect(page.locator("#dInsta")).toHaveCount(0);
  await expect(page.locator("#diary")).not.toContainText("인스타에서 보기");
  // 큰 사진은 진짜 링크 (대리 클릭 아님): 새 탭, rel=noopener
  const photo = page.getByRole("link", { name: "10월 4일 게시물 인스타에서 보기" });
  await expect(photo).toHaveAttribute("href", D1);
  await expect(photo).toHaveAttribute("target", "_blank");
  await expect(photo).toHaveAttribute("rel", "noopener");
  await expect(photo.locator("#dImg")).toHaveCount(1);
  const [p1] = await Promise.all([page.waitForEvent("popup"), page.locator("#dImg").click()]);
  await p1.close();
  await photo.focus(); // 키보드로도 열려요
  const [p2] = await Promise.all([page.waitForEvent("popup"), page.keyboard.press("Enter")]);
  await p2.close();
  expect(opened).toEqual([D1, D1]);
  // 누를 때마다 일기 게시물 이벤트 1번씩 (입양관심 사람 수는 이번 범위 밖이라 안 보내요)
  expect(await page.evaluate(() => window.__ev)).toEqual(Array(2).fill("event/4-일기인스타게시물"));
});

test("게시물을 모르는 일기는 링크 없음, 사진 눌러도 아무 일 없음 (지금은 34편 모두 있어서 Day 4 주소를 빼고 확인)", async ({ page, context }) => {
  const opened = await fakeInsta(context);
  await page.route(/\/(index\.html)?(\?.*)?$/, async (route) => {
    const res = await route.fetch(); const body = (await res.text()).replace(/\n  d04: "[^"]*",/, "");
    await route.fulfill({ response: res, body });
  });
  await page.addInitScript(() => localStorage.setItem("diary", JSON.stringify({ n: 99, last: "2000-01-01" })));
  await page.goto("./");
  await page.locator("#dGrid").getByRole("button", { name: "Day 4 일기 보기" }).click();
  await expect(page.locator("#dPhotoLink")).toHaveCount(0); // 사진을 링크로 감싸지 않아요
  await page.locator("#dImg").click();
  await page.locator("#dGrid").getByRole("button", { name: "Day 5 일기 보기" }).click(); // 다른 일기로 가면 다시 링크
  await expect(page.locator("#dPhotoLink")).toHaveAttribute("href", "https://www.instagram.com/p/DeZL-PIk6Jo/");
  await expect(page.locator("#dPhotoLink #dImg")).toHaveCount(1);
  expect(opened).toEqual([]);
});

// 사진 아래 → 날짜 줄 간격 (사진이 링크로 감싸였든 아니든 24px)
const photoGap = async (page) => {
  await expect.poll(() => page.locator("#dImg").evaluate((im) => im.complete)).toBe(true);
  return page.evaluate(() => Math.round(document.querySelector("#dMeta").getBoundingClientRect().top - document.querySelector("#dImg").getBoundingClientRect().bottom));
};

test("영어 화면: 사진 링크 이름, 사진 아래 간격 24px (375px)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("./?lang=en");
  await expect(page.getByRole("link", { name: "See the Oct 4 post on Instagram" })).toHaveAttribute("href", D1);
  await expect(page.locator("#diary")).not.toContainText("See it on Instagram");
  expect(await photoGap(page)).toBe(24);
});

test("토스 빌드(dist): 일기 인스타 링크를 만들지 않음", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  // dist/는 테스트 서버가 뜰 때 node toss/build.mjs로 만들어요. 이미 떠 있던 서버를 다시 쓰면 옛 dist일 수 있어서,
  // 원본보다 오래됐으면 여기서 멈춰요 → 'node toss/build.mjs' 한 번 돌리고 다시 테스트해 주세요.
  const newer = (out, src) => fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs;
  expect(newer("dist/index.html", "index.html") && newer("dist/toss.js", "toss/entry.js"), "dist/가 옛날 것이에요: node toss/build.mjs 먼저").toBe(true);
  await page.goto("./dist/");
  await expect(page.locator("#dImg")).toBeVisible();
  await expect(page.locator('a[href*="instagram.com/p/"]')).toHaveCount(0);
  await expect(page.locator("#dPhotoLink")).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await photoGap(page)).toBe(24); // 링크 없는 사진도 아래 24px
});

// 토스 빌드: 일기 카드 맨 아래 인스타 안내 글자 (누를 수 없음, @im.bonggoon 줄바꿈 없음, 위 간격 24px). 웹엔 없음
for (const [lang, url, text] of [
  ["ko", "./dist/", "봉군이의 인스타그램 @im.bonggoon"],
  ["en", "./dist/?lang=en", "Bonggoon's Instagram @im.bonggoon"],
]) {
  test(`토스 빌드(dist): 일기 카드 맨 아래 인스타 안내 글자 (${lang})`, async ({ page }) => {
    test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(url);
    const last = page.locator("#diary > :last-child");
    await expect(last).toHaveText(text);
    await expect(last).toHaveJSProperty("tagName", "P");
    await expect(last.locator("a, button")).toHaveCount(0);
    await expect(last.locator("span")).toHaveCSS("white-space", "nowrap");
    const gap = await page.evaluate(() => {
      const kids = [...document.querySelectorAll("#diary > *")].filter((e) => e.offsetParent);
      const [a, b] = kids.slice(-2);
      return Math.round(b.getBoundingClientRect().top - a.getBoundingClientRect().bottom);
    });
    expect(gap).toBe(24);
    expect(await page.locator("#diary").innerText()).not.toContain("게임");
  });
}

test("웹: 일기 카드에 인스타 안내 글자 없음", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#diary")).not.toContainText("@im.bonggoon");
});
