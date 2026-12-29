import type { Page } from "@playwright/test";
import {
  ask,
  button,
  expect,
  expectJob,
  expectUsable,
  hire,
  PHONE,
  reply,
  test,
} from "./helpers";

/** 만든 카드의 크기. 그림을 실제로 읽어 본다. */
async function cardSize(page: Page) {
  const card = page.locator(".card-preview img");
  await expect(card).toBeVisible();
  return await card.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
}

test("웃긴 답은 랭킹에 바로 오른다", async ({ open }) => {
  const viewer = await open("/ranking", { ...PHONE, start: false });
  await expect(viewer.getByRole("heading", { name: "아직 아무도 못 웃겼슴다" })).toBeVisible();
  await expectUsable(viewer, "빈 랭킹");

  const worker = await hire(open, "야근하는상자");
  await expectUsable(worker, "답변 대기");
  const asker = await open("/", PHONE);
  await ask(asker, "월요일은 왜 이렇게 빨리 돌아오나요?");
  await expectJob(worker, "월요일은 왜 이렇게 빨리 돌아오나요?");
  await expectUsable(worker, "답변 쓰기");
  await reply(worker, "일요일이 도망가면서 밀어 넣기 때문임다.");
  await button(asker, "웃겼슴다").click();
  await expect(button(asker, "웃겼슴다")).toHaveAttribute("aria-pressed", "true");
  await expectUsable(asker, "답변 화면");

  await expect(worker.getByText("웃겼다고 함다! 모두 1번")).toBeVisible();
  await expect(viewer.locator(".ranks > li")).toContainText("야근하는상자");

  await worker.getByRole("link", { name: "랭킹" }).click();
  await expect(worker.locator(".ranks > li.mine")).toContainText("나");
  await expectUsable(worker, "랭킹");
  await button(worker, "지난주").click();
  await expect(worker.getByRole("heading", { name: "지난주는 조용했슴다" })).toBeVisible();
});

test("모델과 답을 카드로 만들어 저장한다", async ({ open }) => {
  const worker = await hire(open, "야근하는상자");
  const asker = await open("/", PHONE);
  await ask(asker, "짧은 질문");
  await expectJob(worker, "짧은 질문");
  await reply(worker, "짧은 답임다.");
  await button(asker, "카드 만들기").click();
  expect((await cardSize(asker))[0]).toBe(1080);
  await expectUsable(asker, "답변 카드 창");
  const download = asker.waitForEvent("download");
  await asker.getByRole("link", { name: "그림 저장" }).click();
  expect((await download).suggestedFilename()).toBe("nae-ai-imda-answer.png");
  await button(asker, "닫기").click();

  const long = "가나다라마바사 아자차카타파하 ".repeat(18).trim();
  await ask(asker, long);
  await expectJob(worker, long);
  await reply(worker, "긴 답변임다. 상자 안은 생각보다 넓고 따뜻함다. ".repeat(17).trim());
  await expect(button(asker, "카드 만들기")).toHaveCount(2);
  await button(asker, "카드 만들기").last().click();
  const [width, height] = await cardSize(asker);
  expect(width).toBe(1080);
  expect(height).toBeGreaterThan(1350);
  expect(height).toBeLessThan(2500);

  await button(worker, "그만하기").click();
  await button(worker, "모델 카드 만들기").click();
  expect(await cardSize(worker)).toEqual([1080, 1350]);
  await expectUsable(worker, "모델 카드 창");
});
