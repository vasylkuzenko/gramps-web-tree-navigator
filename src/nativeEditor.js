// Only the full object views own the edit:action handler, form dialogs and reload.
// They are registered by Gramps Web but are outside the public SDK. Keep this
// optional integration in one place and never import the host implementation.
import {keyed} from 'lit/directives/keyed.js'
import {html, unsafeStatic} from 'lit/static-html.js'

const tags = new Map([
  ['person', 'grampsjs-view-person'],
  ['family', 'grampsjs-view-family'],
  ['event', 'grampsjs-view-event'],
  ['media', 'grampsjs-view-media'],
  ['source', 'grampsjs-view-source'],
])

export function canEmbed(selection) {
  const tag = tags.get(selection?.type)
  return Boolean(tag && selection.id && customElements.get(tag))
}

export function nativeEditor(selection, appState) {
  if (!canEmbed(selection)) return null
  const {type, id, handle} = selection
  const edit = Boolean(appState.permissions?.canEdit)
  // Tags come only from the fixed list above. Never reuse an editor instance
  // with an outstanding request or open dialog for another record.
  const tag = unsafeStatic(tags.get(type))
  return keyed(
    [type, handle, id, edit].join(':'),
    html`
    <${tag} class="native-editor" active .edit=${edit} .grampsId=${id}
      .appState=${appState} .dbInfo=${appState.dbInfo ?? {}}></${tag}>
  `
  )
}

const pickerTag = 'grampsjs-tree-chart-add-person'

export function canUsePicker(appState) {
  return Boolean(
    appState.permissions?.canEdit &&
      typeof customElements.get(pickerTag)?.prototype.open === 'function'
  )
}

export function relativePicker(appState) {
  if (!canUsePicker(appState)) return null
  return html`<grampsjs-tree-chart-add-person
    .appState=${appState}
  ></grampsjs-tree-chart-add-person>`
}

export function canPreviewMedia() {
  return (
    typeof customElements.get('grampsjs-view-media-lightbox')?.prototype
      .open === 'function'
  )
}
