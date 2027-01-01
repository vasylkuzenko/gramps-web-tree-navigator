// Gramps routes plugin/<key>/<view> and exposes one more path segment.
// Keep IDs within that segment, even for installations using custom ID formats.
// The host decodes percent escapes on reload but not during in-app navigation.
function encodeId(id) {
  return encodeURIComponent(id)
    .replace(/[!~.]/g, c => '%' + c.charCodeAt(0).toString(16))
    .replaceAll('%', '!')
}
const decodeId = value => decodeURIComponent(value.replaceAll('!', '%'))

export function navigatorPath(focus, selected) {
  const parts = [encodeId(focus)]
  if (selected?.id) parts.push(selected.type, encodeId(selected.id))
  return 'plugin/tree-navigator/browse/' + parts.join('~')
}

export function readRoute(segment) {
  if (!segment) return {}
  const [focus, type, id, extra] = segment.split('~')
  try {
    if (!focus || extra !== undefined) return {}
    if (id && ['person', 'family'].includes(type))
      return {focus: decodeId(focus), type, id: decodeId(id)}
    return {focus: decodeId(focus)}
  } catch {
    return {}
  }
}
