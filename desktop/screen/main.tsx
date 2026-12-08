/**
 * Renders one real screen outside Tauri so it can be photographed and audited.
 *
 * Only the API call is stubbed: the component, its stylesheets and its fonts are
 * the real ones. The data is invented, because the audit is about layout, colour,
 * type and copy, not about whether this machine has history.
 */
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import '../src/index.css';
import '../src/theme.css';
import '../src/parley-theme.css';

import report from './usage-sample.json';
import { api } from '../src/api';
import { StatisticsView } from '../src/components/StatisticsView';

// The one thing a browser cannot do: read the Tauri message table.
const stub = api as unknown as Record<string, unknown>;
stub.getUsageReport = async () => report;

// Matches the app's own theme tokens: studio, classic, claude, system.
const theme = new URLSearchParams(location.search).get('theme') ?? 'classic';
document.documentElement.dataset.theme = theme;

createRoot(document.getElementById('root')!).render(
  <StatisticsView onNavigate={() => {}} />,
);
