// Load exactly the same elements as GrampsjsPages. No live API or user data.
import 'gramps-host/components/GrampsjsTreeChartAddPerson.js'
import {render} from 'lit'
import {relativePicker} from '../../src/nativeEditor.js'
import {expect, it, vi, afterEach} from 'vitest'
import 'gramps-host/views/GrampsjsViewEvent.js'
import 'gramps-host/components/GrampsjsObjectPreview.js'
import 'gramps-host/views/GrampsjsViewMedia.js'
import 'gramps-host/views/GrampsjsViewSource.js'
import 'gramps-host/views/GrampsjsViewPerson.js'
import 'gramps-host/views/GrampsjsViewFamily.js'
import '../../src/panel.js'
afterEach(() => document.body.replaceChildren())
const selection = (type, id) => ({type, id, handle: 'h' + id})
function mount() {
  const panel = document.createElement('tree-navigator-panel')
  const apiGet = vi.fn(async url => {
    const id = new URL(url, 'http://localhost').searchParams.get('gramps_id')
    if (!id) return {data: []}
    const record = {
      handle: 'h' + id,
      gramps_id: id,
      ...(id.startsWith('I')
        ? {
            primary_name: {first_name: 'Ada', surname_list: []},
            gender: 0,
            alternate_names: [],
            family_list: [],
            parent_family_list: [],
          }
        : {type: 'Married', child_ref_list: []}),
      event_ref_list: [],
      media_list: [],
      extended: {events: [], media: [], families: [], parent_families: []},
      profile: {
        name_given: 'Ada',
        events: [],
        children: [],
        relationship: 'Married',
      },
      backlinks: {},
    }
    return {data: [record]}
  })
  const apiPut = vi.fn(async () => ({data: []}))
  panel.appState = {
    i18n: {lang: 'en', strings: {}},
    settings: {},
    path: {page: 'plugin', pageId: 'tree-navigator', pageId2: 'browse'},
    permissions: {canEdit: true, canAdd: true},
    dbInfo: {},
    treeConfig: {},
    apiGet,
    apiPut,
  }
  document.body.append(panel)
  return panel
}
async function choose(panel, type, id) {
  panel.selection = selection(type, id)
  await panel.updateComplete
  const view = panel.shadowRoot.querySelector('grampsjs-view-' + type)
  expect(view.active).toBe(true)
  expect(view.edit).toBe(true)
  const child = () => view.shadowRoot.querySelector('grampsjs-' + type)
  await vi.waitFor(() => expect(child()?.edit).toBe(true))
  await child().updateComplete
  return child()
}
it.each(['person', 'family'])(
  'mounts %s in edit mode without writes until an edit action',
  async type => {
    const panel = mount()
    const person = type === 'person'
    const child = await choose(panel, type, person ? 'I1' : 'F1')
    const {apiPut} = panel.appState
    const header = panel.shadowRoot.querySelector('header')
    expect(header.classList.contains('editing')).toBe(true)
    expect(header.textContent.trim()).toBe('')
    expect(
      header.querySelector('[title="View details"], [title="Open editor"]')
    ).toBeNull()
    const root = child.shadowRoot
    expect(root.querySelector('grampsjs-events')?.edit).toBe(true)
    expect(root.querySelector('grampsjs-gallery')?.edit).toBe(true)
    if (person) expect(root.querySelector('grampsjs-names')?.edit).toBe(true)
    expect(apiPut).not.toHaveBeenCalled()
    const apply = (target, detail) =>
      target.dispatchEvent(
        new CustomEvent('edit:action', {detail, bubbles: true, composed: true})
      )
    if (person) {
      apply(root.querySelector('grampsjs-names'), {
        action: 'updateName',
        data: {index: 0, name: {first_name: 'Jane'}},
      })
      expect(apiPut).toHaveBeenCalledWith(
        '/api/people/hI1',
        expect.objectContaining({primary_name: {first_name: 'Jane'}})
      )
    } else {
      apply(child, {action: 'updateProp', data: {type: 'Unknown'}})
      expect(apiPut).toHaveBeenCalledWith(
        '/api/families/hF1',
        expect.objectContaining({type: 'Unknown'})
      )
    }
    apply(root.querySelector('grampsjs-events'), {
      action: 'updateLinkedEvent',
      event: {handle: 'e1'},
      data: {description: 'updated'},
    })
    expect(apiPut).toHaveBeenCalledWith(
      '/api/events/e1',
      expect.objectContaining({description: 'updated'})
    )
    apply(root.querySelector('grampsjs-gallery'), {
      action: 'updateLinkedMedia',
      media: {handle: 'm1'},
      data: {private: true},
    })
    expect(apiPut).toHaveBeenCalledWith(
      '/api/media/m1',
      expect.objectContaining({private: true})
    )
    expect(apiPut).toHaveBeenCalledTimes(3)
  }
)
it('disposes of the old editor on reselection and permission changes', async () => {
  const panel = mount()
  const old = await choose(panel, 'person', 'I1')
  const next = await choose(panel, 'person', 'I2')
  expect(old.isConnected).toBe(false)
  expect(next).not.toBe(old)
  expect(next.data.gramps_id).toBe('I2')
  panel.appState = {...panel.appState, permissions: {canEdit: false}}
  await panel.updateComplete
  expect(next.isConnected).toBe(false)
  expect(panel.shadowRoot.querySelector('grampsjs-view-person').edit).toBe(
    false
  )
  expect(panel.shadowRoot.querySelector('header.editing')).toBeNull()
  expect(panel.shadowRoot.querySelector('[title="Add relative"]')).toBeNull()
  expect(panel.appState.apiPut).not.toHaveBeenCalled()
})
it.each(['event', 'media', 'source'])(
  'opens a linked %s inside the panel and returns to the owner',
  async type => {
    const panel = mount()
    await choose(panel, 'person', 'I1')
    const owner = panel.selection
    const api = panel.appState
    const isMedia = type === 'media'
    const isSource = type === 'source'
    const id = isMedia ? 'O1' : isSource ? 'S1' : 'E1'
    const item = {
      handle: 'linked',
      gramps_id: id,
      profile: {participants: {people: [], families: []}},
      backlinks: {},
      extended: {
        place: {},
        media: [
          {handle: 'scan', gramps_id: 'O2', mime: 'image/jpeg', desc: 'Scan'},
        ],
      },
      ...(isSource
        ? {title: 'Parish register', media_list: [{ref: 'scan'}]}
        : isMedia
        ? {mime: 'text/plain', desc: 'Document', path: 'document.txt'}
        : {
            type: 'Birth',
            description: 'Birth record',
            media_list: [{ref: 'scan', rect: [5, 10, 55, 60]}],
          }),
    }
    api.apiGet.mockImplementation(async url => {
      if (url.includes('/people/hI1?'))
        return {
          data: {
            handle: 'hI1',
            profile: {},
            extended: isSource
              ? {citations: [{source_handle: 'linked'}]}
              : {[isMedia ? 'media' : 'events']: [item]},
          },
        }
      if (url.startsWith('/api/sources/?keys=')) return {data: [item]}
      if (url.includes('gramps_id=' + id)) return {data: [item]}
      if (url.startsWith('/api/media/linked?')) return {data: item}
      return {data: []}
    })
    panel.shadowRoot.querySelector('[title="Linked records"]').click()
    await vi.waitFor(() =>
      expect(panel.shadowRoot.querySelector('button.relative')).toBeTruthy()
    )
    expect(panel.shadowRoot.querySelector('section md-text-button')).toBeNull()
    expect(panel.shadowRoot.querySelector('header.editing')).toBeNull()
    const thumb = panel.shadowRoot.querySelector('button.relative grampsjs-img')
    expect(thumb.handle).toBe(isMedia ? 'linked' : 'scan')
    expect(thumb.size).toBe(52)
    expect(thumb.square).toBe(true)
    if (type === 'event') expect(thumb.rect).toEqual([5, 10, 55, 60])
    if (isMedia) {
      const picker = panel.shadowRoot.querySelector(
        'grampsjs-view-media-lightbox'
      )
      expect(picker.handle).toBeFalsy()
      const open = vi.spyOn(picker, 'open')
      panel.shadowRoot.querySelector('button.relative').click()
      await panel.updateComplete
      expect(open).toHaveBeenCalledOnce()
      expect(picker.handle).toBe('linked')
      expect(panel.shadowRoot.querySelector('grampsjs-view-media')).toBeNull()
    } else {
      const popup = document.createElement('grampsjs-object-preview')
      popup.appState = api
      document.body.append(popup)
      await popup.updateComplete
      panel.shadowRoot.querySelector('button.relative').click()
      await vi.waitFor(() =>
        expect(
          popup.shadowRoot.querySelector('grampsjs-' + type)?.preview
        ).toBe(true)
      )
      expect(panel.shadowRoot.querySelector('grampsjs-view-' + type)).toBeNull()
      window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))
      await popup.updateComplete
      expect(popup.shadowRoot.querySelector('#popup.visible')).toBeNull()
    }
    panel.shadowRoot.querySelector('.edit-' + type).click()
    await panel.updateComplete
    const view = panel.shadowRoot.querySelector('grampsjs-view-' + type)
    expect(view.grampsId).toBe(id)
    expect(panel.shadowRoot.querySelector('header.editing')).toBeTruthy()
    const child = () =>
      view.shadowRoot.querySelector(
        isMedia ? 'grampsjs-media-object' : 'grampsjs-' + type
      )
    await vi.waitFor(() => expect(child()?.edit).toBe(true))
    expect(api.apiPut).not.toHaveBeenCalled()
    const change = isSource
      ? {title: 'Edited register'}
      : isMedia
      ? {desc: 'Edited title'}
      : {description: 'Edited description'}
    child().dispatchEvent(
      new CustomEvent('edit:action', {
        detail: {action: 'updateProp', data: change},
        bubbles: true,
        composed: true,
      })
    )
    expect(api.apiPut).toHaveBeenCalledWith(
      '/api/' + (isMedia ? 'media' : type + 's') + '/linked',
      expect.objectContaining(change)
    )
    panel.shadowRoot.querySelector('[title="Back"]').click()
    await panel.updateComplete
    expect(view.isConnected).toBe(false)
    expect(panel.selection).toBe(owner)
  }
)

