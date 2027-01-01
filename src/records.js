export function displayName(person) {
  const profile = person?.profile ?? person
  return (
    [profile?.name_given, profile?.name_surname].filter(Boolean).join(' ') ||
    [
      person?.primary_name?.first_name,
      ...(person?.primary_name?.surname_list ?? []).map(s => s.surname),
    ]
      .filter(Boolean)
      .join(' ') ||
    person?.gramps_id ||
    '…'
  )
}

export async function loadRecord(api, type, handle, includeLinks = false) {
  const extend = includeLinks
    ? 'all'
    : type === 'person'
    ? 'primary_parent_family,parent_family_list,family_list,event_ref_list'
    : 'event_ref_list'
  const locale = encodeURIComponent(api.i18n?.lang || 'en')
  const endpoint = type === 'person' ? 'people' : 'families'
  const result = await api.apiGet(
    `/api/${endpoint}/${encodeURIComponent(
      handle
    )}?profile=all&extend=${extend}&locale=${locale}`
  )
  if (!result || result.error)
    throw new Error(result?.error || 'Request failed')
  if (!result.data || result.data.handle !== handle)
    throw new Error('Record unavailable')
  return result.data
}

// A person or family can cite several pages of the same source.
export async function loadSources(api, citations, current) {
  const handles = [
    ...new Set(citations.map(c => c?.source_handle).filter(Boolean)),
  ]
  const sources = new Map()
  for (let i = 0; i < handles.length && current(); i += 80) {
    const batch = handles
      .slice(i, i + 80)
      .map(encodeURIComponent)
      .join(',')
    const result = await api.apiGet(
      '/api/sources/?keys=handle,gramps_id,title,media_list&handles=' + batch
    )
    if (result.error || !Array.isArray(result.data))
      throw new Error(result.error || 'Request failed')
    for (const source of result.data)
      if (source?.gramps_id) sources.set(source.handle, source)
  }
  return handles.map(h => sources.get(h)).filter(Boolean)
}
