import {
  ask,
  button,
  expect,
  expectCredits,
  expectJob,
  expectUsable,
  expectWaiting,
  hire,
  outsider,
  questionBox,
  reply,
  test,
} from "./helpers";

test("답변자가 걱정하면 질문자에게 상담 번호가 뜨고 크레딧이 돌아온다", async ({ open }) => {
  const worker = await hire(open);
  const asker = await open("/");
  await ask(asker, "오늘은 아무것도 의미가 없네");
  await expectJob(worker, "오늘은 아무것도 의미가 없네");
  await button(worker, "질문자가 위험해 보여요").click();
  await expect(worker.getByRole("dialog", { name: "질문자가 걱정되나요?" })).toBeVisible();
  await expectUsable(worker, "걱정 창");
  await button(worker, "상담 번호 보여 주기").click();
  await expect(asker.getByText("질문을 읽은 사람이 걱정된다고")).toBeVisible();
  await expect(asker.getByRole("link", { name: /109/ })).toBeVisible();
  await expectCredits(asker, 3);
  await expectUsable(asker, "상담 안내");
  await expectWaiting(worker);
});

test("질문을 너무 빨리 보내면 크레딧을 쓰지 않고 기다리게 한다", async ({ open }) => {
  const worker = await hire(open);
  const asker = await open("/");
  for (const text of ["하나", "둘", "셋"]) {
    await ask(asker, text);
    await expectJob(worker, text);
    await button(asker, "질문 취소").click();
    await expectWaiting(worker);
  }
  await ask(asker, "넷");
  await expect(asker.getByText("질문이 너무 빨리 왔습니다")).toBeVisible();
  await expect(questionBox(asker)).toHaveValue("넷");
  await expectCredits(asker, 3);
});

test("서로 다른 곳에서 3명이 신고하면 답변이 막히고, 이의를 낼 수 있다", async ({ open }) => {
  const worker = await hire(open);
  for (const n of [1, 2, 3]) {
    const person = await outsider(`203.0.113.${n}`);
    await person.ask(`질문 ${n}`);
    await expectJob(worker, `질문 ${n}`);
    await reply(worker, `멀쩡한 답 ${n}`);
    await expectWaiting(worker);
    await person.report("욕설, 혐오");
  }
  await expect(worker.getByRole("heading", { name: "지금은 답변할 수 없슴다" })).toBeVisible();
  await expectUsable(worker, "막힌 화면");
  await button(worker, "억울함다, 다시 봐 주세요").click();
  await expect(worker.getByText("이의 제기를 받았습니다")).toBeVisible();
});
