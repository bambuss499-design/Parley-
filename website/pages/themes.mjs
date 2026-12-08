/**
 * Themes, with the palettes shown as they actually are.
 */
export default {
  path: 'themes.html',
  kicker: 'Product',
  title: 'Themes',
  lede: 'Four palettes, each a real set of colours rather than an inverted filter.',
  blocks: [
    { t: 'p', text: 'A theme in Parley is a palette, not a CSS variable flip. Inverting a dark theme produces grey-blue mud; each of these was chosen separately, and each keeps its text above a contrast threshold that is checked in the build.' },

    { t: 'h2', text: 'Studio' },
    { t: 'p', text: 'The default. An ink ground, a paper foreground, and one muted blue for anything interactive. It is the one designed first, and the others depart from it deliberately.' },
    { t: 'table', caption: 'Studio, key values.', head: ['Role', 'Value'], rows: [
      ['Ground', '<code>#111110</code>'],
      ['Paper', '<code>#F2F1EC</code>'],
      ['Accent', '<code>#8AA2FF</code>'],
      ['Muted text', '<code>#9A9A94</code>'],
    ] },

    { t: 'h2', text: 'Paper' },
    { t: 'p', text: 'The same palette inverted with intent: a warm paper ground and ink text, for daylight and for people who find dark interfaces tiring. The accent is darkened rather than kept, because the studio blue does not survive a high-contrast background.' },
    { t: 'table', caption: 'Paper, key values.', head: ['Role', 'Value'], rows: [
      ['Ground', '<code>#F7F5EF</code>'],
      ['Ink', '<code>#1F1E1B</code>'],
      ['Accent', '<code>#3F5ED7</code>'],
      ['Muted', '<code>#6F6A60</code>'],
    ] },

    { t: 'h2', text: 'Classic' },
    { t: 'p', text: 'The original dark theme, kept because people had already been using it. Its muted blue is deliberately never darkened — it sits just above the contrast floor on that ground, and nudging it makes it fail.' },
    { t: 'note', text: 'This is a real constraint, not a preference: <code>#65718A</code> on the Classic ground is at the minimum ratio for body text. A darker version fails.' },

    { t: 'h2', text: 'System' },
    { t: 'p', text: 'Follows the OS light/dark setting and picks Studio or Paper to match. It does not invent a third palette, because two well-chosen ones are better than three where one is an average.' },

    { t: 'h2', text: 'What every theme shares' },
    { t: 'ul', items: [
      'One accent per theme. A second accent reads as an error state.',
      'Contrast checked in the build, per theme, against the actual rendered values.',
      'Tabular numerals everywhere a number is compared or counted.',
      'No gradients, no ornamental glows, no shadows used as decoration.',
      'Reduced motion respected: every animation has a still state.',
    ] },

    { t: 'h2', text: 'Choosing one' },
    { t: 'p', text: 'Studio for a dark room, Paper for daylight, Classic if you are used to it, System if you change the OS setting more often than the app one.' },
  ],
};
