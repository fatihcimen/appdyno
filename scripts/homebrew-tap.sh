#!/bin/sh
# A release's cask into the Homebrew tap, as release.yml runs it: scripts/homebrew-tap.sh <files> [<tap>]. <files>
# holds the release's appdyno.rb and SHA256SUMS, and the cask goes on only by the sha256 they name. <tap> is a checkout
# of the tap: the cask is written there as Casks/appdyno.rb, committed as "appdyno <version>" by the author of the
# commit this runs in, the release's, and pushed. A tap that holds these bytes already is left as it is. With no <tap>,
# as a rehearsal runs it, it says what a tag would write, and writes nothing.
set -eu
files=$1
sum=$(grep -x '[0-9a-f]\{64\}  appdyno\.rb' "$files/SHA256SUMS") || {
  echo "SHA256SUMS names no appdyno.rb" >&2
  exit 1
}
(cd "$files" && echo "$sum" | shasum -a 256 -c)
version=$(sed -n 's/^  version "\(.*\)"$/\1/p' "$files/appdyno.rb")

if [ $# -lt 2 ]; then
  echo "a tag writes this as the tap's Casks/appdyno.rb, commits it as \"appdyno $version\" and pushes it:"
  cat "$files/appdyno.rb"
  exit 0
fi
tap=$2
# shortcut: an older release's job run again puts its cask back over a newer one, compare versions if that is ever wanted
if cmp -s "$files/appdyno.rb" "$tap/Casks/appdyno.rb"; then
  echo "the tap holds appdyno $version already: nothing to push"
  exit 0
fi
mkdir -p "$tap/Casks"
cp "$files/appdyno.rb" "$tap/Casks/appdyno.rb"
name=$(git log -1 --format=%an)
email=$(git log -1 --format=%ae)
git -C "$tap" add Casks/appdyno.rb
git -C "$tap" -c user.name="$name" -c user.email="$email" commit -m "appdyno $version"
git -C "$tap" push origin HEAD
