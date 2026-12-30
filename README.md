# 내 AI임다

AI인 척하지만 상자 안에서 사람이 직접 답하는 패러디 채팅 서비스.

**현재 단계: 5단계, 공개 직전.** 질문이 대기 중인 한 사람에게 가고, 60초 안에 글이나 그림으로 답한다. 웃긴 답은 랭킹에 오르고 그림 카드로 공유한다. 약관, 개인정보 처리방침, 봇 확인, 기록 지우기, 운영자 명령까지 만들었다. 아직 배포하지 않았다. Convex 클라우드에는 개발용 서버만 있고, 거기에는 4단계까지 올라가 있다. 프로젝트에 연결하고 `npm run dev:convex`를 켜면 최신으로 바뀐다.

| 문서 | 내용 |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | 기획, 화면, 데이터 모델, 배정 방식, 구현 순서 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 무엇을 왜 골랐는지, 누가 정했는지 |
| [docs/LEGAL.md](docs/LEGAL.md) | 아이디어 출처와 법적 검토 |
| [docs/REVIEW.md](docs/REVIEW.md) | 단계마다 점검한 결과, 고친 결과, 남은 문제 |
| [docs/LAUNCH.md](docs/LAUNCH.md) | 공개하는 날 확인할 것, 문제가 생겼을 때 멈추는 법 |

## 진행 상황

- [x] 0. 법적 검토, 구조 제안
- [x] 구조 승인
- [x] 1-가. 채팅 UI, 크레딧 규칙, 입력 검사
- [x] 1-나. Convex 서버 저장, 익명 세션
- [x] Convex 계정에 프로젝트 연결 (개발용 서버)
- [x] 2. 질문 배정 + 텍스트 답변
- [x] 3. 그림 답변
- [x] 점검에서 찾은 취약점 1~5 고치기
- [x] 4. 반응, 랭킹, 공유 카드, 설정
- [x] 5-가. 공개 준비: 약관, 처리방침, 봇 확인, 기록 지우기, 운영자 명령
- [ ] 5-나. 배포하고 배포한 주소에서 확인

## 로컬 실행

Node.js 22에서 확인했다. 24에서는 단위 검사와 빌드만 돌려 봤다.

```bash
npm install
```

터미널 하나에서 Convex를 켠다. 처음 실행하면 `.env.local`을 만든다. 로그인하지 않으면 내 컴퓨터에서만 도는 백엔드를 쓴다.

```bash
npm run dev:convex
```

내 Convex 계정의 프로젝트에 연결하려면 위 명령 대신 아래 두 명령을 차례로 쓰고, 목록에서 "내 AI임다"를 고른다.

```bash
npx convex login
```

```bash
npx convex dev --configure existing
```

다른 터미널에서 화면을 켜고 http://localhost:3000 을 연다.

```bash
npm run dev
```

## 검사

규칙과 서버 함수는 `npm test`로, 타입과 코드 모양은 `npm run typecheck`와 `npm run lint`로 본다.

화면은 크롬을 띄워 사람처럼 눌러 본다. 처음 한 번은 검사용 크롬을 받는다.

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

모두 돌리면 4분쯤 걸린다. 하나만 보려면 `npm run e2e -- drawing`처럼 `e2e/`의 파일 이름을 붙인다. 검사용 서버를 `.e2e/`에 따로 켜고 끝나면 끄므로 개발용 데이터와 클라우드 서버는 바뀌지 않는다([G11](docs/DECISIONS.md)).

## 배포하기

화면은 Vercel에, 서버는 Convex 운영 서버에 올린다. `vercel.json`에 적은 빌드 명령이 둘을 한 번에 올린다.

