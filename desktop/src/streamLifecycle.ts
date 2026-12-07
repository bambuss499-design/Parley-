/** Startup can outlive a Stop click. Defer cancellation until the backend has
 * registered the request; otherwise a premature cancel can miss the stream. */
export interface StreamStartup { launchPending: boolean; stopRequested: boolean }
export function requestStreamStop(stream: StreamStartup): 'deferred' | 'cancel' {
  if (stream.launchPending) { stream.stopRequested = true; return 'deferred'; }
  return 'cancel';
}
export function streamLaunchFinished(stream: StreamStartup): boolean {
  stream.launchPending = false;
  return stream.stopRequested;
}
