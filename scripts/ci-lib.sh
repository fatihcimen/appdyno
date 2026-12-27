# What scripts/ci.sh is made of that a test runs by itself: ci.sh sources it, and device-suites.test.ts does with fakes.

# the SDK where appdyno looks: ANDROID_HOME, else Android Studio's, on Linux as on a Mac
sdk=${ANDROID_HOME:-$HOME/$([[ $OSTYPE == darwin* ]] && echo Library/Android/sdk || echo Android/Sdk)}
# the device suites call adb by its name: with none on the caller's PATH, 30 Android suites failed on ENOENT
export PATH=$sdk/platform-tools:$PATH
# Gradle finds the SDK by ANDROID_HOME, or by an android/local.properties no worktree has: with neither, a run's
# lint-native and agent steps failed on "SDK location not found" 13 minutes in
[[ -z ${ANDROID_HOME:-} && -d $sdk ]] && export ANDROID_HOME=$sdk
need_adb() {
  whence -p adb >/dev/null && return
  echo "no adb in $sdk/platform-tools, nor on the PATH: install the SDK's platform-tools, or name the SDK in ANDROID_HOME" >&2
  return 2
}

# the perf and Mac suites time an emulator by the host's GPU: one booted drawing in software streamed 38 frames a
# second where 60 were, and its frame timeline and starts read otherwise than a phone's. One that does not say how it
# draws is taken for neither: no adb, an emulator not reached and a dump with no such line all read as that.
# One drawing by ANGLE over Vulkan (-feature GuestAngle) composes by Vulkan, and its SurfaceFlinger prints no GLES line:
# it names its Vulkan device instead, the host's behind gfxstream, as `Name: Goldfish GFXStream (Apple M1 Pro)`. A
# software Vulkan is SwiftShader's or Mesa's llvmpipe (lavapipe), in the guest or behind gfxstream
hardware_gpu() { # serial
  local dump=$(adb -s $1 shell dumpsys SurfaceFlinger 2>/dev/null)
  local gles=$(grep -m1 'GLES:' <<<$dump)
  if [[ -n $gles ]]; then
    [[ $gles != *SwiftShader* ]] && return
    echo "$1 draws in software (SwiftShader): boot it with -gpu host, or set hw.gpu.enabled=yes and hw.gpu.mode=host in its AVD" >&2
    return 2
  fi
  local vulkan=$(grep -A8 'RE Vulkan' <<<$dump | grep -m1 -E '^ *Name: ')
  if [[ -n $vulkan && $(adb -s $1 shell getprop ro.hardware.egl 2>/dev/null) == angle* ]]; then
    grep -qiE 'swiftshader|llvmpipe|lavapipe' <<<$vulkan || return 0
    echo "$1 draws in software, by ANGLE over a software Vulkan (${vulkan##*Name: }): boot it with -gpu host" >&2
    return 2
  fi
  echo "$1 does not say how it draws: adb reads from its SurfaceFlinger no GLES line, nor a Vulkan device under ANGLE. Is it booted, and listed by adb devices?" >&2
  return 2
}

# this Mac's load over the last minute, and its cores. The load is read in no locale: a Turkish one writes 1,65
host_load() {
  local one=$(LC_ALL=C sysctl -n vm.loadavg 2>/dev/null | awk '{ print $2 }')
  [[ -n $one ]] || one=$(cut -d' ' -f1 /proc/loadavg)
  echo $one
}
# quiet as device-tests/helpers.ts's quietHost takes it, a load under 0.7 a core, waited for up to the seconds given:
# exit 1 where it stayed over. A measure read in the load of a boot or of the suites before it failed a whole sweep.
# QUIET_WAIT is as long as quietHost waits
QUIET_WAIT=300
quiet_host() { # seconds, what waits
  local end=$((SECONDS + $1)) cores=$(getconf _NPROCESSORS_ONLN) load told=0
  while load=$(host_load) && ((load > cores * 0.7)); do
    ((SECONDS >= end)) && return 1
    ((told)) || echo "wait ${2:-}: the host's load is $load on $cores cores, and quiet is under 0.7 a core"
    told=1
    sleep 15
  done
  return 0
}
# such a wait outside a step, kept in the run's record with its seconds, as a sweep's time holds them too, and whether
# the Mac was quiet by then: past the wait the step runs on the Mac it has. It adds to ci.sh's own waits
waited() { # what waits
  local t0=$SECONDS quiet=true
  quiet_host $QUIET_WAIT $1 || quiet=false
  waits+=("{\"for\":\"$1\",\"seconds\":$((SECONDS - t0)),\"quiet\":$quiet}")
}

