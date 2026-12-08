/**
 * What shipped, newest first. Every entry corresponds to a real build; the
 * version numbers are the release tags the downloads page links to.
 */
export default {
  path: 'changelog.html',
  kicker: 'Reference',
  title: 'Changelog',
  lede: 'Every build, what changed in it, and — where it is the honest answer — what was still broken when it went out.',
  blocks: [
    { t: 'note', text: 'Builds are dated by publication. The bundle is one archive containing the Windows installer and both Android APKs, because shipping them separately meant people installed one and not the other.' },

    { t: 'h2', text: 'studio-paper-10' },
    { t: 'p', text: 'The build where calling worked, and the launcher icon rendered.' },
    { t: 'ul', items: [
      '<strong>Fixed: the assistant refused to call.</strong> The call instructions were only added to the prompt when the app already believed a phone was paired, and that belief was read once at launch. Pair after opening the app and every reply was generated without them, so the model correctly said it had no way to call. Pairing now arrives as an event, and the instructions are always present.',
      '<strong>Fixed: the assistant could be talked out of calling.</strong> The protocol now states plainly that calling is something this app does, and forbids claiming otherwise; the app owns the failure message.',
      '<strong>Fixed: a call failed on an idle listener.</strong> A new liveness check lets a call bring the session up rather than telling the person to go and reconnect.',
      '<strong>Fixed: the icon was a dark square with a speck.</strong> The bitmap mark covered a third of the tile — a safe-zone factor from the adaptive icon, wrongly applied to an uncropped PNG. The adaptive vector was also off-centre: its transform assumed the glyph ended at 13.2 when the bowl bulges to 15.9.',
    ] },

    { t: 'h2', text: 'studio-paper-9' },
    { t: 'p', text: 'The voice loop came back around.' },
    { t: 'ul', items: [
      '<strong>Fixed: answers never reached the phone.</strong> The desktop replied "accepted" — which only meant the message had landed, not that a model had answered. Nothing told the phone when it did, so the call waited forever. The desktop now pushes the answer when it is saved.',
      '<strong>Fixed: an answered call lost its chat.</strong> The call screen opened the app with no conversation id, so answering from the lock screen landed on the chat list. The id now travels with the intent.',
    ] },

    { t: 'h2', text: 'studio-paper-8' },
    { t: 'ul', items: [
      'Launcher icons drawn from the same geometry as the vector, for both Android apps.',
      'The companion app no longer sat off-centre in the launcher.',
    ] },

    { t: 'h2', text: 'studio-paper-7' },
    { t: 'ul', items: [
      'Single bundle: Windows installer and both APKs in one archive.',
      'Publishing moved behind a build-id gate so a release cannot go out from an unverified commit.',
    ] },

    { t: 'h2', text: 'studio-paper-6' },
    { t: 'ul', items: [
      'Bot gating: an agent turn cannot start while another holds the conversation.',
      'Relay fallback when the phone is not on the same Wi-Fi.',
    ] },

    { t: 'h2', text: 'Earlier builds' },
    { t: 'p', text: 'Personality sweep, theme work, the billing surface, the publisher, and the first Android client. These are listed on the release page rather than reproduced here, because the notes for them were written before the project started keeping them accurate.' },
    { t: 'note', kind: 'caution', text: 'Treat anything older than studio-paper-6 as a preview that happened to work. The notes exist; the verification does not.' },
  ],
};
