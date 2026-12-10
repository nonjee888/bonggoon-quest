// @ts-check
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

// Answer index per question: 0=A 산책, 1=B 마실, 2=C 소파, 3=D 보디가드
const TYPES = [
  { pick: 0, key: "w", name: "산책 메이트형" },
  { pick: 1, key: "n", name: "동네 마실 단짝형" },
  { pick: 2, key: "s", name: "소파 동지형" },
  { pick: 3, key: "g", name: "든든한 보디가드형" },
];

async function playQuiz(page, pick) {
  await page.getByRole("button", { name: "▶ 산책 궁합 알아보기" }).click();
  for (let q = 0; q < 6; q++) {
    await expect(page.locator("#count")).toHaveText(`LV.${q + 1}`);
    await page.locator("#opts .opt").nth(pick).click();
  }
  await expect(page.locator("#result")).toBeVisible();
}

for (const t of TYPES) {
  test(`퀴즈를 끝까지 하면 '${t.name}' 면허증이 나온다`, async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, t.pick);
    await expect(page.locator("#rType")).toHaveText(t.name);
    await expect(page.locator("#rPct")).toHaveText("100%");
    await expect(page.locator("#rDesc")).not.toBeEmpty();

    // 면허증 사진이 실제로 열리는지
    const bg = await page.locator("#rImg").evaluate((el) => el.style.backgroundImage);
    const src = bg.match(/url\("?(.*?)"?\)/)[1];
    const res = await page.request.get(src);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/jpeg");
  });
}

test("결과가 나오면 프로필 버튼은 숨고 결과 화면에 입양·인스타 버튼이 보인다", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#profileCta")).toBeVisible();
  await playQuiz(page, 0);
  await expect(page.locator("#profileCta")).toBeHidden();
  const result = page.locator("#result");
  await expect(result.getByRole("link", { name: "입양 신청서", exact: true })).toBeVisible();
  await expect(result.getByRole("link", { name: "인스타 DM으로 문의하기" })).toBeVisible();
  await expect(result.getByRole("button", { name: "면허증 이미지 저장하기" })).toBeVisible();
  await expect(result.getByRole("button", { name: /인스타 스토리/ })).toBeVisible();
  await expect(result.getByRole("button", { name: "카카오톡으로 공유하기" })).toBeVisible();

  await page.getByRole("button", { name: "↺ 테스트 다시 하기" }).click();
  await expect(page.locator("#quiz")).toBeVisible();
  await expect(page.locator("#profileCta")).toBeVisible();
});

test("면허증 이미지 저장: 다람쥐 로딩 후 [사진 저장하기]로 1080×1920 JPEG가 저장된다", async ({ page }) => {
  await page.goto("./");
  await playQuiz(page, 2);
  await page.getByRole("button", { name: "면허증 이미지 저장하기" }).click();
  await expect(page.locator("#loader")).toBeVisible();
  await expect(page.locator("#loaderMsg")).toHaveText("면허증을 만드는 중이에요...");

  const link = page.locator("#openExternal");
  await expect(link).toHaveText("사진 저장하기", { timeout: 15_000 });
  await expect(page.locator("#acorns")).toHaveText(""); // 완성 후 도토리 문구는 사라진다

  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe("bonggoon-license.jpg");
  const file = await download.path();
  const buf = fs.readFileSync(file);
  expect(buf.subarray(0, 2).toString("hex")).toBe("ffd8"); // JPEG
  const size = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = "data:image/jpeg;base64," + b64; await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, buf.toString("base64"));
  expect(size).toEqual([1080, 1920]);
});

test.describe("카카오톡 앱 안에서 열었을 때", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 KAKAOTALK 10.9.0" });

  test("저장하면 꾹 눌러 저장 화면과 [다른 브라우저로 열기]가 나온다", async ({ page }) => {
    // 처음 열 때 자동으로 다른 브라우저로 넘기는 동작은 테스트 브라우저에서 멈추므로, 이미 한 번 넘긴 상태로 시작해요
    await page.addInitScript(() => sessionStorage.setItem("ext", "1"));
    await page.goto("./");
    await playQuiz(page, 3);
    await page.getByRole("button", { name: "면허증 이미지 저장하기" }).click();
    await expect(page.locator("#readyImg")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#loaderMsg")).toContainText("꾹 눌러");
    const link = page.locator("#openExternal");
    await expect(link).toHaveText("다른 브라우저로 열기");
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^kakaotalk:\/\/web\/openExternal\?url=/);
    expect(decodeURIComponent(href)).toContain("?result=g-100"); // 넘어가도 같은 결과
  });
});

