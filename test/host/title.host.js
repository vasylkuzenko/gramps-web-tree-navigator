import {beforeAll, afterEach, afterAll, expect, it, vi} from 'vitest'
import '../setup.js'
import 'gramps-host/components/GrampsjsAppBar.js'
import 'gramps-host/components/GrampsjsMainMenu.js'
import {TREE_CONFIG_PLUGIN_MENU} from 'gramps-host/api.js'
import 'gramps-host/components/GrampsjsTreeChartAddPerson.js'
import {getInitialAppState} from 'gramps-host/appState.js'
import {createHost} from 'gramps-host/plugins/host.js'
import {registerPlugin, unregisterPlugin} from 'gramps-host/plugins/registry.js'
import {register} from '../../src/plugin.js'
import manifest from '../../manifest.json'

beforeAll(async () => {
  registerPlugin(manifest.key, manifest)
  await register(createHost(manifest.key))
})
afterEach(() => document.body.replaceChildren())
afterAll(() => unregisterPlugin(manifest.key))

it('shows the focus beside the controls and keeps the menu and app bar stable', async () => {
  const menu = document.createElement('grampsjs-main-menu')
  const bar = document.createElement('grampsjs-app-bar')
  const view = document.createElement('tree-navigator-view')
  const people = [
    {
      handle: 'a',
      gramps_id: 'I1',
      profile: {name_given: 'Ada', name_surname: 'Hill'},
    },
    {
      handle: 'b',
      gramps_id: 'I2',
      profile: {name_given: 'Sam', name_surname: 'Cole'},
    },
  ]
  const apiGet = async url => ({data: url.includes('?rules=') ? people : []})
  const state = {
    ...getInitialAppState(),
    frontendConfig: {},
    treeConfig: {[TREE_CONFIG_PLUGIN_MENU]: [manifest.key + '/browse']},
    apiGet,
    path: {
      page: 'plugin',
      pageId: manifest.key,
      pageId2: 'browse',
      pageId3: 'I1',
    },
    settings: {},
    i18n: {lang: 'uk', strings: {}},
  }
  menu.appState = state
  bar.appState = state
  view.appState = state
  view.active = true
  document.body.append(menu, bar, view)
  const title = () => bar.shadowRoot.querySelector('.current')?.textContent
  const menuLabel = () =>
    menu.shadowRoot
      .querySelector('a[href="/plugin/tree-navigator/browse"]')
      ?.getAttribute('aria-label')
  const expectLabels = (expected, focus) => {
    const name = view.shadowRoot.querySelector('.toolbar .focus-name')
    expect(name?.textContent).toBe(focus)
    expect(name?.title).toBe(focus)
    expect(title()).toBe(expected)
    expect(menuLabel()).toBe(expected)
  }
  await vi.waitFor(() => expectLabels('Навігатор', 'Ada Hill'))
  expect(view.shadowRoot.querySelector('#controls').textContent).not.toContain(
    'Ada Hill'
  )
  view.select(people[1])
  await view.updateComplete
  await Promise.all([bar.updateComplete, menu.updateComplete])
  expectLabels('Навігатор', 'Ada Hill')
  view.focusPerson(people[1])
  await vi.waitFor(() => expectLabels('Навігатор', 'Sam Cole'))
  const english = {
    ...state,
    path: {...state.path, pageId3: 'I2'},
    i18n: {lang: 'en', strings: {}},
  }
  for (const component of [menu, bar, view]) component.appState = english
  await vi.waitFor(() => expectLabels('Navigator', 'Sam Cole'))
  view.active = false
  await vi.waitFor(() => expectLabels('Navigator'))
  view.active = true
  await vi.waitFor(() => expectLabels('Navigator', 'Sam Cole'))
  view.remove()
  await Promise.all([bar.updateComplete, menu.updateComplete])
  expect(title()).toBe('Navigator')
  expect(menuLabel()).toBe('Navigator')
})

it('opens the Gramps picker from both plus buttons even for multiple families', async () => {
  const person = {
    handle: 'P',
    gramps_id: 'I1',
    profile: {name_given: 'Ada'},
    family_list: ['F1', 'F2'],
    extended: {
      families: [
        {handle: 'F1', mother_handle: 'P'},
        {handle: 'F2', mother_handle: 'P'},
      ],
    },
  }
  const view = document.createElement('tree-navigator-view')
  const apiGet = vi.fn(async url => ({
    data: url.includes('?rules=') ? [person] : person,
  }))
  view.appState = {
    ...getInitialAppState(),
    apiGet,
    settings: {homePerson: 'I1'},
    permissions: {canEdit: true, canAdd: true},
    i18n: {lang: 'en', strings: {}},
    path: {
      page: 'plugin',
      pageId: manifest.key,
      pageId2: 'browse',
      pageId3: 'I1',
    },
  }
  view.active = true
  document.body.append(view)
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  const picker = view.shadowRoot.querySelector('grampsjs-tree-chart-add-person')
  const open = vi.spyOn(picker, 'open')
  view.shadowRoot.querySelector('#container').dispatchEvent(
    new CustomEvent('add-new-person-relation', {
      bubbles: true,
      detail: {handle: 'P'},
    })
  )
  expect(open).toHaveBeenCalledWith(person)
  expect(view.selection).toBeFalsy()
  await picker.updateComplete
  expect(
    picker.shadowRoot.querySelector('md-dialog').hasAttribute('open')
  ).toBe(true)
  view.select(person)
  await view.updateComplete
  const selected = view.selection
  const panel = view.shadowRoot.querySelector('tree-navigator-panel')
  await panel.updateComplete
  const requests = apiGet.mock.calls.length
  panel.shadowRoot.querySelector('[title="Add relative"]').click()
  expect(open).toHaveBeenCalledTimes(2)
  expect(open).toHaveBeenLastCalledWith(person)
  expect(view.selection).toBe(selected)
  expect(panel.mode).toBe('record')
  expect(apiGet).toHaveBeenCalledTimes(requests)
  view.compact = true
  await view.updateComplete
  expect(panel.isConnected).toBe(false)
  const actions = view.shadowRoot.querySelector('.quick-actions')
  const labels = () =>
    [...actions.querySelectorAll('md-icon-button')].map(button =>
      button.getAttribute('aria-label')
    )
  expect(labels()).toEqual(['Add relative', 'Open profile'])
  actions.querySelector('[title="Add relative"]').click()
  expect(open).toHaveBeenCalledTimes(3)
  expect(open).toHaveBeenLastCalledWith(person)
  expect(apiGet).toHaveBeenCalledTimes(requests)
  view.select({handle: 'Q', gramps_id: 'I2'})
  await view.updateComplete
  expect(labels()).toEqual(['Add relative', 'Focus on person', 'Open profile'])
  expect(actions.querySelectorAll('grampsjs-icon')).toHaveLength(3)
  expect(actions.textContent.trim()).toBe('')
  actions.querySelector('[title="Focus on person"]').click()
  await view.updateComplete
  expect(view.grampsId).toBe('I2')
  expect(view.shadowRoot.querySelector('.quick-actions')).toBeNull()
})
