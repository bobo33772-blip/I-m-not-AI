import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  test as base,
  devices,
  expect,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import axe from "axe-core";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { api } from "../convex/_generated/api";
import type { ReportReason } from "../lib/rules";
import { PORT } from "../playwright.config";

export { expect };
export const PHONE = devices["iPhone 13"];
export const SMALL_PHONE = { viewport: { width: 320, height: 568 } };

/** 화면이 붙은 백엔드의 주소. 검사는 데이터를 모두 지우므로 이 컴퓨터가 아니면 멈춘다. */
function backendUrl(): string {
  const env = readFileSync(path.join(__dirname, `../.e2e/${PORT}/.env.local`), "utf8");
  const url = env.match(/^NEXT_PUBLIC_CONVEX_URL=(.+)$/m)?.[1] ?? "";
  if (new URL(url).hostname !== "127.0.0.1") throw new Error(`검사용 서버가 아니다: ${url}`);
  return url;
}

/** backdoor.ts의 함수를 부른다. */
export const backdoor = (name: "reset" | "expireAll" | "setDrawing" | "endRest", args = {}) =>
  new ConvexHttpClient(backendUrl()).mutation(anyApi.e2e[name], args);

type Open = (path: string, options?: BrowserContextOptions & { start?: boolean }) => Promise<Page>;

/** open은 처음 온 사람의 브라우저를 하나 연다. 검사마다 빈 서버에서 시작하고, 콘솔 오류가 있으면 실패한다. */
export const test = base.extend<{ open: Open }>({
  open: async ({ browser }, provide) => {
    await backdoor("reset");
    const errors: string[] = [];
    await provide(async (path, { start = true, ...options } = {}) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
      context.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      context.on("weberror", (e) => errors.push(String(e.error())));
      const page = await context.newPage();
      await page.goto(path);
      if (start) await begin(page);
      return page;
    });
    expect(errors, "콘솔 오류").toEqual([]);
  },
});

/** 첫 안내를 넘긴다. */
export async function begin(page: Page) {
  // 다른 화면이 숨은 채 남아 있을 수 있어서, 보이는 것만 찾는다.
  await page.getByRole("checkbox", { name: "만 14세 이상입니다" }).check();
  await button(page, "알겠슴다, 시작하기").click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const questionBox = (page: Page) => page.getByRole("textbox", { name: "질문" });
export const answerBox = (page: Page) => page.getByRole("textbox", { name: "답변" });

export const expectCredits = (page: Page, credits: number) =>
  expect(page.locator(".credits:visible b")).toHaveText(String(credits));

export async function ask(page: Page, text: string) {
  await questionBox(page).fill(text);
  await questionBox(page).press("Enter");
}

/** 답변자에게 이 질문이 올 때까지 기다린다. */
export const expectJob = (page: Page, text: string) =>
  expect(page.locator(".job-text")).toHaveText(text);

export const expectWaiting = (page: Page) =>
  expect(page.getByRole("heading", { name: "질문을 기다리는 중" })).toBeVisible();

export async function reply(page: Page, text: string) {
  await answerBox(page).fill(text);
  await button(page, "답변 보내기").click();
}

export async function makeModel(page: Page, name: string) {
  for (const strength of ["공감", "드립", "논리"]) await button(page, strength).click();
  await page.getByLabel("모델 이름").fill(name);
  await button(page, "이 모델로 정하기").click();
  await expect(button(page, "질문 받기 시작")).toBeVisible();
}

/** 모델을 만들고 질문을 기다리는 사람. */
export async function hire(open: Open, name = "", options: BrowserContextOptions = PHONE) {
  const page = await open("/work", options);
  await makeModel(page, name);
  await button(page, "질문 받기 시작").click();
  await expectWaiting(page);
  return page;
}

export async function report(page: Page, reason: ReportReason) {
  await page.getByLabel(reason).check();
  await button(page, "신고하기").click();
}

/** 다른 인터넷에서 들어온 질문자. 화면은 모두 한 주소로 보여서, 네트워크를 나눠 셀 때는 이 사람을 쓴다. */
export async function outsider(ip: string) {
  const client = new ConvexHttpClient(backendUrl(), {
    fetch: (url, init) =>
      fetch(url, { ...init, headers: { ...init?.headers, "x-forwarded-for": ip } }),
  });
  const session = randomBytes(32).toString("hex");
  await client.action(api.members.start, { session, ageConfirmed: true });
  return {
    ask: (text: string) => client.mutation(api.chat.ask, { session, text, piiConfirmed: false }),
    async report(reason: ReportReason) {
      const { questions } = (await client.query(api.chat.state, { session }))!;
      await client.mutation(api.chat.reportAnswer, {
        session,
        questionId: questions.at(-1)!.id,
        reason,
      });
    },
  };
}

/** 접근성 규칙(WCAG 2.2 AA)을 지키고, 가로 320px에서도 옆으로 넘치거나 글자가 잘리지 않는지 본다. */
export async function expectUsable(page: Page, screen: string) {
  // 창이 나타나는 동안에는 글자가 옅어서 색 대비가 틀리게 나온다.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const { violations } = await axe.run(document, { runOnly: tags });
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
  });
  expect(violations, `${screen} 접근성`).toEqual([]);

  const size = page.viewportSize()!;
  await page.setViewportSize(SMALL_PHONE.viewport);
  const spilled = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("html,.desk,.log,dialog,h1,h2,p,b,a,label,output,button")]
        .filter((e) => e.clientWidth && !e.classList.contains("hidden"))
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => `${e.tagName}.${e.className}`),
    );
  await expect.poll(spilled, { message: `${screen} 320px` }).toEqual([]);
  await page.setViewportSize(size);
}