// ── 인스타그램 연결 ─────────────────────────────────────────────
// 실제 인스타 앱은 테스트할 수 없어서, 휴대폰 공유 창(navigator.share)을 가짜로 바꿔 무엇이 넘어가는지 확인해요.
test.describe("인스타 스토리에 올리기 (휴대폰 브라우저)", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__shared = [];
      navigator.canShare = (d) => !!(d && d.files && d.files.length);
      navigator.share = async (d) => { window.__shared.push(d.files.map((f) => ({ name: f.name, type: f.type, size: f.size }))); };
    });
  });

  test("[인스타그램으로 보내기]를 누르면 면허증 JPEG 한 장이 공유 창으로 넘어간다", async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, 0);
    await page.getByRole("button", { name: "인스타 스토리에 올리기" }).click();
    const btn = page.locator("#shareNow");
    await expect(btn).toHaveText("인스타그램으로 보내기", { timeout: 15_000 });
    await btn.click();
    await expect(page.locator("#loader")).toBeHidden();
    const shared = await page.evaluate(() => window.__shared);
    expect(shared).toHaveLength(1);
    expect(shared[0]).toEqual([expect.objectContaining({ name: "bonggoon-license.jpg", type: "image/jpeg" })]);
    expect(shared[0][0].size).toBeGreaterThan(20_000);
  });
});

test.describe("인스타 스토리에 올리기 (안드로이드 인스타그램 앱 안)", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 Instagram 350.0.0" });

  test("[크롬으로 열기]로 같은 결과를 크롬에서 열 수 있다", async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, 1);
    await page.getByRole("button", { name: "인스타 스토리에 올리기" }).click();
    await expect(page.locator("#readyImg")).toBeVisible({ timeout: 15_000 });
    const link = page.locator("#openExternal");
    await expect(link).toHaveText("크롬으로 열기");
    const href = await link.getAttribute("href");
    const host = new URL(page.url()).host + new URL(page.url()).pathname;
    expect(href).toBe(`intent://${host}?result=n-100#Intent;scheme=https;package=com.android.chrome;end`);
  });
});

test.describe("인스타 스토리에 올리기 (아이폰 인스타그램 앱 안)", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0" });

  test("꾹 눌러 저장 안내와 [인스타그램 열기](스토리 카메라) 링크가 나온다", async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, 1);
    await page.getByRole("button", { name: "인스타 스토리에 올리기" }).click();
    await expect(page.locator("#readyImg")).toBeVisible({ timeout: 15_000 });
    const link = page.locator("#openExternal");
    await expect(link).toHaveText("인스타그램 열기");
    await expect(link).toHaveAttribute("href", "instagram://story-camera");
  });
});

// ── 카카오톡 공유 ───────────────────────────────────────────────
// 카카오 SDK는 등록된 도메인에서만 작동해서, 테스트에서는 가짜 SDK로 바꿔 무엇을 보내는지 확인해요.
test.describe("카카오톡으로 공유하기", () => {
  test.beforeEach(async ({ page }) => {
    // 진짜 SDK는 무결성(SRI) 검사 때문에 바꿔치기할 수 없어서, 요청은 막고 가짜 Kakao를 미리 심어요
    await page.route("**/kakao_js_sdk/**", (route) => route.abort());
    await page.addInitScript(() => {
      window.__kakao = { uploads: [], sent: [] };
      window.Kakao = { _init:false, init(){ this._init=true; }, isInitialized(){ return this._init; },
        Share: {
          async uploadImage({ file }) { const f = file[0]; window.__kakao.uploads.push({ name:f.name, type:f.type, size:f.size });
            return { infos: { original: { url: "https://k.kakaocdn.net/test/license.jpg", width: 800, height: 800 } } }; },
          sendDefault(o) { window.__kakao.sent.push(o); } } };
    });
  });

  test("내 결과 면허증 이미지가 카톡 카드 썸네일로 들어간다", async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, 3);
    await page.getByRole("button", { name: "카카오톡으로 공유하기" }).click();
    const btn = page.locator("#shareNow");
    await expect(btn).toHaveText("카카오톡으로 보내기", { timeout: 15_000 });
    await btn.click();
    const k = await page.evaluate(() => window.__kakao);
    expect(k.uploads).toHaveLength(1);
    expect(k.uploads[0].type).toBe("image/jpeg");
    expect(k.sent).toHaveLength(1);
    const c = k.sent[0].content;
    expect(c.imageUrl).toBe("https://k.kakaocdn.net/test/license.jpg");
    expect(c.description).toContain("든든한 보디가드형");
    expect(c.description).toContain("100%");
    const pu = new URL(page.url()); expect(c.link.mobileWebUrl).toBe(pu.origin + pu.pathname + "?ref=kakao"); // 출처 꼬리표
  });
});

test("다른 브라우저로 넘어온 주소(#result-…)로 열면 같은 결과가 바로 보인다", async ({ page }) => {
  await page.goto("./#result-g-97");
  await expect(page.locator("#result")).toBeVisible();
  await expect(page.locator("#rType")).toHaveText("든든한 보디가드형");
  await expect(page.locator("#rPct")).toHaveText("97%");
  await expect(page.locator("#start")).toBeHidden();
});

