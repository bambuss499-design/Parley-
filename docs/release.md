# Unified release

Stable Android signing is free: create and retain your own key, as described in `docs/android-signing.md`. Android will not install unsigned APKs. Both Android builds require persistent signing secrets for the release gate. CI builds without those secrets are debug-signed and the release gate rejects them. A key that differs from an existing installation's key cannot upgrade that installation even if the application ID matches.

After the Windows, Android, ParleyCalls and browser extension workflows all succeed on the same commit of the current branch, use their run IDs:

```sh
scripts/publish-release.sh v1.0.0 WINDOWS_RUN_ID ANDROID_RUN_ID CALLS_RUN_ID EXTENSION_RUN_ID
```

The script checks the branch, commit, workflow path, conclusion, nonempty assets and Android signing mode before creating a single prerelease. For a deliberately partial release only after an artifact fails twice, pass `-` for its build group and set `ALLOW_PARTIAL=1`; the release notes disclose missing groups. The Windows build group contains both installer and portable ZIP. The extension is built independently.

The optional GitHub Actions manual release workflow applies the same checks when workflow dispatch is available. GitHub may require that workflow to exist on the repository's default branch before it can be dispatched; the script works without changing the default branch. Neither path proves upgrade migration, device behavior, cryptographic security, relay deployment, or live provider integration. Test those independently before relying on them.

## Single Actions download for testing

The **Download Parley for Windows and Android** workflow runs on branch pushes and collects the Windows installer and portable ZIP, the main Android APK, and the ParleyCalls companion APK into one `Parley-Windows-and-Android` artifact. Open its Actions run and download that artifact when it succeeds. It waits for the three successful builds from the exact same commit and branch; if one fails, it fails rather than mixing versions. The bundle includes each APK's signing marker and a `READ-ME-FIRST.txt`. This is a test bundle, not a published release, and does not require paid signing or a store account. Debug-signed CI builds are installable for testing but generally cannot update a build signed with a different key; uninstalling may delete data. See `android-signing.md` for free stable signing.
