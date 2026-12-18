# 📒 과외노트 (GitHub Pages + Firebase 버전)

선생님과 학생·학부모가 수업 일정, 수업료 입금 일정, 수업 내용·숙제, 숙제 이행률, 진도, 질문 채팅을 함께 보는 웹앱이에요.
서버 없이 **GitHub Pages**(화면)와 **Firebase**(구글 로그인 + 데이터 저장)로 24시간 무료로 돌아가요.

## 파일

| 파일 | 역할 |
|---|---|
| `index.html`, `app.js`, `style.css` | 앱 화면 |
| `firebase-config.js` | Firebase 연결 설정 (직접 붙여넣기) |
| `firestore.rules` | 보안 규칙 (누가 무엇을 볼 수 있는지) |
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

## 사용 흐름

- **선생님**: 선생님 탭 → 구글 로그인 → 세션(반) 만들기 → 매주 수업 일정 → 학생 추가 (결제 주기·금액·선불/후불)
- 학생을 추가하면 **6자리 접속 코드**가 생겨요. 학생·학부모에게 앱 주소와 코드를 알려주세요.
- **학생·학부모**: 학생·학부모 탭 → 구글 로그인 → 코드 한 번 입력 (학생/학부모 선택). 다음부터는 로그인만 하면 돼요.
  자녀가 여러 명이면 화면 위 `＋`로 코드를 추가하고 위쪽 선택 상자로 바꿔 볼 수 있어요.
- 수업 기록 1개 = 1회차. 회차 수와 매주 일정으로 **다음 입금 예정일**을 자동 계산해요.
- **코드 재발급**을 하면 기존 코드와 연결된 계정이 모두 끊겨요 (기기 분실·잘못 공유했을 때).

## 내 컴퓨터에서 미리 보기

```bash
python3 -m http.server 8080
```
→ http://localhost:8080 (Firebase 연결) 또는 http://localhost:8080/?mock (가짜 저장소로 화면만 확인)

## 보안 메모

- 선생님은 자기가 만든 세션만, 학생·학부모는 코드로 연결된 자기 학생 정보만 볼 수 있어요.
- 같은 반 다른 학생의 숙제 이행률·수업료·진도·채팅은 서로 보이지 않아요. (수업 내용·숙제는 반 전체 공통)
- 세션·학생 메모는 선생님만 볼 수 있어요.
