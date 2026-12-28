#!/usr/bin/env bash
# Installs Airlink on Ubuntu 24.04/26.04 and Debian 12/13.
#
#   curl -fsSL https://github.com/pika4manu/trashlink/releases/latest/download/install.sh | sudo bash
#
# It downloads a release, checks its signature and hands over to the `airlink` command inside, which also does updates.
# Run it with --help for all options. Running it again repairs an installation and never removes data.
set -Eeuo pipefail

RELEASE_KEY="${AIRLINK_RELEASE_KEY:-@RELEASE_KEY@}"
RELEASES="${AIRLINK_RELEASES:-@RELEASES@}"
# Filled in by panels with a self-signed certificate. The command they show pins the hash of this file.
PANEL_CA='@PANEL_CA@'
ROOT=/opt/airlink

if [[ -t 1 ]]; then B=$'\e[1m' G=$'\e[32m' Y=$'\e[33m' R=$'\e[31m' N=$'\e[0m'; else B='' G='' Y='' R='' N=''; fi
step() { printf '%s\n' "${B}→${N} $*"; }
ok() { printf '%s\n' "${G}✓${N} $*"; }
warn() { printf '%s\n' "${Y}!${N} $*" >&2; }
die() { printf '%s\n' "${R}✗${N} $*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

usage() {
  cat <<'H'
Airlink installer

  sudo bash install.sh [options]

What to install
  (nothing)               panel and daemon on this machine
  --panel-only            only the panel
  --daemon-only           only the daemon; needs --panel and --token from the panel
  --panel URL             address of the panel this node belongs to
  --token TOKEN           one-time token from "Connect a node"

Address of the panel
  --domain NAME           domain with an automatic certificate
  --email ADDRESS         contact for the certificate authority (optional)
  --acme-ca URL           another certificate authority that speaks ACME, for example your own
  --address IP            address to use without a domain, if the automatic choice is wrong
  --self-signed           never ask a certificate authority
  --tls-cert F --tls-key F  use your own certificate
  --behind-proxy          plain HTTP on 127.0.0.1 for your own reverse proxy; needs --domain
  --port N                HTTPS port, default 443
  --http-port N           HTTP port, default 80
  --internal-port N       port between proxy and panel, default 8080

Other
  --database-url URL      use this PostgreSQL database instead of a local one
  --direct NAME           domain of this node, so browsers connect to it directly (with --daemon-only)
  --sftp-port N           SFTP port of this node, default 2022
  --data DIR              folder for game servers, default /var/lib/airlink
  --channel stable|beta   default stable
  --version X             install exactly this version
  --releases URL          where releases are downloaded from
  --skip-checks           continue on an unsupported system
H
}

# ── Release files ───────────────────────────────────────────────────────────
arch() { case "$(uname -m)" in x86_64 | amd64) echo amd64 ;; aarch64 | arm64) echo arm64 ;; *) die "This processor ($(uname -m)) is not supported. Airlink runs on x86_64 and ARM64." ;; esac; }
get() { curl -fsSL --proto '=https,http' --retry 3 --retry-delay 2 --connect-timeout 15 "$1" -o "$2" || die "Download failed: $1"; }
# verify FILE SIGNATURE: the signature is base64 text made with the Ed25519 release key.
verify() {
  local d raw
  [[ -n $RELEASE_KEY && $RELEASE_KEY != @* ]] || die "This installer does not contain a release key, so downloads cannot be checked."
  d=$(mktemp -d)
  raw=$(tr '_-' '/+' <<<"$RELEASE_KEY" | tr -d '=\n')=
  { printf '302a300506032b6570032100' | sed 's/../\\x&/g' | xargs -0 printf '%b'; base64 -d <<<"$raw"; } >"$d/key.der"
  base64 -d <"$2" >"$d/sig" 2>/dev/null || true
  if ! openssl pkeyutl -verify -pubin -keyform DER -inkey "$d/key.der" -rawin -in "$1" -sigfile "$d/sig" >/dev/null 2>&1; then rm -rf "$d"; die "The signature of $(basename "$1") is wrong. Nothing was installed."; fi
  rm -rf "$d"
}
valid_version() { [[ $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; }
# latest CHANNEL: prints the newest version of a channel.
latest() {
  local t v
  t=$(mktemp -d)
  get "$RELEASES/channels/$1.json" "$t/c.json"; get "$RELEASES/channels/$1.json.sig" "$t/c.sig"
  verify "$t/c.json" "$t/c.sig"
  v=$(jq -r .version "$t/c.json"); rm -rf "$t"
  valid_version "$v" || die "The release information is damaged."
  echo "$v"
}
# fetch COMPONENT VERSION: downloads, checks and unpacks to /opt/airlink/COMPONENT/VERSION.
fetch() {
  local c=$1 v=$2 dir="$ROOT/$1/$2" t file
  [[ -f $dir/.complete ]] && return 0
  mkdir -p "$ROOT/$c"
  t=$(mktemp -d "$ROOT/$c/.new-XXXXXX")
  file="airlink-$c-$v-linux-$(arch).tar.gz"
  get "$RELEASES/v$v/SHA256SUMS" "$t/SHA256SUMS"; get "$RELEASES/v$v/SHA256SUMS.sig" "$t/SHA256SUMS.sig"
  verify "$t/SHA256SUMS" "$t/SHA256SUMS.sig"
  # The list names its version, so an old list cannot be passed off as a new one.
  grep -qx "# airlink $v" "$t/SHA256SUMS" || die "The release files belong to another version."
  grep -q "  $file\$" "$t/SHA256SUMS" || die "Version $v has no $c for this processor."
  get "$RELEASES/v$v/$file" "$t/$file"
  (cd "$t" && grep "  $file\$" SHA256SUMS | sha256sum -c --quiet -) || { rm -rf "$t"; die "$file is damaged. Try again."; }
  mkdir "$t/x"
  tar -xzf "$t/$file" -C "$t/x" --no-same-owner
  touch "$t/x/.complete"
  chmod 755 "$t/x"
  rm -rf "$dir"
  mv "$t/x" "$dir"
  rm -rf "$t"
}

# ── Start ───────────────────────────────────────────────────────────────────
need_packages() {
  local missing=() p
  for p in "$@"; do dpkg -s "$p" 2>/dev/null | grep -q '^Status: install ok installed' || missing+=("$p"); done
  ((${#missing[@]})) || return 0
  step "Installing ${missing[*]}"
  export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
  apt-get -o DPkg::Lock::Timeout=300 update -qq || die "The package lists could not be updated. Check the network and /etc/apt."
  apt-get -o DPkg::Lock::Timeout=300 install -y -qq --no-install-recommends "${missing[@]}" >/tmp/airlink-apt.log 2>&1 || { tail -20 /tmp/airlink-apt.log >&2; die "Packages could not be installed."; }
}
main() {
  local channel=stable version='' first=panel skip='' node=1 virt a args=("$@")
  while (($#)); do
    a=$1; shift
    case $a in
      --help | -h) usage; exit 0 ;;
      --daemon-only | --daemon) first=daemon ;;
      --skip-checks) skip=1 ;;
      --panel-only) node='' ;;
      --channel) channel=${1:-}; shift ;;
      --version) version=${1:-}; shift ;;
      --releases) RELEASES=${1:-}; shift ;;
      --self-signed | --behind-proxy) ;;
      --panel | --token | --domain | --email | --acme-ca | --address | --tls-cert | --tls-key | --port | --http-port | --internal-port | --database-url | --direct | --sftp-port | --data) [[ -n ${1:-} ]] || die "$a needs a value."; shift ;;
      *) die "Unknown option $a. Use --help to see all options." ;;
    esac
  done
  [[ $channel == stable || $channel == beta ]] || die "--channel is stable or beta."
  RELEASES=${RELEASES%/}
  [[ $RELEASES != @* ]] || die "Use --releases to say where Airlink is downloaded from."
  [[ $EUID == 0 ]] || die "Run this as root, for example with sudo."
  arch >/dev/null
  local id='' ver='' name=''
  # shellcheck disable=SC1091
  [[ -r /etc/os-release ]] && { id=$(. /etc/os-release && echo "$ID"); ver=$(. /etc/os-release && echo "${VERSION_ID:-}"); name=$(. /etc/os-release && echo "$PRETTY_NAME"); }
  case "$id $ver" in
    'ubuntu 24.04' | 'ubuntu 26.04' | 'debian 12' | 'debian 13') ;;
    *) [[ -n $skip ]] || die "${name:-This system} is not supported. Airlink runs on Ubuntu 24.04 and 26.04 and Debian 12 and 13. To try it anyway, add --skip-checks." ;;
  esac
  [[ -d /run/systemd/system ]] || die "systemd is not running on this machine. Use the Docker Compose files instead."
  virt=$(systemd-detect-virt -c 2>/dev/null || true)
  [[ -z $node || -n $skip || -z $virt || $virt == none ]] || die "This machine is a $virt container. Game servers need a real or virtual machine. Use --panel-only here, or --skip-checks to try it."
  local free; free=$(df -Pm /opt 2>/dev/null | awk 'NR==2{print $4}')
  ((${free:-99999} > 2048)) || die "Only $free MB are free in /opt. Airlink needs 2 GB."
  need_packages ca-certificates curl openssl jq tar

  if [[ -z $version ]]; then
    # Running the installer again keeps the version. Updates are a decision of their own.
    [[ -L $ROOT/$first/current ]] && version=$(basename "$(readlink "$ROOT/$first/current")") || version=$(latest "$channel")
  fi
  valid_version "$version" || die "$version is not a version."
  step "Downloading Airlink $version"
  fetch "$first" "$version"
  export RELEASE_KEY RELEASES
  [[ $PANEL_CA == @* ]] && PANEL_CA=''
  AIRLINK_PANEL_CA=$PANEL_CA AIRLINK_VERSION=$version AIRLINK_RELEASES=$RELEASES AIRLINK_RELEASE_KEY=$RELEASE_KEY exec bash "$ROOT/$first/$version/airlink" setup "${args[@]}"
}
# The `airlink` command reads this file for the functions above.
[[ -n ${AIRLINK_LIBRARY:-} ]] || main "$@"
