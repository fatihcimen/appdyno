#!/bin/zsh
# Local CI: every gate in order, the device suites on a named device, and (--nightly) the latency suite with
# its JSON history and a regression gate. Each step's exit code and time go to .ci/runs/<stamp>.json.
#
#   scripts/ci.sh                         unit gates only (format, lint, native lint, typecheck, unit, agent unit, build)
#   scripts/ci.sh --quick                 before a commit, in minutes: format, lint, typecheck and the rule tests, its
#                                           record in .ci/quick, which no sweep takes for this commit's gates
#   scripts/ci.sh --device emulator-5580  + install the fixture, device suites (contract, stdio, perf)
#   scripts/ci.sh --device … --nightly    + latency suite into .ci/history.jsonl, gate against recent runs
#   scripts/ci.sh --ios <simulator id>    + the iOS runner build and the simulator suites (contract, perf, stdio)
#   scripts/ci.sh --iphone <UDID>         + the iPhone runner build and the iPhone suites (APPDYNO_IOS_* signing, and
#                                           APPDYNO_IPHONE_FIXTURE_APP: with no fixture its measures would not run)
#   scripts/ci.sh --all-on <serial>       + every suite that device can take, one file at a time (docs/reference/ci.md);
#                                           for a simulator the stripped Release fixture is built first, for crashes
#   scripts/ci.sh --release-evidence --all-on <serial>
#                                         + a half-hour soak of it and 20 minutes of one MCP server, and the run kept
#                                           for this version's release in docs/reference/evidence: of a committed
#                                           tree only. The steps before the devices are not run again where a run of
#                                           this commit passed them, nor lint, types and unit tests where GitHub's did
#   scripts/ci.sh --release-evidence --rerun <suite> --all-on <serial>
#                                         one suite alone, kept beside that sweep: one it failed, its soak, or one whose
#                                           file changed or was written since, once for each state of the file. On a
#                                           commit with no run of the steps before the devices, those run first
#   scripts/ci.sh --release-evidence      the steps before the devices alone, as a sweep runs them, with lint, types and
#                                           unit tests left to GitHub's run of the commit: for the sweeps to come, or
#                                           for release-evidence.mjs regate after a change that no device runs
#   scripts/ci.sh --soak <serial>         the soak and the MCP server's run alone, as a night runs them: kept in
#                                           ~/.appdyno-ci/soaks, where the sweep of a release with the same product
#                                           files takes the last one, of 2 days at most, in place of its own, as it
#                                           takes an earlier sweep's. It clicks nothing, so launchd may start it
#   scripts/ci.sh --smoke-android <emulator serial>
#                                         the Android smoke alone, on what is built, as ci.yml's android-smoke job runs
#                                           it: no gate above, the fixture, the contract suite whole, keys, flows
#                                           replayed and a run's report, and their device-summary.md in .ci/smoke-android
#
# Exits 1 when a step failed, and 3 when none did and something was postponed: what never ran is no pass. With
# --release-evidence it exits 1 too where the release's check would refuse the run it kept, a postponed suite among
# them, as release-evidence.mjs add says each. A sweep is refused, exit 2, before its first step: on a disk nearly full,
# beside another run, on a busy host, on a device not up.
#
# A measuring step (device-perf, ios-perf, latency) has this Mac to itself under appdyno's host gate, as every measure
# of appdyno's does: it waits while another appdyno process measures or runs flow files unmeasured, and is postponed
# when the host stays busy past 5 minutes.
set -u
cd "${0:A:h}/.."
source scripts/ci-lib.sh
serial=""
nightly=0
ios=""
iphone=""
all_on=""
evidence=0
rerun=""
gate_run=""
smoke=""
quick=0
soak=""
soaking=0
night=""
hosted=""
facts=null
while (($#)); do
  case $1 in
    --quick)
      quick=1
      shift
      ;;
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
    --rerun)
      rerun=$2
      shift 2
      ;;
    --soak)
      soak=$2
      shift 2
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
# what a commit is checked by before it is made: no device, no sweep and no evidence go with it
if ((quick)) && [[ -n $serial$ios$iphone$all_on$smoke$rerun$soak ]] || ((quick && (evidence || nightly))); then
  echo "--quick goes alone: it checks the format, the lint, the types and the rule tests, with no device and no evidence" >&2
  exit 2
fi
if [[ -n $soak ]]; then
  if [[ -n $serial$ios$iphone$all_on$smoke$rerun ]] || ((quick || evidence || nightly)); then
    echo "--soak goes alone: it is one device's soak, kept for a later sweep of a release" >&2
    exit 2
  fi
  soaking=1 all_on=$soak
