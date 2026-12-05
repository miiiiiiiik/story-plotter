# 스토리 플로터 — 작업 안내

웹소설·소설용 인물·플롯 정리 웹앱. 사용자는 한국어로 소통하며, 차분하고 어른스러운 말투를 선호한다. 아이폰에서 주로 쓴다.

## 지금까지의 경과

1. claude.ai 아티팩트로 처음 만들었다(현재 "스토리 플로터 (이전 버전)", 더 이상 쓰지 않음).
2. 아이폰 단축어로 글감을 자동으로 넣고 싶었으나, 아티팩트는 외부 데이터를 받을 수 없어 GitHub로 옮겼다.
3. 2026-12-05 GitHub 연동 버전 배포 완료. 앱 연결, 글감 단축어 모두 사용자가 직접 설정하고 동작 확인함.
4. 이후 Claude Code에서 수정: 폴더 삭제 시 '폴더만 삭제/모두 삭제' 선택과 10초 되돌리기, 저장 30초 묶음, 나이 표시(숫자일 때만 '세'), 아이폰 가로 넘침 수정.

## 구조

| 저장소 | 공개 | 내용 |
|---|---|---|
| `miiiiiiiik/story-plotter` (여기) | 공개, GitHub Pages(main / root) | 앱 코드만 |
| `miiiiiiiik/story-data` | **비공개** | `library.json`(서재 전체), 이슈 = 단축어로 보낸 글감 |

- 주소: https://miiiiiiiik.github.io/story-plotter/
- 빌드 도구 없음. `index.html` + `app.js` + `style.css` 정적 파일. main에 푸시하면 Pages가 1~2분 뒤 반영.
- 앱 화면: 개요 / 등장인물 / 플롯 보드(막별 장면 카드, 긴장도 곡선, 구조 4종) / 관계도 / 글감함. 왼쪽 서재는 폴더 안 폴더 구조.

### app.js 구역
- 데이터 검증(`normalize`): GitHub·백업에서 들어온 모든 데이터가 거친다. id·색·상태 같은 속성값은 형식 검사, 글은 길이 제한.
- 서재, shell, 글감함(`viewInbox`, `ideaAct`), 각 화면, modal, 내보내기·불러오기(`importData`도 `normalize`를 거침)
- GitHub 동기화: `pullRemote`/`pushRemote`(Contents API, sha로 충돌 감지), `startSync`, `flushSave`(변경을 30초 단위로 묶어 자동 저장, 화면을 떠날 때는 즉시 저장), `resolveConflict`, `pullInbox`(열린 이슈 → 글감함, **저장 성공 후에만** 이슈 닫음, `seenIssues`로 중복 방지), `openGithub`(연결 설정)
- 이벤트 위임: `data-act` 속성으로 분기

### 데이터 형식 (library.json, version 3)
`{version, updatedAt, folders[{id,name,parent}], stories[{id,folder,updatedAt,story{title,logline,genre,theme,synopsis,structure},characters[],scenes[],relations[]}], inbox[{id,issue,text,at}], seenIssues[]}`
필드를 추가하면 `normalize`에도 반드시 반영한다(모르는 글 필드는 보존하지만 형식 검사는 안 됨).

## 보안 원칙 (반드시 지킬 것)

- 이 저장소는 **공개**다. 토큰, 작품 내용, 개인정보를 커밋하지 않는다.
- 토큰은 사용자가 앱 설정 화면에서 입력하고 그 기기 localStorage에만 둔다. 토큰을 대화로 받지 않는다.
- 토큰은 fine-grained, `story-data` 전용, Contents·Issues 읽기/쓰기만. 90일 만료(2027년 3월 초). 갱신 시 앱 설정과 단축어 헤더 두 곳을 바꿔야 한다.
- `index.html`의 CSP를 유지한다: 스크립트는 `'self'`만, 통신은 `https://api.github.com`만. 외부 스크립트·인라인 이벤트 속성(`onclick=` 등)을 쓰지 않는다.
- 화면에 넣는 사용자·원격 데이터는 `esc()`로 이스케이프하거나 `textContent`로 넣는다.
- 데이터 저장소가 공개면 연결을 거부하는 검사를 유지한다.
- Claude는 `story-data`에 접근하지 않는다.

## 글감 단축어 (사용자 아이폰에 설정됨)
입력 요청(텍스트, "글감") → URL 콘텐츠 가져오기: `POST https://api.github.com/repos/miiiiiiiik/story-data/issues`, 헤더 `Authorization: Bearer <토큰>`, `Accept: application/vnd.github+json`, JSON 본문 `{"title":"글감","body":<제공된 입력>}`

## 수정 후 확인 방법
- `node --check app.js`
- 로컬 서버로 띄우고 Playwright로 `https://api.github.com/**`를 가짜 응답으로 가로채 시험한다(연결 → 첫 업로드 → 글감 가져오기 → 장면으로 옮기기 → 충돌 → 조작된 데이터). 실제 GitHub에는 시험 데이터를 보내지 않는다.
- 데이터 형식을 바꾸는 큰 변경 전에는 사용자에게 '내보내기 → 서재 전체 · 백업'을 먼저 해 두라고 안내한다.

## 앞으로 해볼 만한 것 (사용자가 아직 정하지 않음)
- 글감을 특정 작품·막을 골라 장면으로 옮기기(지금은 현재 작품의 첫 막으로만)
- 글감 검색·태그
- 장면별 대사 메모, 세계관 설정 화면
