## Fjord 0.3.0 RC4 · 실기기 검증판

Git CLI를 먼저 설치하고 신뢰하는 테스트용 복제본에서 확인해 주세요. RC3와 앱 ID 및 설정 경로가 같습니다. 교체 전에 앱을 종료하고 기존 앱과 설정을 백업하세요.

| 환경 | 다운로드 및 실행 |
|---|---|
| macOS Apple Silicon | Fjord-0.3.0-rc.4-mac-arm64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| macOS Intel | Fjord-0.3.0-rc.4-mac-x64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| Windows x64 | Fjord-0.3.0-rc.4-win-x64.exe 실행. Windows 코드 서명이 없어 SmartScreen 경고가 나타날 수 있습니다. |
| Linux x64 | Fjord-0.3.0-rc.4-linux-x64.AppImage에 실행 권한을 부여하세요. 배포판에 따라 FUSE가 필요합니다. |

macOS 두 앱은 Developer ID 서명, Apple 공증, 티켓 부착 및 Gatekeeper 검사를 거쳐 배포됩니다. SHA256SUMS.txt에 네 파일의 해시가 있습니다.

## RC3 이후 달라진 점과 실기기 확인 순서

1. **탭과 Launchpad** — 첫 탭부터 표시됩니다. PR과 이슈 조회에 같은 오류가 발생하면 한 곳에서 계정을 확인하고 다시 시도하세요.
2. **작업 검색과 입력** — ⌘/Ctrl + P를 누르고 검색하세요. 방향키로 이동하고 Esc로 입력을 지웁니다. PR과 이슈 본문은 여러 줄로 작성할 수 있습니다.
3. **편집과 충돌** — 테마와 창 크기를 바꿔 줄 번호와 코드, 하단 저장 버튼을 확인하세요. 좌우 비교에서 검색과 이전·다음 이동을 확인하세요.
4. **리베이스** — 테스트용 브랜치에서 Alt/Option + ↑ 또는 ↓로 행을 옮기고 첫 번째 작업을 squash로 바꿔 실행이 차단되는지 확인하세요. 검토만 할 때는 취소하세요.
5. **터미널** — 위쪽 경계를 끌어 높이를 바꾸고 다시 실행하세요. 더블클릭으로 기본 높이에 돌아갑니다.
6. **Sparse Checkout** — 기존 cone 경로가 표시되는지 확인하세요. 실제 적용 시 선택하지 않은 폴더가 숨겨지므로 테스트용 복제본을 사용하세요.

모달 23개 흐름을 두 테마에서 반복 검사했습니다. 일부 협업 및 이력 화면에는 테스트 데이터를 사용했습니다.

## 제한 사항

- 외부 서비스 인증·조직 SSO, 실시간 팀 동기화, 모든 PR 스택 자동 재배치, 자동 업데이트는 완성되지 않았습니다. CLI 설정 분리는 Git 전송 인증이나 OS 키체인 전체를 분리하지 않습니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 보관됩니다. reword 메시지는 작업이 끝날 때까지 Git의 rebase-merge 폴더에 저장됩니다.
- [전체 검증 범위 및 남은 작업](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.4/ROADMAP.md) · [화면 보기](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.4/docs/workspace.png)
