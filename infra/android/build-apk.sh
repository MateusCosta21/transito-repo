#!/usr/bin/env bash
# Builds the debug APK inside the toolchain container. Run it from the repository root:
#
#   ./infra/android/build-apk.sh
#
# API_URL overrides the endpoint compiled into the bundle. It must be HTTPS: the native
# upload plugin refuses anything else, and Android would resolve a relative path against
# the WebView's own origin instead of the server.
set -euo pipefail

API_URL="${API_URL:-https://diario-estrada.187-77-247-211.sslip.io/api/v1}"
IMAGE="${IMAGE:-diario-de-estrada/android-build}"

if [[ "${API_URL}" != https://* ]]; then
  echo "API_URL precisa ser HTTPS; recebi '${API_URL}'." >&2
  exit 1
fi

repository_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${repository_root}"

version_name="$(sed -n 's/.*versionName "\(.*\)".*/\1/p' apps/web/android/app/build.gradle)"
if [[ -z "${version_name}" ]]; then
  echo "Não consegui ler versionName de apps/web/android/app/build.gradle." >&2
  exit 1
fi

echo "==> Imagem do toolchain (a primeira vez baixa alguns GB)"
docker build \
  --build-arg "BUILD_UID=$(id -u)" \
  --build-arg "BUILD_GID=$(id -g)" \
  --tag "${IMAGE}" infra/android

echo "==> Compilando o APK ${version_name} apontando para ${API_URL}"
docker run --rm \
  --user "$(id -u):$(id -g)" \
  --volume "${repository_root}:/workspace" \
  --volume diario-de-estrada-gradle:/gradle \
  --env "VITE_API_URL=${API_URL}" \
  --workdir /workspace \
  "${IMAGE}" \
  bash -euo pipefail -c '
    # cap:sync builds the bundle and copies it into the Android project. It has to run as
    # a workspace script: the Capacitor CLI lives in apps/web/node_modules/.bin, so npx
    # from the repository root cannot find it.
    npm run cap:sync -w @trip/web
    cd apps/web/android
    ./gradlew --no-daemon assembleDebug
  '

mkdir -p artifacts
built="apps/web/android/app/build/outputs/apk/debug/app-debug.apk"
target="artifacts/diario-de-estrada-${version_name}-debug.apk"
cp "${built}" "${target}"

echo
echo "APK:    ${target}"
echo "SHA256: $(sha256sum "${target}" | cut -d' ' -f1)"
echo "API:    ${API_URL}"