# another run of ci.sh, or of the device suites, by ps: not this run, what started it, nor what it started
other_runs() { # this run's pid
  ps -Ao pid=,ppid=,args= | awk -v me=$1 '
    { parent[$1] = $2; line[$1] = $0 }
    END {
      for (p = me; p in parent && !(p in mine); p = parent[p]) mine[p] = 1
      run = "zsh [^ ]*scripts/ci[.]sh( |$)|vitest.* --config vitest[.]device[.]config"
      for (p in line) if (!(p in mine) && parent[p] != me && line[p] ~ run) print line[p]
    }'
}

# the least free space a sweep starts on, in GB: a sweep's suites leave GBs of traces in ~/Library/Caches/appdyno/traces
MIN_FREE_GB=20
free_gb() { # a folder: what its volume has free
  df -Pk $1 | awk 'NR == 2 { print int($4 / 1048576) }'
}

# whether a device is a phone, and so a person's own: a release runs suites of its own list there, no soak, and takes off
# what it installed
a_phone() { # variable, id
  [[ $1 == APPDYNO_IPHONE_UDID || ($1 == APPDYNO_ANDROID_SERIAL && $2 != emulator-*) ]]
}

# whether an iPhone asks for its passcode now, by what devicectl says of it: true, false, or nothing where it is not
# reached. Its words are for a person, and its JSON goes to a file alone
iphone_locked() { # id
  local said=$(mktemp)
  xcrun devicectl device info lockState --device $1 --json-output $said >/dev/null 2>&1
  grep -Eo '"passcodeRequired" *: *(true|false)' $said | grep -Eo 'true|false'
  rm -f $said
}

# whether the device answers, by its own tool: a simulator booted, an Android device as adb's `device`, an iPhone by
# devicectl. A phone must be open too: each suite on a locked one fails, and no sweep types a passcode
device_ready() { # variable, id
  local locked
  case $1 in
    APPDYNO_IOS_UDID)
      xcrun simctl list devices booted 2>/dev/null | grep -q "($2)" && return
      echo "simulator $2 is not booted: xcrun simctl boot $2" >&2
      ;;
    APPDYNO_ANDROID_SERIAL)
      if [[ $(adb -s $2 get-state 2>/dev/null) != device ]]; then
        echo "adb does not reach $2 as a device: is it booted, and listed by adb devices?" >&2
        return 2
      fi
      a_phone $1 $2 || return 0
      adb -s $2 shell dumpsys window 2>/dev/null | grep -Eq 'isKeyguardShowing=true|mShowingLockscreen=true' || return 0
      echo "the phone is locked: open it, and leave it open for the sweep" >&2
      ;;
    APPDYNO_IPHONE_UDID)
      locked=$(iphone_locked $2)
      [[ $locked == false ]] && return
      if [[ $locked == true ]]; then
        echo "the iPhone is locked: open it, and leave it open for the sweep (Settings, Display & Brightness, Auto-Lock)" >&2
      else
        echo "devicectl does not reach $2: is it plugged in, open and trusted, and listed by xcrun devicectl list devices?" >&2
      fi
      ;;
  esac
  return 2
}

# what a sweep is refused on before its first step, each with its reason: hours of it are void on any of these
# whether macOS refuses this process the clicks the window suites make, asked as the viewer asks it (mac/Viewer/Poke.m):
# Accessibility is the app's that started the sweep, and a child asks as it would. Refused, with the reason, on a no;
# and before the sweep on a Mac where swift answers neither yes nor no, as the window suites build the viewer with the
# same tools: a sweep is refused for nothing, where a sweep stopped for a hiccup is lost. Before a suite, such an answer
# leaves the suite to say what it meets. Where there is no swift, as off a Mac, nothing is asked
clicks_refused() { # before what: the sweep, or a suite
  whence -p swift >/dev/null || return 1
  local said code
  said=$(swift - <<<'import CoreGraphics; exit(CGPreflightPostEventAccess() ? 0 : 7)' 2>&1)
  code=$?
  if ((code == 7)); then
    echo "macOS refuses this process's clicks, and the window suites click: run the sweep from an app that has Accessibility (System Settings, Privacy & Security)" >&2
    return 0
  fi
  ((code == 0)) && return 1
  [[ $1 == sweep && $OSTYPE == darwin* ]] || return 1
  echo "swift answers neither yes nor no to whether macOS lets this process click (exit $code), and the window suites click: it said\n$said" >&2
}

