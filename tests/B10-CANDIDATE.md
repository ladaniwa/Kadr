# 2.9.10: проверка кандидата / candidate checklist

## До публикации

Это план проверки, а не отчёт о результатах.

1. Зафиксировать чистый коммит и сверить версии: iOS 2.9.10 (10), Android 2.9.10 (20910). Пока кандидат не опубликован, в ленте обновлений и ссылках на установку остаётся 2.9.9.
2. Windows: проверить переносимый C-код, панель в Edge и WebKit, миграции панели. macOS: собрать IPA через `sh build-mac.sh`, выполнить `sh tests/simulator.sh all` и миграции. Отдельно записать результаты Standard, Archive, Lens и Media. Проверить исполняемый файл для iPhone, манифест приватности и SHA-256 IPA; сведения о сборке должны указывать на тот же коммит.
3. Android: записать API, версию WebView и число прошедших, пропущенных и упавших тестов. Сборка тестового APK не заменяет запуск на эмуляторе. На физическом Android 13 проверить выбор локального файла, возврат в приложение, потерю аудиофокуса и возобновление только по нажатию Play.
4. iPhone: обновить 2.9.9 поверх с той же подписью и Bundle ID. Проверить настройки, источники и историю после перезапуска; для чистой установки не удалять рабочие данные. Проверить показания трафика после паузы и Wi-Fi → LTE → Wi-Fi, различать ноль и отсутствие измерения. Проверить Lens, системный AVKit и возврат из PiP.
5. На обычном Wi-Fi отдельно проверить автозаполнение и сохранение входа на Rezka после выгрузки приложения. Достаточно версии и результата: не собирать пароли, cookies или полные адреса.

Публикация возможна после проверки результатов CI, проверки на iPhone и отдельного одобрения. Тестовый APK остаётся закрытым. Изменения счётчиков не доказывают экономию батареи или ускорение запуска.

## Before publication

This is a checklist, not a test report.

1. Record the clean commit and check the versions: iOS 2.9.10 (10), Android 2.9.10 (20910). The public feed and installation links stay on 2.9.9 while the candidate is unpublished.
2. Windows: run portable C, Edge, WebKit and panel migration tests. macOS: build with `sh build-mac.sh`, run `sh tests/simulator.sh all` and the migration suites. Record Standard, Archive, Lens and Media separately. Verify the device binary, privacy manifest and IPA checksum; match provenance to the commit.
3. Android: record the API, WebView version and counts of passed, skipped and failed cases. Building a test APK does not exercise the emulator. On physical Android 13, verify the system file picker, foreground return and transient audio focus loss; playback should resume only on explicit Play.
4. iPhone: update 2.9.9 in place using the same signature and bundle ID. Check preferences, sources and history after relaunch; use a separate installation for clean-install testing. Check traffic after a pause and Wi-Fi → cellular → Wi-Fi; distinguish zero from a missing reading. Exercise Lens, system AVKit and return from PiP.
5. On ordinary Wi-Fi, check autofill separately from sign-in persistence on Rezka after force-quitting. Record the version and outcome, never passwords, cookies or full addresses.

Review CI and iPhone results and obtain approval before publishing. The test APK remains private. Counter changes do not establish battery or startup gains.
