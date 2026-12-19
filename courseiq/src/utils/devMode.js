// Developer mode: uploads return a sample course instead of calling the server.
export function isDevMode() {
  try { return localStorage.getItem('courseiq_dev_mode') === 'true' } catch { return false }
}

export function setDevMode(val) {
  try { localStorage.setItem('courseiq_dev_mode', val ? 'true' : 'false') } catch {}
}
