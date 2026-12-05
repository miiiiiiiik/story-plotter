# 스토리 플로터

등장인물, 플롯, 관계도를 정리하는 웹앱입니다. GitHub Pages로 게시하고, 작품 데이터는 **별도의 비공개 저장소**에 저장합니다.

## 구조

| 저장소 | 공개 | 내용 |
|---|---|---|
| `story-plotter` (이 저장소) | 공개 | 앱 코드만. 작품 데이터나 토큰은 없음 |
| `story-data` | **비공개** | `library.json`(작품 전체), `manuscripts/<작품 id>/`(원고: `episodes.json` 회차 목록, `<회차 id>.md` 회차 본문), 이슈(단축어로 보낸 글감) |

- 앱은 `story-data`의 `library.json`을 읽고 씁니다. 저장할 때마다 커밋이 남아 이전 버전을 되살릴 수 있습니다.
- 원고 화면(`write.html`)은 회차 단위로 원고를 씁니다. 플롯(`library.json`)은 읽기만 하고, 원고는 `manuscripts/` 아래 회차별 파일로 따로 저장합니다.
- 화면 코드는 `app.js`(플롯)와 `write.js`(원고), 둘이 함께 쓰는 데이터 검증·GitHub 통신은 `core.js`에 있습니다.
- 아이폰 단축어가 `story-data`에 이슈를 만들면, 앱이 열릴 때 글감함으로 가져오고 저장에 성공한 뒤 이슈를 닫습니다.

## 보안 설계

- 토큰은 코드나 저장소에 넣지 않습니다. 앱의 **GitHub** 설정 화면에서 입력하며, 그 기기의 브라우저에만 보관됩니다.
- 토큰은 `story-data` 하나에만 접근하는 세분화된 토큰(fine-grained)을 씁니다. 권한은 **Contents: 읽기/쓰기**, **Issues: 읽기/쓰기**만 줍니다.
- 페이지의 콘텐츠 보안 정책(CSP)으로 스크립트는 이 저장소의 `app.js`만 실행되고, 데이터 전송은 `api.github.com`으로만 허용됩니다.
- 데이터 저장소가 공개 상태면 연결을 거부합니다.
- GitHub나 백업에서 들어온 데이터는 형식을 검사하고, 글은 모두 글자로만 화면에 표시합니다.
- 토큰이 노출됐다고 생각되면 GitHub → Settings → Developer settings → Personal access tokens에서 즉시 폐기(Revoke)하고 새로 만드세요.

## 글감 단축어 (요청 형식)

- `POST https://api.github.com/repos/<사용자>/story-data/issues`
- 헤더: `Authorization: Bearer <토큰>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`
- 본문(JSON): `{"title": "글감", "body": "<글감 내용>"}`
