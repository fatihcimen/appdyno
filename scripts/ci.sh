#!/bin/zsh
# Local CI: every gate in order, the device suites on a named device, and (--nightly) the latency suite with
# its JSON history and a regression gate. Each step's exit code and time go to .ci/runs/<stamp>.json.
#
#   scripts/ci.sh                         unit gates only (format, lint, native lint, typecheck, unit, agent unit, build)
#   scripts/ci.sh --device emulator-5580  + install the fixture, device suites (contract, smoke, stdio, perf)
#   scripts/ci.sh --device … --nightly    + latency suite into .ci/history.jsonl, gate against recent runs
#   scripts/ci.sh --ios <simulator id>    + the iOS runner build and the simulator suites (contract, perf, stdio)
#   scripts/ci.sh --iphone <UDID>         + the iPhone runner build and the iPhone suites (APPDYNO_IOS_* signing, and
#                                           APPDYNO_IPHONE_FIXTURE_APP: with no fixture its measures would not run)
#   scripts/ci.sh --all-on <serial>       + every suite that device can take, one file at a time (docs/reference/ci.md)
#   scripts/ci.sh --release-evidence --all-on <serial>
#                                         + a half-hour soak of it, and the run kept for this version's release in
#                                           docs/reference/evidence: of a committed tree only
#   scripts/ci.sh --smoke-android <emulator serial>
#                                         the Android smoke alone, on what is built, as ci.yml's android-smoke job runs
#                                           it: no gate above, the fixture, the contract suite whole, keys, flows
#                                           replayed and a run's report, and their device-summary.md in .ci/smoke-android
#
# Exits 1 when a step failed, and 3 when none did and something was postponed: what never ran is no pass.
#
# A measuring step (device-perf, ios-perf, latency) has this Mac to itself under appdyno's host gate, as every measure
# of appdyno's does: it waits while another appdyno process measures or runs flow files unmeasured, and is postponed
# when the host stays busy past 5 minutes.
set -u
cd "${0:A:h}/.."
serial=""
nightly=0
ios=""
iphone=""
all_on=""
evidence=0
smoke=""
while (($#)); do
  case $1 in
    --device)
      serial=$2
      shift 2
      ;;
    --nightly)
      nightly=1
      shift
      ;;
    --ios)
      ios=$2
      shift 2
      ;;
    --iphone)
      iphone=$2
      shift 2
      ;;
    --all-on)
      all_on=$2
      shift 2
      ;;
    --release-evidence)
      evidence=1
      shift
      ;;
    --smoke-android)
      smoke=$2
      shift 2
      ;;
    *)
      echo "unknown option $1" >&2
      exit 2
      ;;
  esac
done
if [[ -n $iphone && -z ${APPDYNO_IPHONE_FIXTURE_APP:-} ]]; then
  echo "--iphone needs APPDYNO_IPHONE_FIXTURE_APP: with no fixture its measures skip, and the step reads ok" >&2
  exit 2
fi
if ((evidence)); then
  if [[ -z $all_on ]]; then
    echo "--release-evidence takes --all-on <serial>: the device whose sweep and soak it keeps" >&2
    exit 2
  fi
  mise exec -- node packages/appdyno/scripts/release-evidence.mjs ready || exit 2
  # the perf and Mac suites time an emulator by the host's GPU: one booted drawing in software streamed 38 frames a
  # second where 60 were, and its frame timeline and starts read otherwise than a phone's
  if [[ $all_on == emulator-* ]] && adb -s $all_on shell dumpsys SurfaceFlinger | grep -m1 'GLES:' | grep -q SwiftShader; then
    echo "$all_on draws in software (SwiftShader): boot it with -gpu host, or set hw.gpu.enabled=yes and hw.gpu.mode=host in its AVD" >&2
    exit 2
  fi
  head=$(git rev-parse HEAD)
