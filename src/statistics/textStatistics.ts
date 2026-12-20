import markdownIt from 'markdown-it'
import markdownItPandoc from 'markdown-it-pandoc'
import Token from 'markdown-it/lib/token'
import ParserInline from 'markdown-it/lib/parser_inline'
import { load as loadYaml } from 'js-yaml'

export interface TextStatistics {
  words: number;
  characters: number;
  charactersWithoutWhitespace: number;
  sentences: number;
  paragraphs: number;
}

/** UTF-16 source offsets, matching CodeMirror's indexFromPos (end exclusive). */
export interface TextRange {
  from: number;
  to: number;
}

interface MappedText {
  text: string;
  source: (TextRange & { separator?: boolean })[];
}

export interface DocumentStatistics {
  statistics: TextStatistics;
  blocks: MappedText[];
}

const wordPattern = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu
const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
const words = (text: string) => (text.match(wordPattern) || []).length

const countText = (blocks: string[]): TextStatistics => {
  const text = blocks.join('\n\n')
  return {
    words: words(text),
    characters: Array.from(text).length,
    charactersWithoutWhitespace: Array.from(text.replace(/\s/gu, '')).length,
    sentences: blocks.reduce((count, block) => count + Array.from(sentenceSegmenter.segment(block))
      .filter(segment => words(segment.segment) > 0).length, 0),
    paragraphs: blocks.filter(block => block.trim().length > 0).length
  }
}

// Keep preview render hooks, image rewriting, and HTML rendering out of analysis.
const parser = markdownItPandoc(markdownIt({ html: true })) as markdownIt
// Reuse the already-installed math plugin for TeX bracket delimiters as well.
parser.use(require('markdown-it-texmath'), { delimiters: 'brackets' })
parser.core.ruler.before('inline', 'statistics_source', state => {
  for (const token of state.tokens) {
    if (token.type === 'inline') token.meta = token.content
  }
  return true
})

/*
 * Retain source positions while using the existing inline rules. The tokenizing
 * loop follows markdown-it. Text is flushed per rule so entity/escape
 * positions survive.
 * This parser is private to statistics; preview parsing is never modified.
 *
 * Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
parser.inline.tokenize = state => {
  const rules = parser.inline.ruler.getRules('')
  while (state.pos < state.posMax) {
    const start = state.pos
    const firstToken = state.tokens.length
    const matched = state.level < ((parser.options as { maxNesting?: number }).maxNesting ?? 20)
      && rules.some(rule => rule(state, false))
    if (!matched) state.pending += state.src[state.pos++]
    if (state.pending) state.pushPending()
    state.tokens_meta.length = state.tokens.length

    let cursor = start
    for (const token of state.tokens.slice(firstToken)) {
      if (token.meta) continue
      if (token.type.startsWith('math_')) {
        token.meta = { text: ' ', source: [{ from: start, to: state.pos, separator: true }] } as MappedText
        continue
      }
      if (token.type === 'softbreak' || token.type === 'hardbreak') {
        token.meta = { text: ' ', source: [{ from: start, to: state.pos }] } as MappedText
      }
      if (!token.content) continue
      const found = state.src.indexOf(token.content, cursor)
      const exact = found >= cursor && found + token.content.length <= state.pos
      const source = Array.from({ length: token.content.length }, (_, i) => exact
        ? { from: found + i, to: found + i + 1 }
        : { from: start, to: state.pos })
      token.meta = { text: token.content, source } as MappedText
      if (exact) cursor = found + token.content.length
    }
  }
}

// The stock collapse rule merges token content; merge its position map as well.
// Import the rule directly: production minifiers do not preserve function names.
const collapse = require('markdown-it/lib/rules_inline/text_collapse') as ParserInline.RuleInline2
parser.inline.ruler2.at('text_collapse', state => {
  let text = ''
  let source: TextRange[] = []
  for (const token of state.tokens) {
    if (token.type === 'text') {
      for (const range of tokenSource(token)) source.push(range)
      text += token.content
      token.meta = { text, source } as MappedText
    } else {
      text = ''
      source = []
    }
  }
  return collapse(state)
})

const tokenSource = (token: Token): TextRange[] => {
  const mapped = token.meta as MappedText | null
  if (!mapped) return []
  // Plugins can trim text, e.g. task-list checkboxes or Pandoc attributes.
  const start = mapped.text.indexOf(token.content)
  return mapped.source.slice(Math.max(0, start), Math.max(0, start) + token.content.length)
}

/** Clamp, sort, and union ranges without mutating caller-owned selections. */
export const mergeRanges = (ranges: readonly TextRange[], length: number): TextRange[] => {
  const sorted = ranges.filter(range => Number.isFinite(range.from) && Number.isFinite(range.to))
    .map(({ from, to }) => ({
      from: Math.max(0, Math.min(length, Math.min(from, to))),
      to: Math.max(0, Math.min(length, Math.max(from, to)))
    }))
    .filter(range => range.to > range.from)
    .sort((a, b) => a.from - b.from || a.to - b.to)
  const merged: TextRange[] = []
  for (const range of sorted) {
    const last = merged[merged.length - 1]
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else merged.push({ ...range })
  }
  return merged
}

