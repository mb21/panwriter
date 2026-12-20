import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import * as statistics from '../../statistics/textStatistics'
import { StatisticsBar } from './StatisticsBar'

let container: HTMLDivElement
beforeEach(() => {
  jest.useFakeTimers()
  const reportError = console.error
  jest.spyOn(console, 'error').mockImplementation((...args) => {
    // Match the existing application's ReactDOM API without repeating its
    // known React 18 migration warning. All other errors remain visible.
    if (String(args[0]).startsWith('Warning: ReactDOM.render is no longer supported')) return
    reportError(...args)
  })
  container = document.createElement('div')
  document.body.appendChild(container)
})
afterEach(() => {
  act(() => { ReactDOM.unmountComponentAtNode(container) })
  container.remove()
  jest.useRealTimers()
  jest.restoreAllMocks()
})

const render = (markdown: string, ranges: statistics.TextRange[] = []) => {
  // ReactDOM needs act; this is not a Testing Library render helper.
  // eslint-disable-next-line testing-library/no-unnecessary-act
  act(() => { ReactDOM.render(<StatisticsBar markdown={markdown} ranges={ranges} />, container) })
}
const flush = () => act(() => { jest.advanceTimersByTime(120) })

test('debounces edits and analyzes only the latest document', () => {
  const analyze = jest.spyOn(statistics, 'analyzeDocument')
  render('First')
  render('First second')
  expect(analyze).not.toHaveBeenCalled()
  flush()
  expect(analyze).toHaveBeenCalledTimes(1)
  expect(analyze).toHaveBeenCalledWith('First second')
  expect(container.textContent).toBe('2 words · 12 characters')
  expect(container.querySelector('span')?.getAttribute('title')).toContain('11 characters without whitespace')
})

test('selection changes reuse parsed prose and clear immediately on collapse', () => {
  const analyze = jest.spyOn(statistics, 'analyzeDocument')
  render('One **two**')
  flush()
  render('One **two**', [{ from: 6, to: 9 }])
  expect(container.textContent).toContain('Selected: 1 word · 3 characters')
  expect(analyze).toHaveBeenCalledTimes(1)
  render('One **two**', [{ from: 0, to: 0 }])
  expect(container.textContent).not.toContain('Selected:')
})

test('document replacement never displays stale selection statistics', () => {
  render('First document', [{ from: 0, to: 5 }])
  flush()
  expect(container.textContent).toContain('Selected:')
  render('New', [])
  expect(container.textContent).not.toContain('Selected:')
  expect(container.firstElementChild?.getAttribute('aria-busy')).toBe('true')
  flush()
  expect(container.textContent).toBe('1 word · 3 characters')
})

test('empty documents and source-only selections display zero counts', () => {
  render('')
  flush()
  expect(container.textContent).toBe('0 words · 0 characters')
  render('**Word**', [{ from: 0, to: 2 }])
  flush()
  expect(container.textContent).toContain('Selected: 0 words · 0 characters')
})

test('pending analysis is cancelled on unmount', () => {
  const analyze = jest.spyOn(statistics, 'analyzeDocument')
  render('Pending')
  act(() => { ReactDOM.unmountComponentAtNode(container) })
  flush()
  expect(analyze).not.toHaveBeenCalled()
})

test('a parser error cannot interrupt editing and the next edit recovers', () => {
  jest.spyOn(statistics, 'analyzeDocument').mockImplementationOnce(() => { throw new Error('Plugin failure') })
  render('Broken')
  flush()
  expect(container.textContent).toBe('Statistics unavailable')
  render('Recovered')
  flush()
  expect(container.textContent).toBe('1 word · 9 characters')
})