test("브라우저로 넘어온 주소(?result=…)로 열어도 같은 결과가 보인다", async ({ page }) => {
  await page.goto("./?result=w-91");
  await expect(page.locator("#rType")).toHaveText("산책 메이트형");
  await expect(page.locator("#rPct")).toHaveText("91%");
});

test("#licenses 미리보기에 면허증 4장이 나온다", async ({ page }) => {
  await page.goto("./#licenses");
  await expect(page.locator("#preview .license")).toHaveCount(4);
});

test("화면 가로 스크롤이 생기지 않는다", async ({ page }) => {
  await page.goto("./");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("사진에 촬영 위치(GPS)·기기 정보가 없다", async () => {
  const dir = path.join(__dirname, "..", "img");
  const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|heic)$/i.test(f));
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(dir, f)).toString("latin1");
    expect(bytes, `${f}에 GPS 정보가 있어요`).not.toContain("GPS");
    expect(bytes.toLowerCase(), `${f}에 기기 정보가 있어요`).not.toMatch(/samsung|galaxy|iphone/);
  }
});

test("프로필 사진 캐러셀: [▶]로 넘기고 [◀]로 돌아온다", async ({ page }) => {
  await page.goto("./");
  const count = page.locator("#gCount");
  await expect(count).toHaveText(/^1 \/ \d+$/);
  const total = Number((await count.textContent()).split("/")[1]);
  expect(total).toBeGreaterThanOrEqual(10);
  await page.locator("#gPrev").click(); // 첫 장에서 이전 → 마지막 장
  await expect(count).toHaveText(`${total} / ${total}`);
  await page.locator("#gNext").click(); // 마지막 장에서 다음 → 첫 장
  await expect(count).toHaveText(`1 / ${total}`);
  await page.locator("#gNext").click();
  await expect(count).toHaveText(`2 / ${total}`);
  await page.locator("#gNext").click();
  await expect(count).toHaveText(`3 / ${total}`);
  await page.locator("#gPrev").click();
  await expect(count).toHaveText(`2 / ${total}`);
  // 모든 사진이 실제로 열리는지
  for (const src of await page.locator("#track img").evaluateAll((els) => els.map((e) => e.getAttribute("src")))) {
    expect((await page.request.get(src)).status(), src).toBe(200);
  }
});

test("시작 버튼 아래에 구분선이 있다", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#start .divider")).toBeVisible();
});

