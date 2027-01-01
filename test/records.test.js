import {it, expect, vi} from 'vitest'
import {displayName, loadRecord, loadSources} from '../src/records.js'

it('uses the formatted name when available and otherwise the primary name', () => {
  const person = {
    primary_name: {first_name: 'Ada', surname_list: [{surname: 'Hill'}]},
  }
  expect(displayName(person)).toBe('Ada Hill')
  expect(
    displayName({...person, profile: {name_given: 'A.', name_surname: 'Hill'}})
  ).toBe('A. Hill')
})

it.each([
  ['person', 'people'],
  ['family', 'families'],
])('loads linked records for a %s', async (type, endpoint) => {
  const record = {handle: 'A/B', extended: {events: [], media: []}}
  const api = {i18n: {lang: 'uk'}, apiGet: vi.fn(async () => ({data: record}))}
  expect(await loadRecord(api, type, record.handle, true)).toBe(record)
  expect(api.apiGet).toHaveBeenCalledWith(
    `/api/${endpoint}/A%2FB?profile=all&extend=all&locale=uk`
  )
})

it('loads the family data required by the native picker for an off-chart selection', async () => {
  const api = {apiGet: vi.fn(async () => ({data: {handle: 'A'}}))}
  await loadRecord(api, 'person', 'A')
  expect(api.apiGet).toHaveBeenCalledWith(
    expect.stringContaining(
      'extend=primary_parent_family,parent_family_list,family_list'
    )
  )
})

it('rejects a mismatched person or failed request before opening the picker', async () => {
  const api = {
    apiGet: vi
      .fn()
      .mockResolvedValueOnce({data: {handle: 'B'}})
      .mockResolvedValueOnce({error: 'Unavailable'}),
  }
  await expect(loadRecord(api, 'person', 'A')).rejects.toThrow(
    'Record unavailable'
  )
  await expect(loadRecord(api, 'person', 'A')).rejects.toThrow('Unavailable')
})

it('loads unique source handles in batches and preserves citation order', async () => {
  const apiGet = vi.fn(async url => ({
    data: new URL(url, 'http://localhost').searchParams
      .get('handles')
      .split(',')
      .reverse()
      .filter(h => h !== 'private')
      .map(handle => ({handle, gramps_id: 'S' + handle})),
  }))
  const handles = Array.from({length: 81}, (_, i) => 'h' + i)
  const citations = [...handles, 'h0', null, 'private'].map(source_handle => ({
    source_handle,
  }))
  const sources = await loadSources({apiGet}, citations, () => true)
  expect(apiGet).toHaveBeenCalledTimes(2)
  expect(sources.map(s => s.handle)).toEqual(handles)
})
