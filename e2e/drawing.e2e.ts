import type { Page } from "@playwright/test";
import {
  answerBox,
  ask,
  button,
  expect,
  expectCredits,
  expectJob,
  hire,
  report,
  SMALL_PHONE,
  test,
} from "./helpers";

type Point = [x: number, y: number];

const pad = (page: Page) => page.locator(".pad canvas");

/** 손가락으로 한 획을 긋는다. 좌표는 그림판의 1000×750 기준이다. */
async function draw(page: Page, points: Point[]) {
  const box = (await pad(page).boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: Point[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at.map(([x, y]) => ({
        x: box.x + (x / 1000) * box.width,
        y: box.y + (y / 750) * box.height,
      })),
    });
  await touch("touchStart", [points[0]]);
  for (const point of points.slice(1)) await touch("touchMove", [point]);
  await touch("touchEnd", []);
  await cdp.detach();
}

const circle = (cx: number, cy: number, r: number) =>
  Array.from({ length: 29 }, (_, i): Point => {
    const angle = (i * 2 * Math.PI) / 28;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });

const expectColor = (page: Page, [x, y]: Point, rgb: number[]) =>
  expect
    .poll(() =>
      pad(page).evaluate(
        (canvas: HTMLCanvasElement, [x, y]) => [
          ...canvas.getContext("2d")!.getImageData(x, y, 1, 1).data.slice(0, 3),
        ],
        [x, y],
      ),
    )
    .toEqual(rgb);

const pixels = (canvas: HTMLCanvasElement) => canvas.toDataURL();

test("손가락으로 그린 그림이 질문자에게 똑같이 보인다", async ({ open }) => {
  const worker = await hire(open, "화가상자");
  const asker = await open("/");
  await ask(asker, "웃는 해를 그려 줘");
  await expectJob(worker, "웃는 해를 그려 줘");
  await answerBox(worker).fill("쓰다 만 글");
  await button(worker, "그림으로 답하기").click();
  const send = button(worker, "답변 보내기");
  await expect(send).toBeDisabled();
  await expect(send, "그림판, 도구, 보내기가 한 화면에 들어온다").toBeInViewport({ ratio: 1 });
  await expect(pad(worker)).toBeInViewport({ ratio: 1 });

  await button(worker, "주황").click();
  await button(worker, "굵게").click();
  await draw(worker, circle(500, 375, 190));
  await expectColor(worker, [690, 375], [238, 138, 42]);
  await button(worker, "검정").click();
  await draw(worker, [[430, 320]]);
  await expectColor(worker, [430, 320], [23, 35, 46]);
  await button(worker, "파랑").click();
  await draw(worker, [[60, 700], [300, 700]]);
  await expectColor(worker, [150, 700], [31, 95, 191]);
  await button(worker, "지우개").click();
  await draw(worker, [[40, 700], [330, 700]]);
  await expectColor(worker, [150, 700], [255, 255, 255]);
  expect(await worker.evaluate(() => document.querySelector(".desk")!.scrollTop)).toBe(0);

  await button(worker, "글로 답하기").click();
  await expect(answerBox(worker)).toHaveValue("쓰다 만 글");
  await button(worker, "그림으로 답하기").click();
  await expectColor(worker, [430, 320], [23, 35, 46]);

  const drawn = await pad(worker).evaluate(pixels);
  await send.click();
  await expectCredits(worker, 4);
  const received = asker.getByRole("img", { name: "화가상자의 그림 답변" });
  await expect.poll(() => received.evaluate(pixels)).toBe(drawn);
  await asker.reload();
  await expect.poll(() => received.evaluate(pixels)).toBe(drawn);

  await button(asker, "신고").click();
  await report(asker, "성적인 내용");
  await expect(asker.getByText("신고한 답변이라 숨겼습니다")).toBeVisible();
  await expect(received).toHaveCount(0);
});

test("점 하나나 똑같은 그림은 보낼 수 없다", async ({ open }) => {
  const worker = await hire(open);
  const asker = await open("/");
  const line: Point[] = [[100, 100], [400, 400]];
  await ask(asker, "하나");
  await expectJob(worker, "하나");
  await button(worker, "그림으로 답하기").click();
  await draw(worker, [[300, 300]]);
  await button(worker, "답변 보내기").click();
  await expect(worker.getByText("조금만 더 그려 주세요")).toBeVisible();
  await button(worker, "전체 지우기").click();
  await expectColor(worker, [300, 300], [255, 255, 255]);
  await expect(button(worker, "답변 보내기")).toBeDisabled();
  await draw(worker, line);
  await button(worker, "답변 보내기").click();
  await expectCredits(worker, 4);

  await ask(asker, "둘");
  await expectJob(worker, "둘");
  await button(worker, "그림으로 답하기").click();
  await expect(button(worker, "전체 지우기"), "새 질문은 빈 종이에서 시작한다").toBeDisabled();
  await draw(worker, line);
  await button(worker, "답변 보내기").click();
  await expect(worker.getByText("조금 전에 보낸 답과 같습니다")).toBeVisible();
});

test("좁은 화면에서 마우스로 그리다 밖으로 나가도 보낼 수 있다", async ({ open }) => {
  const worker = await hire(open, "", SMALL_PHONE);
  const asker = await open("/");
  await ask(asker, "하나");
  await expectJob(worker, "하나");
  await button(worker, "그림으로 답하기").click();
  await pad(worker).scrollIntoViewIfNeeded();
  const { x, y } = (await pad(worker).boundingBox())!;
  await worker.mouse.move(x + 50, y + 50);
  await worker.mouse.down();
  await worker.mouse.move(x + 120, y + 100, { steps: 5 });
  await worker.mouse.move(x - 200, y + 100, { steps: 5 });
  await worker.mouse.up();
  await button(worker, "답변 보내기").click();
  await expect(asker.getByRole("img", { name: "이름 없는 모델의 그림 답변" })).toBeVisible();
});