test("캐러셀은 가만히 두면 3초 뒤 다음 사진으로 넘어간다", async ({ page }) => {
  await page.goto("./");
  const count = page.locator("#gCount");
  await expect(count).toHaveText(/^1 \//);
  await expect(count).toHaveText(/^2 \//, { timeout: 5_000 });
});

test("홈 화면 바로가기 아이콘: manifest에 192·512 봉군이 아이콘이 있고 열린다", async ({ page }) => {
  await page.goto("./");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  const m = await res.json();
  const sizes = m.icons.map((i) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const i of m.icons) expect((await page.request.get(i.src)).status(), i.src).toBe(200);
});

test("면허증 유형 옆에 픽셀 봉군이 도장이 찍혀 있다", async ({ page }) => {
  await page.goto("./");
  await playQuiz(page, 0);
  const seal = page.locator("#result .info .seal");
  await expect(seal).toBeVisible();
  await expect(seal.locator("img")).toHaveJSProperty("complete", true);
  expect(await seal.locator("img").evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
});

test.describe("컴퓨터에서 인스타 스토리", () => {
  test.use({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" });

  test("[인스타 스토리로 이어서 하기]를 누르면 같은 결과로 가는 QR 코드가 나온다", async ({ page }) => {
    await page.goto("./");
    await playQuiz(page, 2);
    await page.getByRole("button", { name: "인스타 스토리로 이어서 하기", exact: true }).click();
    const box = page.locator("#qrBox");
    await expect(box).toBeVisible();
    await expect(box.locator("canvas, img").first()).toBeAttached();
    expect(await box.getAttribute("data-url")).toMatch(/\?result=s-100&ref=qr$/);
    await expect(page.locator("#loaderMsg")).toContainText("휴대폰 카메라");
  });
});

test("면허증이 완성돼도 [닫기] 전까지 봉군이 산책 애니메이션이 계속 움직인다", async ({ page }) => {
  await page.goto("./");
  await playQuiz(page, 0);
  await page.getByRole("button", { name: "면허증 이미지 저장하기" }).click();
  await expect(page.locator("#openExternal")).toHaveText("사진 저장하기", { timeout: 15_000 });
  const sq = page.locator("#sq");
  await expect(sq).toBeVisible();
  const a = await sq.evaluate((c) => c.toDataURL());
  await page.waitForTimeout(400);
  const b = await sq.evaluate((c) => c.toDataURL());
  expect(a).not.toBe(b); // 그림이 바뀌고 있다 = 계속 재생 중
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.locator("#loader")).toBeHidden();
});

test("면허증을 저장하면 스토리 링크 스티커용 테스트 링크가 자동 복사된다", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./");
  await playQuiz(page, 1);
  await page.getByRole("button", { name: "면허증 이미지 저장하기" }).click();
  await expect(page.locator("#openExternal")).toHaveText("사진 저장하기", { timeout: 15_000 });
  await expect(page.locator("#copyNote")).toBeVisible();
  await expect(page.locator("#copyNote")).toContainText("링크 스티커");
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  const pu = new URL(page.url());
  expect(clip).toBe(pu.origin + pu.pathname + "?ref=story");
});

// ── 영어 버전 ──────────────────────────────────────────────────
test.describe("한국어가 아닌 브라우저(영어)에서 열었을 때", () => {
  test.use({ locale: "en-US" });

  test("영어로 보이고, 면허증 저장 이미지까지 영어 / ?lang=ko 와 KO 버튼으로 한국어 전환", async ({ page }) => {
    const shots = process.env.EN_SHOTS; // 스크린샷이 필요하면 폴더 경로를 넘겨요
    await page.goto("./");
    await expect(page.locator("#go")).toHaveText("▶ Check our walk match");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle("Shy Bonggoon"); // 영어 앱 이름
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /봉군이/); // 크롤러용 메타는 한국어
    await expect(page.locator(".en-only").first()).toBeHidden(); // 결과 전이라 아직 숨은 결과 화면 안내
    await expect(page.locator("#profileCta .en-only")).toHaveText(/adoption form is written in Korean/);
    if (shots) await page.screenshot({ path: `${shots}/en-1-start.png` });

    await page.locator("#go").click();
    await expect(page.locator("#q")).toHaveText(/^Weekend morning/);
    for (let q = 0; q < 6; q++) await page.locator("#opts .opt").nth(3).click();
    await expect(page.locator("#rType")).toHaveText("Trusty Bodyguard");
    await expect(page.locator("#rFact")).toHaveText("Bonggoon fun fact · Scared of other dogs");
    await expect(page.locator("#result .en-only")).toBeVisible();
    if (shots) await page.locator("#result").screenshot({ path: `${shots}/en-2-result.png` });

    await page.getByRole("button", { name: "Save license image" }).click();
    const link = page.locator("#openExternal");
    await expect(link).toHaveText("Save photo", { timeout: 15_000 });
    const [d] = await Promise.all([page.waitForEvent("download"), link.click()]);
    if (shots) fs.copyFileSync(await d.path(), `${shots}/en-3-license.jpg`);

    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "한국어로 보기" }).click();
    await expect(page).toHaveURL(/[?&]lang=ko/);
    await expect(page.locator("#go")).toHaveText("▶ 산책 궁합 알아보기");
  });
});

test("?lang=en 이면 한국어 브라우저에서도 영어로 보인다", async ({ page }) => {
  await page.goto("./?lang=en");
  await expect(page.locator("#go")).toHaveText("▶ Check our walk match");
  await expect(page.locator("#langBtn")).toHaveText("KO");
});

