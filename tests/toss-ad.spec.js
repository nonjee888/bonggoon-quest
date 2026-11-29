// @ts-check
// 토스 미니앱 번들(dist)에만: 친해지기 하루 5번을 다 쓰면 '광고 보고 1번 더 만나기' (보상형 광고, 하루 1번)
// 토스 브리지 흉내: ReactNativeWebView.postMessage로 구독 요청(loadFullScreenAd·showFullScreenAd)을 받고, nativeEmitter로 이벤트를 보내요.
const { test, expect } = require("@playwright/test");

const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
// 3단계: 쓰다듬기에 확률 이벤트가 없어요
const state = (n, extra = {}) => ({ d0: today(), day: today(), n, p: 30, s: 3, last: "", acc: "", ...extra });
const AD = "ait-ad-test-rewarded-id";

async function open(page, { url = "./dist/", toss = true, st = state(5), init = null } = {}) {
  await page.addInitScript(([toss, st]) => {
    if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("bond", JSON.stringify(st)); }
    // GoatCounter: toss.js가 window.goatcounter를 덮어써도 count는 남게
    window.__trackTest = true; window.__ev = [];
    const g = { count: (o) => window.__ev.push(o.title) };
    Object.defineProperty(window, "goatcounter", { get: () => g, set: (v) => Object.assign(g, v) });
    if (!toss) return;
    window.__msgs = []; window.__bridgeMethods__ = ["__subscribeAppEvent", "__unsubscribeAppEvent"];
    window.__appsInTossConstants = { isLoadFullScreenAdSupported: true, isShowFullScreenAdSupported: true };
    window.ReactNativeWebView = { postMessage: (m) => window.__msgs.push(JSON.parse(m)) };
  }, [toss, st]);
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.locator("#bondGo").click();
  await expect(page.locator("#bond")).toBeVisible();
}
// 가장 최근 구독(method)의 id와 파라미터
const sub = (page, method) => page.evaluate((method) => {
  const m = window.__msgs.filter((m) => m.type === "bridge" && m.body.method === "__subscribeAppEvent" && m.body.args[0].method === method);
  return m.map((x) => x.body.args[0]);
}, method);
const emit = (page, subscriptionId, kind, payload) =>
  page.evaluate((a) => window.nativeEmitter.emit("postMessage/appsInTossEvent", a), { subscriptionId, kind, payload });
const btn = (page) => page.getByRole("button", { name: "광고 보고 1번 더 만나기" });
const ev = (page) => page.evaluate(() => window.__ev);

async function loaded(page) {
  await expect.poll(() => sub(page, "loadFullScreenAd")).toHaveLength(1);
  const [l] = await sub(page, "loadFullScreenAd");
  expect(l.params).toEqual({ adGroupId: AD });
  await emit(page, l.subscriptionId, "event", { type: "loaded" });
}
async function show(page) {
  await btn(page).click();
  await expect.poll(() => sub(page, "showFullScreenAd")).toHaveLength(1);
  const [s] = await sub(page, "showFullScreenAd");
  expect(s.params).toEqual({ adGroupId: AD });
  for (const type of ["requested", "show", "impression"]) await emit(page, s.subscriptionId, "event", { type });
  return s.subscriptionId;
}

test.beforeEach(() => test.skip(!!process.env.BASE_URL, "배포된 사이트에는 dist/가 없어요"));

