import { afterEach, expect, jest, test } from '@jest/globals'
import { loadStatisticsVisibility, saveStatisticsVisibility } from './visibility'

afterEach(() => {
  jest.restoreAllMocks()
  window.localStorage.clear()
})

test('a fresh profile shows the bar', () => {
  expect(loadStatisticsVisibility()).toBe(true)
})

test('both visibility choices survive loading a new window', () => {
  saveStatisticsVisibility(false)
  expect(loadStatisticsVisibility()).toBe(false)
  saveStatisticsVisibility(true)
  expect(loadStatisticsVisibility()).toBe(true)
})

test('an unrecognized preference falls back to visible', () => {
  window.localStorage.setItem('statisticsBarVisible', 'invalid')
  expect(loadStatisticsVisibility()).toBe(true)
})

test('unavailable storage does not prevent opening or toggling the bar', () => {
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Unavailable') })
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Unavailable') })
  expect(loadStatisticsVisibility()).toBe(true)
  expect(() => saveStatisticsVisibility(false)).not.toThrow()
})
