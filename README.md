# 내 AI임다

AI인 척하지만 상자 안에서 사람이 직접 답하는 패러디 채팅 서비스.

**현재 단계: 1단계 화면과 규칙 완료, 저장 방식 결정 대기.** 데이터는 아직 브라우저(localStorage)에만 저장되고, 답변자 연결은 없다.

| 문서 | 내용 |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | 기획, 화면, 데이터 모델, 배정 방식, 구현 순서 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 무엇을 왜 골랐는지, 누가 정했는지 |
| [docs/LEGAL.md](docs/LEGAL.md) | 아이디어 출처와 법적 검토 |

## 진행 상황

- [x] 0. 법적 검토, 구조 제안
- [x] 구조 승인 (저장 방식은 다시 검토)
- [x] 1-가. 채팅 UI, 크레딧 규칙, 입력 검사
- [ ] 1-나. 저장 방식 결정, 익명 세션과 서버 저장
- [ ] 2. 질문 배정 + 텍스트 답변
- [ ] 3. 그림 답변
- [ ] 4. 랭킹 + 설정
- [ ] 5. 공개 준비, 배포

## 로컬 실행

Node.js 22에서 확인했다. 환경 변수는 아직 필요 없다.

```bash
npm install
```

```bash
npm run dev
```

http://localhost:3000 을 연다. 검사는 `npm test`, `npm run typecheck`, `npm run lint`로 한다.

## 코드 구조

| 위치 | 역할 |
|---|---|
| `lib/safety.ts` | 욕설, 개인정보, 자해 키워드 검사 |
| `lib/rules.ts` | 크레딧과 질문 규칙 |
| `lib/store.ts` | 임시 저장소. 저장 방식이 정해지면 이 파일을 서버 호출로 바꾼다 |
| `components/` | 화면 |
| `tests/` | 규칙과 입력 검사 테스트 |
