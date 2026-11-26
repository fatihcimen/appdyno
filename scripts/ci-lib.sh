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