# what a release's sweep runs with: ci.sh's own settings, and of the caller's only the second simulator hub-switch
# takes, which no default names. A soak cut short, the helpers turned off or a measure repeated fewer times each read
# as a pass, and a hub-switch with no second simulator ran nothing three hours in. An iPhone signs with the caller's
# team and installs the caller's fixture, both named: a suite with a state folder of its own sees no runner that
# `appdyno ios build` signed, and from iOS 27 on it drives the phone with nothing installed, half of them green
release_env() { # variable, id
  if [[ $1 == APPDYNO_IPHONE_UDID ]]; then
    if [[ -z ${APPDYNO_IOS_TEAM:-}${APPDYNO_IOS_PROFILE:-} ]]; then
      echo "an iPhone's sweep needs APPDYNO_IOS_TEAM or APPDYNO_IOS_PROFILE: a suite with a state folder of its own sees no runner that appdyno ios build signed" >&2
      return 2
    fi
    [[ -n ${APPDYNO_IPHONE_FIXTURE_APP:-} ]] && return
    echo "an iPhone's sweep needs APPDYNO_IPHONE_FIXTURE_APP: with no fixture signed for the phone its suites skip" >&2
    return 2
  fi
  local own=(${(k)parameters[(I)APPDYNO_*]})
  local caller=(${own:#APPDYNO_IOS_UDID_2})
  if ((${#caller})); then
    echo "unset ${caller}: a release's sweep runs as ci.sh sets it" >&2
    return 2
  fi
  # a night's soak runs no hub-switch
  [[ $1 == APPDYNO_IOS_UDID ]] && ((! soaking)) || return 0
  local second=${APPDYNO_IOS_UDID_2:-}
  if [[ -z $second || $second == $2 ]]; then
    echo "hub-switch goes between two simulators: name another than $2 in APPDYNO_IOS_UDID_2" >&2
    return 2
  fi
  xcrun simctl list devices 2>/dev/null | grep -q "($second)" && return
  echo "no simulator $second on this Mac, which APPDYNO_IOS_UDID_2 names" >&2
  return 2
}

preflight() { # variable, id, this run's pid
  local others=$(other_runs $3)
  if [[ -n $others ]]; then
    echo "another run of ci.sh or of the device suites is going, and a sweep measures alone:\n$others" >&2
    return 2
  fi
  local free=$(free_gb $HOME)
  if ((free < MIN_FREE_GB)); then
    echo "$free GB free where $HOME is, under $MIN_FREE_GB: a sweep's traces in ~/Library/Caches/appdyno take GBs" >&2
    return 2
  fi
  # a night's soak opens no window
  ((! soaking)) && clicks_refused sweep && return 2
  device_ready $1 $2 || return 2
  if ! quiet_host $QUIET_WAIT 'the sweep'; then
    echo "the host stayed busy for $QUIET_WAIT s, at a load of $(host_load): a sweep's measures read low on it" >&2
    return 2
  fi
}

# a step of the run, by its exit: ok, FAIL, skip where the host gate postponed it, and none where a swept suite ran
# nothing. It reads and sets ci.sh's own: stamp, results, failed, postponed, sweeping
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

# the stripped Release fixture with its dSYM beside it, under the folder given: device-tests/crashes.test.ts names a
# simulator's crash from it, and skips itself where APPDYNO_IOS_RELEASE_BUILD names none. Its process has a name of its
# own: macOS keeps some 25 reports a day of one process's crash of one kind, and the Debug fixture's crashes in a day's
# sweeps and soaks used them up, so the Release one's crash got none
fixture_release() { # SYMROOT
  DEVELOPER_DIR=${DEVELOPER_DIR:-$(xcode-select -p)} xcodebuild build -project ios/Appdyno.xcodeproj -target Fixture \
    -configuration Release -sdk iphonesimulator ARCHS=arm64 ONLY_ACTIVE_ARCH=NO DEBUG_INFORMATION_FORMAT=dwarf-with-dsym \
    DEPLOYMENT_POSTPROCESSING=YES STRIP_INSTALLED_PRODUCT=YES PRODUCT_NAME=FixtureRelease PRODUCT_MODULE_NAME=Fixture \
    SYMROOT=$1 -jobs 2 -quiet
}

# what a sweep's suites find in place before the first of them, by the variable that names its device. The builds and
# installs are ci.sh's own
before_sweep() { # variable, id
  case $1 in
    APPDYNO_ANDROID_SERIAL)
      # a person's phone gets the fixture alone, as push.test.ts is not run there. Some phones ask on their screen
      # before adb installs anything, and say no by themselves: appdyno's own install answers
      if ((evidence)) && a_phone $1 $2; then
        step fixture-install $mx node scripts/phone-found.mjs install $2 android/fixture/build/outputs/apk/debug/fixture-debug.apk
      else
        step fixture-install install_fixture $2 push-fixture
      fi
      ;;
    APPDYNO_IOS_UDID)
      step ios-build ios_build
      # named to the suites whether it built or not: a build that failed fails its step, and crashes after it
      export APPDYNO_IOS_RELEASE_BUILD=$PWD/.ci/fixture-release
      step fixture-release fixture_release $APPDYNO_IOS_RELEASE_BUILD
      ;;
    APPDYNO_IPHONE_UDID)
      step iphone-build iphone_build
      # the fixture on the phone before the first suite that reads its data, as no suite installs it first
      if [[ -n ${APPDYNO_IPHONE_FIXTURE_APP:-} ]]; then
        step fixture-install xcrun devicectl device install app --device $2 $APPDYNO_IPHONE_FIXTURE_APP
      fi
      ;;
  esac
}

# a release's sweep of a commit whose checks before the devices failed is evidence no release takes, and a night's soak
# of one as little: it stops there, before hours of device suites, rather than at the release's check. It reads ci.sh's
# evidence, soaking and failed, and sets its stopped
gates_failed() {
  (((evidence || soaking) && failed)) || return 1
  stopped="a step before the devices failed"
  echo "$stopped, and a release's sweep stops here, before its device suites: it goes on from a commit whose checks passed, in its own run or in a plain scripts/ci.sh" >&2
}

# the run's record, each step's exit and seconds, each wait for a quiet Mac outside a step, and why it stopped before
# its end where it did, which no evidence is written of. The tree as committed, at the start and at the end: a later
# sweep of this commit takes this run's gates only then. It reads ci.sh's own: stamp, began, clean, serial, nightly,
# results, waits, stopped, facts, and hosted, the run of GitHub's it left steps to
keep_record() {
  [[ $(git rev-parse HEAD) == $began ]] && git diff --quiet HEAD -- . ':!docs/reference/evidence' || clean=false
  local why=null
  [[ -n $stopped ]] && why="\"$stopped\""
  {
    printf '{"stamp":"%s","commit":"%s","head":"%s","clean":%s,"device":"%s","nightly":%s,"steps":[%s],"waits":[%s],"stopped":%s,"facts":%s,"hosted":%s}\n' \
      "$stamp" "$(git rev-parse --short HEAD)" "$began" "$clean" "$serial" \
      "$( ((nightly)) && echo true || echo false)" "${(j:,:)results}" "${(j:,:)waits}" "$why" "$facts" "${hosted:-null}"
  } >.ci/runs/$stamp.json
  echo "run: .ci/runs/$stamp.json"
}

# a soak kept in the person's folder for a later sweep of the same product, by the name of this run: with no record as
# it begins, so that one killed on the way is there with no soak, and with the run's record once it ended
keep_soak() { # [the run's record]
  mise exec -- node packages/appdyno/scripts/release-evidence.mjs soaked $all_on $began $stamp "$@"
}

# a sweep's own, as a night's is ci.sh's to keep, from before its first step. One not kept costs the next sweep its
# time, and this one nothing
keep_sweeps_soak() { # [the run's record]
  ((evidence)) || return 0
  keep_soak "$@" || echo "this soak is not kept: a later sweep of this product soaks for itself" >&2
}

# a release's soak or a night's, on the fixture put back as the suites build it: a phone has none, a rerun of another
# suite none, and a sweep that an earlier soak stands in none. A sweep's own is kept as a night's is, passed or not: a
# sweep run again for one of its suites soaked for 50 minutes more on a product that was the same
release_soak() {
  ((evidence || soaking)) && ! a_phone $variable $all_on && [[ -z $night ]] && [[ -z $rerun || $rerun == soak ]] || return 0
  # half an hour held to a rate starts on a quiet Mac, as a measure does
  waited soak
  case $variable in
    APPDYNO_ANDROID_SERIAL) step soak-fixture install_fixture $all_on ;;
    APPDYNO_IOS_UDID) step soak-fixture xcrun simctl install $all_on ios/.derived/Build/Products/Debug-iphonesimulator/Fixture.app ;;
  esac
  export APPDYNO_SOAK_DEVICE=$all_on APPDYNO_SOAK_OUT=$PWD/.ci/logs/$stamp-soak
  keep_sweeps_soak
  # the library's session with its faults, then one MCP server's with none: each held to its memory and its times
  step soak ran soak device-tests/soak.test.ts device-tests/soak-mcp.test.ts
  # the soak's alone: the suites that restart a device run after it, as the sweep sets them
  unset APPDYNO_SOAK_DEVICE APPDYNO_SOAK_OUT
  # now, and not at the sweep's end: one stopped in the suites after it has soaked all the same
  if ((evidence)); then
    keep_record
    keep_sweeps_soak .ci/runs/$stamp.json
  fi
}

