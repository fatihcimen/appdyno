# Apps: launch, install, data, permissions and photos

[Türkçe](apps.tr.md)

What `launch_app`, `manage_app` and `transfer_files` do on each device, and what they refuse.

## Launching an app

```sh
appdyno launch-app --app dev.example.shop --restart
```

`launch_app` says whether it started the app, restarted it, or brought it to the front on the screen it was on. `restart`, `args`, `env` and `language` each stop a running app first.

| refusal           | why                                                                                          |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `NOT_FOUND`       | the device has no such app. `manage_app list` names those it has                             |
| `APP_NOT_RUNNING` | the app ended as it started. The answer has the crash report's reason and the last log lines |

On an iPhone the first launch can take up to 60 s, while the runner loads the app's accessibility.

### In a long or a right-to-left language

`language` `en-XA` starts the app with long texts, and `ar-XB` starts it right to left. Then `check_screen` `accessibility` with `types: ["textClipped"]` names text that may be cut.

- On iOS only strings the app looks up as localized change. The system's audit also names lines that fit, so look at each with `take_screenshot` `ref`.
- On Android the words change only where the build sets `pseudoLocalesEnabled`, and the layout only with `android:supportsRtl`.

## Installing and building

```sh
appdyno manage-app install --path app/build/outputs/apk/debug/app-debug.apk
```

`manage_app install` keeps the app's data and asks nothing. `fresh: true` uninstalls the app first, so it asks the person, as `manage_app uninstall` does. If the install then fails, the answer says that the app is gone.

`manage_app build_and_run` builds a project, installs it and launches it. It asks the person each time, as a build runs the project's own scripts on this Mac. Only a server started with `--allow-build` builds with nothing asked. The project has to lie in a folder the server may write in. A build that fails is refused with `BUILD_FAILED` and what the build said.

Under `--allow-apps`, only an app the list names is installed, by the id in its file, and `build_and_run` is refused.

### When Android refuses an install

| code                  | why                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `PERMISSION_REQUIRED` | the app on the device was signed with another key. Only `manage_app uninstall`, which loses its data, makes room |
| `INVALID_ARGUMENT`    | the device has a newer version                                                                                   |
| `UNSUPPORTED`         | no room, an Android older than the app's minSdk, or native libraries for another processor                       |

### Several files of one Android app

`files` installs one app's APK together with its split APKs or its `.dm` files, as `adb install-multiple` does. A `.dm` needs an APK of its name beside it (`app.dm` goes with `app.apk`). Files of different apps are refused before anything reaches the device. An iOS app is always one file.

### Packages

| `path`            | device            | what it installs                                            |
| ----------------- | ----------------- | ----------------------------------------------------------- |
| `.apk`            | Android           | the file                                                    |
| `.aab`, `.apks`   | Android           | the splits this device needs, picked by Google's bundletool |
| `.app`, `.ipa`    | simulator, iPhone | the app                                                     |
| `.zip`            | simulator, iPhone | the one `.app` at its top, as a CI artifact holds it        |
| `.xcarchive`      | simulator, iPhone | the app in `Products/Applications`                          |
| none, or a folder | any               | nothing. It offers the builds it finds                      |

An `.aab` is signed with this Mac's debug key, `~/.android/debug.keystore`, and is refused where there is none. An `.apks` keeps its own signing.

bundletool 1.18.3 is downloaded from Google's release the first time it is needed, and checked by its hash. That asks the person first. `appdyno tools install bundletool` fetches it ahead, and `APPDYNO_BUNDLETOOL` names your own. It needs a Java: `JAVA_HOME`, the JDK macOS finds, or Android Studio's.

A build for the other kind of device is refused `UNSUPPORTED` before anything is sent. An `.ipa` is a device build, so a simulator refuses it: build with `xcodebuild -destination 'generic/platform=iOS Simulator'`.

### Builds found

With no `path`, or with a folder, `manage_app install` installs nothing and offers the newest builds on this Mac, at most 10. Each comes with its name, its age and the path that installs it. It looks in:

- Xcode's DerivedData
- the Gradle outputs, `build/outputs`, of each project that `manage_app build_and_run` built, or of the folder given, at most four folders down
- in a folder given, also what `xcodebuild -derivedDataPath` wrote

## A permission back to never asked

