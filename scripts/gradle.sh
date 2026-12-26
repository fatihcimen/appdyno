#!/usr/bin/env bash
# Gradle's build in android/, once more where only the fetch of what it builds with failed, a dependency or Gradle
# itself, and never a build that failed: Gradle remembers what it did not find, so the retry asks again. A repository's
# outage on one runner failed the unit job and would fail a release the same way.
# usage: scripts/gradle.sh <log file> <task>...
set -o pipefail
log=$1
shift
mkdir -p "$(dirname "$log")"
build() { (cd android && ./gradlew --console=plain "$@") 2>&1 | tee "$log"; }
build "$@" && exit 0
why=$(grep -m 1 -E 'Could not (resolve|find|GET|HEAD|download) ([A-Za-z0-9._-]+:[A-Za-z0-9._-]+|.?https?://)|could not resolve plugin artifact .?[A-Za-z0-9._-]+:|Downloading from https://services\.gradle\.org' "$log") || exit 1
# a test waits for nothing
again=${APPDYNO_GRADLE_AGAIN_S:-30}
echo "::warning::retrying in $again s, as fetching what the build needs failed: $why"
sleep "$again"
# Gradle says only "not found" of a plugin it could not fetch; what each repository answered is in --info
build --refresh-dependencies --info "$@" || { grep -E 'Resource missing|status code|Could not (HEAD|GET)|timed out|Connection' "$log" | head -20; exit 1; }
