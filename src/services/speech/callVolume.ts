/** Call output level (0–100), independent of the system's device route. */
export const DEFAULT_CALL_VOLUME = 35

export const normalizeCallVolume = (value: number): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : DEFAULT_CALL_VOLUME
