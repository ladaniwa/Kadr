# Сборка и тестирование Кадр

[К README](../README.ru.md) · [English](BUILD.md)

Результат сборки — `Kadr-2.5-build7-unsigned.ipa`. Для установки подпишите его своим сертификатом с подходящим профилем для устройства. При смене Bundle ID система устанавливает отдельное приложение. История и вход в сайты из версии 1.0 с прежним идентификатором автоматически не переносятся.

[Сценарий GitHub Actions](../.github/workflows/build.yml) запускается вручную. Он собирает отдельные IPA на Windows и macOS, сохраняет SHA-256 и не публикует релиз.

### Windows x64

Потребуются Node.js 22.15 или новее, PowerShell, curl и bsdtar. В корне проекта выполните

```powershell
.\build.ps1 -Test
```

Скрипт загрузит Zig 0.13.0 и rust-lld из Rust 1.83.0, сверит SHA-256 архивов и поместит инструменты в `.build`. При кросс-сборке используются минимальные объявления из `tools/Bindings.h` и системные библиотеки iOS. Параметр `-Test` запускает проверки медиатеки, трафика, обновлений, команд плеера и фильтра рекламы, затем тесты обоих языков интерфейса в Edge через Playwright. Можно указать путь к браузеру в переменной EDGE.

В GitHub Actions за тестами Edge следуют проверки ввода, хранения данных, медиатеки и навигации в WebKit. Для локального прогона после сборки с тестами выполните

```powershell
node .build/node_modules/playwright-core/cli.js install webkit
node tests/inputs.js --webkit
node tests/navigation.js --shots
node tests/recovery.js
node tests/intro.js --webkit
node tests/player.js
node tests/usage.js
node tests/updates.js --webkit
node tests/library.js --webkit
node tests/collections.js --webkit
node tests/shared.js --webkit
node tests/insights.js --webkit
node tests/cinema.js --webkit
node tests/traffic-dates.js --webkit
node tests/ads.js --webkit
node tests/ui.js --webkit
node tests/ui.js --webkit --en
```

Для сравнения сборок запустите `node tests/panel-benchmark.js` после каждой сборки на одном компьютере с одной версией WebKit. Тест загружает 280 записей и измеряет инициализацию панели, переходы между вкладками и поиск в каждой коллекции. После трёх прогревочных запусков он выводит 15 замеров и медианы в миллисекундах. Замеры охватывают выполнение JavaScript и расчёт разметки. Запуск iOS и вывод кадра на экран в них не входят.

### macOS

После сборки команда `sh tests/simulator.sh` проверяет запуск панели, воспроизведение локального ролика и закрытие плеера. Нужен установленный симулятор iPhone 16. Тест создаёт и удаляет отдельное виртуальное устройство.

При наличии Xcode с iPhoneOS SDK и Node.js 22.15+ предусмотрена сборка через `sh build-mac.sh`.

### Миграция данных

Положите прежние и текущий unsigned IPA в корень проекта. Для доступных сборок серий 2.0–2.5 запустите `node tests/migration.js --available` и `node tests/migration.js --available --webkit`. Проверка использует тестовые записи и панели из пакетов. Для полного исторического сценария нужны также 2.1 и 2.2 Build 1.
