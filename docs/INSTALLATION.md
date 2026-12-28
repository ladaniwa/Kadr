# Installation

## AltStore Classic, SideStore and Feather

Build 6 appears in the version history. If Build 7 is missing, the installer may fail instead of selecting Build 6. Choose the published release manually in that case.

Once the feed is published, add this URL under Sources in your installer. If the feed is unavailable or the version or checksum differs from the release, use manual installation below.

`https://raw.githubusercontent.com/ladaniwa/Kadr/main/source.json`

1. Open Sources, add the URL, verify the owner ladaniwa and select Kadr. Button names vary by installer.
2. Check the version, size and SHA-256 of the unsigned IPA before signing. Sign it yourself. This is a Classic feed without AltStore PAL notarization or a signing service.
3. To upgrade, refresh sources and update the existing installation. Keep your signing team and effective bundle ID. Do not delete the app. Check your library, settings and sign-in after launch. To renew just the signature, use the installer’s refresh feature.

## Manual installation

Open the [latest release](https://github.com/ladaniwa/Kadr/releases/latest). Under **Assets**, download the file ending in `-unsigned.ipa`. Compare its SHA-256 with `SHA256SUMS.txt` and sign the IPA with your own certificate and provisioning profile. Requires iOS 16 or later. To update in place, keep a compatible signature and the same bundle identifier `app.ladaniwa.kadr`.

[Русский](INSTALLATION.ru.md)
