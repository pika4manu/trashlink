#!/usr/bin/env bash
# For the release workflow: takes the daemon of the newest earlier release if neither daemon/ nor proto/ changed since then.
# Building it takes most of the time of a release. Ends with 1 if it has to be built.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# shellcheck source=install.sh disable=SC1091
AIRLINK_LIBRARY=1 . deploy/install.sh
last=$(git describe --tags --match 'v*' --abbrev=0 HEAD^ 2>/dev/null) || exit 1
git diff --quiet "$last" HEAD -- daemon proto || exit 1
echo "The daemon is the same as in $last."
for cpu in amd64:x86_64 arm64:aarch64; do
  ROOT=$(mktemp -d)
  arch() { echo "${cpu%:*}"; }
  # Checks the signature and the checksum, like an installation does.
  (fetch daemon "${last#v}") || exit 1
  install -D -m 755 "$ROOT/daemon/${last#v}/airlinkd" "daemon/target/${cpu#*:}-unknown-linux-musl/release/airlinkd"
  rm -rf "$ROOT"
done
