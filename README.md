# 한국 밥상

오늘 급식을 보여주고, 정한 시간에 메뉴를 알림으로 보내는 학교 급식 서비스예요.

![한국 밥상의 알림 설정, 급식, 어두운 화면](docs/screenshot.jpg)

## 만든 이유

오늘 급식을 보려고 매번 찾아 들어가는 건 번거로워요. 정한 시간에 메뉴가 먼저 도착하면 편하겠다고 생각했어요.

## 주요 기능

- **오늘 급식**: 아침, 점심, 저녁 중 지금 식사를 강조해요. 원산지와 영양정보도 볼 수 있어요.
- **급식 알림**: 로그인 없이 시간과 요일을 정해요. 최대 1,000기기까지 신청할 수 있어요.
- **카카오톡 챗봇**: 급식을 물으면 메뉴를 카드 이미지로 만들어 답해요.
- **화면 모드**: 밝게, 어둡게, 자동 중에 고를 수 있어요.

## 쓴 기술

| 기술 | 쓴 곳 |
|---|---|
| JavaScript | 급식 화면과 알림 설정 |
| Cloudflare Pages Functions | 급식 조회, 챗봇 응답, 카드 이미지 |
| Cloudflare Workers, Queues | 매분 보낼 알림을 찾아 줄 세워 보내고, 실패하면 다시 보내요 |
| Cloudflare D1 | 알림을 신청한 기기와 시간 저장 |
| Web Push | 앱 설치 없이 보내는 알림 |
| 나이스 API | 학교 급식 식단 |

## 실행하기

Node.js와 pnpm이 필요해요.

```bash
pnpm install
cp .dev.vars.example .dev.vars
npx wrangler pages dev "$(node scripts/stage.mjs)"
```

급식을 불러오려면 `.dev.vars`에 [나이스 교육정보 개방 포털](https://open.neis.go.kr)의 인증키와 학교 코드를 넣어야 해요.

> `wrangler pages dev .`처럼 폴더를 그대로 열지 마세요. 키가 든 `.dev.vars`까지 웹 주소로 열려요. `scripts/stage.mjs`는 공개할 파일만 임시 폴더에 모아요.

| 이름 | 쓰는 곳 |
|---|---|
| `NEIS_API_KEY` | 나이스 API 인증키 |
| `NEIS_OFFICE_CODE`, `NEIS_SCHOOL_CODE` | 교육청 코드와 학교 코드 |
| `PUSH_SERVER` | 알림 서버 주소. 비워 두면 알림만 꺼져요 |

테스트는 이렇게 실행해요.

```bash
node --test tests/*.test.mjs
```

## 알림 서버 배포하기

알림은 `push/` 폴더의 Worker가 따로 맡아요. Cloudflare에 D1 데이터베이스와 `meal-push-send` 대기열을 만들고, `push/wrangler.jsonc`의 `YOUR_…` 값을 바꾼 다음 배포해요. 알림용 키는 `scripts/init-push-keys.mjs`로 처음 한 번만 만들어요. 다시 만들면 기존 신청이 모두 끊겨요.

코드의 `meal.example.com`도 실제 주소로 바꿔야 해요.

## 폴더

- `functions/`: 급식 조회, 챗봇, 카드 이미지
- `push/`: 알림 서버와 데이터베이스 구조
- `scripts/`: 배포와 점검 도구
- `tests/`: 알림 테스트

공개용 저장소라 학교 이름은 한국고등학교로 바꿨어요. 학교 공식 서비스가 아닌 개인 프로젝트예요.
