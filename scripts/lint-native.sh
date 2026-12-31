#!/usr/bin/env bash
# The linters of all that is not TypeScript, at the versions .mise.toml pins (`mise install`), with this Mac's
# Xcode and a JDK: the shell scripts, the workflows, the cask, the Swift, the Kotlin and Android Lint, the
# Objective-C's format, warnings and static analysis, and the warnings of the window's Swift. Exits 1 when any of them
# finds something. Each check says its time: a whole run took 15 minutes, and which check took them was not said.
set -u
cd "$(dirname "$0")/.." || exit 2
failed=0
check() { # name, command…
  local name=$1 t0=$SECONDS
  shift
  if "$@"; then echo "ok   $name ($((SECONDS - t0))s)"; else
    echo "FAIL $name ($((SECONDS - t0))s)"
    failed=1
  fi
}

# android/gradlew is Gradle's own, written again by `gradle wrapper`
posix=(scripts/install.sh scripts/lint-native.sh scripts/homebrew-tap.sh scripts/mcp-registry.sh mac/App/appdyno mac/App/no-tool)
check shellcheck shellcheck "${posix[@]}"
check shfmt shfmt -i 2 -ci -d "${posix[@]}"
# ShellCheck reads no zsh: ci.sh and what it sources are zsh's to parse, and shfmt's to format
check ci.sh zsh -n scripts/ci.sh
check ci-lib.sh zsh -n scripts/ci-lib.sh
check ci.sh-format shfmt -ln zsh -i 2 -ci -d scripts/ci.sh scripts/ci-lib.sh

check actionlint actionlint
# a token adds the audits that ask GitHub, as CI has
check zizmor zizmor --no-progress .github/workflows

if [[ -n ${GITHUB_ACTIONS:-} ]]; then
  # as a release fills it in (scripts/build-app.mjs), and where a tap holds it, which Homebrew's rules for a cask need
  tap=$(mktemp -d)
  mkdir "$tap/Casks"
  manifest=packages/appdyno/package.json
  version=$(node -p "require('./$manifest').version")
  repository=$(node -p "require('./$manifest').repository.url.replace(/^git\+/, '').replace(/\.git\$/, '')")
  sed -e "s|@VERSION@|$version|g" -e "s|@SHA256@|$(printf '%064d' 0)|g" -e "s|@REPOSITORY@|$repository|g" \
    mac/App/appdyno.rb >"$tap/Casks/appdyno.rb"
  check cask brew style "$tap/Casks/appdyno.rb"
else
  # brew style installs its gems into Homebrew and turns on its developer mode: that is for a runner's Homebrew
  check cask ruby -c mac/App/appdyno.rb
fi

# by .swiftlint.yml; --strict: a warning fails as an error does
check swiftlint swiftlint lint --strict --quiet

# by android/.editorconfig; then AGP's own lint, by each module's lint.xml, a warning an error (build.gradle.kts)
check ktlint ktlint --relative 'android/*/src/**/*.kt' 'android/*.kts' 'android/*/*.kts'
check android-lint android/gradlew -p android --console=plain --quiet :agent:lintDebug :netprobe:lintRelease :fixture:lintDebug :push-fixture:lintDebug :shop:lintDebug

objc=(mac/Viewer/*.m mac/Viewer/*.h mac/App/*.m mac/App/*.h mac/TextScan/*.m ios/SimHelper/*.m ios/SimHelper/*.h)
check clang-format clang-format --dry-run --Werror "${objc[@]}"

# Xcode's recommended warnings, on top of -Wall -Wextra. Here and not in the flags a user's Mac compiles with on
# first use, where a newer clang's new warning would leave it with no viewer.
warnings=(
  -Werror -Wall -Wextra
  -Wblock-capture-autoreleasing -Wbool-conversion -Wcomma -Wconditional-uninitialized -Wconstant-conversion
  -Wdeprecated-implementations -Wdeprecated-objc-isa-usage -Wdocumentation -Wduplicate-method-match
  -Wempty-body -Wenum-conversion -Wimplicit-retain-self -Winfinite-recursion -Wint-conversion
  -Wnon-literal-null-conversion -Wobjc-literal-conversion -Wobjc-root-class -Wquoted-include-in-framework-header
  -Wrange-loop-analysis -Wshorten-64-to-32 -Wstrict-prototypes -Wundeclared-selector -Wunguarded-availability
  -Wunreachable-code -Wunused-function -Wunused-variable
)
# as the app's build has them: the oldest Mac it runs on, and the simulator's helpers as simhelper.ts builds them
macos=(clang -fobjc-arc -mmacosx-version-min=13.5)
simulator=(--sdk iphonesimulator clang -fobjc-arc -arch arm64 -mios-simulator-version-min=17.0)
viewer=() viewer_test=()
for f in mac/Viewer/*.m; do
  viewer_test+=("$f")
  case ${f##*/} in SelfTest* | Fixtures*) ;; *) viewer+=("$f") ;; esac