fi
if [[ -n $iphone && -z ${APPDYNO_IPHONE_FIXTURE_APP:-} ]]; then
  echo "--iphone needs APPDYNO_IPHONE_FIXTURE_APP: with no fixture its measures skip, and the step reads ok" >&2
  exit 2
fi
# the smoke runs none of the gates before the devices, on what its job built: evidence of it would vouch for neither
if ((evidence)) && [[ -n $smoke ]]; then
  echo "--release-evidence goes with no --smoke-android: the smoke skips the install, the lint, the unit suites and the build" >&2
  exit 2
fi
# what the suites run under: mise's pins, or where there is no mise, as on a CI job that set up its own Node, that Node
mx=()
(($+commands[mise])) && mx=(mise exec --)
if [[ -n $rerun ]] && ((! evidence)); then
  echo "--rerun goes with --release-evidence --all-on <serial>: it runs again one suite of that device's sweep" >&2
  exit 2
fi
if ((quick)); then
  quick_checks
  exit $?
fi
variable=""
if [[ -n $all_on ]]; then
  # a release's sweep of a person's own phone takes the suites that touch nothing of theirs
  suites=("${(@f)$($mx node scripts/device-suites.mjs of $all_on $( ((evidence)) && echo release))}")
  variable=$suites[1]
  shift suites
  measuring=("${(@f)$($mx node scripts/device-suites.mjs measuring)}")
  windows=("${(@f)$($mx node scripts/device-suites.mjs windows)}")
  restarting=("${(@f)$($mx node scripts/device-suites.mjs restarting)}")
fi
if ((soaking)); then
  if a_phone $variable $all_on; then
    echo "--soak takes a simulator or an emulator: a phone has no soak" >&2
    exit 2
  fi
  suites=()
fi
# with no adb every Android suite fails on ENOENT, one by one: the run ends here
if [[ -n $serial || -n $smoke || $variable == APPDYNO_ANDROID_SERIAL ]]; then
  need_adb || exit 2
fi
if ((evidence || soaking)); then
  # with no device at all it is the steps before one, alone: for the sweeps to come, or after a change no device runs
  if [[ -z $all_on ]] && [[ -n $rerun$serial$ios$iphone || $nightly == 1 ]]; then
    echo "--release-evidence takes --all-on <serial>: the device whose sweep and soak it keeps" >&2
    exit 2
  fi
  mise exec -- node packages/appdyno/scripts/release-evidence.mjs ready || exit 2
  if [[ $all_on == emulator-* ]]; then
    hardware_gpu $all_on || exit 2
  fi
  if [[ -n $all_on ]]; then
    release_env $variable $all_on || exit 2
  fi
  head=$(git rev-parse HEAD)
  # asked before anything runs: a suite that passed, one run again already and one this device's sweep has not are refused
  if [[ -n $rerun ]]; then
    mise exec -- node packages/appdyno/scripts/release-evidence.mjs rerun $rerun $all_on $head || exit 2
  fi
  # this commit's passed run of the steps before the devices, where there is one: a sweep runs them once a commit
  gate_run=$(mise exec -- node packages/appdyno/scripts/release-evidence.mjs gate $head)
  # lint, types and the unit tests run once a commit on GitHub: a sweep leaves them to its run of this commit, one that
  # passed them or still runs them, and holds the evidence to what became of it
  if ((evidence)) && [[ -z $gate_run ]]; then
    hosted=$(mise exec -- node packages/appdyno/scripts/release-evidence.mjs hosted $head) &&
      echo "gate: lint, typecheck and unit are GitHub's, in run $hosted of this commit"
  fi
  # an earlier soak, a night's or a sweep's, where the last one of this device and of the same product files is good
  # enough for a release
  if ((evidence)) && [[ -n $all_on && -z $rerun ]]; then
    night=$(mise exec -- node packages/appdyno/scripts/release-evidence.mjs night $all_on $head) &&
      echo "soak: the one of $night stands for this product, and is not run again"
  fi
fi
if [[ -n $all_on ]]; then
  preflight $variable $all_on $$ || exit 2
fi
# the tree as committed, at the start and at the end: a later sweep of this commit takes this run's gates only then
began=$(git rev-parse HEAD)
clean=true
$mx node packages/appdyno/scripts/release-evidence.mjs ready >/dev/null 2>&1 || clean=false
mkdir -p .ci/runs .ci/logs
own_stamp
# the device's model and OS read now, while it answers, and kept in the run's record: one that dies before the end, as
# an emulator's renderer did after its last suite, is named as it was, and a rerun on it finds its sweep. What is no
# JSON object is null, as a record that does not parse stops every later read of .ci/runs
if [[ -n $all_on ]] && ((evidence || soaking)); then
  facts=$(mise exec -- node packages/appdyno/scripts/release-evidence.mjs facts $all_on) && [[ $facts == \{*\} ]] || facts=null