fi
stamp=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p .ci/runs .ci/logs
results=()
failed=0
postponed=0
sweeping=0
step() { # name, command…
  local name=$1
  shift
  local t0=$(date +%s)
  local log=.ci/logs/$stamp-$name.log
  "$@" >$log 2>&1
  local code=$?
  local secs=$(($(date +%s) - t0))
  # a measure the host gate kept off a busy host measured nothing: postponed, not failed
  local busy=0
  ((code == 3)) && grep -q 'inconclusive: host busy' $log && busy=1
  results+=("{\"step\":\"$name\",\"exit\":$code,\"seconds\":$secs$( ((busy)) && echo ',"postponed":true')}")
  if ((code == 0)); then
    echo "ok   $name (${secs}s)"
  elif ((busy)); then
    echo "skip $name (${secs}s): the host stayed busy, postponed: $log"
    postponed=1
  elif ((code == 3 && sweeping)); then
    echo "none $name (${secs}s): ran nothing here, .ci/logs/$stamp-$name.log"
  else
    echo "FAIL $name (${secs}s): .ci/logs/$stamp-$name.log"
    failed=1
  fi
  return $code
}
# what the suites run under: mise's pins, or where there is no mise, as on a CI job that set up its own Node, that Node
mx=()
(($+commands[mise])) && mx=(mise exec --)
gated=()
ran() { # report name, test files…: exit 3 for a run that skipped all it holds, which vitest calls a pass
  local report=.ci/logs/$stamp-$1.json
  shift
  $gated $mx npx vitest run --config vitest.device.config.ts --reporter=default --reporter=json --outputFile.json=$report "$@" || return $?
  $mx node scripts/device-suites.mjs check $report
}
measured() { # report name, test files…: as ran, with this Mac to itself under appdyno's host gate
  local gated=($mx node scripts/host-gate.mjs)
  ran "$@"
}

# the smoke runs on what its job built and checked
if [[ -z $smoke ]]; then
  step install mise exec -- pnpm install --frozen-lockfile
  step format mise exec -- pnpm exec prettier --check .
  step lint mise exec -- pnpm lint
  step lint-native mise exec -- scripts/lint-native.sh
  step typecheck mise exec -- pnpm typecheck
  step unit mise exec -- pnpm test
  step agent zsh -c 'cd android && mise exec -- ./gradlew --console=plain :agent:testDebugUnitTest :agent:assembleDebug :netprobe:assembleRelease :fixture:assembleDebug :fixture:assembleRelease :fixture:bundleDebug :fixture:assembleDebugAndroidTest :push-fixture:assembleDebug'
  step build mise exec -- pnpm build
  # the runner's platform-independent core (Xcode's Swift: the command line tools have no XCTest; skipped
  # where there is no Xcode)
  xcode=${DEVELOPER_DIR:-$(xcode-select -p)}
  if [[ -d $xcode ]]; then
    step runner-core env DEVELOPER_DIR=$xcode zsh -c 'cd ios/RunnerCore && swift test -j 2'
  fi
fi

# the SDK where appdyno looks: ANDROID_HOME, else Android Studio's, on Linux as on a Mac
sdk=${ANDROID_HOME:-$HOME/$([[ $OSTYPE == darwin* ]] && echo Library/Android/sdk || echo Android/Sdk)}
# the device suites call adb by its name: with none on the caller's PATH, 30 Android suites failed on ENOENT
export PATH=$sdk/platform-tools:$PATH
# the fixture, then the other apps named after the serial: the push fixture push.test.ts sends to, which the Android
# smoke's job does not build
install_fixture() {
  local serial=$1 app
  shift
  for app in fixture $@; do
    "$sdk/platform-tools/adb" -s $serial install -r -g android/$app/build/outputs/apk/debug/$app-debug.apk || return
  done
}
xb() { DEVELOPER_DIR=${DEVELOPER_DIR:-$(xcode-select -p)} xcodebuild build-for-testing -project ios/Appdyno.xcodeproj -scheme Runner -jobs 2 -quiet "$@"; }
ios_build() { xb -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/.derived; }
iphone_build() { xb -destination 'generic/platform=iOS' -derivedDataPath ios/.derived-device CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=; }

# the Android twin of the simulator job (scripts/sim-smoke.mjs): its suites in one run, and its summary. The one case
# left out opens the search of Google's app, which an image without Google's apps has not, as the job's has not
if [[ -n $smoke ]]; then
  export APPDYNO_ANDROID_SERIAL=$smoke APPDYNO_SMOKE_OUT=$PWD/.ci/smoke-android
  # the run's own: each case that fails leaves its screen in it
  rm -rf $APPDYNO_SMOKE_OUT
  mkdir -p $APPDYNO_SMOKE_OUT
  step fixture-install install_fixture $smoke
  step smoke-android ran smoke-android -t '^(?!.*opens Spotlight by name$)' device-tests/android.test.ts device-tests/keys.test.ts device-tests/flows-ci.test.ts device-tests/run-report.test.ts
  step smoke-summary $mx node scripts/device-summary.mjs $smoke .ci/logs/$stamp-smoke-android.json $APPDYNO_SMOKE_OUT