test("토스: 5번 다 쓰면 광고 버튼, 보상 이벤트가 와야 1번 추가, 하루 1번만", async ({ page }) => {
  await open(page, { st: state(4) });
  await loaded(page);
  await expect(btn(page)).toBeHidden(); // 아직 1번 남았어요
  await page.locator("#bActs").getByRole("button", { name: "쓰다듬기" }).click();
  await expect(page.locator("#bRest")).toBeVisible();
  await expect(btn(page)).toBeVisible();
  // 행동 버튼과 24px 이상 떨어져 있어요
  const gap = await page.evaluate(() => document.getElementById("bAd").getBoundingClientRect().top - document.getElementById("bActs").getBoundingClientRect().bottom);
  expect(gap).toBeGreaterThanOrEqual(24);

  const id = await show(page);
  await expect(btn(page)).toBeHidden();
  await emit(page, id, "event", { type: "clicked" }); // 광고 클릭·노출만으론 보상 없음
  await expect(page.locator("#bActs button:enabled")).toHaveCount(0);
  expect(await ev(page)).toEqual(["친해지기-시작", "친해지기-광고버튼"]);

  await emit(page, id, "event", { type: "userEarnedReward", data: { unitType: "visit", unitAmount: 1 } });
  await emit(page, id, "event", { type: "dismissed" });
  await expect(page.locator("#bSay")).toHaveText("오늘 봉군이를 1번 더 만날 수 있어요");
  await expect(page.locator("#bLeft")).toHaveText("●○○○○");
  await expect(page.locator("#bRest")).toBeHidden();
  expect(await ev(page)).toEqual(["친해지기-시작", "친해지기-광고버튼", "친해지기-광고보상"]);

  await page.locator("#bActs").getByRole("button", { name: "간식 주기" }).click();
  await expect(page.locator("#bRest")).toBeVisible();
  await expect(btn(page)).toBeHidden(); // 오늘은 이미 받았어요
  // 다시 들어와도 오늘은 광고를 불러오지 않아요
  await page.reload(); await page.locator("#bondGo").click();
  await expect(page.locator("#bRest")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await sub(page, "loadFullScreenAd")).toHaveLength(0);
  await expect(btn(page)).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bond")))).toMatchObject({ n: 5, adN: 1, adDay: today() });
});

const NOT_WATCHED = "광고를 끝까지 보지 않았어요. 내일 또 만나요", LOAD_FAIL = "광고를 불러오지 못했어요. 내일 또 만나요";
for (const [name, finish, msg] of [
  ["중간에 닫기", (page, id) => emit(page, id, "event", { type: "dismissed" }), NOT_WATCHED],
  ["표시 실패", (page, id) => emit(page, id, "event", { type: "failedToShow" }), LOAD_FAIL],
  ["오류", (page, id) => emit(page, id, "error", { __instanceof: "Error", name: "Error", message: "x" }), LOAD_FAIL],
]) {
  test(`토스: 광고 ${name}면 보상 없이 '내일 또 만나요'`, async ({ page }) => {
    await open(page);
    await loaded(page);
    const id = await show(page);
    await finish(page, id);
    await expect(page.locator("#bSay")).toHaveText(msg, { timeout: 4000 }); // 닫기는 늦은 보상을 2초 기다려요
    await expect(page.locator("#bRest")).toBeVisible();
    await expect(page.locator("#bLeft")).toHaveText("○○○○○");
    await expect(page.locator("#bActs button:enabled")).toHaveCount(0);
    await expect(btn(page)).toBeHidden();
    expect(await ev(page)).not.toContain("친해지기-광고보상");
  });
}

const reward = (page, id) => emit(page, id, "event", { type: "userEarnedReward", data: { unitType: "visit", unitAmount: 1 } });
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("bond")));
const yesterday = () => new Date(Date.now() + 9 * 36e5 - 864e5).toISOString().slice(0, 10);

test("토스: 미리 불러오기는 오늘 2번 남았을 때부터", async ({ page }) => {
  await open(page, { st: state(2) });
  await page.waitForTimeout(300);
  expect(await sub(page, "loadFullScreenAd")).toHaveLength(0);
  await page.locator("#bActs").getByRole("button", { name: "쓰다듬기" }).click();
  await expect.poll(() => sub(page, "loadFullScreenAd")).toHaveLength(1);
});

test("토스: 닫기(dismissed) 뒤에 보상이 와도 1번 추가", async ({ page }) => {
  await open(page);
  await loaded(page);
  const id = await show(page);
  await emit(page, id, "event", { type: "dismissed" });
  await reward(page, id);
  await expect(page.locator("#bSay")).toHaveText("오늘 봉군이를 1번 더 만날 수 있어요");
  await page.waitForTimeout(2500); // 2초 뒤 정리돼도 '끝까지 보지 않았어요'로 바뀌지 않아요
  await expect(page.locator("#bSay")).toHaveText("오늘 봉군이를 1번 더 만날 수 있어요");
  expect(await saved(page)).toMatchObject({ n: 4, adN: 1 });
});