test("봉군이 임보 일기: 처음 온 날 Day 1, 같은 날 다시 와도 그대로, 다른 날 오면 1편씩 열린다", async ({ page }) => {
  const visit = async (iso) => {
    await page.clock.setFixedTime(new Date(iso));
    await page.goto("./");
    await expect(page.locator("#diary")).toBeVisible();
  };
  const grid = page.locator("#dGrid");
  // 첫 방문: Day 1 + '새 일기' 표시, 썸네일 1칸만 열림
  await visit("2026-11-26T10:00:00+09:00");
  await expect(page.locator("#dDay")).toHaveText("D+54"); // 10월 4일이 D+1
  await expect(page.locator("#dMeta")).toHaveText("Day 1 · 10월 4일");
  await expect(page.locator("#dCap")).toHaveText("봉군이 임시보호 시작 🐕");
  await expect(page.locator("#dNew")).toBeVisible();
  await expect(page.locator("#dCount")).toHaveText("모은 일기 1 / 34");
  await expect(grid.locator("button")).toHaveCount(1);
  await expect(grid.locator("span")).toHaveCount(33);
  expect((await page.request.get(await page.locator("#dImg").getAttribute("src"))).status()).toBe(200);
  // 같은 날 다시 와도 그대로, '새 일기' 표시 없음
  await visit("2026-11-26T23:59:00+09:00");
  await expect(page.locator("#dMeta")).toHaveText("Day 1 · 10월 4일");
  await expect(page.locator("#dNew")).toBeHidden();
  // 한국 자정 직후(UTC로는 아직 26일) → 다음 날 → Day 2 공개
  await visit("2026-11-27T00:30:00+09:00");
  await expect(page.locator("#dMeta")).toHaveText("Day 2 · 10월 7일");
  await expect(page.locator("#dNew")).toBeVisible();
  await expect(page.locator("#dCount")).toHaveText("모은 일기 2 / 34");
  await expect(grid.locator("button")).toHaveCount(2);
  // 며칠 건너뛰고 와도 1편만
  await visit("2026-12-05T12:00:00+09:00");
  await expect(page.locator("#dMeta")).toHaveText("Day 3 · 10월 9일");
  // 모은 썸네일을 누르면 그 일기가 카드에 보여요, 캡션 없는 게시물은 날짜만
  await grid.getByRole("button", { name: "Day 1 일기 보기" }).click();
  await expect(page.locator("#dMeta")).toHaveText("Day 1 · 10월 4일");
  await expect(grid.getByRole("button", { name: "Day 1 일기 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#dDone")).toBeHidden();
});

test("봉군이 임보 일기: 캡션 없는 날은 날짜만, 다 모으면 완료 문구, 영어 화면", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("diary", JSON.stringify({ n: 35, last: "2000-01-01" })));
  await page.goto("./?lang=en");
  await expect(page.locator("#dMeta")).toHaveText("Day 34 · Nov 26");
  await expect(page.locator("#dCount")).toHaveText("Entries collected 34 / 34");
  await expect(page.locator("#dDone")).toBeVisible();
  await expect(page.locator("#dGrid span")).toHaveCount(0);
  await page.getByRole("button", { name: "Show Day 4", exact: true }).click();
  await expect(page.locator("#dCap")).toHaveText("Bonggoon on Oct 11");
});

test("봉군이 임보 일기: localStorage가 막혀도 에러 없이 Day 1", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); });
  await page.goto("./");
  await expect(page.locator("#dMeta")).toHaveText("Day 1 · 10월 4일");
  await expect(page.locator("#dCount")).toHaveText("모은 일기 1 / 34");
  await expect(page.locator("#go")).toBeVisible();
  expect(errors).toEqual([]);
});

test("큰 블록 사이 세로 간격은 첫 화면·결과 화면 모두 24px로 같다 (375px)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const gaps = (sels) => page.evaluate((sels) => {
    const r = sels.flatMap((s) => [...document.querySelectorAll(s)]).filter((e) => e.getClientRects().length)
      .map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return r.slice(1).map((x, i) => Math.round(x.top - r[i].bottom));
  }, sels);
  await page.goto("./");
  // 휴대폰: 제목 안내판은 사진 아래쪽에 겹쳐요 (아래 겹침 테스트). 나머지는 24px
  expect(await gaps([".hero > .sign", "#bondGo", "#go", "#diary", "#start > .divider", "#profile", "#faq", "footer.ground"])).toEqual(Array(7).fill(24));
  await playQuiz(page, 0);
  expect(await gaps(["#result > *", "#profile", "#faq", "footer.ground"])).toEqual(Array(8).fill(24)); // 다시 하기·처음 화면으로 포함
});

test("첫 화면: 제목 '봉군이랑 친해지기', 권유 문구, 친해지기가 첫 번째 주 버튼", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".hero h1")).toHaveText("봉군이랑 친해지기");
  await expect(page.locator(".hero .sign p")).toHaveText("봉군이를 살짝 쓰다듬어 볼래요?");
  const btns = page.locator("#start > .btn");
  await expect(btns.nth(0)).toHaveAttribute("id", "bondGo");
  await expect(btns.nth(1)).toHaveAttribute("id", "go");
  await expect(page.locator("#bondGo")).not.toHaveClass(/alt/); // 주 버튼
  await expect(page.locator("#go")).toHaveClass(/alt/);
  await expect(page.locator("body")).not.toContainText("게임");
  await page.goto("./?lang=en");
  await expect(page.locator(".hero h1")).toHaveText("Shy Bonggoon");
  await expect(page.locator(".hero .sign p")).toHaveText("Want to give Bonggoon a gentle pat?");
});

test("토스 빌드(dist) 첫 화면도 같은 제목·버튼 순서", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await page.goto("./dist/");
  await expect(page.locator(".hero h1")).toHaveText("봉군이랑 친해지기");
  await expect(page.locator("#start > .btn").first()).toHaveAttribute("id", "bondGo");
});

