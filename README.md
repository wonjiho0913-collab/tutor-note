# 📒 ClassFlow (GitHub Pages + Firebase 버전)

선생님과 학생·학부모가 수업 일정, 수업료 입금 일정, 수업 내용·숙제, 숙제 이행률, 진도, 질문 채팅을 함께 보는 웹앱이에요.
서버 없이 **GitHub Pages**(화면)와 **Firebase**(구글 로그인 + 데이터 저장)로 24시간 무료로 돌아가요.

## 파일

| 파일 | 역할 |
|---|---|
| `index.html`, `app.js`, `style.css` | 앱 화면 |
| `firebase-config.js` | Firebase 연결 설정 (직접 붙여넣기) |
| `firestore.rules` | 보안 규칙 (누가 무엇을 볼 수 있는지) |
| `ai-worker/` | 시험 분석 AI 중간 서버 (Cloudflare Workers) |
| `mock-db.js` | 테스트용 가짜 저장소 (주소 뒤에 `?mock`) |

## 1. Firebase 준비 (한 번만)

1. https://console.firebase.google.com 에서 **프로젝트 추가** → 이름 예: `tutor-note` (애널리틱스는 꺼도 돼요)
2. **Authentication** → 시작하기 → 로그인 방법에서 **Google** 사용 설정
3. **Firestore Database** → 데이터베이스 만들기 → 위치 `asia-northeast3 (서울)` → **프로덕션 모드**
4. Firestore의 **규칙** 탭에 `firestore.rules` 내용을 통째로 붙여넣고 **게시**
5. 프로젝트 설정(⚙️) → 내 앱 → **웹 앱 추가(</>)** → 나오는 `firebaseConfig` 값을 `firebase-config.js`에 붙여넣기
6. **Authentication → 설정 → 승인된 도메인**에 `아이디.github.io` 추가 (GitHub Pages 주소)

## 2. GitHub Pages에 올리기

1. GitHub에 새 저장소 만들기 (예: `tutor-note`, Public)
2. 이 폴더의 파일을 올리기
3. 저장소 **Settings → Pages** → Branch: `main` / `(root)` → Save
4. 1~2분 뒤 `https://아이디.github.io/tutor-note/` 로 접속

## 3. 시험 분석을 자동으로 바꾸기 (선택, 유료)

기본은 **무료 복사·붙여넣기 방식**이라 아래 설정이 필요 없어요. 시험지를 올리면 바로 분석되게 하고 싶을 때만 하세요.

AI 키를 앱에 넣으면 누구나 볼 수 있어서, 키를 숨겨 주는 작은 중간 서버(`ai-worker/`)를 따로 써요.

1. **규칙 먼저**: `firestore.rules` 내용을 Firestore **규칙** 탭에 다시 붙여넣고 **게시**
2. **AI 키**: https://platform.claude.com 에서 결제 수단을 등록하고 API 키 만들기 (쓴 만큼 요금이 나와요. 월 사용 한도를 정해 두세요)
3. **중간 서버**: https://dash.cloudflare.com → Workers → GitHub 저장소 가져오기 → 이 저장소 선택 → 이름 `classflow-ai`, 루트 폴더 `ai-worker`
4. 만들어진 Worker의 설정에서 **Secret** 두 개 추가
   - `ANTHROPIC_API_KEY`: 2번에서 만든 키
   - `ALLOWED_EMAILS`: AI를 쓸 선생님 구글 이메일 (여러 명이면 쉼표로 구분)
5. Worker 주소(`https://classflow-ai.….workers.dev`)를 `firebase-config.js`의 `AI_REPORT_URL`에 넣기

키는 Cloudflare Secret에만 넣고, 코드·GitHub·채팅에는 절대 붙여넣지 마세요.

## 사용 흐름

- **시험 분석**: **AI에게 보낼 문장 복사** → 쓰고 있는 AI 채팅에 채점한 시험지 사진과 함께 보내기 → 받은 답을 붙여넣으면 항목별로 나뉘어요. 확인·수정한 뒤 **공개**해야 학생·학부모에게 보여요.

- **선생님**: 선생님 탭 → 구글 로그인 → 세션(반) 만들기 → 매주 수업 일정 → 학생 추가 (결제 주기·금액·선불/후불)
- 학생을 추가하면 **학생 코드**와 **학부모 코드**가 따로 생겨요. 앱 주소와 함께 각각 알려주세요.
  - 학생 코드로 들어오면: 수업·숙제, 진도, **질문 채팅** (수업료는 안 보여요)
  - 학부모 코드로 들어오면: 수업·숙제, 진도, **수업료 안내** (채팅은 안 보여요)
- **학생·학부모**: 학생·학부모 탭 → 구글 로그인 → 코드 한 번 입력. 다음부터는 로그인만 하면 돼요.
  자녀가 여러 명이면 화면 위 `＋`로 코드를 추가하고 위쪽 선택 상자로 바꿔 볼 수 있어요.
- 수업 기록 1개 = 1회차. 회차 수와 매주 일정으로 **다음 입금 예정일**을 자동 계산해요.
- **코드 재발급**을 하면 학생·학부모 코드가 모두 새로 바뀌고, 연결된 계정이 모두 끊겨요 (기기 분실·잘못 공유했을 때).

## 내 컴퓨터에서 미리 보기

```bash
python3 -m http.server 8080
```
→ http://localhost:8080 (Firebase 연결) 또는 http://localhost:8080/?mock (가짜 저장소로 화면만 확인)

## 보안 메모

- 시험지 파일은 ClassFlow에 저장하지 않아요. 선생님이 AI 채팅에 올릴 때는 그 회사로 보내지니, 채팅 설정에서 학습 사용을 끄고 이름·학교는 가리고 학생·학부모에게 미리 알려 동의를 받으세요.
- 선생님은 자기가 만든 세션만, 학생·학부모는 코드로 연결된 자기 학생 정보만 볼 수 있어요.
- 학생 계정은 수업료를, 학부모 계정은 채팅을 볼 수 없어요 (보안 규칙으로도 막혀 있어요).
- 같은 반 다른 학생의 숙제 이행률·수업료·진도·채팅은 서로 보이지 않아요. (수업 내용·숙제는 반 전체 공통)
- 세션·학생 메모는 선생님만 볼 수 있어요.
