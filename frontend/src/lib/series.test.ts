import { describe, expect, it } from 'vitest'
import { axesFor, linesFor, seriesOf } from './series'

const s = (id: string, units?: string) => ({ logUri: 'homey:device:x', logId: id, title: id, units })

describe('seriesOf', () => {
  it('turns the legacy single log into one series', () => {
    expect(seriesOf({ logUri: 'u', logId: 'i', logTitle: 'P1', units: 'W' })).toEqual([{ logUri: 'u', logId: 'i', title: 'P1', units: 'W' }])
  })
  it('falls back to the legacy log when series is empty', () => {
    expect(seriesOf({ series: [], logUri: 'u', logId: 'i' })).toEqual([{ logUri: 'u', logId: 'i', title: 'i', units: undefined }])
  })
  it('uses series when present', () => expect(seriesOf({ series: [s('a'), s('b')], logUri: 'u', logId: 'i' })).toHaveLength(2))
  it('nothing configured', () => expect(seriesOf({})).toEqual([]))
})

describe('axesFor', () => {
  it('one unit', () => expect(axesFor([s('a', 'W'), s('b', 'W')])).toEqual({ left: 'W', right: null }))
  it('two units', () => expect(axesFor([s('a', 'W'), s('b', 'kWh')])).toEqual({ left: 'W', right: 'kWh' }))
  it('three units is an error', () =>
    expect(axesFor([s('a', 'W'), s('b', 'kWh'), s('c', '°C')])).toEqual({ error: 'Maximaal twee eenheden per grafiek' }))
  it('no units', () => expect(axesFor([s('a')])).toEqual({ left: null, right: null }))
})

describe('linesFor', () => {
  const pts = (v: number) => [{ t: '2026-12-05T10:00:00Z', v }, { t: '2026-12-05T11:00:00Z', v: null }]
  it('drops nulls per line', () => expect(linesFor([s('a'), s('b')], [pts(1), pts(2)])).toEqual([[{ t: '2026-12-05T10:00:00Z', v: 1 }], [{ t: '2026-12-05T10:00:00Z', v: 2 }]]))
  it('ignores data fetched for a different number of lines (just after editing)', () =>
    expect(linesFor([s('a'), s('b')], [pts(1), pts(2), pts(3)])).toBeNull())
  it('no data yet', () => expect(linesFor([s('a')], undefined)).toBeNull())
})