// 결과 → 처음 화면으로: 홈(친해지기·산책 궁합·임보 일기)이 다시 보이고 맨 위로, 궁합은 1번 문제부터 (웹·토스 dist, 한·영)
for (const [name, url, home, again, go] of [
  ["웹", "./", "← 처음 화면으로", "↺ 테스트 다시 하기", "▶ 산책 궁합 알아보기"],
  ["웹 영어", "./?lang=en", "← Back to home", "↺ Take the test again", "▶ Check our walk match"],
]) {
  test(`결과 화면 '처음 화면으로' (${name})`, async ({ page }) => {
    await page.goto(url);
    await page.getByRole("button", { name: go }).click();
    for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
    await expect(page.locator("#result")).toBeVisible();
    const b = page.getByRole("button", { name: home, exact: true });
    await expect(b).toBeVisible();
    await expect(b).toHaveClass("again"); // '다시 하기'와 같은 보조 버튼, 그 바로 아래 (주 버튼은 공유 쪽 그대로)
    await expect(page.locator("#result > :last-child")).toHaveId("home");
    await expect(page.locator("#result > :nth-last-child(2)")).toHaveText(again);
    await b.click();
    await expect(page.locator("#result")).toBeHidden();
    for (const s of ["#bondGo", "#go", "#diary", "#profileCta"]) await expect(page.locator(s)).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.getByRole("button", { name: go }).click();
    await expect(page.locator("#count")).toHaveText("LV.1");
  });
}

// 공유 링크로 들어와 '처음 화면으로' → 주소에서 결과만 지워서 새로고침해도 홈 (다른 꼬리표는 그대로)
for (const [url, home, left] of [
  ["./?result=w-94&ref=kakao", "← 처음 화면으로", /\/\?ref=kakao$/],
  ["./?lang=en#result-n-91", "← Back to home", /\/\?lang=en$/],
]) {
  test(`공유 링크 결과 → 처음 화면으로 → 새로고침해도 홈 (${url})`, async ({ page }) => {
    await page.goto(url);
    await expect(page.locator("#result")).toBeVisible(); // 공유 링크로 처음 들어오면 결과 그대로
    await page.getByRole("button", { name: home, exact: true }).click();
    await expect(page).toHaveURL(left);
    await page.reload();
    await expect(page.locator("#result")).toBeHidden();
    await expect(page.locator("#go")).toBeVisible();
  });
}

// MEET 카드: 웹은 인스타 DM 문의가 주 버튼(위), 입양 신청서가 보조(아래). 토스는 인스타를 숨기고 신청서가 주 버튼 + 글자 안내
const FORM = /docs\.google\.com\/forms/;
for (const [name, url, go, dm, desc, form] of [
  ["웹", "./", "▶ 산책 궁합 알아보기", "인스타 DM으로 문의하기", "궁합은 재미로 봐 주세요. 만남이 궁금하다면 인스타 DM으로 편하게 물어보세요.", "입양 신청서"],
  ["웹 영어", "./?lang=en", "▶ Check our walk match", "Ask on Instagram DM", "Please take the match score just for fun. Got questions about meeting him? Ask us anything by Instagram DM.", "Adoption form"],
]) {
  test(`결과 MEET 카드 버튼 순서 (${name})`, async ({ page }) => {
    await page.goto(url);
    await page.getByRole("button", { name: go }).click();
    for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
    const card = page.locator("#result .sign").filter({ hasText: "MEET" });
    await expect(card.locator("#meetDesc")).toHaveText(desc);
    const btns = card.locator(".btn");
    await expect(btns).toHaveCount(2);
    await expect(btns.nth(0)).toHaveText(dm);
    await expect(btns.nth(0)).toHaveAttribute("href", "https://www.instagram.com/im.bonggoon/");
    await expect(btns.nth(0)).not.toHaveClass(/alt/); // 주 버튼
    await expect(btns.nth(1)).toHaveText(form);
    await expect(btns.nth(1)).toHaveAttribute("href", FORM);
    await expect(btns.nth(1)).toHaveClass(/alt/);
  });
}

for (const [lang, url, desc, text, form] of [
  ["ko", "./dist/", "궁합은 재미로 봐 주세요. 진짜 인연은 입양 신청서에서 시작돼요.", "봉군이의 인스타그램 @im.bonggoon", "입양 신청서"],
  ["en", "./dist/?lang=en", "Please take the match score just for fun. The real connection starts with the adoption form.", "Bonggoon's Instagram @im.bonggoon", "Adoption form"],
]) {
  test(`토스 빌드(dist) MEET 카드: 인스타 숨김, 입양 신청서가 주 버튼 (${lang})`, async ({ page }) => {
    test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
    await page.goto(url);
    await page.locator("#go").click();
    for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
    const card = page.locator("#result .sign").filter({ hasText: "MEET" });
    await expect(card.locator("#meetDesc")).toHaveText(desc);
    await expect(card.locator('a[href*="instagram.com"]')).toBeHidden();
    const shown = card.locator(".btn:visible");
    await expect(shown).toHaveCount(1);
    await expect(shown).toHaveText(form);
    await expect(shown).not.toHaveClass(/alt/);
    await expect(card.locator("p.small").last()).toHaveText(text);
    expect(await card.innerText()).not.toContain("DM"); // 보이는 글자에 DM 유도 없음 (숨긴 링크 글자는 제외)
  });
}

