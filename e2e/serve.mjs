// 화면 검사용 서버. 저장소를 .e2e/<포트>/에 복사하고 거기서 백엔드와 화면을 켠다.
// 개발용 데이터(.convex)와 .env.local, 클라우드 서버는 건드리지 않는다.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const port = process.argv[2];
const root = path.resolve(import.meta.dirname, "..");
const copy = path.join(root, ".e2e", port);
const SOURCES = [
  "app",
  "components",
  "convex",
  "lib",
  "public",
  "next.config.ts",
  "package.json",
  "tsconfig.json",
];

mkdirSync(copy, { recursive: true });
// 지난 검사의 데이터와 접속 설정도 지운다. .next는 다음 빌드가 빨라지게 남긴다.
for (const name of [...SOURCES, ".convex", ".env.local"]) {
  rmSync(path.join(copy, name), { recursive: true, force: true });
}
for (const name of SOURCES) {
  const from = path.join(root, name);
  // 빈 public은 git에 올라가지 않아서 새로 받은 저장소에는 없다.
  if (existsSync(from)) cpSync(from, path.join(copy, name), { recursive: true });
}
cpSync(path.join(root, "e2e/backdoor.ts"), path.join(copy, "convex/e2e.ts"));

// 셸에 남은 배포 설정을 따라가면 클라우드에 올라간다. 모두 빼고 이 컴퓨터에서만 켠다.
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (/^(NEXT_PUBLIC_|CONVEX_|VERCEL)/.test(key)) delete env[key];
}
env.CONVEX_AGENT_MODE = "anonymous";

const bin = (name) => `"${process.execPath}" "${path.join(root, "node_modules", name)}"`;
const next = bin("next/dist/bin/next");
const start = `${next} build && ${next} start -p ${port}`;
// 끝내라는 신호는 아래 프로그램이 같이 받는다. 정리가 끝날 때까지 기다린다.
process.on("SIGINT", () => {});
spawn(process.execPath, [path.join(root, "node_modules/convex/bin/main.js"), "dev", "--start", start], {
  cwd: copy,
  env,
  stdio: "inherit",
}).on("exit", (code) => process.exit(code ?? 1));
