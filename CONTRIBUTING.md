# Contributing

Open an issue or send a focused pull request. Describe the scenario, the Kadr and iOS versions, and the checks you ran. Update both localizations and docs for user-facing changes.

On Windows, use a clean checkout without IPAs and run `./build.ps1 -Test` with Node.js 22.15+. For an unsigned IPA on macOS with Xcode’s iPhoneOS SDK, use `sh build-mac.sh`. Browser tests do not exercise AVPlayer on an iPhone. Keep certificates, passwords, private links, and session data out of submissions.

[Русский](CONTRIBUTING.ru.md)
