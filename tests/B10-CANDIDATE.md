# 2.9.10: результаты проверки / validation record

[CI #65](https://github.com/ladaniwa/Kadr/actions/runs/53131994304) — all four jobs passed: Windows, metadata, Android (API 35, 6/6, 0 skipped), and macOS (official SDK, Standard, Archive, Lens, Media and migrations). The IPA SHA-256 is `a6956c5f7098ae98fad5f3d22d8a59739c294b1b51706d8bb2ff03cdb7cd2109`. Tested on iPhone 14 Pro. Physical Android coverage and deterministic local audio track labels remain open. The checklist below records the pre-publication plan.

[CI №65](https://github.com/ladaniwa/Kadr/actions/runs/53131994304) — все четыре задания пройдены; Android API 35: 6/6 без пропусков; macOS: SDK, Standard, Archive, Lens, Media и миграции. IPA проверен на iPhone 14 Pro. Физические проверки Android и подробные названия локальных аудиодорожек остаются открытыми. Ниже сохранён план проверки перед публикацией.

## До публикации

Первоначальный план проверки.

1. Зафиксировать чистый коммит и сверить версии: iOS 2.9.10 (10), Android 2.9.10 (20910). Пока кандидат не опубликован, в ленте обновлений и ссылках на установку остаётся 2.9.9.
2. Windows: проверить переносимый C-код, панель в Edge и WebKit, миграции панели. macOS: собрать IPA через `sh build-mac.sh`, выполнить `sh tests/simulator.sh all` и миграции. Отдельно записать результаты Standard, Archive, Lens и Media. Проверить исполняемый файл для iPhone, манифест приватности и SHA-256 IPA; сведения о сборке должны указывать на тот же коммит.
3. Android: записать API, версию WebView и число прошедших, пропущенных и упавших тестов. Сборка тестового APK не заменяет запуск на эмуляторе. На физическом Android 13 проверить выбор локального файла, возврат в приложение, потерю аудиофокуса и возобновление только по нажатию Play.
4. iPhone: обновить 2.9.9 поверх с той же подписью и Bundle ID. Проверить настройки, источники и историю после перезапуска; для чистой установки не удалять рабочие данные. Проверить показания трафика после паузы и Wi-Fi → LTE → Wi-Fi, различать ноль и отсутствие измерения. Проверить Lens, системный AVKit и возврат из PiP.
5. На обычном Wi-Fi отдельно проверить автозаполнение и сохранение входа на Rezka после выгрузки приложения. Достаточно версии и результата: не собирать пароли, cookies или полные адреса.

Публикация возможна после проверки результатов CI, проверки на iPhone и отдельного одобрения. Тестовый APK остаётся закрытым. Изменения счётчиков не доказывают экономию батареи или ускорение запуска.

## Before publication

Original pre-publication checklist.

1. Record the clean commit and check the versions: iOS 2.9.10 (10), Android 2.9.10 (20910). The public feed and installation links stay on 2.9.9 while the candidate is unpublished.
2. Windows: run portable C, Edge, WebKit and panel migration tests. macOS: build with `sh build-mac.sh`, run `sh tests/simulator.sh all` and the migration suites. Record Standard, Archive, Lens and Media separately. Verify the device binary, privacy manifest and IPA checksum; match provenance to the commit.
3. Android: record the API, WebView version and counts of passed, skipped and failed cases. Building a test APK does not exercise the emulator. On physical Android 13, verify the system file picker, foreground return and transient audio focus loss; playback should resume only on explicit Play.
4. iPhone: update 2.9.9 in place using the same signature and bundle ID. Check preferences, sources and history after relaunch; use a separate installation for clean-install testing. Check traffic after a pause and Wi-Fi → cellular → Wi-Fi; distinguish zero from a missing reading. Exercise Lens, system AVKit and return from PiP.
5. On ordinary Wi-Fi, check autofill separately from sign-in persistence on Rezka after force-quitting. Record the version and outcome, never passwords, cookies or full addresses.

Review CI and iPhone results and obtain approval before publishing. The test APK remains private. Counter changes do not establish battery or startup gains.
