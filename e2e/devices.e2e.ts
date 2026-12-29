import type { Page } from "@playwright/test";
import {
  answerBox,
  ask,
  button,
  expect,
  expectJob,
  expectUsable,
  expectWaiting,
  hire,
  PHONE,
  test,
} from "./helpers";

const goTo = (page: Page, name: string) => page.getByRole("link", { name }).click();

async function makeCode(page: Page) {
  await goTo(page, "설정");
  await button(page, "코드 만들기").click();
  return await page.getByLabel("이전 코드").innerText();
}

async function redeem(page: Page, code: string) {
  await page.getByLabel("다른 기기에서 만든 코드 넣기").fill(code);
  await button(page, "이어 쓰기").click();
  await button(page, "바꾸고 이어 쓰기").click();
}

const DISCONNECT = "여기보다 나중에 이은 1곳 끊기";

test("알림 설정은 이 브라우저에 남는다", async ({ open }) => {
  const page = await open("/settings");
  await page.getByLabel("소리").uncheck();
  await page.reload();
  await expect(page.getByLabel("소리")).not.toBeChecked();
  await expect(page.getByLabel(/진동/)).toBeChecked();
});

test("코드로 이으면 같은 회원이 되고, 먼저 쓰던 쪽만 끊을 수 있다", async ({ open }) => {
  const first = await hire(open, "두대쓰는상자", {
    ...PHONE,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await button(first, "그만하기").click();
  const code = await makeCode(first);
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await button(first, "복사").click();
  await expect(button(first, "복사했슴다")).toBeVisible();
  expect(await first.evaluate(() => navigator.clipboard.readText())).toBe(code);

  const later = await open("/settings", PHONE);
  await redeem(later, "AAAA-2222");
  await expect(later.getByText("맞지 않거나 시간이 지난 코드")).toBeVisible();
  await redeem(later, code.toLowerCase().replace("-", " "));
  await expect(later.getByText("두대쓰는상자")).toBeVisible();
  await expect(later.getByText("먼저 쓰던 브라우저는 여기서 끊을 수 없습니다")).toBeVisible();
  await expect(later.getByRole("button", { name: /끊기$/ })).toHaveCount(0);

  await expect(button(first, DISCONNECT)).toBeVisible();
  await expectUsable(first, "설정");
  await button(first, DISCONNECT).click();
  await expect(later.getByRole("dialog", { name: "사실 저, AI 아님다" })).toBeVisible();
  await expect(button(first, DISCONNECT)).toBeHidden();
  await expect(button(first, "모델 고치기")).toBeVisible();
});

test("한 기기를 닫아도 다른 기기에서 쓰던 답은 남고, 끊은 기기로는 질문이 가지 않는다", async ({
  open,
}) => {
  const first = await hire(open);
  await button(first, "그만하기").click();
  const later = await open("/settings");
  await redeem(later, await makeCode(first));
  await expect(later.getByText("이어졌습니다")).toBeVisible();

  await goTo(first, "AI로 일하기");
  await button(first, "질문 받기 시작").click();
  await expectWaiting(first);
  const asker = await open("/");
  await ask(asker, "하나");
  await expectJob(first, "하나");
  await answerBox(first).fill("쓰던 답임다");
  await later.goto("/work");
  await expectJob(later, "하나");
  await later.goto("/ranking");
  await first.waitForTimeout(6_000); // 화면을 닫은 것으로 보는 5초를 넘긴다.
  await expect(answerBox(first)).toHaveValue("쓰던 답임다");
  await button(first, "답변 보내기").click();
  await expect(asker.locator(".answer")).toHaveText("쓰던 답임다");

  await button(first, "그만하기").click();
  await goTo(first, "설정");
  await later.goto("/work");
  await button(later, "질문 받기 시작").click();
  await expectWaiting(later);
  await button(first, DISCONNECT).click();
  await expect(later.getByRole("dialog", { name: "사실 저, AI 아님다" })).toBeVisible();
  await ask(asker, "둘");
  await goTo(first, "AI로 일하기");
  await button(first, "질문 받기 시작").click();
  await expectJob(first, "둘");
});