it('uses the host family picker and saves the link in the existing family', async () => {
  const panel = mount()
  const {appState} = panel
  const family = {
    handle: 'family',
    father_handle: 'father',
    mother_handle: 'mother',
    child_ref_list: [{ref: 'first'}],
  }
  const person = {
    handle: 'mother',
    gender: 0,
    family_list: ['family'],
    extended: {families: [family]},
  }
  const container = document.createElement('div')
  document.body.append(container)
  render(relativePicker(appState), container)
  const picker = container.querySelector('grampsjs-tree-chart-add-person')
  picker.open(person)
  await picker.updateComplete
  const childRow = [
    ...picker.shadowRoot.querySelectorAll('.relation-row'),
  ].find(row => row.textContent.includes('Child'))
  childRow.querySelector('md-icon-button').click()
  await picker.updateComplete
  expect(appState.apiPut).not.toHaveBeenCalled()
  const form = picker.shadowRoot.querySelector('grampsjs-form-childref')
  form.dispatchEvent(
    new CustomEvent('object:save', {detail: {data: {ref: 'second'}}})
  )
  await vi.waitFor(() =>
    expect(appState.apiPut).toHaveBeenCalledWith(
      '/api/families/family',
      expect.objectContaining({
        child_ref_list: [{ref: 'first'}, {_class: 'ChildRef', ref: 'second'}],
      })
    )
  )
})

