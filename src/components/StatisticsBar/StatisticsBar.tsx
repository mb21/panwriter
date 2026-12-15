import { useEffect, useMemo, useState } from 'react'
import { analyzeDocument, DocumentStatistics, getSelectionStatistics, TextRange, TextStatistics } from '../../statistics/textStatistics'
import './StatisticsBar.css'

interface Props {
  markdown: string;
  ranges: readonly TextRange[];
}

const counts = (statistics: TextStatistics) =>
  `${statistics.words.toLocaleString()} ${statistics.words === 1 ? 'word' : 'words'} · `
  + `${statistics.characters.toLocaleString()} ${statistics.characters === 1 ? 'character' : 'characters'}`

const details = (statistics: TextStatistics) =>
  `${statistics.charactersWithoutWhitespace.toLocaleString()} characters without whitespace; `
  + `${statistics.sentences.toLocaleString()} sentences; ${statistics.paragraphs.toLocaleString()} paragraphs`

export const StatisticsBar = ({ markdown, ranges }: Props) => {
  const [analysis, setAnalysis] = useState<{ markdown: string; document: DocumentStatistics }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setAnalysis({ markdown, document: analyzeDocument(markdown) })
        setFailed(false)
      } catch {
        // A parser/plugin error must never interrupt editing or discard source.
        setFailed(true)
      }
    }, 120)
    return () => clearTimeout(timer)
  }, [markdown])

  const selection = useMemo(() => analysis?.markdown === markdown && ranges.some(range => range.from !== range.to)
    ? getSelectionStatistics(analysis.document, ranges, markdown.length)
    : undefined, [analysis, markdown, ranges])

  return (
    <div className='statisticsbar' role='group' aria-label='Text statistics' aria-busy={!failed && analysis?.markdown !== markdown}>
      { failed ? 'Statistics unavailable' : analysis ? <>
        <span tabIndex={0} title={details(analysis.document.statistics)}
          aria-label={`Document: ${counts(analysis.document.statistics)}; ${details(analysis.document.statistics)}`}>
          {counts(analysis.document.statistics)}
        </span>
        { selection ? <span tabIndex={0} title={details(selection)} aria-label={`Selected: ${counts(selection)}; ${details(selection)}`}>
          Selected: {counts(selection)}
        </span> : null }
      </> : 'Calculating…' }
    </div>
  )
}