fi

if [[ -n $serial ]]; then
  export APPDYNO_ANDROID_SERIAL=$serial
  step fixture-install install_fixture $serial push-fixture
  step device-functional ran device-functional device-tests/android.test.ts device-tests/smoke.test.ts device-tests/mcp-stdio.test.ts
  step device-perf measured device-perf device-tests/perf.test.ts
  if ((nightly)); then
    # the benchmark takes the host gate itself
    step latency mise exec -- node packages/appdyno/dist/main.js bench --serial $serial --n 30 --max-load 8 --out .ci/runs/$stamp-latency.json
    if [[ -e .ci/runs/$stamp-latency.json ]]; then
      step regression-gate mise exec -- node scripts/ci-gate.mjs .ci/runs/$stamp-latency.json .ci/history.jsonl
    fi
  fi
fi

if [[ -n $ios ]]; then
  step ios-build ios_build
  export APPDYNO_IOS_UDID=$ios
  step ios-functional ran ios-functional device-tests/ios.test.ts device-tests/mcp-stdio.test.ts
  step ios-perf measured ios-perf device-tests/ios-perf.test.ts
fi
if [[ -n $iphone ]]; then
  step iphone-build iphone_build
  export APPDYNO_IPHONE_UDID=$iphone
  step iphone-functional ran iphone-functional device-tests/iphone.test.ts device-tests/iphone-mcp.test.ts device-tests/iphone-logs.test.ts
fi

if [[ -n $all_on ]]; then
  suites=("${(@f)$(mise exec -- node scripts/device-suites.mjs of $all_on)}")
  variable=$suites[1]
  shift suites
  export $variable=$all_on
  case $variable in
    APPDYNO_ANDROID_SERIAL) step fixture-install install_fixture $all_on push-fixture ;;
    APPDYNO_IOS_UDID) step ios-build ios_build ;;
    APPDYNO_IPHONE_UDID)
      step iphone-build iphone_build
      # the fixture on the phone before the first suite that reads its data, as no suite installs it first
      if [[ -n ${APPDYNO_IPHONE_FIXTURE_APP:-} ]]; then
        step fixture-install xcrun devicectl device install app --device $all_on $APPDYNO_IPHONE_FIXTURE_APP
      fi
      ;;
  esac
  # a file with a gate of its own reads `none`, and fails nothing: this sweeps, where a suite named above is asked for
  sweeping=1
  for file in $suites; do
    step ${file:t:r} ran ${file:t:r} $file
  done
  sweeping=0
  # a release's soak, on the fixture put back as the suites build it: an iPhone has none
  if ((evidence)) && [[ $variable != APPDYNO_IPHONE_UDID ]]; then
    case $variable in
      APPDYNO_ANDROID_SERIAL) step soak-fixture install_fixture $all_on ;;
      APPDYNO_IOS_UDID) step soak-fixture xcrun simctl install $all_on ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app ;;
    esac
    export APPDYNO_SOAK_DEVICE=$all_on APPDYNO_SOAK_OUT=$PWD/.ci/logs/$stamp-soak
    step soak ran soak device-tests/soak.test.ts
  fi
fi

{
  printf '{"stamp":"%s","commit":"%s","device":"%s","nightly":%s,"steps":[%s]}\n' \
    "$stamp" "$(git rev-parse --short HEAD)" "$serial" "$( ((nightly)) && echo true || echo false)" "${(j:,:)results}"
} >.ci/runs/$stamp.json
echo "run: .ci/runs/$stamp.json"
# what ran, passed or not, as a release is checked against it
if ((evidence)); then
  mise exec -- node packages/appdyno/scripts/release-evidence.mjs add .ci/runs/$stamp.json $all_on $head || failed=1
fi
if ((failed)); then exit 1; fi
if ((postponed)); then
  echo "postponed steps did not run: this is no pass" >&2
  exit 3
fi
exit 0
