// @ts-check
// 임보 홍보 키트 (kit/): 입력 → 이미지 3가지 + 게시글 3가지, 사진은 기기 밖으로 안 나감, 토스 dist엔 없음
const { test, expect } = require("@playwright/test");
const path = require("path");

const PHOTO = path.join(__dirname, "..", "img", "gal-03.jpg");
const fill = async (page, v) => { for (const [k, val] of Object.entries(v)) await page.locator("#" + k).fill(val); };
const DOG = { name: "콩", age: "3살", weight: "6kg", traits: "산책을 좋아해요\n차를 잘 타요", region: "서울 마포구", handle: "kong.foster" };

// 캔버스에 쓴 글자를 기록하면서 틀 하나를 그려요
const render = (page, kind) => page.evaluate(async (kind) => {
  const seen = []; const f = CanvasRenderingContext2D.prototype.fillText; let right = 0;
  CanvasRenderingContext2D.prototype.fillText = function (t, X, ...r) { seen.push(t); right = Math.max(right, X + this.measureText(t).width); return f.call(this, t, X, ...r); };
  try { const img = document.querySelector("#thumbs img"); const p = img ? new Image() : null;
    if (p && img) { p.src = img.src; await p.decode(); }
    const c = await drawKit(kind, data(), p);
    return { w: c.width, h: c.height, texts: seen, png: c.toDataURL("image/png").length, right }; }
  finally { CanvasRenderingContext2D.prototype.fillText = f; }
}, kind);

test("키트: 입력하면 게시글 3가지가 사실만으로 채워지고 조사가 받침에 맞음", async ({ page }) => {
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#sex").selectOption("여아");
  await page.locator("#neutered").selectOption("완료");
  const insta = await page.locator("#tInsta").inputValue();
  expect(insta).toContain("콩이 평생 가족을 기다려요."); // 받침 있음 → 이
  expect(insta).toContain("🐾 3살 · 여아 · 6kg · 중성화 완료");
  expect(insta).toContain("💌 입양 문의: 인스타 DM @kong.foster"); // @ 자동으로 붙임
  expect(insta).toContain("#콩");
  expect(insta).not.toMatch(/\n{3,}/);
  const post = await page.locator("#tPost").inputValue();
  expect(post.split("\n")[0]).toBe("[입양 가족 모집] 서울 마포구 여아 3살 콩이 가족을 찾아요");
  expect(post).toContain("콩을 임시보호하고 있어요."); // 을
  expect(await page.locator("#tSheet").inputValue()).toContain("성격: 산책을 좋아해요, 차를 잘 타요");
  await page.locator("#name").fill("봉군이");
  await expect(page.locator("#tInsta")).toHaveValue(/^봉군이가 평생 가족을 기다려요\./); // 받침 없음 → 가
  // 신청 링크가 있으면 DM 대신 링크, http(s)가 아니면 무시
  await page.locator("#form").fill("javascript:alert(1)");
  await expect(page.locator("#tInsta")).toHaveValue(/인스타 DM/);
  await page.locator("#form").fill("https://forms.gle/abc");
  await expect(page.locator("#tInsta")).toHaveValue(/입양 신청: https:\/\/forms\.gle\/abc/);
  // 가족을 만났으면 문의 줄 없음
  await page.locator("#status").selectOption("adopted");
  await expect(page.locator("#tInsta")).toHaveValue(/^봉군이가 평생 가족을 만났어요/);
  await expect(page.locator("#tInsta")).not.toHaveValue(/입양 신청/);
  await expect(page.locator("#tSheet")).not.toHaveValue(/입양 신청/);
});

test("키트: 입력 안 한 사실은 쓰지 않음 (이름 없으면 글·저장 없음, 중성화 모름이면 안 씀)", async ({ page }) => {
  await page.goto("./kit/");
  await page.locator("#photos").setInputFiles(PHOTO);
  await expect(page.locator("#thumbs button")).toHaveCount(1);
  for (const id of ["tInsta", "tPost", "tSheet"]) await expect(page.locator("#" + id)).toHaveValue("");
  await expect(page.locator("[data-copy]:enabled")).toHaveCount(0);
  await expect(page.locator("#save")).toBeDisabled(); // 사진만 있고 이름이 없으면 저장 못 함
  await expect(page.locator("#noPhoto")).toBeVisible();
  await fill(page, DOG);
  await expect(page.locator("#save")).toBeEnabled();
  await expect(page.locator("[data-copy]:enabled")).toHaveCount(3);
  for (const id of ["tInsta", "tPost", "tSheet"]) await expect(page.locator("#" + id)).not.toHaveValue(/중성화/); // 모름
  await page.locator("#neutered").selectOption("미완료");
  await expect(page.locator("#tSheet")).toHaveValue(/중성화: 미완료/);
  await expect(page.locator("#tInsta")).not.toHaveValue(/중성화/); // 정보 줄엔 '완료'일 때만
});

test("키트: 영어 이름 조사, 인스타 주소 붙여 넣기", async ({ page }) => {
  await page.goto("./kit/");
  await fill(page, { ...DOG, name: "Ben", handle: "https://www.instagram.com/kong.foster/?hl=ko" });
  await expect(page.locator("#tInsta")).toHaveValue(/^Ben이 평생/);
  await expect(page.locator("#tInsta")).toHaveValue(/DM @kong\.foster\n/);
  await page.locator("#name").fill("Coco");
  await expect(page.locator("#tInsta")).toHaveValue(/^Coco가 평생/);
});