done

# Each file of a check by itself, 2 at a time as every build here runs (Gradle's workers, xcodebuild's -jobs, vitest's
# workers), which leaves a shared Mac's other cores to what else runs on it: the analyzer of 300 files one after another
# took most of the 15 minutes. And none whose clean pass is kept in .ci/cache/lint-native under all that could change
# what clang says of it: the file, every header a file here can include, this script with its flags, the exact command,
# clang's version and the SDK. A file that said anything is never kept. What each file said comes in the files' order.
parallel=2
cache=.ci/cache/lint-native
mkdir -p "$cache"
digest() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
sha() { digest | cut -c1-64; }
headers=$(digest scripts/lint-native.sh mac/Viewer/*.h mac/App/*.h ios/SimHelper/*.h | sha)
# a sum that cannot be made tells no change: no file is then taken for unchanged, nor kept as clean
summed=1
[ ${#headers} -eq 64 ] || summed=""
toolchain() { # xcrun's words that choose an SDK: which SDK it is, of which build, and which clang
  {
    xcrun "$@" --show-sdk-path && xcrun "$@" --show-sdk-version && xcrun "$@" --show-sdk-build-version &&
      xcrun "$@" clang --version
  } 2>&1 | sha
}
macos_tools=$(toolchain)
simulator_tools=$(toolchain --sdk iphonesimulator)
queue=()
queued() { # xcrun's words for one file's pass
  local IFS=$'\x1f'
  queue+=("$*")
}
running=()
slot() { # waits for one of the $parallel to be free, looking often at first: a small file's pass is soon done
  local p alive naps=0
  while :; do
    alive=()
    for p in ${running[@]+"${running[@]}"}; do kill -0 "$p" 2>/dev/null && alive+=("$p"); done
    running=(${alive[@]+"${alive[@]}"})
    [ ${#running[@]} -lt $parallel ] && return
    if ((naps++ < 5)); then sleep 0.01; else sleep 0.05; fi
  done
}
# one file's pass, in the background: what it said into $said/<n>, and pass or fail into $said/<n>.verdict. One that
# said nothing at all is kept in its entry under its key: a file with any finding is passed again the next time
pass() { # n, how it is judged (syntax by its exit, analyzer by a warning too), its key, its entry, xcrun's words…
  local n=$1 judged=$2 key=$3 entry=$4 out code
  shift 4
  out=$(xcrun "$@" 2>&1)
  code=$?
  [ -n "$out" ] && printf '%s\n' "$out" >"$said/$n"
  if [ $code -ne 0 ] || { [ "$judged" = analyzer ] && [[ $out == *warning:* ]]; }; then
    echo fail >"$said/$n.verdict"
    return
  fi
  echo pass >"$said/$n.verdict"
  [ -z "$out" ] && [ -n "$key" ] && printf '%s\n' "$key" >"$entry.new" && mv "$entry.new" "$entry"
}
passes() { # name, how a pass is judged: the queued passes as one check
  local name=$1 judged=$2 t0=$SECONDS n kept=0 bad=0 job w words file files=() hashed=() sums=() sum
  local pattern last="" phash tools key entry have verdict verdicts=()
  said=$(mktemp -d)
  for job in "${queue[@]}"; do
    IFS=$'\x1f' read -r -a words <<<"$job"
    for w in "${words[@]}"; do
      case $w in *.m) file=$w ;; esac
    done
    files+=("$file")
    [ -f "$file" ] && hashed+=("$file")
  done
  # what each file holds, read in one go: a file that is not there has nothing kept
  while read -r sum; do sums+=("$sum"); done < <(digest ${hashed[@]+"${hashed[@]}"} | cut -c1-64)
  [ ${#sums[@]} -eq ${#hashed[@]} ] || summed=""
  hashed=()
  for ((n = 0; n < ${#queue[@]}; n++)); do
    file=${files[n]}
    sum=missing
    if [ -f "$file" ]; then
      sum=${sums[${#hashed[@]}]:-missing}
      hashed+=("$file")
    fi
    IFS=$'\x1f' read -r -a words <<<"${queue[n]}"
    # the command but its file, and the SDK and clang its words choose: the same for a check's files, asked once
    pattern=${queue[n]/"$file"/\{\}}
    if [ "$pattern" != "$last" ]; then
      last=$pattern
      phash=$(printf '%s' "$pattern" | sha)
      tools=$macos_tools
      if [ "${words[0]}" = --sdk ]; then
        tools=$simulator_tools
        [ "${words[1]}" = iphonesimulator ] || tools=$(toolchain --sdk "${words[1]}")
      fi
    fi
    key=${summed:+"$headers $tools $phash $file $sum"}
    entry=$cache/${phash:0:16}-${file//\//_}
    if [ -n "$key" ] && [ -f "$entry" ] && read -r have <"$entry" && [ "$have" = "$key" ]; then
      verdicts[n]=kept
      kept=$((kept + 1))
      continue
    fi
    slot
    pass $n "$judged" "$key" "$entry" "${words[@]}" &
    running+=($!)
  done
  wait
  for ((n = 0; n < ${#queue[@]}; n++)); do
    verdict=${verdicts[n]:-}
    [ -n "$verdict" ] || read -r verdict 2>/dev/null <"$said/$n.verdict" || verdict=fail
    [ "$verdict" = fail ] && bad=1
    # all a compile said, as its check printed it whole; of the analyzer, what it said of a file it failed
    if [ -s "$said/$n" ] && { [ "$judged" = syntax ] || [ "$verdict" = fail ]; }; then cat "$said/$n"; fi
  done
  rm -rf "$said"
  local line="$name ($((SECONDS - t0))s"
  ((kept)) && line+=", $kept of ${#queue[@]} unchanged"
  queue=()
  if ((bad)); then
    echo "FAIL $line)"
    failed=1
  else
    echo "ok   $line)"
  fi
}

compiles() { # name, xcrun's words with the files among them: each file a pass of its own, with the words around it
  local name=$1 w f words=()
  shift
  for w in "$@"; do
    case $w in *.m) ;; *) words+=("$w") ;; esac
  done
  for f in "$@"; do
    case $f in *.m) queued "${words[@]}" "$f" -fsyntax-only "${warnings[@]}" ;; esac
  done
  passes "$name" syntax
}
compiles viewer "${macos[@]}" "${viewer[@]}"
compiles viewer-test "${macos[@]}" -DMV_SELFTEST "${viewer_test[@]}"
# the window's Swift is one module, so it is checked as one, a warning an error, and by Swift 6's rules of what may be
# reached from which thread
swift=(
  xcrun swiftc -typecheck -warnings-as-errors -strict-concurrency=complete -parse-as-library -swift-version 5
  -module-name Viewer -target arm64-apple-macosx13.5 -import-objc-header mac/Viewer/Viewer-Bridging.h
)
viewer_swift=() viewer_swift_test=()
for f in mac/Viewer/*.swift; do
  [ -f "$f" ] || continue
  viewer_swift_test+=("$f")
  case ${f##*/} in SelfTest* | Fixtures*) ;; *) viewer_swift+=("$f") ;; esac
