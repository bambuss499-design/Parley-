import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import QRCode from 'qrcode';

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

  useEffect(() => {
    let alive = true;
    mounted.current = true;
    let unlisten: (() => void) | undefined;
    listen<PairEvent>('calls-pairing', event => {
      if (event.payload.invitationId !== activeId.current) return;
      setNotice(event.payload.message);
      if (event.payload.state === 'confirm') setFingerprint(event.payload.fingerprint ?? '');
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
        return best?.address || current;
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
      setNotice('Waiting for the phone. Share this code and QR only with your own device.');
    } catch (error) { setNotice(String(error)); }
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
    try { await invoke('calls_unpair'); activeId.current = null; setInvite(null); setFingerprint(''); setQr(''); setNotice('Pairing removed from this computer. Also unpair on the phone.'); }
    catch (error) { setNotice(String(error)); }
    finally { setBusy(false); }
  };
  return (
    <section className="rounded-3xl p-5 border space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--surface)' }}>
      <h2 className="text-lg font-bold">ParleyCalls</h2>
      <p className="text-sm" style={{ color: 'var(--fg-2)' }}>Experimental pairing with ParleyCalls. Start here, scan the QR in the phone app, tap Pair, then compare and approve the confirmation string on both devices. Keep the invitation private. Reconnect requires starting the listener again after restarting Parley.</p>
      <p className="text-sm" style={{ color: 'var(--fg-2)' }}>Connect both devices to the same Wi-Fi. Select the computer’s Wi-Fi IPv4 below (not a VPN or virtual adapter). Allow Parley on a private network in Windows Firewall if prompted; port TCP 47822 must be reachable. Guest networks may isolate devices.</p>
      <label className="block text-sm" htmlFor="calls-address">This computer’s private IPv4 address</label>
      {addresses.length > 0 && <label className="block text-xs" style={{color:'var(--fg-2)'}}>Detected local addresses
        <select aria-label="Detected computer addresses" value={addresses.some(item => item.address === address) ? address : ''} onChange={event => { setAddress(event.target.value); localStorage.setItem('parley.calls.lanAddress', event.target.value); }} disabled={!!invite || busy} className="w-full rounded-lg border p-2 mt-1" style={{borderColor:'var(--line)', background:'var(--sunk)', color:'var(--fg)'}}>
          <option value="" disabled>Select the address for your Wi-Fi</option>
          {addresses.map(item => <option value={item.address} key={item.address}>{item.address} · {item.adapter}{item.preferred ? ' · recommended' : ''}{item.virtualAdapter ? ' · virtual adapter, phone cannot reach' : ''}</option>)}
        </select>
      </label>}
      {(() => {
        const chosen = addresses.find(item => item.address === address);
        if (!chosen) return null;
        return chosen.virtualAdapter
          ? <p role="alert" className="rounded-lg border p-2 text-sm" style={{ borderColor: 'var(--bad)', color: 'var(--fg)' }}>{chosen.address} belongs to {chosen.adapter}, which is a virtual/VPN adapter. A phone on Wi-Fi cannot reach it. Choose the Wi-Fi address instead (usually 192.168.0.x or 192.168.1.x).</p>
          : chosen.preferred ? <p className="text-xs" style={{ color: 'var(--ok)' }}>This is the address Windows uses for internet traffic. It is normally the right choice.</p> : null;
      })()}
      <input id="calls-address" value={address} onChange={event => { setAddress(event.target.value); localStorage.setItem('parley.calls.lanAddress', event.target.value); }} placeholder="192.168.1.10" disabled={!!invite || busy} className="w-full rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }} />
      <label className="block text-sm" htmlFor="calls-relay">Relay URL (optional)</label>
      <input id="calls-relay" value={relayUrl} onChange={event => { setRelayUrl(event.target.value); localStorage.setItem('parley.calls.relayUrl', event.target.value); }} placeholder="https://your-relay.example" disabled={!!invite || busy} className="w-full rounded-lg border p-2" style={{ borderColor: 'var(--line)', background: 'var(--sunk)', color: 'var(--fg)' }} />
      <div className="flex flex-wrap gap-2">
        {!invite ? <button className="rounded-lg border px-3 py-2" disabled={busy || !address.trim()} onClick={() => void start()}>Generate pairing code</button> : <button className="rounded-lg border px-3 py-2" onClick={() => void cancel()}>Cancel pairing</button>}
        {!invite && <button className="rounded-lg border px-3 py-2" disabled={busy || !address.trim()} onClick={async () => { setBusy(true); try { await invoke('calls_resume_connection', { lanAddress: address, relayUrl }); setNotice('Listening for your paired phone on the LAN and configured relay.'); } catch (error) { setNotice(String(error)); } finally { setBusy(false); } }}>Start paired connection</button>}
        {!invite && <button className="rounded-lg border px-3 py-2" disabled={busy} onClick={async () => { try { await invoke('calls_cancel_pairing'); setNotice('Companion listener stopped.'); } catch (error) { setNotice(String(error)); } }}>Stop listening</button>}
        <button className="rounded-lg border px-3 py-2" disabled={busy} onClick={() => void unpair()}>Unpair</button>
      </div>
      {invite && <div className="space-y-2">
        <p>Code: <strong className="font-mono">{invite.code}</strong> <span style={{ color: 'var(--fg-2)' }}>Expires in {Math.max(0, Math.ceil((expires - now) / 1000))} seconds</span></p>
        {qr && <img src={qr} width={320} height={320} alt="Private pairing QR code" className="max-w-full rounded-lg" style={{ background: '#fff', imageRendering: 'pixelated' }} />}
        <p className="text-xs" style={{ color: 'var(--fg-2)' }}>If scanning fails, increase screen brightness or use the manual details below. On the phone, open ParleyCalls (not the main Parley app).</p>
        <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => setShowManual(!showManual)}>{showManual ? 'Hide manual pairing' : 'Show manual pairing'}</button>
        {showManual && <div className="space-y-2 text-sm">
          <p>Enter the code, room ID and LAN address shown below in ParleyCalls, or copy the complete invitation and paste it into the phone app. Keep it private.</p>
          <button className="rounded-lg border px-3 py-2" onClick={async () => {
            const payload = `parleycalls://pair?code=${encodeURIComponent(invite.code)}&room=${encodeURIComponent(invite.room)}&lan=${encodeURIComponent(invite.lanUrl)}`;
            try { await navigator.clipboard.writeText(payload); setNotice('Private invitation copied. Transfer it securely to your phone and clear the clipboard afterward.'); }
            catch { setNotice('Could not copy. Enter the code, room ID and LAN address shown below.'); }
          }}>Copy complete invitation</button>
        </div>}
        <p className="text-sm break-all">Room ID: <span className="font-mono">{invite.room}</span></p>
        <p className="text-sm">LAN address: {invite.lanUrl}</p>
      </div>}
      {fingerprint && <div className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--accent-line)', background: 'var(--accent-soft)' }}>
        <p>Compare this confirmation string on the phone:</p><strong className="font-mono">{fingerprint}</strong>
        <div className="flex gap-2"><button disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => void approve(true)}>They match</button><button disabled={busy} className="rounded-lg border px-3 py-2" onClick={() => void approve(false)}>They do not match</button></div>
      </div>}
      {notice && <p role="status" className="text-sm" style={{ color: 'var(--fg-2)' }}>{notice}</p>}
    </section>
  );
}
