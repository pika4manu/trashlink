#!/usr/bin/env bash
# Builds one part of Airlink from this checkout, for this machine: deploy/build.sh panel|daemon VERSION FOLDER
# Used by installations that follow the source code (airlink update --channel source). Needs no root.
# Node, pnpm and Rust are downloaded once into $AIRLINK_TOOLS and reused.
set -Eeuo pipefail
part=$1 version=$2 out=$3
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tools=${AIRLINK_TOOLS:-$root/.dev/tools}
mkdir -p "$tools"
cd "$root"
have() { command -v "$1" >/dev/null 2>&1; }

node() { # the version that releases ship, checked against the list nodejs.org publishes
  local v a name t
  v=$(sed -n "s/^const NODE = '\(.*\)'$/\1/p" deploy/release.ts)
  case $(uname -m) in x86_64) a=x64 ;; aarch64) a=arm64 ;; *) echo "This processor is not supported." >&2; exit 1 ;; esac
  name=node-v$v-linux-$a
  if [[ ! -x $tools/$name/bin/node ]]; then
    echo "Downloading Node.js $v"
    t=$(mktemp -d "$tools/.node-XXXXXX")
    curl -fsSL --retry 3 "https://nodejs.org/dist/v$v/$name.tar.xz" -o "$t/$name.tar.xz"
    (cd "$t" && curl -fsSL --retry 3 "https://nodejs.org/dist/v$v/SHASUMS256.txt" | grep " $name.tar.xz\$" | sha256sum -c --quiet -)
    tar -xJf "$t/$name.tar.xz" -C "$t"
    rm -rf "${tools:?}"/node-v*
    mv "$t/$name" "$tools/$name"; rm -rf "$t"
  fi
  NODE_DIR=$tools/$name
  export PATH=$NODE_DIR/bin:$PATH
}
build_panel() {
  node
  local v; v=$(sed -n 's/.*"packageManager": "pnpm@\([0-9.]*\)".*/\1/p' package.json)
  [[ -f $tools/pnpm-$v/node_modules/pnpm/bin/pnpm.cjs ]] || { echo "Downloading pnpm $v"; npm install --silent --no-audit --no-fund --prefix "$tools/pnpm-$v" "pnpm@$v"; }
  pnpm() { command node "$tools/pnpm-$v/node_modules/pnpm/bin/pnpm.cjs" "$@"; }
  echo "Loading packages"
  CI=1 pnpm install --frozen-lockfile --prefer-offline --reporter=silent --filter airlink --filter '@airlink/api...' --filter '@airlink/web...'
  echo "Building the panel"
  pnpm --filter @airlink/web build >"$tools/web.log" 2>&1 & local web=$!
  (cd apps/api && command node build.ts)
  wait "$web" || { tail -20 "$tools/web.log" >&2; exit 1; }
  cp "$NODE_DIR/bin/node" "$out/node"
  cp -r apps/api/dist "$out/server"; cp -r apps/web/dist "$out/web"
  command node -e 'const f=require("fs"),p=process.argv[1],j=JSON.parse(f.readFileSync(p));j.version=process.argv[2];j.daemonVersion=process.argv[3];f.writeFileSync(p,JSON.stringify(j))' "$out/server/package.json" "$version" "${DAEMON_VERSION:-$version}"
}
build_daemon() {
  export RUSTUP_HOME=$tools/rustup CARGO_HOME=$tools/cargo CARGO_TARGET_DIR=$tools/target
  export PATH=$CARGO_HOME/bin:$PATH
  [[ -x $CARGO_HOME/bin/rustup ]] || { echo "Downloading Rust"; curl -fsSL --proto '=https' --retry 3 https://sh.rustup.rs | sh -s -- -y --quiet --no-modify-path --profile minimal --default-toolchain none; }
  # The compiler needs about 1 GB for each file it works on at the same time.
  local mem jobs; mem=$(awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo); jobs=$(nproc)
  ((jobs <= mem)) || jobs=$((mem > 0 ? mem : 1))
  echo "Building the daemon. The first time takes several minutes."
  # Without optimization across libraries the build is much faster and the program a little larger.
  (cd daemon && CARGO_PROFILE_RELEASE_LTO=off CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 cargo build --release --locked --quiet -j "$jobs" -p airlinkd)
  cp "$CARGO_TARGET_DIR/release/airlinkd" "$out/airlinkd"
}

rm -rf "$out"; mkdir -p "$out"
"build_$part"
cp -r deploy/systemd "$out/systemd"
cp deploy/install.sh deploy/airlink "$out/"; chmod 755 "$out/airlink" "$out/install.sh"
[[ ! -f LICENSE ]] || cp LICENSE "$out/"
sed -n "s/^const CADDY = '\(.*\)'$/\1/p" deploy/release.ts >"$out/caddy.version"
echo "$version" >"$out/version"