done
if [ ${#viewer_swift[@]} -gt 0 ]; then
  check viewer-swift "${swift[@]}" "${viewer_swift[@]}"
  check viewer-test-swift "${swift[@]}" -D MV_SELFTEST -Xcc -DMV_SELFTEST "${viewer_swift_test[@]}"
fi
compiles app "${macos[@]}" mac/App/*.m mac/Viewer/Updates.m mac/Viewer/Defaults.m mac/Viewer/Words*.m
compiles text-scan "${macos[@]}" mac/TextScan/TextScan.m
compiles sim-hid clang -fobjc-arc ios/SimHelper/SimHID.m
compiles sim-presents clang -fobjc-arc ios/SimHelper/SimPresents.m
compiles sim-energy clang ios/SimHelper/SimEnergy.m
compiles sim-helpers "${simulator[@]}" ios/SimHelper/{SimAX,SimOpen,SimAccess,SimProbe,NetProbe,ViewProbe}.m

# a finding is a warning, and leaves the exit code at 0
analyzed() { # xcrun's words…, then one file
  queued "$@" --analyze -Xanalyzer -analyzer-output=text -o /dev/null
}
for f in "${viewer_test[@]}" mac/App/*.m mac/TextScan/TextScan.m; do analyzed "${macos[@]}" -DMV_SELFTEST "$f"; done
analyzed clang -fobjc-arc ios/SimHelper/SimHID.m
analyzed clang -fobjc-arc ios/SimHelper/SimPresents.m
analyzed clang ios/SimHelper/SimEnergy.m
for f in ios/SimHelper/{SimAX,SimOpen,SimAccess,SimProbe,NetProbe,ViewProbe}.m; do analyzed "${simulator[@]}" "$f"; done
passes analyzer analyzer

exit $failed
