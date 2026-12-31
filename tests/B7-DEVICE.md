# 2.9.7 · Проверка на устройствах / Device checklist

Тестировать официальный Apple SDK IPA и приватный Android APK с известным SHA.
Не удалять приложения ради проверки обновления. Прежняя подпись и Bundle ID для iOS; тот же debug key для Android.
Test exact Apple SDK IPA and private Android APK with recorded hashes. Update in place.

## iPhone
- Диагностика (активный плеер и пустой сеанс): экспорт → Share → Files; JSON открывается, версия и метрики соответствуют интерфейсу, отсутствие измерений не превращается в ноль. Не должно быть адресов источников, токенов, паролей, истории, имён файлов.
- Settings: экспортировать предпочтения, изменить тему/язык/фон плеера, импортировать свой JSON, проверить предварительный просмотр, отмену без изменений и подтверждение. Перезапустить, проверить сохранение. Повреждённый/слишком большой/чужой JSON должен отклоняться; не затрагивать историю, медиатеку, авторизацию и LTE-разрешения.
- About: RU/EN, пауза, продолжение, пропуск, закрытие, Reduce Motion и маленький экран.
- Обычный Wi-Fi, постоянное мобильное разрешение, обычный сохранённый сайт: выбрать логин в системном окне Passwords/Bitwarden, проверить отсутствие перезагрузки и серой вспышки. Отдельно Home→return и Wi-Fi→LTE во время системного окна: прежняя защита дорогой сети должна сохраняться. Отдельно force-close и повторное открытие сайта: сохранение входа не считается исправленным без фактического подтверждения.

## Android (private)
- Open user-owned local video from Files; cancel, invalid file, repeated selection. No network required. Check video dimensions, duration, seek, pause/play, Home and return, rotation/recreation, close and play bundled sample again.
- Test audio focus with another audio app and ensure no automatic playback after interruptions.
- Run on official emulator and older physical Samsung devices. No public APK until owner approval.
