import { defineConfig } from "@playwright/test";

/** 이 포트를 이미 쓰고 있으면 E2E_PORT로 바꾼다. 도우미도 같은 값을 읽는다. */
export const PORT = Number(process.env.E2E_PORT ?? 3131);

export default defineConfig({
  testDir: "e2e",
  // vitest가 *.test.ts와 *.spec.ts를 가져가서 이름을 다르게 쓴다.
  testMatch: "*.e2e.ts",
  // 모두 한 서버를 쓴다. 동시에 돌면 다른 검사의 질문을 받는다.
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    actionTimeout: 8_000,
    screenshot: "only-on-failure",
    // 손가락으로 누르기 전에는 소리를 막는 실제 휴대폰 브라우저처럼 돈다.
    launchOptions: { args: ["--autoplay-policy=document-user-activation-required"] },
  },
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}`,
    // 처음에는 백엔드 프로그램을 내려받고 화면을 빌드한다.
    timeout: 300_000,
    // 빌드 오류는 stdout에 나온다. 기본값은 숨긴다.
    stdout: "pipe",
    // 바로 죽이면 뒤에서 켠 백엔드와 화면 서버가 남는다.
    gracefulShutdown: { signal: "SIGINT", timeout: 10_000 },
  },
});