fi
results=()
failed=0
postponed=0
sweeping=0
waits=()
stopped=""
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

# the smoke runs on what its job built and checked, and a sweep or a rerun with the commit's gates passed on what that
# run built. A rerun with none runs them itself: what is built here may be of another commit, or of another branch
[[ -n $gate_run ]] && echo "gate: $gate_run passed this commit's gates, and its steps are not run again"
if [[ -z $smoke && -z $gate_run ]]; then
  step install mise exec -- pnpm install --frozen-lockfile
  step format mise exec -- pnpm exec prettier --check .
  if [[ -z $hosted ]]; then
    step lint mise exec -- pnpm lint
    step typecheck mise exec -- pnpm typecheck
    step unit mise exec -- pnpm test
  else
    # what GitHub's shared Macs are given longer for, by the variable CI: this Mac's own times are judged on this Mac
    step unit-mac env -u CI mise exec -- pnpm exec vitest run packages/core/test/view-depth.test.ts packages/core/test/viewer-self-test.test.ts
  fi
  step lint-native mise exec -- scripts/lint-native.sh
  step agent zsh -c 'cd android && mise exec -- ./gradlew --console=plain :agent:testDebugUnitTest :agent:assembleDebug :netprobe:assembleRelease :fixture:assembleDebug :fixture:assembleRelease :fixture:bundleDebug :fixture:assembleDebugAndroidTest :push-fixture:assembleDebug'
  step build mise exec -- pnpm build
  # the runner's platform-independent core (Xcode's Swift: the command line tools have no XCTest; skipped
  # where there is no Xcode)
  xcode=${DEVELOPER_DIR:-$(xcode-select -p)}
  if [[ -d $xcode ]]; then
    step runner-core env DEVELOPER_DIR=$xcode zsh -c 'cd ios/RunnerCore && swift test -j 2'
    # after the build, which empties the package's folder of them: a release builds them so, and demo.test.ts installs one
    step samples env DEVELOPER_DIR=$xcode mise exec -- node scripts/build-samples.mjs
  fi
fi
if gates_failed; then
  keep_record
  exit 1
fi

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
  step device-functional ran device-functional device-tests/android.test.ts device-tests/mcp-stdio.test.ts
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
  # kept from its beginning: a soak killed on the way is a night that did not pass, not a night that never was
  if ((soaking)); then
    keep_soak || exit 1
  fi
  export $variable=$all_on
  # what the phone has before anything is installed on it: a sweep that cannot tell what it leaves does not begin
  phone=0
  ((evidence)) && a_phone $variable $all_on && phone=1
  if ((phone)) && ! step phone-before $mx node scripts/phone-found.mjs before $all_on .ci/phone-before.json; then
    stopped="the phone did not say which apps it has"
    keep_record
    exit 1
  fi
  before_sweep $variable $all_on
  # a case that fails leaves the device's screen, and on a simulator the runner's and the system's logs, by its name
  export APPDYNO_SMOKE_OUT=$PWD/.ci/logs/$stamp-failed
  mkdir -p $APPDYNO_SMOKE_OUT
  # a sweep stopped on the way is no sweep a release takes: its record is kept, and nothing is written into the evidence
  whole=1
  sweep || whole=0
  # as it was, after a sweep that stopped on the way too
  ((phone)) && step phone-as-found $mx node scripts/phone-found.mjs after $all_on .ci/phone-before.json
  if ((! whole)); then
    keep_record
    exit 1
  fi
fi

keep_record
if ((soaking)); then
  keep_soak .ci/runs/$stamp.json || failed=1
fi
# what ran, passed or not, as a release is checked against it
if ((evidence)); then
  if [[ -z $all_on ]]; then
    echo "gate: these are this commit's, for the next sweep of it; release-evidence.mjs regate names them in the evidence there is"
  elif [[ -n $rerun ]]; then
    mise exec -- node packages/appdyno/scripts/release-evidence.mjs rerun $rerun $all_on $head .ci/runs/$stamp.json ${gate_run:-.ci/runs/$stamp.json} || failed=1
  else
    mise exec -- node packages/appdyno/scripts/release-evidence.mjs add .ci/runs/$stamp.json $all_on $head $gate_run || failed=1
  fi
fi
verdict
exit $?
