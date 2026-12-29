import { ask, button, expect, expectJob, expectWaiting, makeModel, PHONE, reply, test } from "./helpers";

type Watched = typeof globalThis & { audio?: AudioContext; beeps: number; buzzes: number };

test("한 번 누르면 소리가 풀리고, 질문이 오면 소리와 진동으로 알린다", async ({ open }) => {
  const asker = await open("/");
  const setup = await open("/work", PHONE);
  await makeModel(setup, "");
  await setup.reload();
  await expect(button(setup, "질문 받기 시작")).toBeInViewport({ ratio: 1 });
  const start = (await button(setup, "질문 받기 시작").boundingBox())!;
  const context = setup.context();
  await setup.close();

  await context.addInitScript(() => {
    const w = window as unknown as Watched;
    w.beeps = w.buzzes = 0;
    w.AudioContext = class extends AudioContext {
      constructor() {
        super();
        w.audio = this;
      }
    };
    const beep = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      w.beeps += 1;
      beep.call(this, when);
    };
    navigator.vibrate = () => Boolean((w.buzzes += 1));
    // evaluate로 물으면 브라우저가 화면을 누른 것으로 친다. 화면이 스스로 말하게 한다.
    addEventListener("click", () =>
      setTimeout(() => console.log(`소리: ${w.audio?.state}`), 300),
    );
  });

  const worker = await context.newPage();
  await worker.goto("/work");
  // 여기서부터 소리 상태를 듣기 전까지는 locator도 쓰지 않는다. 같은 이유다.
  await new Promise((done) => setTimeout(done, 1_500));
  const heard = worker.waitForEvent("console", (m) => m.text().startsWith("소리: "));
  await worker.touchscreen.tap(start.x + start.width / 2, start.y + start.height / 2);
  expect((await heard).text()).toBe("소리: running");
  await expectWaiting(worker);

  const alerts = () =>
    worker.evaluate(() => {
      const { beeps, buzzes } = window as unknown as Watched;
      return { beeps, buzzes };
    });
  await ask(asker, "하나");
  await expectJob(worker, "하나");
  await expect.poll(alerts).toEqual({ beeps: 2, buzzes: 1 });
  await reply(worker, "첫 번째 답임다");
  await expectWaiting(worker);

  // 전화가 오거나 화면이 잠기면 브라우저가 소리를 멈춘다.
  await worker.evaluate(() => (window as unknown as Watched).audio!.suspend());
  await ask(asker, "둘");
  await expectJob(worker, "둘");
  await expect.poll(alerts).toEqual({ beeps: 4, buzzes: 2 });
});
