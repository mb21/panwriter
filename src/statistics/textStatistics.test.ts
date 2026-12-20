import { expect, test } from '@jest/globals'
import { analyzeDocument, getSelectionStatistics, getTextStatistics, mergeRanges } from './textStatistics'

test('counts words, Unicode code points, sentences, and readable blocks', () => {
  expect(getTextStatistics('Hello world! How are you?\n\nFine.')).toEqual({
    words: 6, characters: 32, charactersWithoutWhitespace: 26, sentences: 3, paragraphs: 2
  })
})

test.each(['', ' \t\n\n', '---\n---\n', '```ts\nconst hidden = 123\n```', '$$x + y$$'])('empty prose has zero counts: %s', markdown => {
  expect(getTextStatistics(markdown)).toEqual({
    words: 0, characters: 0, charactersWithoutWhitespace: 0, sentences: 0, paragraphs: 0
  })
})

test('strips YAML, code fences, math, markup, and link destinations', () => {
  const md = '---\ntitle: Hidden title\n---\n# Hello **world**\n\n- [Visible label](https://hidden.test/path "hidden title")\n- _More_ text $x + y$\n\n```js\nhidden code\n```\n\n$$\nhidden math\n$$'
  const document = analyzeDocument(md)
  expect(document.blocks.map(block => block.text)).toEqual(['Hello world', 'Visible label', 'More text'])
  expect(document.statistics.words).toBe(6)
  expect(document.statistics.paragraphs).toBe(3)
})

test('reference links, escaped punctuation, and entities are readable text', () => {
  const md = '[Visible **label**][id] &amp; \\*literal\\*.\n\n[id]: https://hidden.test "Title"'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual(['Visible label & *literal*.'])
  expect(getTextStatistics(md).words).toBe(3)
})

test('handles nested emphasis, strikethrough, attributes, and task lists', () => {
  const md = '***Nested text*** and ~~old~~.\n\n- [x] Finished\n- [ ] Pending\n\n# Title {.hidden}'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual([
    'Nested text and old.', 'Finished', 'Pending', 'Title'
  ])
})

test('Unicode, contractions, and hyphenated words retain their word boundaries', () => {
  expect(getTextStatistics("Café café don't can’t well-known non‑breaking 中文 日本語 📝").words).toBe(8)
  expect(getTextStatistics('é📝é')).toMatchObject({ characters: 4, charactersWithoutWhitespace: 4 })
  expect(getTextStatistics('One\u00a0two\tthree\nfour')).toMatchObject({ words: 4, charactersWithoutWhitespace: 15 })
})

test('sentence boundaries include Unicode punctuation and trailing prose', () => {
  expect(getTextStatistics('Hello?! Yes! Next. Last fragment').sentences).toBe(4)
  expect(getTextStatistics('Hello?! Yes… Next. Last fragment').sentences).toBe(3)
  expect(getTextStatistics('你好。再见！').sentences).toBe(2)
  expect(getTextStatistics('... ! ?').sentences).toBe(0)
})

test('paragraphs follow readable Markdown blocks and soft line breaks stay together', () => {
  const document = analyzeDocument('First line\nsecond line.\n\n> Quoted text.\n\n    hidden code\n\n---\n')
  expect(document.blocks.map(block => block.text)).toEqual(['First line second line.', 'Quoted text.'])
  expect(document.statistics.paragraphs).toBe(2)
})

test('inline code is readable; images and HTML blocks do not contribute', () => {
  const md = 'Use `inline code`. ![hidden image](image.png)\n\n<div>hidden block</div>'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual(['Use inline code.'])
})

const selected = (markdown: string, text: string) => {
  const from = markdown.indexOf(text)
  expect(from).toBeGreaterThanOrEqual(0)
  return getSelectionStatistics(analyzeDocument(markdown), [{ from, to: from + text.length }], markdown.length)
}

test('selections count readable labels without counting destinations or formatting', () => {
  const md = '# A **bold** [visible label](https://hidden.test) end.'
  expect(selected(md, 'visible label')).toMatchObject({ words: 2, characters: 13 })
  expect(selected(md, 'https://hidden.test')).toMatchObject({ words: 0, characters: 0 })
  expect(selected(md, '**')).toMatchObject({ words: 0, characters: 0 })
  expect(selected(md, 'bold')).toMatchObject({ words: 1, characters: 4 })
})

test('selections inside front matter, fences, and math remain excluded in context', () => {
  const md = '---\ntitle: Secret\n---\nVisible $hidden_math$.\n\n```txt\nhidden code\n```'
  for (const text of ['Secret', 'hidden_math', 'hidden code']) {
    expect(selected(md, text)).toMatchObject({ words: 0, characters: 0 })
  }
})

test('multiple selections union overlapping, duplicate, reversed, and adjacent ranges', () => {
  const md = 'Alpha beta gamma delta'
  const ranges = [{ from: 0, to: 10 }, { from: 6, to: 16 }, { from: 10, to: 0 }, { from: 17, to: 22 }]
  expect(getSelectionStatistics(analyzeDocument(md), ranges, md.length)).toMatchObject({ words: 4, characters: 21 })
  expect(ranges[2]).toEqual({ from: 10, to: 0 })
  expect(mergeRanges([{ from: -5, to: 2 }, { from: 2, to: 99 }], 4)).toEqual([{ from: 0, to: 4 }])
})

