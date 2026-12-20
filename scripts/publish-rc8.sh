#!/usr/bin/env bash
set -euo pipefail
repo=Polar-Little-Lab/Fjord
target=fa9100ba002f5f3dab868ec97a68af8c1188b625
tag=v0.3.0-rc.8
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir"
test "$(gh api repos/$repo/actions/runs/50639644250 --jq .head_sha)" = "$target"
gh api repos/$repo/actions/runs/50639644250/attempts/1/jobs >jobs.json
jq -e '[.jobs[]|select(.name!="publish")]|length==11 and all(.conclusion=="success")' jobs.json >/dev/null
gh api "repos/$repo/contents/RC8.md?ref=$target" --jq .content | base64 -d > notes.md
fetch() {
  gh api "repos/$repo/actions/artifacts/$1/zip" > artifact.zip
  echo "$2  artifact.zip" | sha256sum -c -
  test "$(unzip -Z1 artifact.zip)" = "$3"
  unzip -p artifact.zip "$3" > "$3"
  test -s "$3"
}
fetch 17372176058 1a636e82beb2b864fcd6b25b8399f24605502e1193c6a06bde2c5bf9c36204ec Fjord-0.3.0-rc.8-mac-x64.zip
fetch 17372030771 b23d58a2dd96c860c6aed111a7df8c7ef8c18a13854701048ace3cc87f02e8c3 Fjord-0.3.0-rc.8-win-x64.exe
fetch 17371232853 05c1551ef984afac3b6795172cbb726f6efed665658f2fed5a1719f0be9b1086 Fjord-0.3.0-rc.8-mac-arm64.zip
fetch 17371194551 3ac6328e4c5255de4c2470654d243345490a3a28e251768ccf0713b80d5ce2a3 Fjord-0.3.0-rc.8-linux-x64.AppImage
sha256sum Fjord-* >SHA256SUMS.txt
gh release create "$tag" -R "$repo" Fjord-* SHA256SUMS.txt --draft --prerelease --target "$target" --title 'Fjord 0.3.0 RC8' --notes-file notes.md
gh release edit "$tag" -R "$repo" --draft=false --prerelease --latest=false
gh release view "$tag" -R "$repo" --json url,isDraft,isPrerelease,assets