// 앱인토스 심사: 토스 내비게이션 바 뒤로가기와 겹치는 자체 '← 처음 화면으로'(#home·#bBack)는 토스 번들에서만 숨기고,
// 토스 뒤로가기(graniteEvent backEvent)로 친해지기·질문·결과 → 첫 화면. 첫 화면에선 구독을 풀어 기본(미니앱 닫기)으로.
// 토스 브리지는 흉내 내요: ReactNativeWebView.postMessage로 구독 요청을 받고, nativeEmitter로 이벤트를 보내요.
test("웹: 결과·친해지기의 '처음 화면으로' 버튼이 보여요", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bondGo").click();
  await expect(page.locator("#bBack")).toBeVisible();
  await page.locator("#bBack").click();
  await page.locator("#go").click();
  for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
  await expect(page.locator("#home")).toBeVisible();
});

// 토스 브리지 흉내: 구독 요청을 모아 지금 살아 있는 backEvent 구독 id 목록(subs)과 뒤로가기 보내기(back)
async function tossBridge(page, url) {
  await page.addInitScript(() => {
    window.__msgs = []; window.__bridgeMethods__ = ["__subscribeAppEvent", "__unsubscribeAppEvent"];
    window.ReactNativeWebView = { postMessage: (m) => window.__msgs.push(JSON.parse(m)) };
  });
  await page.goto(url);
  const subs = () => page.evaluate(() => {
    const on = new Set();
    for (const m of window.__msgs) if (m.type === "bridge") {
      const a = m.body.args[0];
      if (m.body.method === "__subscribeAppEvent" && a.method === "backEvent") on.add(a.subscriptionId);
      if (m.body.method === "__unsubscribeAppEvent") on.delete(a.subscriptionId);
    }
    return [...on];
  });
  const back = async () => {
    const ids = await subs();
    expect(ids, "뒤로가기 구독이 딱 1개여야 해요").toHaveLength(1);
    await page.evaluate((subscriptionId) => window.nativeEmitter.emit("postMessage/appsInTossEvent", { subscriptionId, kind: "event" }), ids[0]);
  };
  const atHome = async () => {
    await expect(page.locator("#start")).toBeVisible();
    for (const s of ["#bond", "#quiz", "#result"]) await expect(page.locator(s)).toBeHidden();
    await expect.poll(subs).toEqual([]); // 첫 화면: 구독 해제 → 토스 기본 뒤로가기(미니앱 닫기)
  };
  const one = () => expect.poll(async () => (await subs()).length).toBe(1);
  return { subs, back, atHome, one };
}

test("토스 빌드(dist): 자체 뒤로가기 버튼 숨김, 토스 뒤로가기로 첫 화면", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  const { subs, back, atHome, one } = await tossBridge(page, "./dist/");
  await expect.poll(subs).toEqual([]);

  // 친해지기
  await page.locator("#bondGo").click();
  await expect(page.locator("#bond")).toBeVisible();
  await expect(page.locator("#bBack")).toBeHidden();
  await one();
  await back(); await atHome();

  // 질문 중간 → 첫 화면, 다시 궁합은 1번부터
  await page.locator("#go").click();
  await one();
  await page.locator("#opts .opt").first().click();
  await one();
  await back(); await atHome();
  await page.locator("#go").click();
  await expect(page.locator("#count")).toHaveText("LV.1");

  // 결과 (산책 로딩 3초 뒤)
  for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
  await expect(page.locator("#result")).toBeVisible({ timeout: 6000 });
  await expect(page.locator("#home")).toBeHidden();
  await expect(page.locator("#again")).toBeVisible(); // '다시 하기'는 뒤로가기가 아니라 그대로
  await one();
  // '테스트 다시 하기' → 질문 화면에서도 구독 그대로 1개, 뒤로가기 → 첫 화면
  await page.locator("#again").click();
  await expect(page.locator("#quiz")).toBeVisible();
  await one();
  await back(); await atHome();
  await expect(page.locator("#profileCta")).toBeVisible();
});

test("토스 빌드(dist): 공유 링크(#result-)로 바로 결과 → 뒤로가기로 첫 화면", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  const { back, atHome, one } = await tossBridge(page, "./dist/#result-w-94");
  await expect(page.locator("#result")).toBeVisible();
  await one();
  await back(); await atHome();
});

