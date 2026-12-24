#!/usr/bin/env bash
# Gera o site e o APK, e publica os dois na branch gh-pages.
# Uso: ferramentas/publicar.sh 1.9.0 "Novidade 1" "Novidade 2"
#      TESTE=1 ferramentas/publicar.sh ...   faz tudo, menos enviar e gravar a versão
# Precisa de SYNCRONAG_CHAVE (caminho do chave.properties) e ANDROID_HOME. GRADLE_INIT é opcional.
set -euo pipefail
cd "$(dirname "$0")/.."
V="${1:?informe a versão}"; shift
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "versão inválida: $V"; exit 1; }
[ -f "${SYNCRONAG_CHAVE:?falta a chave de assinatura}" ] || { echo "chave não encontrada"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "há alterações sem commit"; exit 1; }
desfaz() { git checkout -q -- package.json android/app/build.gradle; }
trap 'desfaz' ERR

ATUAL=$(node -p "require('./package.json').version")
COD=$(( $(grep -oP 'versionCode \K[0-9]+' android/app/build.gradle) ))
[ "$ATUAL" = "$V" ] || COD=$((COD + 1)) # igual: retoma uma publicação que parou no meio
sed -i "s/^  \"version\": \".*\"/  \"version\": \"$V\"/" package.json
sed -i "s/versionCode [0-9]*/versionCode $COD/; s/versionName \".*\"/versionName \"$V\"/" android/app/build.gradle

npm run --silent build > /dev/null
# nada vai para os clientes se algo que funcionava parou de funcionar
testes/tudo.sh || { desfaz; exit 1; }
npx cap sync android > /dev/null
# a lista de endereços permitidos é do site; no APK ela impediria a ponte do Capacitor em aparelhos antigos
PAGINA=android/app/src/main/assets/public/index.html
sed -i 's#<meta http-equiv="Content-Security-Policy"[^>]*>##' "$PAGINA"
! grep -q Content-Security-Policy "$PAGINA" && grep -q 'type="module"' "$PAGINA" || { echo "página do APK inesperada"; exit 1; }
# a versão para TV antiga é só do site
rm -rf android/app/src/main/assets/public/antiga
(cd android && ./gradlew assembleRelease -q --console=plain ${GRADLE_INIT:+-I "$GRADLE_INIT"} 2> >(grep -v '^Picked up' >&2))
APK=android/app/build/outputs/apk/release/app-release.apk
FERR=$(ls -d "$ANDROID_HOME"/build-tools/* | tail -1)
"$FERR/apksigner" verify "$APK" 2>/dev/null
DADOS=$("$FERR/aapt2" dump badging "$APK")
[[ "$DADOS" == *"versionName='$V'"* ]] || { echo "o APK não é a versão $V"; desfaz; exit 1; }

SITE=$(mktemp -d); trap 'rm -rf "$SITE"' EXIT
git fetch -q origin gh-pages
ANTES=$(git rev-parse --verify FETCH_HEAD)
cp -r dist/. "$SITE"; touch "$SITE/.nojekyll"
cp "$APK" "$SITE/syncronag-maps.apk"; cp "$APK" "$SITE/syncronag-maps-$V.apk"
SOMA=$(sha256sum "$APK" | cut -d' ' -f1)
node -e 'const [v,s,...n]=process.argv.slice(1);console.log(JSON.stringify({version:v,apk:`syncronag-maps-${v}.apk`,sha256:s,news:n}))' "$V" "$SOMA" "$@" > "$SITE/versao.json"
cat "$SITE/versao.json"
if [ -n "${TESTE:-}" ]; then desfaz; echo "teste: nada foi enviado"; exit 0; fi

git diff --quiet || git commit -qam "Versão $V"
git push -q origin HEAD:main
export GIT_INDEX_FILE="$SITE.indice"
git --work-tree="$SITE" add -A .
ARVORE=$(git write-tree); rm -f "$GIT_INDEX_FILE"; unset GIT_INDEX_FILE
NOVO=$(git commit-tree "$ARVORE" -p "$ANTES" -m "Versão $V")
# com a origem vazia, este push apagaria a branch do site
[[ "$NOVO" =~ ^[0-9a-f]{40}$ ]] || { echo "commit do site inválido"; exit 1; }
git push -q origin "$NOVO:refs/heads/gh-pages"

URL=https://mizaelyanse.github.io/Syncronag-Maps
for _ in $(seq 40); do [[ "$(curl -s "$URL/versao.json?$RANDOM")" == *"$SOMA"* ]] && { echo "publicado: $V"; exit 0; }; sleep 4; done
echo "enviado, mas o site ainda não atualizou"; exit 1
