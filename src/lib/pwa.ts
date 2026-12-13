export type UpdateCheckResult = 'available' | 'none' | 'unsupported' | 'error'

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported'
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return 'unsupported'
    await registration.update()
    if (registration.waiting || registration.installing) return 'available'
    return 'none'
  } catch {
    return 'error'
  }
}