test("토스: 보상 이벤트가 두 번 와도 1번만", async ({ page }) => {
  await open(page);
  await loaded(page);
  const id = await show(page);
  await reward(page, id); await reward(page, id);
  await emit(page, id, "event", { type: "dismissed" });
  await expect(page.locator("#bLeft")).toHaveText("●○○○○");
  expect(await saved(page)).toMatchObject({ n: 4, adN: 1 });
  expect((await ev(page)).filter((e) => e === "친해지기-광고보상")).toHaveLength(1);
});

test("토스: 광고 중 뒤로가기 → 첫 화면, 그 뒤 보상이 와도 저장", async ({ page }) => {
  await open(page);
  await loaded(page);
  const id = await show(page);
  const backs = await sub(page, "backEvent");
  await emit(page, backs[backs.length - 1].subscriptionId, "event");
  await expect(page.locator("#start")).toBeVisible();
  await expect(page.locator("#bond")).toBeHidden();
  await reward(page, id);
  await expect.poll(() => saved(page)).toMatchObject({ n: 4, adN: 1 });
  await page.locator("#bondGo").click();
  await expect(page.locator("#bLeft")).toHaveText("●○○○○");
  await expect(btn(page)).toBeHidden();
});

test("토스: 어제 광고 보상을 받았어도 오늘은 버튼이 다시 나와요", async ({ page }) => {
  await open(page, { st: state(5, { adDay: yesterday(), adN: 1 }) });
  await loaded(page);
  await expect(btn(page)).toBeVisible();
});

test("토스: 보는 중에 날짜가 바뀌면 보상이 새 날 보너스를 쓰지 않아요", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T23:59:00+09:00"));
  await open(page, { st: { ...state(5), d0: "2026-11-28", day: "2026-11-28" } });
  await loaded(page);
  const id = await show(page);
  await page.clock.setFixedTime(new Date("2026-11-29T00:01:00+09:00"));
  await reward(page, id);
  await page.waitForTimeout(200);
  const b = await page.evaluate(() => B); // 화면이 쓰는 상태 (새 날은 다음 행동 때 저장돼요)
  expect(b.day).toBe("2026-11-29");
  expect(b.n).toBe(0);
  expect(b.adN ?? 0).toBe(0);
  // 새 날엔 다시 불러오고, 다 쓰면 버튼이 나와요
  for (let k = 0; k < 3; k++) await page.locator("#bActs").getByRole("button", { name: k % 2 ? "간식 주기" : "쓰다듬기" }).click();
  await expect.poll(async () => (await sub(page, "loadFullScreenAd")).length).toBe(2);
  await emit(page, (await sub(page, "loadFullScreenAd"))[1].subscriptionId, "event", { type: "loaded" });
  for (let k = 0; k < 2; k++) await page.locator("#bActs").getByRole("button", { name: k % 2 ? "간식 주기" : "쓰다듬기" }).click();
  await expect(btn(page)).toBeVisible();
});

const unsubs = (page) => page.evaluate(() => window.__msgs.filter((m) => m.body?.method === "__unsubscribeAppEvent").map((m) => m.body.args[0].subscriptionId));

test("토스: 보상 뒤 dismissed가 안 와도(안드로이드) 잠시 뒤 구독 해제", async ({ page }) => {
  await open(page);
  await loaded(page);
  const id = await show(page);
  await reward(page, id);
  expect(await unsubs(page)).not.toContain(id);
  await expect.poll(() => unsubs(page), { timeout: 4000 }).toContain(id);
});

test("토스: 응답 없는 로드는 60초 뒤 포기 (늦은 loaded 무시)", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await expect.poll(() => sub(page, "loadFullScreenAd")).toHaveLength(1);
  const [l] = await sub(page, "loadFullScreenAd");
  await page.clock.fastForward(61_000);
  await expect.poll(() => unsubs(page)).toContain(l.subscriptionId);
  await emit(page, l.subscriptionId, "event", { type: "loaded" });
  await page.waitForTimeout(200);
  await expect(btn(page)).toBeHidden();
});

