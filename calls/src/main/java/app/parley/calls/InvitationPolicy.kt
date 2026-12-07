package app.parley.calls

/** Use monotonic elapsed time; reject clocks that move backwards and never
 * resurrect a stale invitation after the one-minute answer window. */
internal fun invitationIsLive(createdAt: Long, now: Long): Boolean =
    createdAt >= 0 && now >= createdAt && now - createdAt < 60_000
