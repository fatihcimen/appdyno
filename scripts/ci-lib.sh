# What scripts/ci.sh is made of that a test runs by itself: ci.sh sources it, and device-suites.test.ts does with fakes.

# the SDK where appdyno looks: ANDROID_HOME, else Android Studio's, on Linux as on a Mac
sdk=${ANDROID_HOME:-$HOME/$([[ $OSTYPE == darwin* ]] && echo Library/Android/sdk || echo Android/Sdk)}
# the device suites call adb by its name: with none on the caller's PATH, 30 Android suites failed on ENOENT
export PATH=$sdk/platform-tools:$PATH
need_adb() {
  whence -p adb >/dev/null && return
  echo "no adb in $sdk/platform-tools, nor on the PATH: install the SDK's platform-tools, or name the SDK in ANDROID_HOME" >&2
  return 2
}

# the perf and Mac suites time an emulator by the host's GPU: one booted drawing in software streamed 38 frames a
# second where 60 were, and its frame timeline and starts read otherwise than a phone's. One that does not say how it
# draws is taken for neither: no adb, an emulator not reached and a dump with no such line all read as that
hardware_gpu() { # serial
  local gles=$(adb -s $1 shell dumpsys SurfaceFlinger 2>/dev/null | grep -m1 'GLES:')
  if [[ -z $gles ]]; then
    echo "$1 does not say how it draws: adb reads no GLES line from its SurfaceFlinger. Is it booted, and listed by adb devices?" >&2
    return 2
  fi
  if [[ $gles == *SwiftShader* ]]; then
    echo "$1 draws in software (SwiftShader): boot it with -gpu host, or set hw.gpu.enabled=yes and hw.gpu.mode=host in its AVD" >&2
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
    APPDYNO_ANDROID_SERIAL) step fixture-install install_fixture $2 push-fixture ;;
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

# the run's exit: 1 when a step failed, and 3 when none did and something was postponed
verdict() {
  if ((failed)); then return 1; fi
  if ((postponed)); then
    echo "postponed steps did not run: this is no pass" >&2
    return 3
  fi
  return 0
}
