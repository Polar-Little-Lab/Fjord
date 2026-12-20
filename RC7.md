## Fjord 0.3.0 RC7 · 실기기 검증판

Git CLI를 먼저 설치하고 신뢰하는 테스트용 복제본에서 확인해 주세요. RC6와 앱 ID 및 설정 경로가 같습니다. 교체 전에 앱을 종료하고 기존 앱과 설정을 백업하세요.

| 환경 | 다운로드 및 실행 |
|---|---|
| macOS Apple Silicon | Fjord-0.3.0-rc.7-mac-arm64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| macOS Intel | Fjord-0.3.0-rc.7-mac-x64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| Windows x64 | Fjord-0.3.0-rc.7-win-x64.exe 실행. Windows 코드 서명이 없어 SmartScreen 경고가 나타날 수 있습니다. |
| Linux x64 | Fjord-0.3.0-rc.7-linux-x64.AppImage에 실행 권한을 부여하세요. 배포판에 따라 FUSE가 필요합니다. |

macOS 두 앱은 Developer ID 서명, Apple 공증, 티켓 부착 및 Gatekeeper 검사를 거쳐 배포됩니다. SHA256SUMS.txt에 네 파일의 해시가 있습니다.

## RC6 이후 달라진 점과 실기기 확인 순서

1. Ctrl/⌘ + P로 작업 검색을 열고 파일과 브랜치로 범위를 바꿔 보세요. 결과에서 Enter를 누르면 파일은 편집기로 열리고 브랜치는 전환됩니다.
2. Ctrl/⌘ + /로 단축키 표를 열어 동작과 키 조합을 검색하세요. 사용자 지정에서는 중복 키를 검사합니다. Fjord 정보에서 릴리스 버전을 누르면 변경 내역이 펼쳐집니다.
3. 왼쪽에서 브랜치 여러 개를 단독 표시하고, 섹션 제목을 우클릭해 일괄 표시와 숨기기를 확인하세요. 스태시도 그래프에서 확인할 수 있습니다. 참조 검색에 origin:main을 입력해 보세요.
4. 계정 및 연동에서 GitHub 조직과 팀을 열고 내 역할, 조직 및 팀 멤버를 확인하세요. 최신 GitHub CLI와 조직 읽기 권한이 필요합니다.
5. 팀 공유에서 목록 밖 새 항목 확인을 켜고 창을 닫아 보세요. 현재 저장소의 화면이 보이고 대화상자가 닫혀 있을 때 15초마다 조회하고 왼쪽에 새 항목을 표시합니다. 앱 종료 시 해제됩니다.
6. 테스트용 PR 스택에 자동 병합 커밋을 포함해 재배치하고 부모 순서와 복구 결과를 확인하세요. Git merge-tree --write-tree가 필요합니다. Push는 원격 이력을 변경하며 되돌리기는 로컬에만 적용됩니다.

모달 27개 흐름을 두 테마에서 반복 검사했습니다. 일부 협업 및 이력 화면에는 테스트 데이터를 사용했습니다.

## 제한 사항

- 실계정 로그인·조직 SSO 및 외부 PR 게시는 검증하지 않았습니다. 수동으로 수정된 병합이나 부모 셋 이상인 병합의 스택 재배치, 조직 권한 편집, 서버 푸시 기반 동기화와 자동 설치는 지원하지 않습니다. CLI 설정 분리는 Git 전송 인증이나 OS 키체인 전체를 분리하지 않습니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 보관됩니다. reword 메시지는 작업이 끝날 때까지 Git의 rebase-merge 폴더에 저장됩니다.
- [전체 검증 범위 및 남은 작업](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.7/ROADMAP.md) · [화면 보기](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.7/docs/command-search.png)
