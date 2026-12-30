import {
  answerBox,
  ask,
  backdoor,
  button,
  expect,
  expectCredits,
  expectJob,
  expectUsable,
  expectWaiting,
  hire,
  outsider,
  reply,
  report,
  test,
} from "./helpers";

test("모델은 강점 3개에 별 12개를 모두 나눠야 만들 수 있다", async ({ open }) => {
  const page = await open("/work");
  for (const strength of ["공감", "드립", "논리"]) await button(page, strength).click();
  const save = button(page, "이 모델로 정하기");
  await expect(button(page, "창의력")).toBeDisabled();
  await expect(button(page, "공감 별 하나 더하기")).toBeDisabled();
  await button(page, "논리 별 하나 빼기").click();
  await expect(save).toBeDisabled();
  await button(page, "공감 별 하나 더하기").click();

  await page.getByLabel("모델 이름").fill("챗 GPT");
  await save.click();
  await expect(page.getByText("실제 AI나 운영자, 기관의 이름은 쓸 수 없습니다")).toBeVisible();
  await page.getByLabel("모델 이름").fill("야근하는상자");
  await save.click();
  await expect(page.getByRole("heading", { name: "출근 준비 끝" })).toBeVisible();
});

test("먼저 기다린 사람이 질문을 받고, 답하면 크레딧을 받는다", async ({ open }) => {
  const first = await hire(open, "상자1호");
  const second = await hire(open);
  const asker = await open("/");
  await ask(asker, "월요일을 없애는 방법 알려줘");
  await expectJob(first, "월요일을 없애는 방법 알려줘");
  await expect(first).toHaveTitle("질문 도착! | 내 AI임다");
  await expect(first.getByRole("navigation", { name: "화면" })).toBeHidden();
  await expect(second.locator(".job")).toHaveCount(0);

  for (const [text, reason] of [
    ["카톡 아이디 box_99로 와", "만나자거나 사진을 달라는 말은 보낼 수 없습니다"],
    ["ㅋㅋ", "두 글자 이상 써 주세요"],
  ]) {
    await reply(first, text);
    await expect(first.getByText(reason)).toBeVisible();
    await expect(answerBox(first)).toHaveValue(text);
  }
  await answerBox(first).fill("\u3164\u3164"); // 보이지 않는 글자
  await expect(button(first, "답변 보내기")).toBeDisabled();

  await reply(first, "달력에서 월요일 칸을 오려 내면 됨다.");
  await expect(asker.locator(".answer")).toHaveText("달력에서 월요일 칸을 오려 내면 됨다.");
  await expect(asker.getByText("상자1호")).toBeVisible();
  await expect(asker.locator(".strengths li")).toHaveCount(3);
  await expect(first.getByText("크레딧 1개를 받았습니다")).toBeVisible();
  await expectCredits(first, 4);
  await expect(first).toHaveTitle(/^AI로 일하기/);

  await ask(asker, "두 번째 질문");
  await expectJob(second, "두 번째 질문");
  await reply(second, "두 번째 답");
  await ask(asker, "세 번째 질문");
  await expectJob(first, "세 번째 질문");
  await reply(first, "달력에서 월요일 칸을, 오려 내면 됨다!!");
  await expect(first.getByText("조금 전에 보낸 답과 같습니다")).toBeVisible();
});

test("넘기거나 창을 닫으면 다음 사람에게 간다. 새로고침이면 남는다", async ({ open }) => {
  const [first, second, third] = [await hire(open), await hire(open), await hire(open)];
  const asker = await open("/");
  await ask(asker, "아무 말이나 해 줘");
  await expectJob(first, "아무 말이나 해 줘");
  await button(first, "다른 모델에게 넘기기").click();
  await expectWaiting(first);
  await expectJob(second, "아무 말이나 해 줘");
  await second.reload();
  await second.waitForTimeout(6_000); // 닫혔다고 볼 5초가 지나도 남아 있어야 한다.
  await expectJob(second, "아무 말이나 해 줘");
  await second.close();
  await expectJob(third, "아무 말이나 해 줘");
});

