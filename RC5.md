## Fjord 0.3.0 RC5 · 실기기 검증판

Git CLI를 먼저 설치하고 신뢰하는 테스트용 복제본에서 확인해 주세요. RC4와 앱 ID 및 설정 경로가 같습니다. 교체 전에 앱을 종료하고 기존 앱과 설정을 백업하세요.

| 환경 | 다운로드 및 실행 |
|---|---|
| macOS Apple Silicon | Fjord-0.3.0-rc.5-mac-arm64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| macOS Intel | Fjord-0.3.0-rc.5-mac-x64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| Windows x64 | Fjord-0.3.0-rc.5-win-x64.exe 실행. Windows 코드 서명이 없어 SmartScreen 경고가 나타날 수 있습니다. |
| Linux x64 | Fjord-0.3.0-rc.5-linux-x64.AppImage에 실행 권한을 부여하세요. 배포판에 따라 FUSE가 필요합니다. |

macOS 두 앱은 Developer ID 서명, Apple 공증, 티켓 부착 및 Gatekeeper 검사를 거쳐 배포됩니다. SHA256SUMS.txt에 네 파일의 해시가 있습니다.

## RC4 이후 달라진 점과 실기기 확인 순서

1. 브랜치를 한 번 눌러 커밋을 확인한 뒤 더블클릭으로 전환하세요. 작업 변경이 있으면 WIP를, 없으면 HEAD를 선택합니다. 다른 워크트리에서 사용하는 브랜치는 해당 탭을 엽니다.
2. 파일을 필터링하고 Shift 또는 ⌘/Ctrl로 여러 개를 선택하세요. S 또는 드래그로 스테이징하고 U로 해제한 뒤 필터 밖 파일이 그대로인지 확인하세요. 선택 메뉴에서 경로 복사, 보관, 패치 내보내기도 가능합니다.
3. 커밋 검색 후 Enter와 Shift + Enter로 이동하세요. 여러 커밋을 선택해 양 끝을 비교하거나 현재 브랜치로 끌어 Cherry-pick 메뉴를 확인하세요.
4. 통합 Diff에서 한 변경 묶음 안의 줄을 드래그한 뒤 우클릭으로 스테이징하고 해제하세요. 같은 BOM을 가진 5MB 이하의 추적 중인 UTF-16 LE/BE 파일도 지원합니다.
5. Shift + F10으로 메뉴를 열고 방향키와 Enter로 실행하거나 Esc로 닫으세요. 탭 우클릭으로 오른쪽 탭 또는 다른 탭을 닫을 수 있습니다.

모달 23개 흐름을 두 테마에서 반복 검사했습니다. 일부 협업 및 이력 화면에는 테스트 데이터를 사용했습니다.

## 제한 사항

- 외부 서비스 인증·조직 SSO, 실시간 팀 동기화, 모든 PR 스택 자동 재배치, 자동 업데이트는 완성되지 않았습니다. CLI 설정 분리는 Git 전송 인증이나 OS 키체인 전체를 분리하지 않습니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 보관됩니다. reword 메시지는 작업이 끝날 때까지 Git의 rebase-merge 폴더에 저장됩니다.
- [전체 검증 범위 및 남은 작업](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.5/ROADMAP.md) · [화면 보기](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.5/docs/workspace.png)
