## Fjord 0.3.0 RC3 · 실기기 검증판

Git CLI를 먼저 설치하고 신뢰하는 테스트용 복제본에서 확인해 주세요. RC2와 앱 ID 및 설정 경로가 같습니다. 교체 전에 앱을 종료하고 기존 앱과 설정을 백업하세요.

| 환경 | 다운로드 및 실행 |
|---|---|
| macOS Apple Silicon | Fjord-0.3.0-rc.3-mac-arm64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| macOS Intel | Fjord-0.3.0-rc.3-mac-x64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| Windows x64 | Fjord-0.3.0-rc.3-win-x64.exe 실행. Windows 코드 서명이 없어 SmartScreen 경고가 나타날 수 있습니다. |
| Linux x64 | Fjord-0.3.0-rc.3-linux-x64.AppImage에 실행 권한을 부여하세요. 배포판에 따라 FUSE가 필요합니다. |

macOS 두 앱은 Developer ID 서명, Apple 공증, 티켓 부착 및 Gatekeeper 검사를 거쳐 배포됩니다. SHA256SUMS.txt에 네 파일의 해시가 있습니다.

## RC2 이후 달라진 점과 확인 순서

1. 새 탭에서 이름이나 경로로 저장소를 찾고 즐겨찾기에 추가하세요. 저장소 이름을 눌러 관리 화면에서 그룹을 만들고 이름 변경, 멤버 추가·제외를 확인하세요. 그룹 삭제는 로컬 파일에 영향을 주지 않습니다.
2. 환경설정에서 SSH를 검색하고 테마와 패널을 바꿔 보세요. 6개 범주와 즉시 적용 스위치, 모달과 도구 모음의 간격을 확인하세요.
3. Fetch 후 Pull과 Push 위의 숫자를 확인하세요. 현재 브랜치와 로컬 추적 참조 간 차이입니다. 얕게 복제했다면 Pull 메뉴에서 일부 또는 전체 이력을 추가로 받으세요.
4. 외부 편집기에서 이미 변경된 파일을 다시 저장하세요. 비교 중이면 새로 고침 버튼이 강조됩니다. 파일 크기와 수정·변경 시각을 이용하므로 메타데이터까지 같은 변경은 놓칠 수 있습니다. Linux의 중첩 경로는 주기 검사로 확인합니다.
5. 키보드로 새 탭과 설정을 열고 탭 복원을 켠 다음 앱을 재시작해 보세요.

## 제한 사항

- 외부 서비스 인증·조직 SSO, 실시간 팀 동기화, 모든 PR 스택 자동 재배치, 자동 업데이트는 완성되지 않았습니다. CLI 설정 분리는 Git 전송 인증이나 OS 키체인 전체를 분리하지 않습니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 보관됩니다. reword 메시지는 작업이 끝날 때까지 Git의 rebase-merge 폴더에 저장됩니다.
- [전체 검증 범위 및 남은 작업](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.3/ROADMAP.md) · [화면 보기](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.3/docs/workspace.png)
