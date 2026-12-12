/** Startup can outlive a Stop click. Defer cancellation until the backend has
 * registered the request; otherwise a premature cancel can miss the stream. */
export interface StreamStartup {
  launchPending: boolean;
  stopRequested: boolean;
  /**
   * When the last sign of life arrived from this stream.
   *
   * Without it a stream that stops reporting can never be told apart from a
   * slow one, so it is never released: the app keeps saying it is working, and
   * because a busy stream blocks the next send, every tool result after it is
   * refused. That is the visible desync.
   */
  lastProgressAt?: number;
}
export function requestStreamStop(stream: StreamStartup): 'deferred' | 'cancel' {
  if (stream.launchPending) { stream.stopRequested = true; return 'deferred'; }
  return 'cancel';
}
export function streamLaunchFinished(stream: StreamStartup): boolean {
  stream.launchPending = false;
  return stream.stopRequested;
}
