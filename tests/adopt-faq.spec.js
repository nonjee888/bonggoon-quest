// @ts-check
// 입양 상태(ADOPT_STATUS 3가지)와 자주 묻는 질문 — 웹·토스 dist
const { test, expect } = require("@playwright/test");

const BADGE = { waiting: ["가족을 기다려요", "Waiting for a family"], talking: ["지금 상담 중이에요", "Talking with a family now"], adopted: ["가족을 만났어요", "Found a family"] };

// index.html의 상수 한 줄을 바꿔서 보내요 (웹 ./ 와 토스 ./dist/ 모두)
async function withStatus(page, st) {
  await page.route(/\/(dist\/)?(index\.html)?(\?.*)?$/, async (route) => {
    const res = await route.fetch(); const body = await res.text();
    if (!body.includes('const ADOPT_STATUS = "waiting";')) throw new Error("ADOPT_STATUS 줄을 못 찾았어요");
    await route.fulfill({ response: res, body: body.replace('const ADOPT_STATUS = "waiting";', `const ADOPT_STATUS = "${st}";`) });
  });
}

for (const url of ["./", "./dist/"]) for (const st of ["waiting", "talking", "adopted"]) {
  test(`입양 상태 ${st} (${url})`, async ({ page }) => {
    test.skip(url !== "./" && !!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
    await withStatus(page, st);
    await page.goto(url);
    await expect(page.locator("#adoptBadge")).toHaveText(BADGE[st][0]);
    await expect(page.locator(".hero")).not.toContainText("가족을 찾고 있어요");
    await page.goto(url + "#result-w-94"); await page.reload();
    await expect(page.locator("#result")).toBeVisible();
    const meet = page.locator("#result .sign").filter({ hasText: "MEET" });
    await expect(meet.locator("#meetTalk")).toBeVisible({ visible: st === "talking" });
    await expect(meet.locator("#meetDone")).toBeVisible({ visible: st === "adopted" });
    await expect(page.locator("#meetForm")).toBeVisible({ visible: st !== "adopted" });
    if (st === "adopted") {
      await expect(meet).toContainText("봉군이가 가족을 만났어요. 응원해 주셔서 고마워요");
      await expect(meet.getByRole("link")).toHaveCount(0);
      expect(await meet.innerText()).not.toContain("@im.bonggoon"); // 토스 안내 글자도 #meetAsk 안이라 같이 숨어요
      expect(await meet.innerText()).not.toContain("입양 신청서");
      await expect(page.locator("#result .meetline")).toBeHidden();
    } else if (url === "./") {
      await expect(meet.getByRole("link", { name: "인스타 DM으로 문의하기" })).toBeVisible();
      await expect(page.locator("#result .meetline")).toBeVisible();
    }
    // SHARE 카드·공유 문구: adopted면 '기다리는' 대신 '만난', talking은 아직 기다리는 중이라 그대로
    const share = page.locator("#shareDesc");
    if (st === "adopted") await expect(share).toHaveText("봉군이는 가족을 만났어요. 결과를 공유해서 봉군이 이야기를 친구에게 들려주세요.");
    else await expect(share).toContainText("평생 가족을 기다리는");
    const msgs = await page.evaluate(() => [shareMsg, bondShareMsg()]);
    for (const m of msgs) expect(m).toContain(st === "adopted" ? "가족을 만난 8살 봉군이" : "가족을 기다리는 8살 봉군이");
    // 스토리 이미지 아래 문구 (캔버스에 쓰는 글자를 기록)
    const story = await page.evaluate(async () => {
      const seen = []; const f = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { seen.push(t); return f.call(this, t, ...r); };
      await buildLicense(); CanvasRenderingContext2D.prototype.fillText = f; return seen;
    });
    expect(story).toContain(st === "adopted" ? "봉군이는 가족을 만났어요 🏡" : "봉군이는 평생 가족을 기다리고 있어요 🏡");
    // 친해지기 엔딩 문구
    await expect(page.locator("#bEndText")).toContainText(st === "adopted" ? "이제 봉군이의 마음을 천천히 열어 줄 가족을 만났어요." : "천천히 봉군이의 마음을 열어 줄 가족을 기다려요.", { useInnerText: false });
    // 첫 화면: adopted면 프로필 입양 신청서·자주 묻는 질문 숨김, 화면에 '기다려'·'입양 신청서'·'DM' 없음. 친해지기·임보 일기는 그대로
    await page.goto(url); await page.reload();
    await expect(page.locator("#bondGo")).toBeVisible();
    await expect(page.locator("#diary")).toBeVisible();
    await expect(page.locator("#profileForm")).toBeVisible({ visible: st !== "adopted" });
    await expect(page.locator("#faq")).toBeVisible({ visible: st !== "adopted" });
    if (st === "adopted") {
      await expect(page.locator("#profileCta").getByRole("link")).toHaveCount(url === "./" ? 1 : 0); // 웹은 인스타 버튼만 남아요
      const txt = await page.evaluate(() => document.body.innerText);
      for (const w of ["기다려", "기다리", "입양 신청서", "입양은", "DM"]) expect(txt, w).not.toContain(w);
      await page.goto(url + "#result-w-94"); await page.reload();
      await expect(page.locator("#result")).toBeVisible();
      const res = await page.evaluate(() => document.body.innerText);
      for (const w of ["기다려", "기다리", "입양 신청서", "DM"]) expect(res, w).not.toContain(w);
    }
  });
}

test("영어 배지 3가지", async ({ page }) => {
  for (const st of ["waiting", "talking", "adopted"]) {
    await page.unrouteAll(); await withStatus(page, st);
    await page.goto("./?lang=en");
    await expect(page.locator("#adoptBadge")).toHaveText(BADGE[st][1]);
  }
  await page.unrouteAll(); await withStatus(page, "adopted");
  await page.goto("./?lang=en#result-w-94"); await page.reload();
  await expect(page.locator("#meetDone")).toHaveText("Bonggoon has found a family. Thank you for cheering him on.");
  await expect(page.locator("#shareDesc")).toHaveText("Bonggoon has found a family. Share your result to tell your friends his story.");
  expect(await page.evaluate(() => bondShareMsg())).toBe("I got close to Bonggoon, an 8-year-old dog who has found a family. Give it a try too!");
  const txt = await page.evaluate(() => document.body.innerText);
  for (const w of ["waiting", "Waiting", "Adoption form", "DM"]) expect(txt, w).not.toContain(w);
});

const QS = ["입양은 어떻게 하나요?", "입양 비용이 있나요?", "어디서 만날 수 있나요?", "다른 강아지와 지낼 수 있나요?", "임시보호는 언제까지예요?"];

test("자주 묻는 질문: 프로필 아래 5개, 펼치면 답, 질문별 이벤트는 페이지당 한 번", async ({ page }) => {
  await page.addInitScript(() => { window.__trackTest = true; window.__ev = []; window.goatcounter = { count: (o) => { if (!o.path.startsWith("event/0-")) window.__ev.push(o.path); } /* 채널 이벤트(0-)는 quest.spec에서 따로 */ }; });
  await page.goto("./");
  const faq = page.locator("#faq");
  expect(await page.evaluate(() => document.querySelector("#profile").nextElementSibling.id)).toBe("faq");
  // 프로필 카드와 간격 24px
  expect(await page.evaluate(() => Math.round(document.querySelector("#faq").getBoundingClientRect().top - document.querySelector("#profile").getBoundingClientRect().bottom))).toBe(24);
  await expect(faq.locator("summary")).toHaveText(QS);
  await expect(faq.getByText("서울 관악구에서 만날 수 있어요.")).toBeHidden();
  await faq.getByText("어디서 만날 수 있나요?").click();
  await expect(faq.getByText("서울 관악구에서 만날 수 있어요.")).toBeVisible();
  await faq.getByText("어디서 만날 수 있나요?").click(); // 접고
  await faq.getByText("어디서 만날 수 있나요?").click(); // 다시 펼쳐도 이벤트는 한 번
  await faq.getByText("입양은 어떻게 하나요?").click();
  await faq.getByText("임시보호는 언제까지예요?").click();
  await expect(faq.locator("details").nth(4).locator("p")).toHaveText("2027년 1월 4일까지 임시보호해요.");
  await expect(faq).toContainText("비글구조네트워크 입양 신청서를 작성하면, 인터뷰와 서류 확인 등을 거쳐 입양할 수 있는지 결정돼요. 자세한 절차는 인스타 DM으로 물어봐 주세요.");
  await expect.poll(() => page.evaluate(() => window.__ev)).toEqual(["event/FAQ-만나는곳", "event/FAQ-입양방법", "event/FAQ-임보기간"]);
  const more = faq.getByRole("link", { name: "더 궁금하면 인스타 DM으로 물어봐 주세요" });
  await expect(more).toHaveAttribute("href", "https://www.instagram.com/im.bonggoon/");
  await expect(more).toHaveAttribute("target", "_blank");
  await expect(faq).not.toContainText("게임");
});

test("자주 묻는 질문 영어", async ({ page }) => {
  await page.goto("./?lang=en");
  const faq = page.locator("#faq");
  await faq.getByText("How long will he be in foster care?").click();
  await expect(faq).toContainText("He is in foster care until January 4, 2027.");
  await expect(faq.locator("summary")).toHaveText(["How does adoption work?", "Is there an adoption fee?", "Where can I meet him?", "Can he live with other dogs?", "How long will he be in foster care?"]);
  await expect(faq.getByRole("link", { name: "Want to know more? Please ask us by Instagram DM" })).toBeVisible();
});

for (const [lang, url, more, fee] of [
  ["ko", "./dist/", "더 궁금하면 봉군이의 인스타그램 @im.bonggoon으로 물어봐 주세요", "봉군이의 인스타그램 @im.bonggoon으로 물어봐 주세요."],
  ["en", "./dist/?lang=en", "Want to know more? Please ask us on Bonggoon's Instagram @im.bonggoon", "Please ask us on Bonggoon's Instagram @im.bonggoon."],
]) test(`토스 빌드(dist) 자주 묻는 질문: 인스타 링크·DM 없이 글자만 (${lang})`, async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await page.goto(url);
  const faq = page.locator("#faq");
  for (const s of await faq.locator("summary").all()) await s.click();
  await expect(faq.locator("#faqMore")).toHaveText(more);
  await expect(faq.locator("details").nth(1).locator("p")).toHaveText(fee);
  await expect(faq.getByRole("link")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.innerText)).not.toContain("DM");
  await expect(page.locator("#bBack")).toBeHidden(); // 자체 뒤로가기는 계속 숨김
});

