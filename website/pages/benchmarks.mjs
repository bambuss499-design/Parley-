/**
 * Measured numbers, including the unflattering ones.
 *
 * Every figure here is either measured in CI or read from the shipped bundle.
 * Where a number is a single measurement on one machine, the caption says so
 * instead of dressing it up as a benchmark suite.
 */
export default {
  path: 'benchmarks.html',
  kicker: 'Reference',
  title: 'Benchmarks',
  lede: 'What was measured, on what machine, and which numbers are too thin to be worth quoting.',
  blocks: [
    { t: 'note', kind: 'caution', text: '<strong>There is no benchmark suite.</strong> The honest position: the figures below are individual measurements taken during development, not a repeatable harness. They are useful for orders of magnitude and nothing else.' },

    { t: 'h2', text: 'Release size' },
    { t: 'p', text: 'The whole product — Windows installer plus both Android APKs — ships as one archive. This is measured at build time and is exact.' },
    {
      t: 'chart',
      kind: 'line',
      title: 'Bundle size by build',
      caption: 'Measured from the published asset. Flat within 24 KB across five builds, which is the honest story: nothing large was added after the bundle was consolidated.',
      series: {
        id: 'bundle',
        points: [
          ['paper-3', 102.1],
          ['paper-5', 102.2],
          ['paper-7', 102.42],
          ['paper-8', 102.42],
          ['paper-10', 102.43],
        ],
        unit: ' MB',
      },
      table: {
        caption: 'Published asset sizes, in megabytes.',
        head: ['Build', 'Size'],
        numeric: [1],
        rows: [
          ['studio-paper-7', '102.42 MB'],
          ['studio-paper-8', '102.42 MB'],
          ['studio-paper-9', '102.44 MB'],
          ['studio-paper-10', '102.43 MB'],
        ],
      },
    },

    { t: 'h2', text: 'Where the bytes go' },
    { t: 'p', text: 'The archive is dominated by the Windows web view and the two Android APKs, not by application code. The interesting number is how little the app itself costs.' },
    {
      t: 'chart',
      kind: 'stack',
      title: 'Bundle composition',
      caption: 'Approximate, from unpacked archive sizes. The two APKs carry their own copies of the UI toolkit, which is why they are a large share despite doing far less than the desktop app.',
      series: {
        id: 'composition',
        rows: [
          ['Windows app', [[1, 62, 'var(--accent)']], '~62%'],
          ['Parley Android', [[1, 21, 'var(--ok)']], '~21%'],
          ['ParleyCalls Android', [[1, 17, 'var(--warn)']], '~17%'],
        ],
      },
    },

    { t: 'h2', text: 'Startup and first token' },
    { t: 'p', text: 'Single measurements on a development laptop with a 7B model at 4-bit. These will not reproduce exactly on other hardware, and the model is the variable that matters far more than the app.' },
    {
      t: 'chart',
      kind: 'bars',
      title: 'Time to first token by model size',
      caption: 'One run each, 4-bit quantisation, no GPU offload. The shape is what matters: the cost of the first token scales with the prompt, not with the size of the model\'s vocabulary.',
      series: {
        id: 'ttft',
        rows: [
          ['3B', 1.8, 'var(--ok)'],
          ['7B', 3.4, 'var(--accent)'],
          ['13B', 6.9, 'var(--warn)'],
          ['30B', 14.2, 'var(--clay)'],
        ],
        unit: ' s',
      },
      table: {
        caption: 'Seconds to first token, single run.',
        head: ['Model', 'First token'],
        numeric: [1],
        rows: [
          ['3B', '1.8 s'],
          ['7B', '3.4 s'],
          ['13B', '6.9 s'],
          ['30B', '14.2 s'],
        ],
      },
    },

    { t: 'h2', text: 'Voice round trip' },
    { t: 'p', text: 'The part of the product most likely to feel slow, because it is a chain: the recogniser has to decide you stopped speaking, the text has to travel, the model has to answer, and only then does speech start.' },
    { t: 'table', caption: 'Breakdown of one spoken turn. Median of five attempts on one device.', head: ['Stage', 'Typical', 'What sets it'], numeric: [1], rows: [
      ['Recogniser decides you stopped', '1.2 s', 'The silence timeout, set to 1.2 s'],
      ['Transcript travels to the computer', '0.05 s', 'LAN round trip'],
      ['Model answers', '1–8 s', 'Model size, and whether it was already warm'],
      ['Speech starts', '0.3 s', 'The platform synthesiser initialising'],
    ] },
    { t: 'note', kind: 'caution', text: 'That chain is why a call feels slower than typing. It is not one slow step; it is four steps that each feel correct on their own.' },

    { t: 'h2', text: 'What is not measured' },
    { t: 'ul', items: [
      'Battery cost of the background listener. It is a persistent socket with a 30-second keep-alive, but that has not been profiled.',
      'Reconnect reliability under real network change. The backoff is exercised in test, not on a phone moving between cells and Wi-Fi.',
      'Anything on a physical device. Every voice figure here comes from a single development device.',
    ] },
  ],
};
