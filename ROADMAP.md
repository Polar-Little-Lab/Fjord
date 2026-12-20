# GitKraken 비AI 기능 대조표 · RC8 이후 개발 브랜치

공식 [브랜치 전환과 드래그](https://help.gitkraken.com/gitkraken-desktop/branching-and-merging/), [검색](https://help.gitkraken.com/gitkraken-desktop/search/), [화면](https://help.gitkraken.com/gitkraken-desktop/interface/), [설정](https://help.gitkraken.com/gitkraken-desktop/preferences/), [키보드 단축키](https://help.gitkraken.com/gitkraken-desktop/keyboard-shortcuts/)와 비교합니다. 구현 열은 코드가 있는 범위이며 모든 경우의 동작을 보장하지 않습니다.

| 영역 | 구현 범위 | 남은 작업 |
|---|---|---|
| 저장소 | 열기·초기화·얕은 복제·진행·중단, 탭 정렬·복원·그룹·별칭·즐겨찾기, 다중 경로 Sparse Checkout, 복제 실패 잔여 파일 안내, 워크트리 일괄 탭 그룹 및 새로 고침 시 생성·삭제 반영 및 파일 시스템 이벤트와 6초 주기 변경 감지, 수정 파일 메타데이터와 스테이징 객체 변경 감지, 그룹 관리 | 대규모 변경 목록의 감시 비용, Linux 감시 대상 최대 4,096개 폴더 외에는 주기적 검사 |
| 그래프 | 분기·병합, 가상 스크롤, 검색, 섹션별 숨김·다중 단독 표시·고정, 열 순서, 브랜치 더블클릭 전환·원격 추적·워크트리 열기, 드래그 비교·병합·Rebase, 검색 결과 순환, 다중 선택, 필터 간선 복원, 숨김 참조 표시, 주변 이력 표시, 본문·이메일·경로·기간·병합 필터 및 전체 이력 검색 스트리밍, 열 너비 저장, 필터로 숨긴 부모 개별·전체 펼치기, 행 간격 및 부모 자동 조회, 작성자 필터, 브랜치 강조, 얕은 복제의 깊이 확장 및 전체 이력 받기 | 얕은 원격 자체의 이력 한계 |
| 변경 | 파일·묶음·줄 스테이징, 통합 Diff 드래그 선택과 우클릭 적용, 새 텍스트 파일 부분 추가, 무시 및 추적 해제, 편집·폐기·영속 백업, 패치, 파일 필터·트리·폴더 단위 선택 및 스테이징, CP949 등 편집, 마지막 개행 없는 파일 부분 선택, 16진수 비교 및 인코딩 추정, CP949·Shift JIS·Windows-1252 줄 선택, UTF-16 추적·신규 파일 및 BOM 없는 파일의 수동 인코딩 선택과 부분 스테이징 | 혼합 인코딩, BOM 변경 |
| Diff | 통합·좌우·이동·검색, 선택적 구문·연속 변경 단어 강조, 공통 토큰 기반 행 정렬, Blame·이력, 이미지 전후 비교, 외부 비교 및 대형 변경의 고유한 동일 행 재정렬, 12줄 유사도 탐색 및 좌우 비교 검색, 같은 파일에서 1~4줄 문맥으로 순서가 바뀐 블록 이동 | 문맥까지 동일한 반복 블록 |
| 커밋 | 공동 작성자, 저장소 및 Git 템플릿, 기본 및 저장소 내부 사용자 지정 훅 편집·중지·재개와 실행 기록, Amend, 서명 키, 커밋 후 Push | 외부 공용 hooksPath 편집과 전체 로그 |
| 동기화 | Fetch·Pull·Push, 원격 관리, 추적 설정, 자동 Fetch, SSH 키 경로, 원격 진행·중단, Fetch 재시도 | Git 전송 자격 증명 관리, 모든 Git 작업 취소·진행률 |
| 이력 | 다중 Cherry-pick, Revert, Reset, 브랜치·태그, 다른 브랜치로 대화형 리베이스, 병합 메시지 편집, 백업 브랜치 복구, Reflog, 재시작 후 충돌 reword 재개, 일반 커밋·인덱스 세션 내 최대 20단계 Undo/Redo | 병합 포함 이력의 순서·내용 변경 |
| 충돌 | 양쪽·원본·결과, 줄·블록 선택, 순서 변경, 실행 취소·복원, 다음 파일 이동, 로컬·원격 추적 브랜치 병합 검사·자동 재검사 및 파일 비교, 바이너리·삭제 선택, 양쪽의 동일 파일 이름 변경 일괄 해결 | 복잡한 이름 변경 및 경로 충돌, 원격 추적 참조를 가져오기 전의 서버 변경 |
| 확장 | 스태시 이름·개별 복원, 워크트리, 서브모듈 포인터 편집, LFS 추적·잠금, Gitflow 시작·병합·태그·역병합 | LFS 서버별 검증 |
| 협업 | GitHub·GitLab CLI 기반 목록·생성·댓글·승인·이슈 닫기 및 재개, GitHub PR 스택과 대상 브랜치 변경, 선형 및 검증 가능한 수동 해결 및 다중 부모 병합 포함 스택 재배치·일괄 Push 및 로컬 복구, 다른 4개 서비스의 목록 조회 | 실계정 검증, 외부 분기 및 재적용 결과 불일치, 자체 호스팅 환경별 검증 |
| 팀 | 작업자별 로컬 커밋 집계, Launchpad 검색, 그룹 입출력, 선택한 Git 원격에 패치·상태·그룹 공유, 15초 간격 변경 확인과 목록 갱신, GitHub 조직·팀·역할 필터 및 기존 멤버 역할 변경과 SSO 및 웹 관리 연결, 과거 공유 항목 더 보기 | 조직 생성·SSO 직접 변경, 실시간 팀 동기화, 공유 서버 권한과 감사 로그 |
| 도구 | 터미널 탭·셸 선택·높이 저장, 명령 검색, 테마·배율·작성자 프로필, 한국어와 주 화면 영어, 35개 동작의 직접 키 입력·중복 검사·재시작 복원, CLI 인증 명령 연결 및 CLI 설정 프로필, Windows의 WSL 경로 변환, 커밋 링크 붙여넣기 및 OS 프로토콜 처리, 키보드 메뉴 탐색 | OS별 링크 등록 실기기 확인, 전송 계정 분리, 전체 번역·키맵·접근성 |
| 배포 | 잠금 파일, 네이티브 앱 디렉터리 빌드·실행 검사, 설치 파일 생성 및 macOS 서명·공증 파이프라인, GitHub 릴리스 수동 및 선택적 일일 확인 | Windows 서명·자동 설치 및 장시간 사용성 검증 |

## RC8 이후 화면 검토

GitKraken 공식 [메시지 수정 화면](https://help.gitkraken.com/wp-content/uploads/reword.png)과 Fjord의 [브랜치 리베이스](docs/onto-plan.png)를 비교했습니다. 대상 브랜치와 커밋, 작업 선택, 메시지 본문, 적용 후 커밋 개수와 초기화를 같은 창에 배치했습니다. [병합 커밋 편집](docs/edit-merge.png)은 부모 순서를 유지하므로 재정렬할 수 없습니다.

[충돌 표시](docs/forecast.png)는 로컬 참조가 바뀌는 경우를 임시 Git 저장소에서 검사합니다. [역할 변경](docs/team-role-dark.png)은 모의 응답으로만 검증합니다. [GitHub 팀](https://docs.github.com/en/rest/teams/members)과 [조직](https://docs.github.com/en/rest/orgs/members)의 멤버십 API를 사용합니다. 적용 전 재조회와 변경 요청 사이에 다른 관리자가 멤버십을 변경할 수 있습니다.

## RC8 화면과 동작 검토

- GitKraken의 [커밋 검색 화면](https://help.gitkraken.com/wp-content/uploads/commit-search-2025.png)과 [파일 트리 메뉴](https://help.gitkraken.com/wp-content/uploads/ignore-file@2x.png)를 Fjord의 [주변 이력](docs/context-search.png), [폴더 메뉴](docs/tree-menu.png)와 대조했습니다. 공개 캡처 기준입니다. 검색 결과만 보거나 전체 분기에서 결과를 강조할 수 있습니다.
- [상세 검색](docs/advanced-history.png)은 960×620 창에서도 확인합니다. 이름 변경, 폴더 스테이징, 검색은 임시 Git 저장소로 검증합니다. GitHub 역할과 팀 목록 UI는 모의 응답을 사용합니다.
- 세 부모를 포함하는 스택의 재배치와 복구를 검사합니다. 트리와 부모 순서를 보존할 수 없는 경우 중단합니다. 재작성은 기존 서명을 보존하지 않습니다.
- Electron 커밋 링크 이벤트, 창 복원, 하위 폴더의 파일 변경 알림을 검사합니다. 운영체제에서 브라우저 링크를 처음 여는 과정과 실제 계정의 변경 권한은 실기기 검증 항목입니다.

### 충돌과 스택

GitKraken의 [공식 충돌 해결 화면](https://help.gitkraken.com/wp-content/uploads/merge-tool2@2x.png)에서 양쪽 소스와 편집 결과의 배치, 줄 선택 방식을 비교했습니다. Fjord는 [좁은 창](docs/merge-lines.png)에서도 결과와 저장 버튼을 함께 표시합니다. 비교 기준은 공개 캡처이며 GitKraken 실행본과의 동시 조작 검증은 하지 않았습니다.

- 실제 임시 저장소에서 충돌 파일 두 개와 일반 파일을 함께 두고 일괄 추가, 줄 선택과 취소, 초안 복구, 다음 파일 이동, 역순 병합 후 인덱스 내용을 확인합니다.
- 사전 검사는 12개씩 요청합니다. 중단 시 다음 묶음부터 요청하지 않습니다. 이름 변경이나 경로 자체의 충돌은 파일별 비교만으로 해결하기 어려울 수 있습니다.
- 수동 병합 스택을 재배치하고 되돌리는 경우와 새 기준 브랜치의 변경으로 충돌하여 중단하는 경우를 각각 검사합니다.

## RC7 화면과 동작 검토

- GitKraken [작업 검색](https://help.gitkraken.com/gitkraken-desktop/command-palette/)과 [조직 화면](https://help.gitkraken.com/wp-content/uploads/organization-2025-2.png)을 대조했습니다. 파일·브랜치 검색과 짧은 결과 목록의 행 높이, 조직·팀·멤버 탐색, 목록 밖 새 공유 항목 표시와 읽음 처리를 검사합니다. 조직과 공유 알림 화면은 고정 응답으로 검사하고 Git 원격 조회는 별도의 임시 저장소에서 실행합니다. 조직 역할 수정과 SSO 정책 관리는 지원하지 않습니다.

- GitKraken [숨김 및 단독 표시](https://help.gitkraken.com/gitkraken-desktop/hiding-and-soloing/)와 [섹션 메뉴 화면](https://help.gitkraken.com/wp-content/uploads/hide-show-all@2x.png)을 참고해 다중 선택과 섹션 단위 표시를 구현했습니다. 스태시 두 개를 만든 후 이전 스태시도 그래프에 나타나는지, 순서가 바뀌면 삭제를 차단하는지 확인했습니다.
- [단축키 안내](https://help.gitkraken.com/gitkraken-desktop/keyboard-shortcuts/)와 대조해 설정과 단축키 표에서 검색 포커스 이동을 지원합니다. 단축키 중복, 지정 및 해제와 릴리스 필터, 노트 펼치기·접기, 설정으로 돌아가기를 검사합니다. 로그인한 실제 GitHub 계정의 응답은 검증하지 않았습니다.
- 스택 재배치 전 병합 트리와 자동 병합 결과를 대조하고 이후 부모 순서와 분기 구조를 비교합니다. 병합 재현에 실패하면 중단합니다. 스택 바깥에서 시작한 분기와 수동 수정된 병합은 지원하지 않습니다.

## RC6 화면과 동작 검토

- GitKraken 공식 [PR 생성](https://help.gitkraken.com/wp-content/uploads/gkd-12-6-stacked-pr-create.png), [PR 스택](https://help.gitkraken.com/wp-content/uploads/gkd-pr-stack-rebase-01@2x.png), [연동](https://help.gitkraken.com/wp-content/uploads/connect-github-2025-v3@2x.png) 화면과 대조해 대상 브랜치 미리보기, 스택 순서와 서비스별 계정 제어를 정리했습니다.
- 임시 Git 원격에서 스택 Push, 원격 변경 거부와 로컬 복구를 검사했습니다. GitHub 기기 인증과 다운로드는 테스트 응답으로 검증했습니다.

- GitKraken 공식 [탭 그룹 화면](https://help.gitkraken.com/wp-content/uploads/gkd-worktree-tab-groups-01-v4@2x.png), [탭과 워크트리 안내](https://help.gitkraken.com/gitkraken-desktop/interface/), [PR 스택 릴리스 노트](https://help.gitkraken.com/gitkraken-desktop/current/)와 대조했습니다. 그룹 닫기·복원과 드래그, 활성 탭 재시작 복원, 저장소별 터미널 선택을 검사합니다.
- GitHub 응답은 테스트 데이터로 대체하며 재배치와 복구는 실제 임시 Git 저장소에서 수행합니다. 선형 작업 브랜치는 최대 50개입니다. 다른 워크트리에서 사용 중이면 중단합니다. 각 브랜치의 커밋 수를 확인한 다음 하나의 Git 참조 트랜잭션으로 반영합니다. 원래 커밋은 refs/fjord/backups/stack-* 아래에 로컬로 남습니다. 일반 그래프와 검색에서는 숨깁니다.
- 팀 공유는 Git 원격을 주기적으로 조회합니다. 서버 푸시, 조직 인증 관리, 설치 파일 자동 교체는 지원하지 않습니다.

## RC5 화면과 동작 검토

- GitKraken의 [스테이징 화면](https://help.gitkraken.com/wp-content/uploads/stage-file-2025@2x.png), [무시 규칙 메뉴](https://help.gitkraken.com/wp-content/uploads/ignore-file@2x.png), [선택 줄 메뉴](https://help.gitkraken.com/wp-content/uploads/stage-selected-lines-2025.png)와 Fjord의 [파일 선택](docs/file-selection.png), [Diff 선택](docs/stage-selection.png), [그래프 선택](docs/commit-selection.png)을 대조했습니다.
- 필터 결과 수와 전체 수를 표시하고, 파일명이 보이도록 다중 선택 메뉴를 패널 왼쪽에 띄웁니다. 파일 범위와 커밋 범위에 숨겨진 항목이 포함되지 않는지 검사합니다.
- 선택 경로 보관과 다중 파일 패치 내보내기, 스테이징 그룹 간 드래그, 작업 탭 정리, 키보드 메뉴 이동, 확장자·폴더 무시를 추가했습니다. 경로 합계가 24,000바이트 이상인 패치는 나누어 내보내세요. 선택 파일 보관은 Git stash로 처리하며 인덱스 Undo 대상에서 제외됩니다.
- Shift + ↓ / ↑는 불러온 이력의 첫 부모 또는 첫 부모가 현재 커밋인 자식을 따라갑니다. 여러 자식 중 하나만 표시합니다. 통합 Diff의 줄 선택은 변경 묶음 하나 안에서 지원합니다.

## RC4 화면 검토

| 화면 | 확인한 동작 |
|---|---|
| 시작, 저장소, 탭 | 검색과 탭 복귀, 즐겨찾기, 그룹 관리, 탭 바 로고 제거 |
| 그래프, 사이드바, 커밋 | 960·1080·1280·1480px 도구 영역, 다중 부모, 작성자 필터, 열 표시, 파일 트리, 커밋 초안 |
| 비교와 충돌 | 인코딩, 좌우 비교 검색, 변경 묶음 사이의 고유한 동일 줄 이동, 구간 이동, 코드와 줄 번호 분리, 작은 창에서 저장 후 스테이징 |
| 작업 검색과 설정 | 방향키, 검색 초기화, 빈 결과, 단축키, 작성자 및 CLI 계정 메뉴 |
| 편집과 이력 | 템플릿, 패치, 훅, Sparse Checkout, 이미지, 바이트 비교, 긴 제목, 리베이스 순서와 검증 |
| 협업 및 공유 | Launchpad 연동 오류와 재시도, PR 스택, 팀 공유와 게시 전 검토, 여러 줄 본문 |
| 데스크톱 | 외부 편집 알림, 터미널 입력과 높이 조절, 탭 복원 |

[UI 검증 스크립트](scripts/verify-ui.cjs)는 960×620에서 27개 모달 흐름을 다크·라이트 테마로 각각 실행합니다. 배포 조회, 공유 피드, PR 목록, 리베이스 계획 등에는 고정 데이터를 사용합니다. 이미지 비교는 테스트 이미지로 배치를 검사합니다. 실제 OAuth·원격 게시, OS 기본 파일 선택기, 모든 언어·화면 배율 조합은 검증 범위 밖입니다.

## RC3 화면 비교

GitKraken [저장소 관리](https://help.gitkraken.com/wp-content/uploads/repo-mgmt-2025@2x.png)의 좌측 분류, 상단 작업과 검색을 [Fjord 저장소 관리](docs/repositories.png)와 비교했습니다. [커밋 그래프](docs/workspace.png)에는 Pull 및 Push의 추적 참조 차이를 표시합니다. 사용 중인 복제본의 상태를 기준으로 하며 서버와 실시간으로 동기화하지 않습니다.

## RC2 화면 비교

GitKraken 공식 [커밋 패널 캡처](https://help.gitkraken.com/wp-content/uploads/commit-graph-2025.png)와 [인터페이스 설명](https://help.gitkraken.com/gitkraken-desktop/interface/)을 참고했습니다. Fjord [기본 화면](docs/workspace.png)과 [브랜치 강조](docs/ancestry.png)에서 좌측 참조, 중앙 그래프, 우측 파일 목록과 커밋 패널을 확인할 수 있습니다. 960·1080·1280·1480px 너비에서 주요 도구 영역의 가로 넘침을 검사합니다.

## 검증 한계

- 화면 검증에 사용한 저장소는 자동 생성한 샘플입니다. GitKraken 설치본과 같은 장비에서 픽셀 단위로 비교하지 않았습니다.
- 전송·처리량 제한은 Git 명령 한 번당 32MiB, 화면 이력 최대 3만 행입니다. 합성 커밋 10만 건에서 최초 제목 검색 확인. 전체 검색은 최대 300개 일치 항목을 반환합니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 저장됩니다. 설정에서 저장소별로 지울 수 있습니다. 장기 백업을 대체하지 않습니다.
- 서비스 연동에 실제 토큰을 사용한 게시 검증은 수행하지 않았습니다.
