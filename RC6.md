## Fjord 0.3.0 RC6 · 실기기 검증판

Git CLI를 먼저 설치하고 신뢰하는 테스트용 복제본에서 확인해 주세요. RC5와 앱 ID 및 설정 경로가 같습니다. 교체 전에 앱을 종료하고 기존 앱과 설정을 백업하세요.

| 환경 | 다운로드 및 실행 |
|---|---|
| macOS Apple Silicon | Fjord-0.3.0-rc.6-mac-arm64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| macOS Intel | Fjord-0.3.0-rc.6-mac-x64.zip 압축을 풀고 Fjord.app을 응용 프로그램으로 이동 |
| Windows x64 | Fjord-0.3.0-rc.6-win-x64.exe 실행. Windows 코드 서명이 없어 SmartScreen 경고가 나타날 수 있습니다. |
| Linux x64 | Fjord-0.3.0-rc.6-linux-x64.AppImage에 실행 권한을 부여하세요. 배포판에 따라 FUSE가 필요합니다. |

macOS 두 앱은 Developer ID 서명, Apple 공증, 티켓 부착 및 Gatekeeper 검사를 거쳐 배포됩니다. SHA256SUMS.txt에 네 파일의 해시가 있습니다.

## RC5 이후 달라진 점과 실기기 확인 순서

1. 같은 저장소의 워크트리 탭을 묶어 드래그하고 그룹을 닫은 뒤 ⌘/Ctrl + Shift + T로 복원하세요.
2. PR 생성 화면에서 대상 브랜치를 바꿔 스택 순서를 확인하세요. 초안 생성과 PR 상세 화면에서 앞뒤 PR 이동을 지원합니다.
3. 테스트용 선형 스택을 재배치하고 Push 미리보기에서 브랜치별 이전·이후 커밋을 확인하세요. 최종 승인하면 원격 이력이 바뀝니다. 원격이 변경되거나 일괄 갱신을 지원하지 않으면 중단합니다. 되돌리기는 로컬에만 적용됩니다.
4. 계정 및 연동에서 GitHub와 GitLab 연결 상태를 확인하세요. GitHub 기기 로그인을 쓰려면 gh와 Device Flow를 켠 OAuth 앱의 공개 Client ID가 필요합니다. 토큰은 앱 종료 시까지 메모리에만 유지됩니다.
5. 팀 공유에서 검색과 15초 간격 동기화를 확인하세요. 터미널을 열 때 현재 저장소의 세션이 우선됩니다.
6. 환경설정에서 일일 업데이트 확인과 사전 배포 포함 여부를 선택하세요. 새 버전이 있으면 gh로 내려받아 SHA256SUMS.txt와 대조합니다. 설치는 직접 진행하세요.

모달 23개 흐름을 두 테마에서 반복 검사했습니다. 일부 협업 및 이력 화면에는 테스트 데이터를 사용했습니다.

## 제한 사항

- 실계정 로그인·조직 SSO 및 외부 PR 게시는 검증하지 않았습니다. 병합 커밋이 포함된 스택 재배치, 서버 푸시 기반 동기화와 자동 설치는 지원하지 않습니다. CLI 설정 분리는 Git 전송 인증이나 OS 키체인 전체를 분리하지 않습니다.
- 파일 복구본은 사용자 홈의 .fjord/backups에 평문으로 보관됩니다. reword 메시지는 작업이 끝날 때까지 Git의 rebase-merge 폴더에 저장됩니다.
- [전체 검증 범위 및 남은 작업](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.6/ROADMAP.md) · [화면 보기](https://github.com/Polar-Little-Lab/Fjord/blob/v0.3.0-rc.6/docs/workspace.png)
