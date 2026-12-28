# Release notes format

Use this format for every new public release. Russian comes first; English repeats exactly the same factual changes. Keep only the main changes and relevant verified testing details. Never claim unperformed device tests or measured improvements without evidence. Do not publish a new build before owner approval.

```markdown
## Русский

- [Конкретное изменение и его польза.]
- [Другие подтверждённые изменения.]

**Установка** · iOS 16+, ARM64. Подпишите `Kadr-<version>-build<N>-unsigned.ipa` перед установкой. Для обновления поверх предыдущей версии сохраните идентификатор приложения и используйте совместимую подпись.

## English

- [The same confirmed change and its benefit.]
- [The same other confirmed changes.]

**Installation** · iOS 16+, ARM64. Sign `Kadr-<version>-build<N>-unsigned.ipa` before installation. To update in place, keep the same bundle ID and use a compatible signing identity.
```