it('lets a read-only visitor browse media without mounting an editor', async () => {
  const panel = mount()
  const {apiGet} = panel.appState
  const media = ['one', 'two'].map((handle, i) => ({
    handle,
    gramps_id: 'O' + i,
    mime: 'image/jpeg',
    desc: handle,
  }))
  panel.appState = {
    ...panel.appState,
    permissions: {canEdit: false},
    apiGet: vi.fn(async url => {
      if (url.startsWith('/api/people/hI1?'))
        return {data: {handle: 'hI1', extended: {media}}}
      const item = media.find(m =>
        url.startsWith('/api/media/' + m.handle + '?')
      )
      return item ? {data: item} : apiGet(url)
    }),
  }
  panel.selection = selection('person', 'I1')
  await panel.updateComplete
  await panel.load('links')
  await panel.updateComplete
  const ui = selector => panel.shadowRoot.querySelector(selector)
  expect(ui('.edit-media')).toBeNull()
  expect(
    panel.appState.apiGet.mock.calls.filter(([url]) =>
      url.startsWith('/api/media/')
    )
  ).toHaveLength(0)
  ui('.record-row button').click()
  await panel.updateComplete
  const viewer = ui('grampsjs-view-media-lightbox')
  expect(viewer.handle).toBe('one')
  expect(viewer.hideLeftArrow).toBe(true)
  expect(viewer.hideRightArrow).toBe(false)
  viewer.dispatchEvent(new CustomEvent('lightbox:right'))
  await panel.updateComplete
  expect(viewer.handle).toBe('two')
  expect(viewer.hideRightArrow).toBe(true)
  viewer.dispatchEvent(new CustomEvent('lightbox:right'))
  await panel.updateComplete
  expect(viewer.handle).toBe('two')
  viewer.dispatchEvent(new CustomEvent('lightbox:left'))
  await panel.updateComplete
  expect(viewer.handle).toBe('one')
  expect(ui('grampsjs-view-media')).toBeNull()
  expect(panel.appState.apiPut).not.toHaveBeenCalled()
})