# a sweep's suites, a step each in the order device-suites.mjs gives, and a release's soak before the first that
# restarts a device: a boot loads this Mac for minutes after it says booted, and the soak's wait for a quiet one waited
# them out. It reads ci.sh's own: suites, measuring, windows, restarting, rerun and what release_soak reads. Exit 2, its
# stopped set and the run failed, where it stopped before its end; 0 where it ran to it, as each step's failure is the
# run's
sweep() {
  local file name soaked=0
  for file in $suites; do
    name=${file:t:r:r}
    [[ -n $rerun && $rerun != $name ]] && continue
    if ((! soaked)) && [[ " $restarting " == *" $name "* ]]; then
      soaked=1
      release_soak
    fi
    # Accessibility taken from the app mid-sweep failed every window suite after it, three sweeps in all: asked again
    # before each, and before its wait for a quiet Mac, as swift loads the Mac too
    if [[ " $windows " == *" $name "* ]] && clicks_refused $name; then
      stopped="macOS refused this process's clicks before $name"
      echo "the sweep stops before $name, as every window suite after it would fail: run it again from an app that has Accessibility" >&2
      failed=1
      return 2
    fi
    # a measure waits for a quiet Mac, and past 5 minutes runs on the one it has: its own cases say what they met
    [[ " $measuring " == *" $name "* ]] && waited $name
    # a file with a gate of its own reads `none`, and fails nothing: this sweeps, where a suite named above is asked for
    sweeping=1
    step ${file:t:r} ran ${file:t:r} $file
    sweeping=0
  done
  ((soaked)) || release_soak
  return 0
}

