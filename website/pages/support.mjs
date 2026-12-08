/**
 * Support: the checks that actually resolve most reports.
 */
export default {
  path: 'support.html',
  kicker: 'Reference',
  title: 'Support',
  lede: 'Most problems are one of four things. Here is how to tell which, in the order worth trying.',
  blocks: [
    { t: 'h2', text: 'The phone will not connect' },
    { t: 'ol', items: [
      'Both devices on the same Wi-Fi. Not one on Wi-Fi and one on a mobile hotspot, and not one on a VPN — a VPN on either end will break the direct path.',
      'The address in the app is the computer\'s Wi-Fi address, usually <code>192.168.1.x</code> or <code>192.168.0.x</code>. An address starting <code>192.168.56.</code> is a VirtualBox adapter and the phone cannot reach it.',
      'Windows Firewall allowed the app on a private network. The prompt sometimes appears behind the window; check the firewall list rather than assuming it was granted.',
      'The port is not taken. The direct listener uses TCP 47822.',
    ] },
    { t: 'note', text: 'If the relay is configured, a failure on the LAN falls back to it automatically. A call that connects only sometimes is usually a LAN problem that the relay is quietly covering.' },

    { t: 'h2', text: 'The phone does not ring' },
    { t: 'p', text: 'The call needs notification permission, and it needs the companion app to be listening. In the current build the companion asks on first launch and starts listening once paired.' },
    { t: 'ul', items: [
      'Open ParleyCalls and check it says <strong>Connected</strong>.',
      'Check the persistent notification exists. If it does not, the listener is not running.',
      'Check Android has not been allowed to put ParleyCalls to sleep. Settings → Apps → ParleyCalls → Battery → Unrestricted.',
      'On Android 14 and later, full-screen notifications are a separate permission. Without it the call still rings and shows a notification, but may not cover the screen.',
    ] },

    { t: 'h2', text: 'The assistant says it cannot call' },
    { t: 'p', text: 'This was a real bug, fixed in studio-paper-10: the call instructions were only added to the prompt when the app already thought a phone was paired, and that was read once at launch. On a current build this should not happen. If it does, it is a bug worth reporting, because the instructions now also tell the model never to claim it.' },

    { t: 'h2', text: 'A voice turn hangs after you speak' },
    { t: 'p', text: 'The desktop may be busy with another turn, or the model may still be generating. The call screen shows <em>Thinking</em> while that happens. If it stays there for more than a minute, end the call and check that the same chat answers normally in the desktop app.' },

    { t: 'h2', text: 'Reporting something' },
    { t: 'p', text: 'Open an issue on the repository with: which build (the tag, not the date), what you did, what happened, and what you expected. If it involves a call, say which phone.' },
    { t: 'p', text: 'Do not paste a pairing code, room id, or fingerprint into an issue. They are credentials.' },

    { t: 'h2', text: 'Getting a build' },
    { t: 'p', text: 'Every build is on the releases page as a single archive. Uninstall an older Android build before installing a newer one: they are debug-signed, so they cannot replace each other in place.' },
  ],
};
