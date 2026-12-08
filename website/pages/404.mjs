/**
 * Not found. A dead end, but a useful one: the catalogue, not an apology.
 */
export default {
  path: '404.html',
  kicker: 'Error 404',
  title: 'That page does not exist',
  lede: 'Either the link is old or the address has a typo. Here is everything the site actually has.',
  blocks: [
    { t: 'p', text: 'Nothing is broken on your end. Pick a starting point:' },
    { t: 'cards', items: [
      { href: 'index.html', title: 'Overview', desc: 'What Parley is, in one page.' },
      { href: 'features.html', title: 'Features', desc: 'Everything the app does today.' },
      { href: 'calls.html', title: 'Calls', desc: 'Ring the phone and talk to your computer.' },
      { href: 'downloads.html', title: 'Downloads', desc: 'The current build, and what is in it.' },
      { href: 'faq.html', title: 'Questions', desc: 'The ones that get asked.' },
      { href: 'status.html', title: 'Status', desc: 'What is known to be broken.' },
    ] },
  ],
};