# the run's exit: 1 when a step failed, or a release's evidence of it would be refused, and 3 when neither and
# something was postponed
verdict() {
  if ((failed)); then return 1; fi
  if ((postponed)); then
    echo "postponed steps did not run: this is no pass" >&2
    return 3
  fi
  return 0
}

# the tests that hold every file to the repository's rules, and ci.sh and its parts to what they do
QUICK_RULES=(
  packages/appdyno/test/{structure,function-size,words,mac-words,docs,platforms,device-suites,ci-run,ci-soak,lint-native}.test.ts
  packages/core/test/host.test.ts
)
# sets stamp, a run's own name for its record and its logs: the second it began in, or the next one no run here has. Two
# runs of one second would write the one record, and a sweep that took the gates of the run before it found its own there
own_stamp() {
  local -a taken
  while true; do
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    taken=(.ci/runs/$stamp.json(N) .ci/quick/$stamp.json(N) .ci/logs/$stamp-*(N))
    (($#taken)) || return 0
    sleep 1
  done
}
# what a commit is checked by before it is made, in minutes: the format, the lint and the types as the full run checks
# them, and the rule tests, with no install, native lint, unit suite, build nor device. Its record goes to .ci/quick and
# never to .ci/runs, where a release's sweep looks for the run that passed this commit's gates: this passed few of them
quick_checks() {
  results=() failed=0 postponed=0 sweeping=0
  mkdir -p .ci/quick .ci/logs
  own_stamp
  step format mise exec -- pnpm exec prettier --check .
  step lint mise exec -- pnpm lint
  step typecheck mise exec -- pnpm typecheck
  step rules mise exec -- pnpm exec vitest run --maxWorkers=2 $QUICK_RULES
  print -r -- "{\"stamp\":\"$stamp\",\"quick\":true,\"steps\":[${(j:,:)results}]}" >.ci/quick/$stamp.json
  echo "run: .ci/quick/$stamp.json"
  verdict
}