test('disjoint fragments do not invent characters or join separate words', () => {
  const md = 'Alpha beta'
  expect(getSelectionStatistics(analyzeDocument(md), [{ from: 0, to: 2 }, { from: 6, to: 8 }], md.length))
    .toMatchObject({ words: 2, characters: 4 })
})

test('empty ranges and empty documents have no selection statistics', () => {
  for (const md of ['', 'Alpha']) {
    const document = analyzeDocument(md)
    expect(getSelectionStatistics(document, [], md.length)).toEqual(getTextStatistics(''))
    expect(getSelectionStatistics(document, [{ from: 0, to: 0 }], md.length)).toEqual(getTextStatistics(''))
  }
})

test('selection positions remain correct for CRLF, list markers, and decoded entities', () => {
  const md = '---\r\ntitle: Hidden\r\n---\r\n# Heading\r\n\r\n- [x] Café 📝 &amp; end.\r\n- Second item'
  expect(selected(md, 'Café 📝')).toMatchObject({ words: 1, characters: 6 })
  expect(selected(md, '&amp;')).toMatchObject({ words: 0, characters: 1 })
  expect(selected(md, 'Second item')).toMatchObject({ words: 2, characters: 11 })
})

test('selecting the entire document agrees with its document statistics', () => {
  const md = '# Heading\n\nOne **bold** paragraph\nand a [link](url).\n\n- [x] Done\n- Next'
  const document = analyzeDocument(md)
  expect(getSelectionStatistics(document, [{ from: 0, to: md.length }], md.length)).toEqual(document.statistics)
})

test('omitting math does not join adjacent prose words', () => {
  const md = 'Before$x$after'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual(['Before after'])
  expect(selected(md, '$x$')).toMatchObject({ characters: 0, words: 0 })
  expect(selected(md, md)).toEqual(getTextStatistics(md))
})

test('TeX bracket math is excluded using the existing math plugin', () => {
  const md = 'Visible \\(hidden + math\\) prose.\n\n\\[\nhidden block math\n\\]'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual(['Visible prose.'])
  expect(selected(md, 'hidden + math')).toMatchObject({ words: 0, characters: 0 })
})

test('Pandoc footnotes, spans, and scripts retain readable text', () => {
  const md = 'H~2~O and [visible text]{.class}. A note[^id]. Inline^[Another note].\n\n[^id]: Footnote body.'
  const document = analyzeDocument(md)
  expect(document.statistics.words).toBe(11)
  expect(selected(md, 'Footnote body')).toMatchObject({ words: 2, characters: 13 })
  expect(selected(md, 'Another note')).toMatchObject({ words: 2, characters: 12 })
})

test('tables include readable cell text and exclude markup and destinations', () => {
  const md = '| Name | Value |\n| --- | --- |\n| [Label](url) | **Bold** |'
  expect(analyzeDocument(md).blocks.map(block => block.text)).toEqual(['Name', 'Value', 'Label', 'Bold'])
  expect(selected(md, 'Label')).toMatchObject({ words: 1, characters: 5 })
})

test('partial decoded entities and emoji are counted once', () => {
  const md = '&amp; 📝'
  const document = analyzeDocument(md)
  expect(getSelectionStatistics(document, [{ from: 0, to: 1 }, { from: 3, to: 4 }], md.length).characters).toBe(1)
  expect(selected(md, '📝').characters).toBe(1)
})

test('nested and unfinished Markdown remain editable without throwing', () => {
  for (const md of ['**unfinished', '[label](unfinished', '``code', '---\ntitle: Draft', '> - **deep _text_**', '\u0000 replacement']) {
    expect(() => analyzeDocument(md)).not.toThrow()
  }
})

test.each([
  '> - First **bold** line\n>   continued text\n> - Second item',
  '# Title {.class}\n\n[A visible span]{.class} &amp; &#x1f4dd;.',
  '- [x] Done\n\n  Next paragraph\n\n- [ ] Next item',
  'A reference[^a]. Inline^[Another note].\n\n[^a]: Footnote text.',
  'Math $x+y$ and `inline code`, then [**link**](path_(1)).',
  '| A | B |\n| --- | --- |\n| One | Two |'
])('source maps remain bounded and full selection matches the document: %s', md => {
  const document = analyzeDocument(md)
  for (const block of document.blocks) {
    expect(block.source).toHaveLength(block.text.length)
    for (const range of block.source) {
      expect(Number.isFinite(range.from) && Number.isFinite(range.to)).toBe(true)
      expect(range.from).toBeGreaterThanOrEqual(0)
      expect(range.to).toBeLessThanOrEqual(md.length)
    }
  }
  expect(getSelectionStatistics(document, [{ from: 0, to: md.length }], md.length)).toEqual(document.statistics)
})

test('opening horizontal rule and malformed metadata do not swallow prose selections', () => {
  const markdown = '---\n\n## title: "Test" author: "Test"\n\n# Heading\n\nThe southern extremity of Patagonia.\n\n---\n\nMore prose.'
  const document = analyzeDocument(markdown)
  const from = markdown.indexOf('The southern')
  expect(document.blocks.some(block => block.text.includes('The southern'))).toBe(true)
  expect(getSelectionStatistics(document, [{ from, to: from + 12 }], markdown.length).words).toBe(2)
})