test("토스: 화면을 켜 둔 채 날짜가 바뀌면(visibilitychange) 다음 날 다시 광고를 불러요", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T23:00:00+09:00"));
  await open(page, { st: { ...state(5), d0: "2026-11-28", day: "2026-11-28" } });
  await loaded(page);
  const id = await show(page);
  await emit(page, id, "event", { type: "dismissed" });
  await expect(page.locator("#bSay")).toHaveText(NOT_WATCHED, { timeout: 4000 });
  await page.clock.setFixedTime(new Date("2026-11-29T09:00:00+09:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator("#bLeft")).toHaveText("●●●●●");
  for (let k = 0; k < 3; k++) await page.locator("#bActs").getByRole("button", { name: k % 2 ? "간식 주기" : "쓰다듬기" }).click();
  await expect.poll(async () => (await sub(page, "loadFullScreenAd")).length).toBe(2);
  const l = (await sub(page, "loadFullScreenAd"))[1];
  await emit(page, l.subscriptionId, "event", { type: "loaded" });
  for (let k = 0; k < 2; k++) await page.locator("#bActs").getByRole("button", { name: k % 2 ? "간식 주기" : "쓰다듬기" }).click();
  await expect(btn(page)).toBeVisible();
});

test("토스: 저장소가 막혀 있어도 이번 방문엔 1번 추가돼요", async ({ page }) => {
  await open(page, { init: () => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; } });
  await loaded(page);
  const id = await show(page);
  await reward(page, id);
  await expect(page.locator("#bLeft")).toHaveText("●○○○○");
  await page.locator("#bActs").getByRole("button", { name: "쓰다듬기" }).click();
  await expect(page.locator("#bRest")).toBeVisible();
  await expect(btn(page)).toBeHidden();
});

test("토스: 늦게 온 로드 이벤트는 무시해요 (구독 해제)", async ({ page }) => {
  await open(page);
  await loaded(page);
  const [l] = await sub(page, "loadFullScreenAd");
  const unsub = await page.evaluate(() => window.__msgs.filter((m) => m.body?.method === "__unsubscribeAppEvent").map((m) => m.body.args[0].subscriptionId));
  expect(unsub).toContain(l.subscriptionId);
});

test("토스: 광고를 못 불러오면 버튼 없이 '내일 또 만나요'만", async ({ page }) => {
  await open(page);
  await expect.poll(() => sub(page, "loadFullScreenAd")).toHaveLength(1);
  await expect(btn(page)).toBeHidden(); // 불러오는 중엔 버튼 없음
  const [l] = await sub(page, "loadFullScreenAd");
  await emit(page, l.subscriptionId, "error", { __instanceof: "Error", name: "Error", message: "no fill" });
  await expect(page.locator("#bRest")).toHaveText("봉군이가 쉬고 싶어 해요. 내일 또 만나요");
  await page.waitForTimeout(200);
  await expect(btn(page)).toBeHidden();
});

test("토스: 광고 기능이 없는 옛 토스 앱이면 버튼도 광고 요청도 없어요", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "__appsInTossConstants", { value: {}, writable: false }); });
  await open(page);
  await page.waitForTimeout(300);
  expect(await sub(page, "loadFullScreenAd")).toHaveLength(0);
  await expect(btn(page)).toBeHidden();
});

test("토스: 영어 문구", async ({ page }) => {
  await open(page, { url: "./dist/?lang=en" });
  await loaded(page);
  await expect(page.getByRole("button", { name: "Watch an ad for one more visit" })).toBeVisible();
});

for (const url of ["./", "./dist/"]) {
  test(`웹(${url}, 토스 밖): 5번 다 쓰면 끝, 광고 버튼 없음`, async ({ page }) => {
    await open(page, { url, toss: false });
    await expect(page.locator("#bRest")).toBeVisible();
    await expect(page.locator("#bAd")).toHaveCount(0);
  });
}
