import {
  ask,
  backdoor,
  begin,
  button,
  expect,
  expectCredits,
  questionBox,
  SMALL_PHONE,
  test,
} from "./helpers";

test("첫 안내는 14세 이상을 확인해야 넘어간다", async ({ open }) => {
  const page = await open("/", { start: false });
  const welcome = page.getByRole("dialog", { name: "사실 저, AI 아님다" });
  await expect(welcome).toBeVisible();
  // 크롬은 Esc를 두 번 누르면 막아 둔 창도 닫으려고 한다.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(welcome).toBeVisible();
  await expect(button(page, "알겠슴다, 시작하기")).toBeDisabled();
  await begin(page);
  await expectCredits(page, 3);
});

test("질문마다 크레딧이 줄고, 취소하거나 만료되면 돌아온다", async ({ open }) => {
  const page = await open("/");
  await ask(page, "고양이는 왜 상자에 들어가?");
  await expectCredits(page, 2);
  await expect(page.getByText("생각 중")).toBeVisible();
  await ask(page, "점심 뭐 먹지?");
  await expectCredits(page, 1);
  await ask(page, "월요일은 왜 와?");

  const popup = page.getByRole("dialog", { name: "크레딧이 부족합니다." });
  await expect(popup).toBeVisible();
  await expectCredits(page, 0);
  await expect(page.getByRole("button", { name: /크레딧 충전하기/ })).toBeDisabled();
  await button(page, "닫기").click();
  await ask(page, "하나 더");
  await expect(popup).toBeVisible();
  await expect(page.locator(".turns > li")).toHaveCount(3);
  await button(page, "닫기").click();

  await page.reload();
  await expect(page.locator(".turns > li")).toHaveCount(3);
  await expectCredits(page, 0);
  await expect(popup).toBeHidden();

  await button(page, "질문 취소").first().click();
  await expectCredits(page, 1);
  await backdoor("expireAll");
  await expectCredits(page, 3);
  await expect(page.getByText("상자 안에 아무도 없었습니다")).toHaveCount(2);
});

test("다른 탭에 바로 보이고, Enter를 연달아 눌러도 한 번만 보낸다", async ({ open }) => {
  const page = await open("/");
  const tab = await page.context().newPage();
  await tab.goto("/");
  await expectCredits(tab, 3);
  await ask(tab, "다른 탭에서 질문");
  await expect(page.getByText("다른 탭에서 질문")).toBeVisible();
  await expectCredits(page, 2);

  await questionBox(page).fill("줄");
  await questionBox(page).press("Shift+Enter");
  await expect(questionBox(page)).toHaveValue("줄\n");
  await questionBox(page).fill("연타");
  // 따로 누르면 그 사이에 첫 질문이 끝난다. 답을 기다리는 동안 또 누른 것처럼 한 번에 보낸다.
  await questionBox(page).evaluate((box) => {
    const enter = { key: "Enter", bubbles: true, cancelable: true };
    box.dispatchEvent(new KeyboardEvent("keydown", enter));
    box.dispatchEvent(new KeyboardEvent("keydown", enter));
  });
  await expect(page.getByText("연타", { exact: true })).toBeVisible();
  // 두 번째 질문이 늦게 뜰 수 있어서 서버에 남은 것을 다시 읽는다.
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByText("연타", { exact: true })).toHaveCount(1);
  await expectCredits(page, 1);
});

test("다른 화면에 다녀와도 크레딧 창이 다시 뜨지 않는다", async ({ open }) => {
  const page = await open("/");
  for (const [text, left] of [["하나", 2], ["둘", 1], ["셋", 0]] as const) {
    await ask(page, text);
    await expectCredits(page, left);
  }
  await page.getByRole("link", { name: "직접 AI가 되기" }).click();
  await expect(page.getByRole("heading", { name: "어떤 AI임까?" })).toBeVisible();
  await page.getByRole("link", { name: "질문하기" }).click();
  await expect(page.getByText("셋", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("자해 신호에는 인터넷이 끊겨도 상담 번호를 보여 주고 질문을 보내지 않는다", async ({ open }) => {
  const page = await open("/");
  const crisis = page.getByRole("alert").filter({ hasText: "지금 많이 힘드신가요?" });
  await ask(page, "요즘 죽고 싶어");
  await expect(crisis.getByRole("link", { name: /109/ })).toHaveAttribute("href", "tel:109");
  await expect(crisis.getByRole("link", { name: /1577-0199/ })).toHaveAttribute("href", "tel:1577-0199");
  await expect(page.locator(".turns > li")).toHaveCount(0);
  await expectCredits(page, 3);
  await button(page, "닫기").click();
  await page.context().setOffline(true);
  await ask(page, "자해하고 싶어");
  await expect(crisis).toBeVisible();
});

test("욕설은 막고, 개인정보는 확인을 받는다", async ({ open }) => {
  const page = await open("/");
  await ask(page, "씨.발 뭐냐");
  await expect(page.getByRole("alert").filter({ hasText: "욕설" })).toBeVisible();
  await expect(questionBox(page)).toHaveValue("씨.발 뭐냐");

  await ask(page, "010-1234-5678 이 번호 누구야?");
  await expect(page.getByRole("dialog").getByText("전화번호", { exact: true })).toBeVisible();
  await expectCredits(page, 3);
  await button(page, "고쳐 쓰기").click();
  await expect(questionBox(page)).toHaveValue("010-1234-5678 이 번호 누구야?");
  await questionBox(page).press("Enter");
  await button(page, "그대로 보내기").click();
  await expect(page.locator(".turns > li")).toHaveCount(1);
  await expectCredits(page, 2);
});

test("띄어쓰기 없는 300자도 좁은 화면에서 넘치지 않는다", async ({ open }) => {
  const page = await open("/", SMALL_PHONE);
  await ask(page, "가".repeat(300));
  await expect(page.locator(".ask")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
