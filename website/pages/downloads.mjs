/**
 * Downloads. One archive, because shipping three things separately meant people
 * installed one of them.
 */
export default {
  path: 'downloads.html',
  kicker: 'Reference',
  title: 'Downloads',
  lede: 'One archive containing the Windows app and both Android apps, because they only work as a set.',
  blocks: [
    { t: 'note', kind: 'ok', text: '<strong>Uninstall an older Android build first.</strong> The APKs are debug-signed, so Android will refuse to install a new one over an old one. Windows installs over itself normally.' },

    { t: 'h2', text: 'What is in the archive' },
    { t: 'table', caption: 'The three programs, and which you actually need.', head: ['File', 'What it is', 'Needed?'], rows: [
      ['Parley setup (.exe)', 'The Windows desktop app', 'Yes, on the computer'],
      ['Parley-v1.0.0-arm64.apk', 'The Android app: chats, voice', 'Optional, on the phone'],
      ['calls-release.apk', 'ParleyCalls: rings the phone', 'For calls'],
    ] },

    { t: 'h2', text: 'Which build to take' },
    { t: 'p', text: 'Take the newest. Every published build compiles in CI and runs a test suite before it is published, but the newer ones fix things the older ones got wrong — including two builds where calling did not work at all.' },
    { t: 'table', caption: 'Recent builds.', head: ['Build', 'Size', 'Note'], numeric: [1], rows: [
      ['studio-paper-10', '102.43 MB', 'Calling works; icons render'],
      ['studio-paper-9', '102.44 MB', 'Voice loop closed'],
      ['studio-paper-8', '102.42 MB', 'Icon geometry'],
      ['studio-paper-7', '102.42 MB', 'Single bundle'],
    ] },

    { t: 'h2', text: 'Windows' },
    { t: 'p', text: 'The installer needs no administrator rights and no separate runtime. Windows will warn that the publisher is unknown, because the build is not code-signed; that is accurate and the choice to trust it is yours.' },
    { t: 'p', text: 'On first launch Windows may prompt for a firewall rule. Allow it on <em>private</em> networks if you want your phone to reach the computer. Public networks do not need it.' },

    { t: 'h2', text: 'Android' },
    { t: 'ol', items: [
      'Allow installing from unknown sources for the app you use to open the file. This is normal for an app distributed outside a store.',
      'Install Parley if you want chats on the phone; install ParleyCalls if you want calls.',
      'Open ParleyCalls and grant notification permission — without it, the phone cannot ring.',
      'Pair using the code in the desktop app.',
    ] },

    { t: 'h2', text: 'Requirements' },
    { t: 'ul', items: [
      'Windows 10 or 11, 64-bit.',
      'Android 8.0 or later for both apps.',
      'For a local model: memory is the constraint, not the CPU. See <a href="benchmarks.html">Benchmarks</a>.',
      'For cloud use: your own provider key.',
    ] },

    { t: 'h2', text: 'Verifying a download' },
    { t: 'p', text: 'Each release page lists the archive size. If a download finishes at a very different size, it is truncated; re-download rather than running it.' },
  ],
};