`grant`, `revoke` and `reset_permission` take `service`: `camera`, `microphone`, `location`, `contacts`, `notifications`, `photos`, or on Android a permission's full name.

On Android `reset_permission` puts a permission back to never asked, as on a new install, with no data lost. The system ends the app, and the app asks again the next time it needs it. `reset_permission` and `revoke` ask the person first, and the person's own answers go back at the end of the session.

A word covers every permission of its prompt that the app asks for: `location` is fine and coarse, `photos` is images and videos. A grant leaves out background location and selected photos, which need their full names. A word that is not known is refused, with those the app asks for.

## An app's files, preferences and databases

```sh
appdyno transfer-files list --app dev.example.shop
appdyno transfer-files prefs --app dev.example.shop --key theme
appdyno transfer-files sql --app dev.example.shop --path databases/shop.db --value "SELECT * FROM orders"
```

This works on any app on a simulator, on a debuggable build on Android, and on an iPhone app signed for development. A release build on Android and an App Store app are refused with why. On iOS `app` may be an App Group's id, `group.…`.

### Files

`list` gives the app's files as a tree with sizes, from the top or under `path`. `value` is how many levels deep, 2 unless given. A list is 200 lines at most, and says how many more there are.

### Preferences

`prefs` reads each key with its type and value: `UserDefaults` on iOS, each `SharedPreferences` file on Android. `path` names one file, `key` one key. A value that looks like a token, a secret or a password is shown as `•••`. A person can see it in the Mac app's Data pane.

With `key` and `value`, `prefs` sets one key: a string, a number, `true` or `false`. `value: null` removes it, and asks the person first. The app is stopped first, and what was there goes back at the end of the session. An iPhone's preferences are only read.

### Databases

`sql` with no `value` lists the app's SQLite databases, each table with its rows counted. With `value` it runs one `SELECT` on the database `path` names, and gives the first 50 rows. It reads a copy on this Mac, so nothing is written to the device, and a statement that would write is refused.

Android's DataStore files and encrypted preferences are not read, as only the app can read them. The answer names them.

## Where a tool reads and writes

A tool called by a client writes only:

- in the folder the server runs in, unless that is the disk's root or your home folder
- in a folder given with `--allow-write`
- in the folders appdyno keeps for reports, videos, exports and measurements in its state folder

It reads a file you name from the same places, and a package also from `~/Library/Developer/Xcode` and `~/Downloads`. Links are followed first, so a link that leads out is refused. Any other path is refused `POLICY_DENIED`.

A command you type, `appdyno test` among them, and a program that uses the library read and write where their paths say.

Secrets are hidden in text only. A screenshot and a video show the screen as it was.

## Memory warnings, shakes, photos and an app ended in the background

### Memory warnings

`set_device` `memory_warning` sends the app the warning the system sends when memory runs short. On a simulator every running app gets it.

On Android `value` is the trim level, `RUNNING_CRITICAL` unless given. `RUNNING_MODERATE`, `RUNNING_LOW` and `RUNNING_CRITICAL` reach an app in front, and `HIDDEN`, `BACKGROUND`, `MODERATE` and `COMPLETE` one in the background. Android takes only a level above the last one it gave the process, so a refusal says which level the app is at.

On an iPhone it goes to the app's process. That has not been run on a phone yet.

### Shakes

`set_device` `shake` shakes a simulator or an emulator once a call. A phone is shaken only by hand, and refuses it. For React Native's dev menu, use `inspect_app` `rn_dev_menu`.

### Photos and videos

`transfer_files` `media` adds a photo, a video or a folder of them to the device's library.

| device    | what it takes                                         | how it is taken out                                           |
| --------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| simulator | photos, videos, Live Photos, and contacts in a `.vcf` | it stays: only erasing the simulator removes it               |
| Android   | photos and videos, into `Pictures/appdyno`            | at `restore` and the session's end, unless a file has changed |
| iPhone    | nothing                                               | it refuses the call                                           |

A Live Photo is its still and the `.mov` of the same name beside it. A file Photos cannot import is refused `INVALID_ARGUMENT` by its name. An H.264 video in an `.mp4` or a `.mov`, and a `.png` or `.jpg` photo, are safe choices.

### An app ended in the background

`manage_app stop` with `background` ends the app as the system does when it needs memory: it goes home, gives the app 1.5 s to save its state, then kills the process. Launch the app again to see whether it comes back where it was. On an iPhone this has not been run yet.
