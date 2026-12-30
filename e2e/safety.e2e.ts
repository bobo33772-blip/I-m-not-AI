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

test("주민등록번호와 카드번호는 보내지 않고, 전화번호는 물어보고 보낸다", async ({ open }) => {
  const page = await open("/");
  const sent: string[] = [];
  page.on("websocket", (ws) => ws.on("framesent", (f) => sent.push(String(f.payload))));
  await page.reload();
  await expect(questionBox(page)).toBeVisible();
  for (const text of ["900101-1234567 운세 봐줘", "1234 5678 9012 3456 이 카드 돼?"]) {
    await ask(page, text);
    await expect(page.getByText("주민등록번호나 카드번호처럼 보이는 숫자")).toBeVisible();
    await expect(questionBox(page)).toHaveValue(text);
  }
  await expectUsable(page, "번호 차단");
  await expectCredits(page, 3);
  await ask(page, "010-1234-5678 이 번호 좋아?");
  await button(page, "그대로 보내기").click();
  await expect(page.getByText("생각 중")).toBeVisible();
  // 막은 번호는 브라우저를 떠나지도 않는다.
  expect(sent.some((f) => f.includes("010-1234-5678"))).toBe(true);
  expect(sent.filter((f) => /900101|9012/.test(f))).toEqual([]);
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
