import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Plus, Search, PanelRight, Settings, X, ArrowUp } from 'lucide-react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import './tokens.css';
import './style.css';

function Logo() { return <svg className="logo" viewBox="0 0 22 22" aria-hidden="true"><rect width="22" height="22" rx="6" fill="var(--accent)"/><path d="M7 6h5.2a3.7 3.7 0 010 7.4H10.2V17L7 14.2V6z" fill="var(--on-accent)"/></svg>; }
function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('parley-theme') || 'system');
  const [panel, setPanel] = useState(false);
  const [settings, setSettings] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('parley-theme', theme); }, [theme]);
  return <div className="app">
    <aside className="sidebar"><div className="brand"><Logo/><span>Parley</span></div>
      <button className="new-chat" disabled title="Chat storage is not available yet"><Plus size={16}/> New chat</button>
      <div className="search"><Search size={16}/><input aria-label="Search chats" placeholder="Search chats" disabled/></div>
      <p className="sidebar-note">Chat history is not available yet.</p>
      <button className="settings-button" onClick={() => setSettings(true)}><Settings size={17}/><span>Settings</span></button>
    </aside>
    <main className="main"><header><strong>New chat</strong><div className="header-actions"><span className="brain">No brain connected</span><button className="outline" onClick={() => setPanel(!panel)} aria-expanded={panel}><PanelRight size={16}/> Sources</button></div></header>
      <section className="empty"><div className="empty-content"><Logo/><h1>Start a conversation</h1><p>Providers are not connected yet. Add a provider before sending a message.</p></div></section>
      <div className="composer-wrap"><div className="composer"><textarea aria-label="Message" placeholder="Message Parley" disabled/><button aria-label="Send message" disabled><ArrowUp size={18}/></button></div><p>Enter sends, Shift+Enter adds a line.</p></div>
    </main>
    {panel && <aside className="panel"><div className="panel-heading"><h2>Sources and activity</h2><button className="icon-button" aria-label="Close sources" onClick={() => setPanel(false)}><X size={18}/></button></div><p>Sources, command activity and files touched will appear here.</p></aside>}
    {settings && <div className="backdrop" onClick={() => setSettings(false)}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={e => e.stopPropagation()}><div className="panel-heading"><h2 id="settings-title">Settings</h2><button className="icon-button" aria-label="Close settings" onClick={() => setSettings(false)}><X size={18}/></button></div><label htmlFor="theme">Appearance</label><select id="theme" value={theme} onChange={e => setTheme(e.target.value)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select><p>Provider settings are not available yet.</p></section></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
