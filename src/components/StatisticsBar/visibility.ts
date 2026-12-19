const key = 'statisticsBarVisible'

export const loadStatisticsVisibility = (): boolean => {
  try {
    return window.localStorage.getItem(key) !== 'false'
  } catch {
    return true
  }
}

export const saveStatisticsVisibility = (visible: boolean): void => {
  try {
    window.localStorage.setItem(key, String(visible))
  } catch {
    // The current window still works when storage is unavailable.
  }
}
