# Kadr 3.0.7 · Android

Private Android test build. Package `app.ladaniwa.kadr.foundation`, version code 30007.
This project uses the Android SDK, Kotlin, Jetpack Compose, Material 3, AndroidX WebKit and Media3.
The native home includes Sources, Library, Data usage and Settings destinations,
with Sources as the initial destination. Settings offers System, Light and Dark
appearance independent of the device setting; the chosen theme is saved locally.
Dynamic colors remain available on supported devices. Saved public website origins are editable and private;
opening one is an explicit action, not background prefetch. The shared offline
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
Access Framework to add one user-selected local video per operation. The system
provider must grant persistent read access to a concrete video document. Kadr
retains that scoped permission; it does not copy the original video, request
broad storage access or modify the original file. A provider that cannot grant
durable access cannot add a library entry. Cloud-backed providers may require
the document to be downloaded on the device before it can be played offline.
Media3 reads a validated content URI through a progressive ContentDataSource,
never through WebView or the bridge.

The native library keeps bounded private versioned records of opaque identities,
display and metadata titles, duration, progress, favorites and recent playback;
the user may rename or remove an entry without renaming or deleting the source.
Optional bounded previews are cached privately and may be evicted. Missing or
revoked access is reported, not silently treated as a healthy file. Selecting
a library entry starts paused and resumes its saved position where possible.
Library mutations and progress writes are serialized; removing an entry commits
its deletion before releasing its no-longer-needed grant. A damaged or newer
store is preserved rather than silently overwritten. The language preference
remains independent and uses the existing versioned preference record.

The native fullscreen player overlays controls on the aspect-preserving video
surface. Single tap reveals the controls; double-tap the left/right video area
to seek. Use the timeline, fit/crop, playback speed, audio and subtitle selectors
for supported local or remote tracks. The fullscreen control beside the lower seek bar requests landscape and restores the previous orientation request when leaving fullscreen or closing playback. Subtitles are rendered from the selected Media3
cues within the fitted video and away from player controls, honoring caption
style and accessible text scaling. Track choices describe only the media metadata and supported tracks; a
single-rendition file has no fictitious quality selector. The lock prevents
accidental gestures but does not trap the user; unlock and Back remain available.
Window-local brightness is restored on exit, and normal media volume is bounded
by the device's system controls. Picture-in-picture is entered explicitly when
supported; only the actual visible PiP activity may continue playback while
not in the foreground. The session belongs to the current decoder and has no
background playback service. Normal backgrounding and audio interruptions
preserve the existing paused-resume behavior.

The Sources screen has a website shelf and an explicit browser action. Saved
website entries contain only a canonical HTTPS origin, never a page path, query,
authentication data, media URL or network authorization. The browser is a
separate ordinary WebView, not the privileged offline panel. It supports normal
navigation, first-party WebView cookies and DOM storage, back/forward/reload,
and explicit cross-site top-level navigation. Browser login data is managed only
by Android System WebView; Kadr does not read, export, synthesize or forward
credentials or cookies to Media3. The browser does not persist signed page
addresses in Kadr records. Platform WebView cookie lifetimes and server-side
session policies decide whether a login survives app restart.

Enter a direct public MP4/HLS address or start a video on a site. The browser
checks visible HTML video elements after navigation and interaction, including
accessible same-origin frames. A player action appears for a compatible selected
source. Explicitly marked advertising, incidental muted autoplay without controls,
and competing plausible videos are not offered for native playback. These are
conservative cues, not a guarantee that every advertisement can be distinguished.
Kadr checks the selected source again on tap and at confirmation. The confirmation shows
the site and media origins. Permission covers one viewing. An additional HLS
origin stops native playback until the user returns to the site.

For a plain extensionless HTTPS address without a query, the browser must
have selected a matching source with an explicit compatible MIME type.
The response type must also match. The native transport checks permissions,
the network route, public DNS answers and TLS. It rejects redirects, cleartext
and encrypted HLS. Protected video, inaccessible embeds and sources requiring
browser credentials stay on the site. Android System WebView handles its own
DNS and TLS. WebView admission checks cannot pin the underlying socket.

The optional browser filter in Settings applies when opening the browser.
It blocks selected third-party advertising hosts using 37 bounded local matching
rules. It leaves top-level navigation and native playback alone; first-party and
in-stream advertising may remain. This is not a universal ad blocker.

The app stops browser traffic while the native player owns the viewing and
when the site goes into the background. The Settings control in the browser
closes the active WebView. Return to browser offers an explicit resume of a
safe committed page; the updated appearance and filter preference apply. If the page is safe to resume,
choose Resume page to reload it and restore the scroll position. A reload
can lose unsaved changes. Cellular or metered viewing requires explicit
permission. Local videos remain available offline.

Native Media3 HLS adapts between available supported renditions; track controls
and current resolution reflect actual Media3 information rather than the quality
selected on the website. Local MP4 audio names may be read from bounded metadata
only if the actual Media3 track ID can be matched; missing or ambiguous names
retain honest language/number labels, and chapter tracks are not captions.
The Data usage screen presents the latest native online viewing's accepted media
and manifest payload bytes, the first rendered frame, first playing state,
post-start playback waits and elapsed playing time when measured. This is not
carrier billing, browser traffic, app-wide usage or proof of energy savings.
The optional appTrafficV1 bridge contract remains separate and is not advertised
as implemented. No public release or app-update workflow is enabled here.
The bundled 24-second silent clip and preview are original synthetic assets. To regenerate
them optionally use python3 make-demo.py with Pillow and ffmpeg (libx264). Regeneration
is not part of Gradle and encoder versions may affect bytes.

## Проверка на устройствах