test("토스 빌드(dist): 결과 만드는 로딩 중 뒤로가기는 무시, 결과가 그대로 떠요", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  const { back, one } = await tossBridge(page, "./dist/");
  await page.locator("#go").click();
  for (let q = 0; q < 6; q++) await page.locator("#opts .opt").first().click();
  await expect(page.locator("#loader")).toBeVisible();
  await one();
  await back();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => [i, picks.length]), "질문이 리셋되지 않았어요").toEqual([6, 6]);
  await expect(page.locator("#start")).toBeHidden();
  await expect(page.locator("#result")).toBeVisible({ timeout: 6000 });
  await expect(page.locator("#rType")).not.toBeEmpty();
  await one();
});

// 첫 화면 개선: 작은 휴대폰(토스 내비게이션 바를 뺀 높이)에서도 친해지기 버튼이 스크롤 없이 보여요
for (const [w, h] of [[360, 560], [375, 600]]) test(`${w}x${h}: 첫 화면에 친해지기 버튼이 다 보인다 (웹·토스 dist)`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  for (const url of ["./", ...(process.env.BASE_URL ? [] : ["./dist/"])]) {
    await page.goto(url);
    const b = await page.locator("#bondGo").boundingBox();
    expect(b.y + b.height, url).toBeLessThanOrEqual(h);
  }
});

// 유입 채널별 첫 화면 반응: 0-방문-<채널>(첫 화면 방문) · 0-행동-<채널>(첫 화면에서 처음 누름), 페이지당 한 번씩
// toss.js가 window.goatcounter를 덮어써도 count가 남게 setter로 붙여요
const gcSpy = (page) => page.addInitScript(() => {
  window.__trackTest = true; window.__ev = []; const count = (o) => window.__ev.push(o.path); let gc = { count };
  Object.defineProperty(window, "goatcounter", { configurable: true, get: () => gc, set: (v) => { gc = { ...v, count }; } });
});
const evs = (page) => page.evaluate(() => window.__ev.filter((p) => p.startsWith("event/0-")));
for (const [url, ch] of [["./?ref=kakao", "kakao"], ["./", "web"], ["./?ref=<b>x</b>", "bxb"]]) test(`채널 이벤트: ${url} → ${ch}`, async ({ page }) => {
  await gcSpy(page);
  await page.goto(url);
  await expect.poll(() => evs(page)).toEqual([`event/0-방문-${ch}`]);
  await page.locator("#go").click();
  await page.locator("#opts .opt").first().click(); // 질문 화면 누름은 첫 화면 행동이 아니에요
  expect(await evs(page)).toEqual([`event/0-방문-${ch}`, `event/0-행동-${ch}`]);
});
test("채널 이벤트: 토스 dist는 toss-<토스 진입 위치>, 공유 결과로 들어오면 방문 이벤트 없음", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await gcSpy(page);
  await page.goto("./dist/?host=appsInTossHost&referrer=all_tab.top_integrated_card");
  await expect.poll(() => evs(page)).toEqual(["event/0-방문-toss-top_integrated_card"]);
  await page.locator("#heroGo").click();
  expect(await evs(page)).toEqual(["event/0-방문-toss-top_integrated_card", "event/0-행동-toss-top_integrated_card"]);
  await page.goto("./dist/");
  await expect.poll(() => evs(page)).toEqual(["event/0-방문-toss"]);
  await page.goto("./dist/?result=w-91");
  await expect(page.locator("#result")).toBeVisible();
  await page.waitForLoadState("load");
  expect(await evs(page)).toEqual([]);
});

// 겹침: 안내판 윗변은 사진의 입 아래(원본 78%) ~ 이름표 위쪽 사이, 화면 폭이 .wrap 최대(480)를 넘어도 그대로
for (const w of [360, 412, 600, 699]) for (const lang of ["ko", "en"]) test(`${w}px ${lang}: 제목 안내판이 얼굴을 가리지 않는다`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto("./?lang=" + lang);
  // 원본은 정사각형, 휴대폰 사진은 11:10으로 아래쪽에 맞춰 잘라요 → 원본 기준 위치 = 잘린 윗부분(1 - 1/1.1) + 화면 위치 / 사진 폭
  const r = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(), img = b(".frame img"), sign = b(".hero > .sign");
    const y0 = img.top + 5, w = img.width - 10; // 사진 테두리 5px
    return { top: 1 - 1 / 1.1 + (sign.top - y0) / w}; });
  expect(r.top).toBeGreaterThan(0.78);
  expect(r.top).toBeLessThan(0.86);
});

// 실기기에서 사진이 액자 오른쪽 밖으로 10px 삐져나왔어요 (사진 테두리가 폭 바깥에 붙어서) → 사진은 액자 안쪽에 딱 맞아야 해요
for (const w of [360, 412, 1280]) test(`${w}px: 첫 화면 사진이 액자 밖으로 나가지 않는다`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto("./");
  const [f, i] = await page.evaluate(() => [".frame", ".frame img"].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  expect(i.left).toBeCloseTo(f.left + 4, 0);
  expect(i.right).toBeCloseTo(f.right - 4, 0);
});
