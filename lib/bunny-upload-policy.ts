// Get Video status 6 is upload-related; webhook status codes are not interchangeable.
 // Never infer an empty record from status alone.
export function canRetryBunnyUpload(v: { status?: unknown; length?: unknown; encodeProgress?: unknown; hasOriginal?: unknown; originalHash?: unknown; availableResolutions?: unknown }): boolean {
  return typeof v.status === "number" && [0,5,6,8].includes(v.status)
    && v.length === 0 && v.encodeProgress === 0
    && v.hasOriginal !== true && !v.originalHash && !v.availableResolutions;
}