1. Открыть APK на Android 13 и актуальном Pixel AVD в авиарежиме. Проверить RU/EN,
   системную светлую/тёмную тему, четыре раздела, постер и кнопку запуска.
   Проверить понятные ограничения источников и трафика. До явного нажатия «Открыть видео» запросов файлов,
   аккаунта или сети быть не должно.
2. Запустить ролик, убедиться в движении, поставить на паузу, перемотать на ±10 с
   двойным касанием и ползунком. Проверить крайние позиции, конец ролика, повторный
   запуск, появление/скрытие контролов, блокировку и безопасный выход из плеера.
3. Повернуть экран на паузе и при воспроизведении. После пересоздания ожидается та же
   позиция на паузе. Уйти на главный экран, вернуться, продолжить явно.
4. Закрыть кнопкой и системным жестом, повторить запуск несколько раз. Проверить быстрый
   выход во время подготовки и отсутствие старого кадра поверх следующего запуска.
5. Нажать «Добавить видео», отменить, затем выбрать собственный локальный
   MP4/MOV. Убедиться, что есть карточка с названием, именем файла, доступными
   длительностью и превью. Явно открыть карточку, проверить паузу, перемотку,
   поворот, фон и повторный запуск. После полного перезапуска приложения
   карточка и позиция остаются, воспроизведение не начинается само. Проверить
   избранное, историю, переименование, повторный выбор файла без дубликата,
   сообщение при недоступном файле и удаление записи без удаления оригинала.
6. Проверить узкий экран, крупный шрифт и TalkBack. При ошибке записать модель,
   версию Android и WebView, действие и наблюдаемый результат.
7. Во время просмотра временно передать аудиофокус другому приложению. После
   возврата фокуса плеер должен оставаться на паузе до нажатия кнопки воспроизведения.
8. Проверить локальное видео с несколькими озвучками и субтитрами: сменить
   дорожки и скорость без перезапуска видео, выключить субтитры, изменить
   масштаб и убедиться, что изображение не растягивается.
9. Проверить явный PiP на поддерживаемом устройстве, возврат и закрытие;
   обычный уход в фон не должен незаметно продолжать воспроизведение.
10. На Android с жестовой и трёхкнопочной навигацией убедиться, что заголовки
    и все вкладки целиком видны, включая вырез экрана. Закрепить портрет в
    системной настройке, нажать кнопку полноэкранного режима, проверить тот же
    кадр/позицию/паузу в landscape и возврат. При наличии поддерживаемого HLS
    сменить дорожку/качество и убедиться, что реальный источник не подменяется.
11. В разделе «Источники» добавить HTTPS-домен в список и открыть одной кнопкой.
    Проверить возврат, историю, обновление, отклонение перехода на другой сайт и
    открытие после отдельного подтверждения. Проверить обычный вход на разрешённом
    сайте и холодный перезапуск (срок сессии определяется сервером).
12. После запуска совместимого видео на странице явно подтвердить «Открыть видео
    в Kadr»; проверить одно подтверждение на внешний CDN, начало просмотра,
    качество, диагностику и возможность возврата к исходной странице.
    Проверить штатный отказ неподдерживаемого/недоступного видео и запрет мобильной
    сети. Сценарии реальной сети отдельно от синтетических TLS/декодерных проверок.
13. На локальном видео с двухстрочными субтитрами проверить Fit/Fill в портрете и
    альбомной ориентации, с видимыми контролами и системным шрифтом 100% и 200%.

Run `transientAudioFocusLossRequiresExplicitPlay` with the Activity in the foreground.
Verify that playback stays paused after focus returns and resumes on explicit Play.
For exploratory runs on other devices, record a denied test focus request as skipped and check manually. The candidate CI gate requires the 18 inherited PlaybackTest, LifecycleBoundaryTest, HorizonShellTest and PlayerOverlayTest cases, plus seven Android-specific cases for local named audio, physical window bounds/fullscreen, local test TLS and explicit WebView handoff. The inherited 25-case suite runs against a disposable Android emulator in light mode. Additional cases cover saved origins, stale native confirmations and subtitle geometry. The B7 browser checks cover contextual playback after a declined navigation and delayed video selection. The opt-in public fixture checks exercise browser history, explicitly approved cross-origin HLS and unavailable-media fallback. The persistent first-party fixture needs separate seed and verify invocations with an actual process force-stop. These checks use synthetic Kadr-controlled media and do not assert vendor-site compatibility. The separate public HTTPS and metered fixture checks require an actual suitable test-device route and must not be recorded as passed when not run. The adaptive theme test also runs in dark mode. Before instrumentation on a fresh disposable emulator, acknowledge the first-use Android full-screen system hint (the CI setup records the same confirmed state only on its own emulator). This hint otherwise consumes system Back before the app sees it. A skip or missing result does not pass that gate. An unsigned R8 APK build is checked separately; it is not an instrumented test of the minified runtime.

For a fresh launch, verify that the selected language survives closing the Activity
and matches playback errors. Test accessible navigation, large text, TalkBack slider actions,
screen wake during playback only, end/replay and restart after renderer loss.
The native SAF instrumentation case creates one uniquely named synthetic video in
Downloads through MediaStore on Android 10+, selects it through the actual system
picker, checks the durable library and Media3 lifecycle, verifies persistence and removes only the test fixture. A separate seed/verify execution covers real OS process restart.
Run on a stock emulator in English/Russian; other document-picker layouts may
need manual verification. Cancel, invalid and ungranted results are checked via
a controlled Activity result. These tests require running the instrumentation,
not merely assembling its APK.
The Android-only v2.9-build.5 tag runs metadata and Android checks without an
iOS release or APK publication. Other tags retain strict iOS candidate validation.
Direct versions and Gradle distribution checksum are pinned. Transitive dependency
locking and verification metadata remain follow-up work.
