// Developer mode: uploads return a sample course instead of calling the server.
const KEY = 'courseiq_dev_mode'
export const isDevMode = () => localStorage.getItem(KEY) === 'true'
export const setDevMode = (on: boolean) => localStorage.setItem(KEY, String(on))