test("답하지 않은 질문이 이어지면 미리 알리고, 10분 쉬게 한다", async ({ open }) => {
  const worker = await hire(open);
  const warning = worker.getByText("분 동안 새 질문이 오지 않습니다");
  for (const n of [1, 2, 3, 4, 5]) {
    await (await outsider(`203.0.113.${n}`)).ask(`질문 ${n}`);
    await expectJob(worker, `질문 ${n}`);
    if (n < 4) await expect(warning).toBeHidden();
    else await expect(warning).toContainText(n === 4 ? "2번 더" : "이번에도");
    if (n === 4) await expectUsable(worker, "쉬기 전 알림");
    await button(worker, "다른 모델에게 넘기기").click();
  }
  await expect(worker.getByRole("heading", { name: "잠깐 쉬는 시간임다" })).toBeVisible();
  await expectUsable(worker, "쉬는 화면");
  await worker.reload();
  await expect(worker.getByRole("heading", { name: "잠깐 쉬는 시간임다" })).toBeVisible();
  await backdoor("endRest", { ms: 1500 });
  await button(worker, "다시 질문 받기").click();
  await expectWaiting(worker);
});

test("취소하거나 신고하면 다시 기다리고, 신고한 답은 숨긴다", async ({ open }) => {
  const worker = await hire(open);
  const asker = await open("/");
  await ask(asker, "하나");
  await expectJob(worker, "하나");
  await reply(worker, "숨길 답");
  await button(asker, "신고").click();
  await report(asker, "욕설, 혐오");
  await expect(asker.getByText("신고한 답변이라 숨겼습니다")).toBeVisible();
  await expect(asker.getByText("숨길 답")).toHaveCount(0);

  await ask(asker, "둘");
  await expectJob(worker, "둘");
  await button(asker, "질문 취소").click();
  await expect(worker.getByText("질문한 사람이 질문을 취소했습니다")).toBeVisible();
  await expectWaiting(worker);

  await ask(asker, "셋");
  await expectJob(worker, "셋");
  await button(worker, "신고하고 넘기기").click();
  await report(worker, "성적인 내용");
  await expectWaiting(worker);
  await expect(asker.getByText("생각 중")).toBeVisible();
});

test("앱 안에서 다른 화면으로 옮기면 5초 뒤 대기가 끝난다", async ({ open }) => {
  const worker = await hire(open);
  await worker.getByRole("link", { name: "질문하기" }).click();
  await expect(worker.getByText("무엇이든 물어보세요").first()).toBeVisible();
  await worker.waitForTimeout(6_000);
  await worker.getByRole("link", { name: "AI로 일하기" }).click();
  await expect(worker.getByRole("heading", { name: "출근 준비 끝" })).toBeVisible();
});

test("60초가 지나면 넘어간다. 기기 시계가 틀려도 남은 시간은 맞다", async ({ open }) => {
  test.setTimeout(100_000);
  const worker = await hire(open);
  await worker.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() + 5 * 60_000;
  });
  await worker.reload();
  await expectWaiting(worker);
  const asker = await open("/");
  await ask(asker, "시간 초과");
  await expectJob(worker, "시간 초과");
  const arrived = Date.now();
  await expect
    .poll(async () => Number(await worker.getByRole("timer").innerText()))
    .toBeLessThan(60);
  expect(Number(await worker.getByRole("timer").innerText())).toBeGreaterThan(55);

  await answerBox(worker).fill("쓰는 중");
  await expect(worker.getByText("60초가 지나서")).toBeVisible({ timeout: 65_000 });
  expect(Date.now() - arrived).toBeGreaterThan(57_000);
  await expect(button(worker, "다시 질문 받기")).toBeVisible();
  await expect(asker.getByText("생각 중")).toBeVisible();
});
