import {
  answerBox,
  ask,
  backdoor,
  begin,
  button,
  expect,
  expectCredits,
  expectJob,
  expectUsable,
  hire,
  PHONE,
  questionBox,
  reply,
  test,
} from "./helpers";

test("시작하기 전에 약관과 처리방침을 읽을 수 있다", async ({ open }) => {
  const page = await open("/", { start: false });
  await expectUsable(page, "첫 안내");
  await page.getByRole("link", { name: "이용약관" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "이용약관" })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectUsable(page, "이용약관");
  await page.getByRole("link", { name: "개인정보 처리방침" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "개인정보 처리방침" })).toBeVisible();
  await expectUsable(page, "개인정보 처리방침");
  await page.getByRole("link", { name: "질문하기" }).click();
  await begin(page);
  await expectCredits(page, 3);
});

test("다른 사이트가 이 화면을 끼워 넣거나 다른 곳의 코드를 불러올 수 없다", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  const policy = headers["content-security-policy"];
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("script-src 'self' 'unsafe-inline';");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("네 화면을 모두 봐도 글꼴은 두 개만 받고, 드문 글자는 그때 받는다", async ({ open }) => {
  const page = await open("/");
  const fonts = () =>
    page.evaluate(
      () => performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".woff2")).length,
    );
  for (const name of ["AI로 일하기", "랭킹", "설정", "질문하기"]) {
    await page.getByRole("link", { name }).first().click();
    await expect(page.getByRole("link", { name }).first()).toHaveAttribute("aria-current", "page");
    await page.waitForLoadState("networkidle");
  }
  // 늘었다면 화면에 드문 글자를 새로 쓴 것이다. scripts/fonts.py를 다시 돌린다.
  expect(await fonts()).toBe(2);
  await questionBox(page).fill("쀍");
  await expect.poll(fonts).toBe(3);
});

test("만나자거나 연락처를 묻는 질문은 보내지 않는다", async ({ open }) => {
  const page = await open("/", PHONE);
  await ask(page, "너 인스타 아이디 뭐야? 우리 만나자");
  await expect(page.getByText("만나자거나 연락처, 사진을 달라는 말")).toBeVisible();
  await expectUsable(page, "만남 유도 차단");
  await expectCredits(page, 3);
  await expect(page.locator(".turns li")).toHaveCount(0);
});

test("만남을 요구한다고 신고하면 도움받을 번호가 보인다", async ({ open }) => {
  const [asker, worker] = [await open("/"), await hire(open)];
  await ask(asker, "필터가 놓친 질문");
  await expectJob(worker, "필터가 놓친 질문");
  await button(worker, "신고하고 넘기기").click();
  await expect(worker.getByText("1388")).toBeHidden();
  await worker.getByLabel("만남이나 신상 요구").check();
  await expect(worker.getByText("1388")).toBeVisible();
  await expect(worker.getByRole("link", { name: "112" })).toHaveAttribute("href", "tel:112");
  await expectUsable(worker, "신고 창 도움 번호");
  await button(worker, "신고하기").click();
  await expect(worker.locator(".job-text")).toBeHidden();
});

test("운영자가 그림을 끄면 답을 쓰던 화면에서도 글만 남는다", async ({ open }) => {
  const [asker, worker] = [await open("/"), await hire(open)];
  await ask(asker, "고양이 그려 줘");
  await expectJob(worker, "고양이 그려 줘");
  await button(worker, "그림으로 답하기").click();
  await expect(worker.locator("canvas")).toBeVisible();
  await backdoor("setDrawing", { on: false });
  await expect(worker.locator("canvas")).toBeHidden();
  await expect(button(worker, "그림으로 답하기")).toBeHidden();
  await reply(worker, "야옹이라고 상상하세요");
  await expect(asker.locator(".answer")).toHaveText("야옹이라고 상상하세요");
});

test("휴대폰이 잠들면 10초쯤 뒤에 다음 사람에게 간다", async ({ open }) => {
  const [asker, asleep, next] = [await open("/"), await hire(open, "잠든 상자"), await hire(open, "깬 상자")];
  // 화면을 끈 휴대폰처럼, 연결은 남았는데 화면의 코드만 멈춘 상태를 만든다.
  const sleep = await asleep.context().newCDPSession(asleep);
  await sleep.send("Debugger.enable");
  await sleep.send("Debugger.pause");
  await ask(asker, "거기 누구 있어요?");
  await expect(next.locator(".job-text")).toHaveText("거기 누구 있어요?", { timeout: 15_000 });
  await reply(next, "저 깨어 있슴다");
  await expect(asker.locator(".answer")).toHaveText("저 깨어 있슴다");
  // 다시 켜면 쉬는 중이다.
  await sleep.send("Debugger.resume");
  await expect(asleep.getByText("한동안 신호가 없어서")).toBeVisible();
  await expect(button(asleep, "다시 질문 받기")).toBeVisible();
});

test("내 기록을 모두 지우면 처음부터 다시 시작한다", async ({ open }) => {
  const [asker, worker] = [await open("/"), await hire(open, "지울 상자")];
  await ask(asker, "하나");
  await expectJob(worker, "하나");
  await reply(worker, "남는 답");
  await expect(asker.locator(".model-name")).toHaveText("지울 상자");

  // 답한 사람이 지우면 질문자에게는 답만 남고 이름이 사라진다.
  await worker.getByRole("link", { name: "설정" }).click();
  await button(worker, "내 기록 모두 지우기").click();
  await expectUsable(worker, "지우기 확인");
  await button(worker, "모두 지우기").click();
  await expect(worker.getByRole("heading", { name: "모두 지웠슴다" })).toBeVisible();
  await expect(worker.getByRole("dialog")).toBeHidden();
  await expectUsable(worker, "지운 뒤");
  await expect(asker.locator(".model-name")).toHaveText("이름 없는 모델");
  await expect(asker.locator(".answer")).toHaveText("남는 답");

  // 질문자가 지우면 질문도 사라지고, 새 사람으로 시작한다.
  await asker.getByRole("link", { name: "설정" }).click();
  await button(asker, "내 기록 모두 지우기").click();
  await button(asker, "모두 지우기").click();
  await asker.getByRole("link", { name: "처음 화면으로" }).click();
  await begin(asker);
  await expectCredits(asker, 3);
  await expect(asker.locator(".turns li")).toHaveCount(0);
  await expect(answerBox(asker)).toBeHidden();
});

test("한 탭에서 지우고 다른 탭에서 다시 시작해도 새 기록이 남는다", async ({ open }) => {
  const first = await open("/");
  const second = await first.context().newPage();
  await second.goto("/settings");
  await button(second, "내 기록 모두 지우기").click();
  await button(second, "모두 지우기").click();
  await expect(second.getByRole("heading", { name: "모두 지웠슴다" })).toBeVisible();
  await begin(first);
  await ask(first, "새로 시작한 질문");
  await expectCredits(first, 2); // 서버에 닿기 전에 새로고침하면 질문이 사라진다.
  await first.reload();
  await expect(first.locator(".turns li").first()).toContainText("새로 시작한 질문");
  await expect(first.getByRole("dialog")).toBeHidden();
});
