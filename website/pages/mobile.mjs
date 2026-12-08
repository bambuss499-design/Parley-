/**
 * The two Android apps.
 */
export default {
  path: 'mobile.html',
  kicker: 'Product',
  title: 'Android',
  lede: 'Two apps, because they do different jobs and one of them has to keep running when you are not looking.',
  blocks: [
    { t: 'h2', text: 'Why two apps' },
    { t: 'p', text: 'Parley is the app you open. ParleyCalls is the app that stays running so a call can arrive. Putting the listener in the chat app would mean keeping a foreground service alive for a feature you might not use, and closing the app would silently close your ability to be called.' },
    { t: 'table', caption: 'Which one does what.', head: ['App', 'You open it to', 'Runs in the background'], rows: [
      ['Parley', 'Read chats, send messages, speak to the computer', 'No'],
      ['ParleyCalls', 'Pair, answer calls, start agent runs', 'Yes, with a persistent notification'],
    ] },

    { t: 'h2', text: 'The connection' },
    { t: 'p', text: 'Both apps can hold their own connection to the computer. Only ParleyCalls keeps one alive in the background, because only it needs to be reachable when closed.' },
    { t: 'p', text: 'Reconnection is automatic and backs off from a second to half a minute. A drop does not stop the listener, which is what used to make a call fail with the app apparently running fine.' },

    { t: 'h2', text: 'Calls' },
    { t: 'p', text: 'The ringing screens are built for a phone: a dark full-screen call view, the caller named, a running timer, a live waveform while sound moves, one large talk control and one red end button. Answering and declining work from the notification without unlocking.' },

    { t: 'h2', text: 'Permissions, and why each is asked for' },
    { t: 'table', caption: 'Nothing is requested that has no function behind it.', head: ['Permission', 'What it enables', 'Without it'], rows: [
      ['Notifications', 'The incoming-call alert and the persistent connection', 'The phone cannot ring'],
      ['Full-screen intent', 'The call screen covering the lock screen', 'A notification instead of the call screen'],
      ['Microphone', 'Speech recognition during a call', 'You cannot speak'],
      ['Camera', 'Scanning the pairing QR code', 'Type the code by hand'],
      ['Battery unrestricted', 'The listener surviving doze', 'Calls may not arrive'],
    ] },

    { t: 'h2', text: 'What the phone cannot do' },
    { t: 'ul', items: [
      'Generate anything. The model runs on the computer.',
      'Work without the computer. No connection, no answers.',
      'Run a call with the screen off. Speech needs the voice screen open.',
      'Dial a number. It is not a telephone.',
    ] },

    { t: 'h2', text: 'Installing' },
    { t: 'p', text: 'The APKs are debug-signed, which Android treats as a different app from any previous debug-signed install. Uninstall before installing a newer build, or the install is refused. See <a href="downloads.html">Downloads</a>.' },
  ],
};
