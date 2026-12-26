# Test an Android app from Linux

[Türkçe](linux.tr.md)

Set up appdyno on Linux to drive an Android emulator: the MCP server, the command line and the TypeScript library.

iOS devices, the live window, the hub and the Mac app need a Mac. On Linux each is refused in one line, such as `iOS devices need a Mac; this host is Linux`. [An iPhone in the cloud](cloud-phones.md) does not.

## Set it up

1. Install Node 22 or newer, then appdyno:

   ```sh
   npm install -g appdyno
   ```

2. Install the Android SDK and set `ANDROID_HOME` to its folder. Without it, appdyno looks in Android Studio's `~/Android/Sdk`. If you want `adb` alone, this fetches it, on x86-64 only:

   ```sh
   appdyno tools install adb --accept-license
   ```

3. For an emulator, check three more things:
   - **KVM.** `/dev/kvm` must be yours to read and write. Turn on virtualization in the firmware, add yourself to the group that owns `/dev/kvm`, often `kvm`, and log in again.
   - **PulseAudio's library.** The emulator ends at once without `libpulse.so.0`, even with `-no-audio`. On Ubuntu: `sudo apt-get install libpulse0`.
   - **One AVD folder.** `avdmanager` can make an AVD where the emulator does not look. Set `ANDROID_AVD_HOME` for both, make the AVD, and check that `emulator -list-avds` lists it.

4. Ask appdyno what is still missing:

   ```sh
   appdyno doctor
   ```

Then add the server to your coding agent as on a Mac: [Connecting a client](clients.md). In GitHub Actions, follow [Mobile regression tests in GitHub Actions](flows-ci.md).

## Where it keeps things

| what            | folder                    | else                     |
| --------------- | ------------------------- | ------------------------ |
| state           | `$XDG_STATE_HOME/appdyno` | `~/.local/state/appdyno` |
| what it fetched | `$XDG_CACHE_HOME/appdyno` | `~/.cache/appdyno`       |

It uses three programs of your system. `unzip` unpacks what is fetched and reads an APK's id, `zip` packs a test run to share, and `xdg-open` opens a page for `--open`. What `ask_person` asks is a line on the terminal.

## What was tried

GitHub's Ubuntu 24.04 and 26.04 runners on x86-64, each with an API 34 emulator under KVM. No other distribution or processor was tried, nor a phone on USB. [What Linux refuses](../reference/tools.md#on-a-linux-host) lists each tool.
