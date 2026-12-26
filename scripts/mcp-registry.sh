#!/bin/sh
# A release's version into the official MCP registry, as release.yml runs it, from the folder of server.json:
# scripts/mcp-registry.sh [<mcp-publisher>]. The registry takes a version only where npm serves it, and npm may take
# minutes to serve what it was given, so that is waited for first. The registry knows the run by GitHub's own word of
# who it is, and no token is kept. A version it lists already is left as it is. With no publisher, as a rehearsal runs
# it, it says what a tag would publish, and asks nobody.
set -eu
said() { node -p "JSON.parse(require('fs').readFileSync('server.json', 'utf8')).$1"; }
name=$(said name)
version=$(said version)

if [ $# -lt 1 ]; then
  echo "a tag publishes this to the MCP registry, once npm serves it: $name $version"
  exit 0
fi
publisher=$1
# a test waits for nothing; npm took 8 minutes over 1.6.1
again=${APPDYNO_NPM_AGAIN_S:-30}
looks=${APPDYNO_NPM_LOOKS:-80}
until [ "$(npm view "appdyno@$version" version --prefer-online 2>/dev/null)" = "$version" ]; do
  looks=$((looks - 1))
  if [ "$looks" -le 0 ]; then
    echo "npm does not serve $version yet: run this job again once it does" >&2
    exit 1
  fi
  sleep "$again"
done
echo "npm serves $version"

at="https://registry.modelcontextprotocol.io/v0.1/servers/$(echo "$name" | sed 's|/|%2F|g')/versions/$version"
if [ "$(curl -sS -o /dev/null -w '%{http_code}' "$at")" = 200 ]; then
  echo "the registry lists $version already"
  exit 0
fi
"$publisher" login github-oidc
"$publisher" publish server.json