1. [Convex 대시보드](https://dashboard.convex.dev)의 "내 AI임다" 프로젝트에서 운영(Production) 서버를 만든다. 지역은 미국(US East)을 고른다. **만든 뒤에는 바꿀 수 없다.** 다른 곳에 만들었으면 `lib/site.ts`의 `SERVER_LOCATION`을 고친다.
2. 운영 서버의 Settings, General에서 Production deploy key를 만든다. 권한은 `deployment:deploy`를 켠다.
3. (했음) Vercel에 프로젝트를 만들고 이 저장소를 연결했다. 다시 만들 때는 Production Branch를 이 저장소의 기본 브랜치로, Node.js를 24.x로 두고, 환경 변수 설정에서 시스템 환경 변수(System Environment Variables)를 켠다. **시스템 변수를 끄면 모든 배포를 건너뛴다.**
4. Vercel의 Environment Variables에 아래 값을 넣는다. 모두 Production에만 켠다.
5. Vercel의 Deployments 화면에서 제목 오른쪽 점 세 개를 누르고 Create Deployment를 골라 기본 브랜치 이름을 넣는다. 저장소에 올리는 것만으로는 배포되지 않는다([까닭](docs/DECISIONS.md#h9-저장소에-올려도-저절로-배포하지-않는다-2026-12-30)).

| 이름 | 값 | 꼭 필요한가 |
|---|---|---|
| `CONVEX_DEPLOY_KEY` | 2번에서 만든 키. **비밀 값이다.** 채팅이나 저장소에 적지 않는다 | 필요하다 |
| `NEXT_PUBLIC_CONTACT_EMAIL` | 약관과 처리방침에 나올 문의 이메일. 누구나 본다 | 필요하다. 없으면 빌드가 멈춘다 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | 봇 확인의 사이트 키 | 권한다. 널리 알리려면 켠다 |

봇 확인을 켜려면 [Cloudflare](https://dash.cloudflare.com/?to=/:account/turnstile)에서 Turnstile 위젯을 만들고 배포한 주소를 넣는다. 종류는 Managed를 고른다. 사이트 키는 위 표대로 Vercel에 넣고, 비밀 키는 Convex 운영 서버의 환경 변수 `TURNSTILE_SECRET_KEY`에 넣는다. **비밀 키만 넣으면 아무도 시작하지 못하고, 사이트 키만 넣으면 봇을 막지 못한다.** 사이트 키를 먼저 넣어 배포하고 비밀 키를 나중에 넣는다. 켜면 한 네트워크에서 시작할 수 있는 사람이 한 시간에 60명에서 1,200명으로 는다([까닭](docs/DECISIONS.md#h11-봇-확인을-켜면-네트워크-제한을-늘린다-2026-12-30)).

공개하기 전에 [docs/LAUNCH.md](docs/LAUNCH.md)를 차례로 확인한다.

## 운영하기

아래 명령은 개발용 서버에서 돈다. 운영 서버에서 쓰려면 끝에 `--prod`를 붙인다. Convex 대시보드의 Functions 화면에서도 같은 함수를 실행할 수 있다.

최근 신고를 본다. 글과 신고받은 사람의 번호(`targetId`)가 나온다.

```bash
npx convex run admin:reports
```

지워 달라는 글을 찾는다. 최근 질문 3천 개와 답변 3천 개에서 찾는다.

```bash
npx convex run admin:find '{"text": "찾을 글"}'
```

질문과 답, 그림을 지운다. 거기 딸린 신고도 사라지고 되돌릴 수 없다. `questionId`는 위 결과에 나온 값이다.

```bash
npx convex run admin:remove '{"questionId": "..."}'
```

답변을 바로 막는다.

```bash
npx convex run admin:blockMember '{"memberId": "...", "days": 7}'
```

그림 답변을 끈다. 다시 켤 때는 `true`를 쓴다.

```bash
npx convex run admin:setDrawing '{"on": false}'
```

답변이 막힌 사람의 이의 제기를 본다.

```bash
npx convex run admin:appeals
```

받아들여 풀어 준다. 받아들이지 않으면 `accept`를 `false`로 쓴다.

```bash
npx convex run admin:resolveAppeal '{"memberId": "...", "accept": true}'
```

Convex의 자동 백업을 켜면 지운 글이 백업에 남는다. 켜려면 처리방침의 "되살리지 않습니다"를 먼저 고친다.

## 코드 구조

| 위치 | 역할 |
|---|---|
| `lib/safety.ts` | 욕설, 개인정보, 자해 키워드 검사. 화면과 서버가 같이 쓴다 |
| `lib/network.ts`, `convex/model/limits.ts` | 네트워크 구분과 속도 제한 |
| `lib/rules.ts` | 크레딧 수, 글자 수, 제한 시간, 질문과 답변 검사, 신고 기준 |
| `lib/drawing.ts` | 그림의 색, 굵기, 크기 제한과 그리는 함수 |
| `lib/model.ts` | 모델 이름과 강점 규칙 |
| `lib/week.ts`, `convex/model/scores.ts` | 랭킹의 한 주와 점수 계산 |
| `lib/site.ts`, `app/terms`, `app/privacy` | 문의 이메일, 시행일, 서버 위치와 그것을 쓰는 약관, 처리방침 |
| `lib/turnstile.ts`, `convex/model/turnstile.ts` | 봇 확인 |
| `convex/model/erase.ts`, `convex/maintenance.ts` | 기록 지우기와 오래된 기록 정리 |
| `next.config.ts`, `vercel.json` | 보안 헤더와 배포 설정 |
| `app/fonts.ts`, `scripts/fonts.py` | 자주 쓰는 글자를 합친 글꼴과 그것을 만드는 프로그램 |
| `lib/transfer.ts`, `convex/transfer.ts` | 이전 코드 |
| `lib/card.ts`, `lib/mascot.ts` | 공유 카드와 상자 캐릭터 그림 |
| `lib/alerts.ts` | 소리와 진동 |
| `lib/session.ts`, `lib/useChat.ts`, `lib/useWork.ts`, `lib/useSettings.ts` | 익명 세션, 화면별 서버 호출 |
| `convex/` | 데이터 모델과 서버 함수. 크레딧은 여기서만 바뀐다. 배정은 `convex/model/matching.ts`, 운영자용 함수는 `convex/admin.ts` |
| `components/` | 화면 |
| `tests/` | 규칙, 입력 검사, 서버 함수 테스트 |
| `e2e/` | 화면 검사. `serve.mjs`가 검사용 서버를 켜고, `helpers.ts`에 공통 동작이 있다 |