for (const url of ["./", "./dist/"]) test(`ADOPT_STATUS 오타면 waiting으로 + 콘솔 경고, 오류 없음 (${url})`, async ({ page }) => {
  test.skip(url !== "./" && !!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  const warns = [], errors = [];
  page.on("console", (m) => { if (m.type() === "warning") warns.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await withStatus(page, "adoptd");
  await page.goto(url);
  await expect(page.locator("#adoptBadge")).toHaveText("가족을 기다려요");
  await expect(page.locator("#faq")).toBeVisible();
  await expect(page.locator("#profileForm")).toBeVisible();
  await page.goto(url + "#result-w-94"); await page.reload();
  await expect(page.locator("#meetForm")).toBeVisible();
  await expect(page.locator("#meetTalk")).toBeHidden();
  await expect(page.locator("#meetDone")).toBeHidden();
  expect(await page.evaluate(() => shareMsg)).toContain("가족을 기다리는 8살 봉군이");
  expect(warns.some((w) => w.includes('ADOPT_STATUS "adoptd"'))).toBe(true);
  expect(errors).toEqual([]);
});

for (const url of ["./", "./dist/"]) test(`자주 묻는 질문은 처음에 모두 접힌 채 시작 (open 속성 없음) (${url})`, async ({ page }) => {
  test.skip(url !== "./" && !!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요");
  await page.goto(url);
  const ds = page.locator("#faq details");
  await expect(ds).toHaveCount(5);
  expect(await ds.evaluateAll((els) => els.filter((d) => d.open || d.hasAttribute("open")).length)).toBe(0);
  for (const p of await page.locator("#faq details p").all()) await expect(p).toBeHidden();
});
