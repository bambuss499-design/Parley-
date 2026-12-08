import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import QRCode from 'qrcode';
import { friendlyPairingStatus, groupConfirmation } from '../pairingText';

type Invitation = { id: string; code: string; room: string; lanUrl: string; expiresInSeconds: number };
type PairEvent = { invitationId: string; state: string; message: string; fingerprint: string | null };
type LanAddress = { address: string; adapter: string; virtualAdapter: boolean; preferred: boolean };

export function CallsPairingPanel() {
  const [address, setAddress] = useState(() => localStorage.getItem('parley.calls.lanAddress') ?? '');
  const [addresses, setAddresses] = useState<LanAddress[]>([]);
  const [relayUrl, setRelayUrl] = useState(() => localStorage.getItem('parley.calls.relayUrl') ?? '');
  const [invite, setInvite] = useState<Invitation | null>(null);
  const activeId = useRef<string | null>(null);
  const mounted = useRef(false);
  const [expires, setExpires] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [qr, setQr] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [notice, setNotice] = useState('');
  const [fingerprint, setFingerprint] = useState('');
  const [busy, setBusy] = useState(false);
  const [paired, setPaired] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    mounted.current = true;
    let unlisten: (() => void) | undefined;
    listen<PairEvent>('calls-pairing', event => {
      if (event.payload.invitationId !== activeId.current) return;
      setNotice(friendlyPairingStatus(event.payload.message));
      if (event.payload.state === 'confirm') setFingerprint(event.payload.fingerprint ?? '');
      if (event.payload.state === 'paired') {
        setPaired(true);
        // Pairing just closed the session that carried it. Without bringing the
        // listener back up, the phone is paired and unreachable: the computer
        // has no socket to send an invitation down, so "call me" does nothing
        // and the phone never rings. Start listening the moment pairing ends.
        void (async () => {
          const lanAddress = localStorage.getItem('parley.calls.lanAddress') ?? '';
          const relayUrl = (localStorage.getItem('parley.calls.relayUrl') ?? '').trim();
          if (!lanAddress.trim() && !relayUrl) return;
          try {
            await invoke('calls_resume_connection', {
              lanAddress: lanAddress.trim(),
              relayUrl: relayUrl || null,
            });
          } catch {
            // The manual button is still there with its own explanation.
          }
        })();
      }
      if (['paired', 'error', 'cancelled'].includes(event.payload.state)) {
        activeId.current = null; setInvite(null); setQr(''); setFingerprint('');
      }
    }).then(stop => { if (alive) unlisten = stop; else stop(); }).catch(() => { if (alive) setNotice('Could not listen for pairing events. Restart Parley.'); });
    return () => {
      alive = false; mounted.current = false; unlisten?.();
      if (activeId.current) void invoke('calls_cancel_pairing').catch(() => {});
      activeId.current = null;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    invoke<{ paired: boolean }>('calls_pairing_status').then(status => { if (alive) setPaired(status.paired); }).catch(() => {});
    invoke<LanAddress[]>('calls_detect_lan_addresses').then(found => {
      if (!alive) return;
      setAddresses(found);
      const best = found.find(item => item.preferred && !item.virtualAdapter)
        ?? found.find(item => !item.virtualAdapter)
        ?? found[0];
      setAddress(current => {
        const saved = found.find(item => item.address === current);
        // A previously saved VirtualBox/VPN address must not silently win over
        // the Wi-Fi address the phone can actually reach.
        if (saved && !saved.virtualAdapter) return current;
        // Persist the detected address. It was only ever held in state, so any
        // other part of the app that needed the LAN address - including starting
        // the listener after pairing - read an empty string and gave up.
        const chosen = best?.address || current;
        if (chosen) localStorage.setItem('parley.calls.lanAddress', chosen);
        return chosen;
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!invite) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [invite]);
  useEffect(() => {
    if (!invite || now < expires) return;
    activeId.current = null; setInvite(null); setQr(''); setFingerprint('');
    setNotice('Pairing code expired. Generate a new one.');
    void invoke('calls_cancel_pairing').catch(() => {});
  }, [invite, now, expires]);

  const cancel = async () => {
    activeId.current = null; setInvite(null); setQr(''); setFingerprint('');
    try { await invoke('calls_cancel_pairing'); setNotice('Pairing cancelled.'); }
    catch { setNotice('Could not cancel pairing. Restart Parley.'); }
  };
  const start = async () => {
    setBusy(true); setNotice(''); setFingerprint(''); setQr('');
    try {
      const next = await invoke<Invitation>('calls_start_pairing', { lanAddress: address, relayUrl });
      if (!mounted.current) { await invoke('calls_cancel_pairing').catch(() => {}); return; }
      activeId.current = next.id; setInvite(next);
      const timestamp = Date.now(); setNow(timestamp); setExpires(timestamp + next.expiresInSeconds * 1000);
      // The QR is rendered locally. It contains the one-time code and must be kept private.
      const payload = `parleycalls://pair?code=${encodeURIComponent(next.code)}&room=${encodeURIComponent(next.room)}&lan=${encodeURIComponent(next.lanUrl)}`;
      setQr(await QRCode.toDataURL(payload, { margin: 4, width: 480, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }));
      setNotice('Waiting for phone…');
    } catch (error) { setNotice(friendlyPairingStatus(String(error))); setAdvancedOpen(true); }
    finally { setBusy(false); }
  };
  const approve = async (approved: boolean) => {
    if (!invite) return;
    setBusy(true);
    try { await invoke('calls_approve_pairing', { invitationId: invite.id, approved }); setFingerprint(''); setNotice(approved ? 'Waiting for phone approval…' : 'Declining pairing…'); }
    catch (error) { setNotice(String(error)); }
    finally { setBusy(false); }
  };
  const unpair = async () => {
    if (!window.confirm('Remove the saved pairing from this computer? Also unpair on the phone.')) return;
    setBusy(true);
    try { await invoke('calls_unpair'); activeId.current = null; setInvite(null); setFingerprint(''); setQr(''); setPaired(false); setNotice('Pairing removed from this computer. Also unpair on the phone.'); }
    catch (error) { setNotice(friendlyPairingStatus(String(error))); }
    finally { setBusy(false); }
  };
  const status = notice;
  return (
    <section className="pairing-card" aria-labelledby="pairing-title">
      <div className="pairing-heading">
        <div>
          <h2 id="pairing-title">Pair a phone</h2>
          <p>Open Parley Companion on your phone and scan this QR code.</p>
        </div>
        <span className="pairing-badge">Experimental · same network</span>
      </div>
      <p className="pairing-capability">
        Local pairing works when both devices can reach each other on the same Wi-Fi. Guest networks and VPNs often block this. An optional relay can be configured under Advanced, but remote calling is not claimed to work without one.
      </p>

      {paired && !invite ? (
        <div className="pairing-success" role="status">
          <strong>Phone connected</strong>
          <p>Your phone is paired with this PC. It can reach this computer while the paired listener is running.</p>
          <button className="pairing-secondary" disabled={busy} onClick={() => void unpair()}>Unpair device</button>
        </div>
      ) : !invite ? (
        <div className="pairing-start">
          <div className="pairing-start-art" aria-hidden="true">⌁</div>
          <button
            className="pairing-primary"
            disabled={busy}
            onClick={() => void start()}
          >{busy ? 'Starting…' : 'Pair a phone'}</button>
          <p className="pairing-hint">Parley uses {address || 'your Wi-Fi address'} on this computer. You can change the network details under Advanced.</p>
        </div>
      ) : (
        <div className="pairing-live">
          {qr && <img src={qr} width={280} height={280} alt="Pairing QR code. Scan it only with your own phone." className="pairing-qr" />}
          <div className="pairing-live-side">
            <p className="pairing-label">Scan with Parley Companion</p>
            <p className="pairing-timer">Code expires in {Math.max(0, Math.ceil((expires - now) / 1000))} seconds</p>
            {fingerprint ? (
              <div className="pairing-confirm">
                <p>Confirm that this code matches on both devices:</p>
                <strong className="pairing-fingerprint">{groupConfirmation(fingerprint)}</strong>
                <div className="pairing-actions">
                  <button disabled={busy} className="pairing-primary" onClick={() => void approve(true)}>They match</button>
                  <button disabled={busy} className="pairing-secondary" onClick={() => void approve(false)}>They do not match</button>
                </div>
              </div>
            ) : (
              <p className="pairing-wait" role="status"><span className="pairing-dot" /> {status}</p>
            )}
            <button className="pairing-secondary" onClick={() => void cancel()}>Cancel pairing</button>
            <p className="pairing-privacy">The QR contains a short-lived, single-use invitation. Do not screenshot or share it.</p>
          </div>
        </div>
      )}

      <details
        className="pairing-advanced"
        open={advancedOpen}
        onToggle={event => setAdvancedOpen((event.target as HTMLDetailsElement).open)}
      >
        <summary>Advanced connection settings</summary>
        <div className="pairing-advanced-body">
          <p className="pairing-hint">Use this only when the automatic address is wrong, you need a manual invitation, or you run your own relay. Port 47822 is used on the LAN.</p>
          <label className="pairing-field" htmlFor="calls-address">This computer’s private IPv4 address</label>
          {addresses.length > 0 && (
            <label className="pairing-field">Detected adapters
              <select
                aria-label="Detected computer addresses"
                value={addresses.some(item => item.address === address) ? address : ''}
                onChange={event => { setAddress(event.target.value); localStorage.setItem('parley.calls.lanAddress', event.target.value); }}
                disabled={!!invite || busy}
              >
                <option value="" disabled>Select the address for your Wi-Fi</option>
                {addresses.map(item => <option value={item.address} key={item.address}>{item.address} · {item.adapter}{item.preferred ? ' · recommended' : ''}{item.virtualAdapter ? ' · virtual adapter, phone cannot reach' : ''}</option>)}
              </select>
            </label>
          )}
          {(() => {
            const chosen = addresses.find(item => item.address === address);
            if (!chosen) return null;
            return chosen.virtualAdapter
              ? <p role="alert" className="pairing-alert">{chosen.address} belongs to {chosen.adapter}, which is a virtual or VPN adapter. A phone on Wi-Fi cannot reach it. Choose the Wi-Fi address (usually 192.168.0.x or 192.168.1.x).</p>
              : chosen.preferred ? <p className="pairing-ok">This is the address Windows uses for internet traffic. It is normally the right choice.</p> : null;
          })()}
          <input id="calls-address" value={address} onChange={event => { setAddress(event.target.value); localStorage.setItem('parley.calls.lanAddress', event.target.value); }} placeholder="192.168.1.10" disabled={!!invite || busy} className="pairing-input" />
          <label className="pairing-field" htmlFor="calls-relay">Relay URL <span>(optional, advanced)</span></label>
          <input id="calls-relay" value={relayUrl} onChange={event => { setRelayUrl(event.target.value); localStorage.setItem('parley.calls.relayUrl', event.target.value); }} placeholder="https://your-relay.example" disabled={!!invite || busy} className="pairing-input" />
          <p className="pairing-hint">Leave the relay empty for local-only pairing. A relay only helps if you already operate one; Parley does not provide a hosted relay.</p>
          <div className="pairing-actions flex-wrap">
            {!invite && <button className="pairing-secondary" disabled={busy || !address.trim()} onClick={async () => { setBusy(true); try { await invoke('calls_resume_connection', { lanAddress: address, relayUrl }); setNotice(relayUrl.trim() ? 'Listening for your paired phone on the LAN and your relay.' : 'Listening for your paired phone on this local network.'); } catch (error) { setNotice(friendlyPairingStatus(String(error))); } finally { setBusy(false); } }}>Start paired connection</button>}
            {!invite && <button className="pairing-secondary" disabled={busy} onClick={async () => { try { await invoke('calls_cancel_pairing'); setNotice('Companion listener stopped.'); } catch (error) { setNotice(friendlyPairingStatus(String(error))); } }}>Stop listening</button>}
            {paired && <button className="pairing-secondary" disabled={busy} onClick={() => void unpair()}>Unpair</button>}
          </div>
          {invite && (
            <div className="pairing-manual">
              <button className="pairing-secondary" onClick={() => setShowManual(!showManual)}>{showManual ? 'Hide manual pairing' : 'Show manual pairing'}</button>
              {showManual && (
                <div className="pairing-manual-fields">
                  <p>Enter the room ID and LAN address below in ParleyCalls, or copy the complete invitation and paste it into the phone app. Keep it private.</p>
                  <button className="pairing-secondary" onClick={async () => {
                    const payload = `parleycalls://pair?code=${encodeURIComponent(invite.code)}&room=${encodeURIComponent(invite.room)}&lan=${encodeURIComponent(invite.lanUrl)}`;
                    try { await navigator.clipboard.writeText(payload); setNotice('Private invitation copied. Transfer it securely and clear the clipboard afterward.'); }
                    catch { setNotice('Could not copy. Enter the room ID and LAN address shown below.'); }
                  }}>Copy complete invitation</button>
                  <p className="pairing-break">Room ID: <span className="pairing-mono">{invite.room}</span></p>
                  <p>LAN address: {invite.lanUrl}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </details>

      {status && (!invite || Boolean(fingerprint)) && <p role="status" className={`pairing-status ${invite ? 'pairing-status-live' : ''}`}>{friendlyPairingStatus(status)}</p>}
    </section>
  );
}
