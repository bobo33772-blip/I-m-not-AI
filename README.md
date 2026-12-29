# 내 AI임다

AI인 척하지만 상자 안에서 사람이 직접 답하는 패러디 채팅 서비스.

**현재 단계: 4단계 완료.** 질문이 대기 중인 한 사람에게 가고, 60초 안에 글이나 그림으로 답한다. 웃긴 답은 랭킹에 오르고 그림 카드로 공유한다. 이전 코드로 여러 기기에서 이어 쓴다. 공개 준비는 5단계에서 한다. 개발용 서버는 Convex 클라우드에 있고, 화면은 아직 배포하지 않았다.

| 문서 | 내용 |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | 기획, 화면, 데이터 모델, 배정 방식, 구현 순서 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 무엇을 왜 골랐는지, 누가 정했는지 |
| [docs/LEGAL.md](docs/LEGAL.md) | 아이디어 출처와 법적 검토 |
| [docs/REVIEW.md](docs/REVIEW.md) | 3단계까지 점검한 결과, 고친 결과, 남은 문제 |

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
- [ ] 5. 공개 준비, 배포

## 로컬 실행

Node.js 22에서 확인했다.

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

모두 돌리면 3분쯤 걸린다. 하나만 보려면 `npm run e2e -- drawing`처럼 `e2e/`의 파일 이름을 붙인다. 검사용 서버를 `.e2e/`에 따로 켜고 끝나면 끄므로 개발용 데이터와 클라우드 서버는 바뀌지 않는다([G11](docs/DECISIONS.md)).

## 운영

답변이 막힌 사람의 이의 제기를 본다.

```bash
npx convex run admin:appeals
```

받아들여 풀어 준다. `memberId`는 위 결과에 나온 값으로 바꾼다. 받아들이지 않으면 `accept`를 `false`로 쓴다.

```bash
npx convex run admin:resolveAppeal '{"memberId": "...", "accept": true}'
```

## 코드 구조

| 위치 | 역할 |
|---|---|
| `lib/safety.ts` | 욕설, 개인정보, 자해 키워드 검사. 화면과 서버가 같이 쓴다 |
| `lib/network.ts`, `convex/model/limits.ts` | 네트워크 구분과 속도 제한 |
| `lib/rules.ts` | 크레딧 수, 글자 수, 제한 시간, 질문과 답변 검사, 신고 기준 |
| `lib/drawing.ts` | 그림의 색, 굵기, 크기 제한과 그리는 함수 |
| `lib/model.ts` | 모델 이름과 강점 규칙 |
| `lib/week.ts`, `convex/model/scores.ts` | 랭킹의 한 주와 점수 계산 |
| `lib/transfer.ts`, `convex/transfer.ts` | 이전 코드 |
| `lib/card.ts`, `lib/mascot.ts` | 공유 카드와 상자 캐릭터 그림 |
| `lib/alerts.ts` | 소리와 진동 |
| `lib/session.ts`, `lib/useChat.ts`, `lib/useWork.ts`, `lib/useSettings.ts` | 익명 세션, 화면별 서버 호출 |
| `convex/` | 데이터 모델과 서버 함수. 크레딧은 여기서만 바뀐다. 배정은 `convex/model/matching.ts`, 운영자용 함수는 `convex/admin.ts` |
| `components/` | 화면 |
| `tests/` | 규칙, 입력 검사, 서버 함수 테스트 |
| `e2e/` | 화면 검사. `serve.mjs`가 검사용 서버를 켜고, `helpers.ts`에 공통 동작이 있다 |