/** Analyze once per document revision; selections reuse these mapped prose blocks. */
export const analyzeDocument = (markdown: string): DocumentStatistics => {
  const frontMatter = /^(?:\uFEFF)?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(markdown)
  let offset = 0
  if (frontMatter) {
    try {
      const yaml = frontMatter[0].replace(/^(?:\uFEFF)?---[^\n]*\n/, '').replace(/(?:---|\.\.\.)[ \t]*(?:\r?\n)?$/, '')
      const data = loadYaml(yaml)
      // An opening horizontal rule is not enough to identify metadata. Only
      // valid YAML mappings (or empty headers) are front matter.
      if (data == null || (typeof data === 'object' && !Array.isArray(data))) offset = frontMatter[0].length
    } catch {
      // Malformed front matter remains readable Markdown, including selections.
    }
  }
  let body = ''
  const positions: number[] = []
  for (let i = offset; i < markdown.length; i++) {
    positions.push(i)
    body += markdown[i] === '\r' ? '\n' : markdown[i]
    if (markdown[i] === '\r' && markdown[i + 1] === '\n') i++
  }
  positions.push(markdown.length)
  const lineStarts = [0]
  for (let i = 0; i < body.length; i++) if (body[i] === '\n') lineStarts.push(i + 1)
  const tokens = parser.parse(body, {})
  const blocks: MappedText[] = []
  let cursor = 0
  for (const token of tokens) {
    if (token.type !== 'inline' || !token.children) continue
    // Block token contents have list/heading/blockquote prefixes removed. Align
    // each content line to its original source line, retaining UTF-16 offsets.
    let line = token.map ? token.map[0] : undefined
    const source: number[] = []
    for (const content of (typeof token.meta === 'string' ? token.meta : token.content).split('\n')) {
      const start = line === undefined ? cursor : lineStarts[line] ?? cursor
      let found = body.indexOf(content, start)
      if (found < 0) found = body.indexOf(content)
      if (found < 0) found = start
      for (let i = 0; i < content.length; i++) source.push(found + i)
      source.push(found + content.length)
      cursor = found + content.length
      if (line !== undefined) line++
    }
    const block: MappedText = { text: '', source: [] }
    for (const child of token.children) {
      if (child.type === 'text' || child.type === 'code_inline') {
        const ranges = tokenSource(child)
        for (let i = 0; i < child.content.length; i++) {
          const range = ranges[i]
          if (!range) continue
          block.text += child.content[i]
          const from = positions[source[range.from]]
          const to = positions[(source[range.to - 1] ?? source[range.from]) + 1]
          block.source.push({ from, to })
        }
      } else if (child.type === 'softbreak' || child.type === 'hardbreak' || child.type.startsWith('math_')) {
        const range = (child.meta as MappedText).source[0]
        const from = positions[source[range.from]]
        const to = positions[(source[range.to - 1] ?? source[range.from]) + 1]
        block.text += ' '
        block.source.push({ from, to, separator: range.separator })
      }
    }
    // Normalize presentation whitespace, excluding indentation and trailing spaces.
    const normalized: MappedText = { text: '', source: [] }
    for (let i = 0; i < block.text.length; i++) {
      const space = /\s/u.test(block.text[i])
      if (space && (!normalized.text || normalized.text.endsWith(' '))) continue
      normalized.text += space ? ' ' : block.text[i]
      normalized.source.push(block.source[i])
    }
    if (normalized.text.endsWith(' ')) {
      normalized.text = normalized.text.slice(0, -1)
      normalized.source.pop()
    }
    if (normalized.text) blocks.push(normalized)
  }
  return { statistics: countText(blocks.map(block => block.text)), blocks }
}

export const getTextStatistics = (markdown: string): TextStatistics => analyzeDocument(markdown).statistics

/** Empty carets have zero counts. Disjoint selections are counted independently. */
export const getSelectionStatistics = (
  document: DocumentStatistics, ranges: readonly TextRange[], length: number
): TextStatistics => {
  const totals = countText([])
  const merged = mergeRanges(ranges, length)
  if (!merged.length) return totals
  const selected: string[][] = merged.map(() => [])
  for (const block of document.blocks) {
    const fragments = new Map<number, string[]>()
    let i = 0
    for (const character of block.text) {
      const from = block.source[i].from
      const to = block.source[i + character.length - 1].to
      // Locate the first intersecting selection, once per visible code point.
      // This also avoids counting one decoded entity in two disjoint ranges.
      let low = 0
      let high = merged.length
      while (low < high) {
        const mid = (low + high) >>> 1
        if (merged[mid].to <= from) low = mid + 1
        else high = mid
      }
      const range = merged[low]
      if (range && range.from < to && (!block.source[i].separator || (range.from < from && range.to > to))) {
        if (!fragments.has(low)) fragments.set(low, [])
        fragments.get(low)!.push(character)
      }
      i += character.length
    }
    for (const [index, characters] of fragments) selected[index].push(characters.join(''))
  }
  for (const blocks of selected) {
    const result = countText(blocks)
    for (const key of Object.keys(totals) as (keyof TextStatistics)[]) totals[key] += result[key]
  }
  return totals
}