test("키트: 글을 고치는 순간 예전 이미지는 저장 못 함, 다시 그려지면 저장 가능", async ({ page }) => {
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#photos").setInputFiles(PHOTO);
  await expect(page.locator("#save")).toBeEnabled();
  await page.locator("#name").press("End");
  await page.locator("#name").pressSequentially("이");
  expect(await page.locator("#save").isDisabled()).toBe(true); // 기다리지 않고 바로 확인
  await expect(page.locator("#save")).toBeEnabled();
});

test("키트: 사진·글은 밖으로 안 나감 (자동 테스트에선 통계 스크립트도 없음)", async ({ page }) => {
  const sent = [], self = new URL(test.info().project.use.baseURL || "http://127.0.0.1/").hostname; // 배포 사이트 테스트면 그 주소
  page.on("request", (r) => { const u = new URL(r.url());
    if (r.method() !== "GET" || ![self, "fonts.googleapis.com", "fonts.gstatic.com"].includes(u.hostname) && !u.protocol.startsWith("blob") && !u.protocol.startsWith("data")) sent.push(r.method() + " " + r.url()); });
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#photos").setInputFiles(PHOTO);
  await expect(page.locator("#save")).toBeEnabled();
  await page.locator('.tabs [data-kind="card"]').click();
  await expect(page.locator("#save")).toBeEnabled();
  expect(sent).toEqual([]);
  expect(await page.locator('script[src*="gc.zgo.at"]').count()).toBe(0);
});

test("키트: 사진 넣기 전엔 저장 못 함, 넣으면 틀 3가지 크기·글자가 맞고 넘치지 않음", async ({ page }) => {
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#neutered").selectOption("완료");
  await expect(page.locator("#save")).toBeDisabled();
  await page.locator("#photos").setInputFiles([PHOTO, PHOTO]);
  await expect(page.locator("#thumbs button")).toHaveCount(2);
  await expect(page.locator("#save")).toBeEnabled();
  await expect(page.locator("#noPhoto")).toBeHidden();

  const p = await render(page, "profile");
  expect([p.w, p.h]).toEqual([1080, 1350]);
  expect(p.texts).toEqual(expect.arrayContaining(["입양 가족 모집", "콩의", "평생 가족을 찾아요", "3살", "6kg", "중성화 완료", "@kong.foster"]));
  expect(p.png).toBeGreaterThan(1000); // 내 사진을 그려도 캔버스 오염 없음 = 저장 가능
  expect(p.right).toBeLessThanOrEqual(1001);
  const c = await render(page, "card");
  expect([c.w, c.h]).toEqual([1080, 1350]);
  expect(c.texts).toEqual(expect.arrayContaining(["산책을 좋아해요", "콩이 가족을 기다려요", "입양 문의는 DM으로 주세요"])); // 한 줄 이야기가 없으면 첫 특징
  const s = await render(page, "story");
  expect([s.w, s.h]).toEqual([1080, 1920]);

  // 아주 긴 글도 사진 폭(1000px) 밖으로 넘치지 않음
  await fill(page, { name: "아주아주긴이름인강아지", story: "가".repeat(50), age: "열두 살 반쯤", weight: "12.5kg 정도" });
  for (const k of ["profile", "card", "story"]) expect((await render(page, k)).right).toBeLessThanOrEqual(1001);

  // 탭 바꾸면 미리보기 크기도 바뀜
  await page.locator('.tabs [data-kind="story"]').click();
  await expect.poll(() => page.evaluate(() => document.querySelector("#prev canvas")?.height)).toBe(1920);
});

test("키트: 저장(PC는 다운로드)·복사, 통계엔 이벤트 이름만, 입력한 글은 안 보냄", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "다운로드 흐름은 PC에서 확인");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => { window.__trackTest = true; window.__ev = []; window.goatcounter = { count: (o) => window.__ev.push(o.path) }; });
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#photos").setInputFiles(PHOTO);
  await expect(page.locator("#save")).toBeEnabled();
  const dl = page.waitForEvent("download");
  await page.locator("#save").click();
  expect((await dl).suggestedFilename()).toBe("콩-profile.jpg");
  await page.locator('[data-copy="tPost"]').click();
  await expect(page.locator("#toast")).toHaveText(/복사했어요/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await page.locator("#tPost").inputValue());
  const ev = await page.evaluate(() => window.__ev);
  expect(ev).toEqual(expect.arrayContaining(["event/kit-사진추가-사람", "event/kit-저장-profile", "event/kit-글복사-tPost"]));
  expect(ev.join(" ")).not.toMatch(/콩|마포|kong/);
});

test("키트: 입력한 글은 다시 열어도 남고, 사진은 남지 않음", async ({ page }) => {
  await page.goto("./kit/");
  await fill(page, DOG);
  await page.locator("#neutered").selectOption("완료");
  await page.locator("#photos").setInputFiles(PHOTO);
  await page.reload();
  await expect(page.locator("#name")).toHaveValue("콩");
  await expect(page.locator("#neutered")).toHaveValue("완료");
  await expect(page.locator("#tInsta")).toHaveValue(/콩이 평생 가족을/);
  await expect(page.locator("#thumbs button")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kit:v1"))).not.toMatch(/blob:|data:image/);
});

test("키트: 토스 dist엔 없음", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  expect((await page.goto("./dist/"))?.status()).toBe(200); // dist가 만들어져 있는데
  expect((await page.goto("./dist/kit/"))?.status()).toBe(404); // 키트는 없음
});
