// Keeps the screen on for the wall screen. The browser drops the lock whenever the page is hidden,
// so it is asked again each time the page is shown; some browsers grant it only after a tap — retry().
export type Awake = 'on' | 'off' | 'unsupported'

export function keepScreenOn(onChange: (a: Awake) => void): { retry: () => void; stop: () => void } {
  if (!('wakeLock' in navigator)) {
    onChange('unsupported')
    return { retry: () => {}, stop: () => {} }
  }
  let lock: WakeLockSentinel | null = null
  let asking = false
  let stopped = false

  async function ask() {
    if (stopped || lock || asking || document.visibilityState !== 'visible') return
    asking = true
    try {
      const got = await navigator.wakeLock.request('screen')
      if (stopped) return void got.release()
      lock = got
      got.addEventListener('release', () => {
        lock = null
        if (!stopped) onChange('off')
      })
      onChange('on')
    } catch {
      onChange('off')
    } finally {
      asking = false
    }
  }
  const onShow = () => void ask()

  void ask()
  document.addEventListener('visibilitychange', onShow)
  return {
    retry: onShow,
    stop() {
      stopped = true
      document.removeEventListener('visibilitychange', onShow)
      void lock?.release()
    },
  }
}
