/** Human-readable pairing states. Raw backend text is never shown unchanged. */
export function friendlyPairingStatus(message: string): string {
  const text = message.trim();
  if (!text) return 'Waiting for phone…';
  const lower = text.toLowerCase();
  if (lower.includes('expired')) return 'The pairing code expired. Generate a new one.';
  if (lower.includes('already paired')) return 'This computer is already paired. Unpair the old phone first.';
  if (lower.includes('did not approve') || lower.includes('rejected')) return 'The phone declined the pairing. Nothing was saved.';
  if (lower.includes('did not complete')) return 'The phone disconnected before pairing finished. Try again.';
  if (lower.includes('could not listen') || lower.includes('address, firewall')) return 'Parley could not open the LAN listener. Windows Firewall may be blocking it, the port is in use, or the selected address belongs to another adapter. Allow Parley on private networks, then retry.';
  if (lower.includes('unreachable') || lower.includes('cannot reach') || lower.includes('timed out') || lower.includes('did not respond')) return 'The phone could not reach this computer. Confirm both devices are on the same Wi-Fi, not a guest network, and that Windows Firewall allows Parley on private networks.';
  if (lower.includes('malformed') || lower.includes('invalid invitation') || lower.includes('invalid pairing')) return 'That invitation is invalid or has already been used. Generate a fresh QR code.';
  if (lower.includes('relay')) return 'The relay could not be reached. LAN pairing may still work without it.';
  if (lower.includes('approve') || lower.includes('approval')) return 'Waiting for approval on both devices…';
  if (lower.includes('paired') || lower.includes('connected')) return 'Phone connected. Your phone is paired with this PC.';
  if (lower.includes('waiting')) return 'Waiting for phone…';
  if (lower.startsWith('error:')) { const clean = text.slice(6).trim(); return clean.length > 240 ? 'Something went wrong while pairing. Generate a new code and try again.' : clean; }
  return text.length > 240 ? 'Something went wrong while pairing. Generate a new code and try again.' : text;
}

/** Group a confirmation fingerprint for visual comparison on both screens. */
export function groupConfirmation(fingerprint: string): string {
  return fingerprint.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
}
