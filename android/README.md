# Kadr 3.0.2 · Android

Private offline test build. Package `app.ladaniwa.kadr.foundation`, version code 30002.
This project uses the Android SDK, Kotlin, Jetpack Compose, Material 3, AndroidX WebKit and Media3.
The native home includes Library, Sources, Data usage and Settings destinations,
with system light/dark and dynamic colors on supported devices. The shared offline
bridge and native Media3 player remain in place.
API 26 is the minimum for the WebView renderer-loss callback used here. Use a current
Android System WebView supporting the origin-restricted AndroidX message listener and
modern JS (including Object.hasOwn). The host fails closed on incompatible WebViews.
Target and compile SDK 35. Compose packages AndroidX graphics native libraries for arm64-v8a, armeabi-v7a, x86 and x86_64; the host does not require a custom native engine.

## Build from this directory

Use JDK 17, Node 24 on PATH, Android SDK platform 35 / build tools 35.0.0 and an
ANDROID_HOME pointing at the SDK. Gradle downloads pinned dependencies on first use.

    ./gradlew testDebugUnitTest assembleDebug assembleDebugAndroidTest lintDebug :app:assembleRelease
    ./gradlew connectedDebugAndroidTest

On Windows use gradlew.bat. For the second command start a supported AVD or connect
a test phone. Install app/build/outputs/apk/debug/app-debug.apk via adb install -r.
Use the same debug key for an update. A different debug key cannot update this package.
No keys are committed. This is not a store or production signature. The release target is minified with R8 and unsigned; it is a build-validation artifact, not a distributed APK. The planned production application ID is `app.ladaniwa.kadr`. The private `.foundation` package is intentionally retained for this build. The production package will be a separate installation, not an in-place update; do not copy sandbox data or URI grants between packages.

From the repository root, run node tests/android-panel.js for platform metadata.
After JVM tests, run node tests/android-browser.js with the repository's Playwright
setup and EDGE pointing to Chromium. This replays the Kotlin transcript into the
generated HTML. It does not exercise a real Android renderer or decoder.
Run node tools/resources.js, node tests/contract.js, node tests/core.js,
node tests/shared.js and node tests/bridge-panel.js for shared regressions.

## Boundaries

The host generates one UUID per panel, validates both directions against App/Bridge.json
and accepts only a restricted offline subset of core and playback. The exact logical
URL https://appassets.androidplatform.net/demo.mp4 selects the packaged raw resource.
It is never fetched. The native Library and Sources screens use the system Storage
Access Framework to select one user-owned document. The picker requests local,
openable videos; providers must grant temporary read access and identify the
document as a concrete video type. Media3 reads the selected content URI through
a progressive ContentDataSource, never through the WebView or bridge. There is
no persistent grant, library copy, filename/URI export or new panel capability.
Closing clears the retained playback candidate; Android manages the temporary grant
for the task lifetime. A candidate in instance state is revalidated, not a retained grant. A provider may handle its own storage/sync independently.
There is no INTERNET permission, privileged remote page, web browsing, arbitrary
URL playback, PiP, tracks menu, updates or traffic measurement.
The off path describes network policy. Missing counters are not reported as zero.
Only the explicit language preference is stored as a bounded, versioned record in the application’s no-backup directory; session settings, URI grants and playback positions are not written there. Old explicit language overrides are migrated. The Library tab offers the bundled sample and one-file playback; it is not a persistent media library yet. Sources and Data usage disclose the unavailable network and measurement features. The UI offers no library or backup persistence. The optional appTrafficV1 bridge contract defines lossless totals but neither host advertises or measures it in this build.
The bundled 24-second silent clip and preview are original synthetic assets. To regenerate
them optionally use python3 make-demo.py with Pillow and ffmpeg (libx264). Regeneration
is not part of Gradle and encoder versions may affect bytes.

## Проверка на устройствах

1. Открыть APK на Android 13 и актуальном Pixel AVD в авиарежиме. Проверить RU/EN,
   системную светлую/тёмную тему, четыре раздела, постер и кнопку запуска.
   Проверить понятные ограничения источников и трафика. До явного нажатия «Открыть видео» запросов файлов,
   аккаунта или сети быть не должно.
2. Запустить ролик, убедиться в движении, поставить на паузу, перемотать на ±10 с
   и ползунком. Проверить крайние позиции, конец ролика и повторный запуск.
3. Повернуть экран на паузе и при воспроизведении. После пересоздания ожидается та же
   позиция на паузе. Уйти на главный экран, вернуться, продолжить явно.
4. Закрыть кнопкой и системным жестом, повторить запуск несколько раз. Проверить быстрый
   выход во время подготовки и отсутствие старого кадра поверх следующего запуска.
5. Нажать «Открыть видео», отменить, затем повторно выбрать собственный локальный
   MP4/MOV. Видео должно открыться в нативном плеере на паузе. Проверить
   действительные длительность/пропорции кадра, запуск, перемотку, паузу,
   возврат из фона, поворот и закрытие. Повторно выбрать другой файл; проверить
   понятную ошибку неподдерживаемого или недоступного видео. Содержимое
   не импортируется в постоянную медиатеку.
6. Проверить узкий экран, крупный шрифт и TalkBack. При ошибке записать модель,
   версию Android и WebView, действие и наблюдаемый результат.
7. Во время просмотра временно передать аудиофокус другому приложению. После
   возврата фокуса плеер должен оставаться на паузе до нажатия кнопки воспроизведения.

Run `transientAudioFocusLossRequiresExplicitPlay` with the Activity in the foreground.
Verify that playback stays paused after focus returns and resumes on explicit Play.
For exploratory runs on other devices, record a denied test focus request as skipped and check manually. The candidate CI gate requires all six original PlaybackTest cases and four LifecycleBoundaryTest cases, plus three HorizonShellTest cases, to pass on its disposable API 35 emulator in light mode. The adaptive theme test also runs in dark mode. A skip or missing result does not pass that gate. An unsigned R8 APK build is checked separately; it is not an instrumented test of the minified runtime.

For a fresh launch, verify that the selected language survives closing the Activity
and matches playback errors. Test accessible navigation, large text, TalkBack slider actions,
screen wake during playback only, end/replay and restart after renderer loss.
The native SAF instrumentation case creates one uniquely named synthetic video in
Downloads through MediaStore on Android 10+, selects it through the actual system
picker, checks Media3 playback and lifecycle, then deletes only the fixture.
Run on a stock emulator in English/Russian; other document-picker layouts may
need manual verification. Cancel, invalid and ungranted results are checked via
a controlled Activity result. These tests require running the instrumentation,
not merely assembling its APK.
The Android-only v2.9-build.5 tag runs metadata and Android checks without an
iOS release or APK publication. Other tags retain strict iOS candidate validation.
Direct versions and Gradle distribution checksum are pinned. Transitive dependency
locking and verification metadata remain follow-up work.
