import {it, expect, vi, beforeAll, afterEach} from 'vitest'
import {register} from '../src/plugin.js'
import {pedigreeUrl, viewSettings} from '../src/viewData.js'
import manifest from '../manifest.json'
const host = {
  ready: vi.fn(),
  registerObjectSection: section => {
    host.section = section
  },
  registerView: view => {
    host.view = view
  },
  registerTranslations: strings => {
    host.strings = strings
  },
  getUserConfig: () => ({expandPartner: false}),
  setUserConfig: vi.fn(),
}
beforeAll(async () => register(host))
afterEach(() => document.body.replaceChildren())
const ada = {handle: 'A', gramps_id: 'I2', primary_name: {first_name: 'Ada'}}
const root = {handle: 'R', gramps_id: 'I1', profile: {name_given: 'Root'}}
function create(active = true) {
  const view = document.createElement('tree-navigator-view')
  view.appState = {
    settings: {homePerson: 'I1'},
    permissions: {canEdit: false},
    i18n: {lang: 'en'},
    apiGet: vi.fn(async url => ({
      data: url.includes('?rules=') ? [root] : ada,
    })),
  }
  view.toggleAttribute('active', active)
  document.body.append(view)
  return view
}
it('registers a standalone view without requiring a chart hook', () => {
  const def = host.view
  expect(def.tag).toBe(manifest.key + '-view')
  expect(def.name).toBe('browse')
  for (const [lang, info] of Object.entries(manifest.translations)) {
    expect(host.strings[lang][def.title]).toBe(info.name)
    expect(Object.keys(host.strings[lang]).sort()).toEqual(
      Object.keys(host.strings.uk).sort()
    )
    expect(Object.values(host.strings[lang]).every(s => s.trim())).toBe(true)
  }
})
it('builds the host pedigree query and clamps preferences to supported values', () => {
  const vals = viewSettings({ancestors: 4, descendants: 1})
  const url = new URL(pedigreeUrl('I&1', vals, 'uk'), 'https://example.org')
  expect(
    JSON.parse(url.searchParams.get('rules')).rules.map(r => r.values)
  ).toEqual([
    ['I&1', 5],
    ['I&1', 2],
  ])
  expect(viewSettings({ancestors: 0, descendants: 13})).toMatchObject({
    ancestors: 3,
    descendants: 2,
  })
})
it('fetches only while visible, refreshes on changes and respects the home person', async () => {
  const view = create(false)
  const {apiGet} = view.appState
  await view.updateComplete
  expect(apiGet).not.toHaveBeenCalled()
  view.toggleAttribute('active', true)
  await vi.waitFor(() =>
    expect(view.graph?.personByGrampsId('I1')?.handle).toBe('R')
  )
  expect(view.grampsId).toBe('I1')
  expect(apiGet).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('db:changed'))
  expect(apiGet).toHaveBeenCalledTimes(2)
  view.active = false
  await view.updateComplete
  window.dispatchEvent(new Event('db:changed'))
  expect(apiGet).toHaveBeenCalledTimes(2)
  expect(view.layout).toBeNull()
})
it('keeps selection separate from focus and opens details without write permission', async () => {
  const view = create()
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  const panel = view.shadowRoot.querySelector('tree-navigator-panel')
  expect(panel.shadowRoot.textContent).toContain('Double-click')
  view.select(ada)
  await vi.waitFor(() =>
    expect(panel.shadowRoot.querySelector('h2')?.textContent).toBe('Ada')
  )
  expect(
    panel.shadowRoot.querySelector(
      'grampsjs-view-person,[title="Add relative"]'
    )
  ).toBeNull()
  expect(panel.shadowRoot.querySelector('a').getAttribute('href')).toBe(
    '/person/I2'
  )
  expect(view.grampsId).toBe('I1')
  view.focusPerson(ada)
  await view.updateComplete
  expect(view.grampsId).toBe('I2')
  expect(view.selection).toBeNull()
  view.back()
  expect(view.grampsId).toBe('I1')
  expect(view.values.expandPartner).toBe(false)
  await view.setPreference('expandPartner', true)
  expect(host.setUserConfig).toHaveBeenCalledWith(
    expect.objectContaining({expandPartner: true})
  )
})
it('uses a simple profile when the host does not expose object views', async () => {
  const view = create()
  view.appState = {...view.appState, permissions: {canEdit: true}}
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  view.select(ada)
  const panel = view.shadowRoot.querySelector('tree-navigator-panel')
  await vi.waitFor(() =>
    expect(panel.shadowRoot.querySelector('h2')?.textContent).toBe('Ada')
  )
  expect(panel.shadowRoot.querySelector('[title="Open editor"]')).toBeNull()
})
it('lets a user choose a starting point without a home person', async () => {
  const view = create()
  view.appState = {...view.appState, settings: {}}
  await view.updateComplete
  expect(view.appState.apiGet).not.toHaveBeenCalled()
  expect(view.shadowRoot.querySelector('.start')).toBeTruthy()
})

it('accepts whole generation counts in two numeric fields and keeps the name format selector', async () => {
  const view = create()
  await view.updateComplete
  const dialog = view.shadowRoot.querySelector('md-dialog')
  const fields = dialog.querySelectorAll('md-filled-text-field[type="number"]')
  expect(fields).toHaveLength(2)
  expect(dialog.querySelectorAll('md-filled-select')).toHaveLength(1)
  expect(dialog.querySelector('md-filled-select').getAttribute('label')).toBe(
    'Name Display Format'
  )
  const [up, down] = fields
  const change = (field, value) => {
    field.value = value
    field.dispatchEvent(new Event('change'))
  }
  change(up, '12')
  change(down, '1')
  await view.updateComplete
  expect(host.setUserConfig).toHaveBeenLastCalledWith(
    expect.objectContaining({ancestors: 12, descendants: 1})
  )
  host.setUserConfig.mockClear()
  for (const invalid of ['', '0', '2.5', '13']) {
    change(up, invalid)
    expect(up.value).toBe('12')
  }
  expect(host.setUserConfig).not.toHaveBeenCalled()
})

it('uses the native tree controls beside a full-height panel', async () => {
  const view = create()
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  const controls = view.shadowRoot.querySelector('.chart #controls')
  const buttons = [...controls.querySelectorAll('md-icon-button')]
  expect(buttons.map(b => b.title)).toEqual([
    'Home person',
    'Back',
    'Find person',
    'Center tree',
    'Fit to window',
    'Download SVG',
    'Settings',
  ])
  const fit = vi.spyOn(view.chart.viewport, 'fit')
  const pick = vi.fn().mockResolvedValue(null)
  host.pickObject = pick
  buttons[2].click()
  expect(pick).toHaveBeenCalledWith({types: ['person']})
  buttons[4].click()
  expect(fit).toHaveBeenCalledOnce()
  buttons[6].click()
  await view.updateComplete
  const dialog = view.shadowRoot.querySelector('md-dialog')
  expect(dialog.hasAttribute('open')).toBe(true)
  const grouping = dialog.querySelector(
    '[aria-label="Group ancestors by partner"]'
  )
  expect(grouping.checked).toBe(true)
  grouping.checked = false
  grouping.dispatchEvent(new Event('change'))
  expect(view.values.groupAncestors).toBe(false)
  expect(host.setUserConfig).toHaveBeenCalledWith(
    expect.objectContaining({groupAncestors: false})
  )
})

it.each([
  ['en', 'Show in Navigator'],
  ['uk', 'Показати в навігаторі'],
  ['de', 'Im Navigator anzeigen'],
])(
  'opens the navigator from the %s person section with that person in focus',
  async (lang, label) => {
    expect(host.section.objectTypes).toEqual(['person'])
    const link = document.createElement(host.section.tag)
    link.data = ada
    link.appState = {i18n: {lang}}
    document.body.append(link)
    await link.updateComplete
    const button = link.shadowRoot.querySelector('md-filled-button')
    expect(button.textContent).toContain(label)
    const nav = vi.fn()
    link.addEventListener('nav', e => nav(e.detail.path))
    button.click()
    expect(nav).toHaveBeenCalledWith('plugin/tree-navigator/browse/I2')
  }
)

it('restores a selected person or family without changing focus or rebuilding for selection', async () => {
  const view = create()
  const route = pageId3 => {
    view.appState = {
      ...view.appState,
      path: {
        page: 'plugin',
        pageId: 'tree-navigator',
        pageId2: 'browse',
        pageId3,
      },
    }
  }
  view.appState.apiGet = vi.fn(async url => ({
    data: url.includes('?rules=')
      ? [root]
      : url.includes('/families/')
      ? [{handle: 'F', gramps_id: 'F2'}]
      : [ada],
  }))
  const nav = vi.fn()
  view.addEventListener('nav', e => nav(e.detail))
  route('I1~person~I2')
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  expect(view.selection).toMatchObject({id: 'I2', handle: 'A', type: 'person'})
  expect(view.grampsId).toBe('I1')
  const layout = view.layout
  route('I1~family~F2')
  await vi.waitFor(() => expect(view.selection?.type).toBe('family'))
  expect(view.layout).toBe(layout)
  route('I1')
  await view.updateComplete
  expect(view.selection).toBeNull()
  view.select(ada)
  expect(nav).toHaveBeenLastCalledWith({
    path: 'plugin/tree-navigator/browse/I1~person~I2',
    replace: true,
  })
  view.focusPerson(ada)
  expect(nav).toHaveBeenLastCalledWith({
    path: 'plugin/tree-navigator/browse/I2',
    replace: false,
  })
})

it('hides the plus when the host lacks the native picker', async () => {
  const view = create()
  view.appState = {...view.appState, permissions: {canEdit: true, canAdd: true}}
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  view.select(ada)
  await view.updateComplete
  expect(view.options().canEdit).toBe(false)
  const panel = view.shadowRoot.querySelector('tree-navigator-panel')
  await panel.updateComplete
  expect(panel.shadowRoot.querySelector('[title="Add relative"]')).toBeNull()
})

it('switches the toolbar, settings and panel to German and back to English', async () => {
  const view = create()
  for (const [lang, settings, search, panelText] of [
    ['de', 'Einstellungen', 'Person suchen', 'Mit einem Doppelklick'],
    ['en', 'Settings', 'Find person', 'Double-click'],
  ]) {
    view.appState = {...view.appState, i18n: {lang, strings: {}}}
    await view.updateComplete
    const panel = view.shadowRoot.querySelector('tree-navigator-panel')
    await panel.updateComplete
    expect(
      view.shadowRoot.querySelectorAll('#controls md-icon-button')[2].title
    ).toBe(search)
    expect(
      view.shadowRoot.querySelector('md-dialog [slot="headline"]').textContent
    ).toContain(settings)
    expect(panel.shadowRoot.textContent).toContain(panelText)
  }
})

it('persists panel width after dragging, keyboard resizing and reset', async () => {
  const read = vi.spyOn(host, 'getUserConfig')
  let config = {expandPartner: false}
  read.mockImplementation(() => config)
  host.setUserConfig.mockClear().mockImplementation(next => {
    config = next
  })
  try {
    const view = create()
    await view.updateComplete
    const divider = view.shadowRoot.querySelector('.divider')
    Object.defineProperty(divider.parentElement, 'clientWidth', {value: 1000})
    divider.nextElementSibling.getBoundingClientRect = () => ({width: 400})
    divider.setPointerCapture = vi.fn()
    divider.hasPointerCapture = () => true
    function point(type, clientX) {
      const e = new MouseEvent(type, {clientX})
      Object.assign(e, {pointerId: 1, isPrimary: true})
      divider.dispatchEvent(e)
    }
    point('pointerdown', 600)
    point('pointermove', 540)
    point('pointermove', 510)
    expect(host.setUserConfig).not.toHaveBeenCalled()
    point('lostpointercapture', 510)
    expect(host.setUserConfig).toHaveBeenCalledOnce()
    expect(config).toEqual({expandPartner: false, panelWidth: 490})
    view.remove()
    const reopened = create()
    await reopened.updateComplete
    expect(reopened.style.getPropertyValue('--panel-width')).toBe('490px')
    const handle = reopened.shadowRoot.querySelector('.divider')
    Object.defineProperty(handle.parentElement, 'clientWidth', {value: 1000})
    handle.nextElementSibling.getBoundingClientRect = () => ({width: 490})
    handle.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight'}))
    expect(config.panelWidth).toBe(470)
    handle.dispatchEvent(new MouseEvent('dblclick'))
    expect(config.panelWidth).toBeNull()
    expect(reopened.style.getPropertyValue('--panel-width')).toBe('')
  } finally {
    read.mockRestore()
    host.setUserConfig.mockReset()
  }
})

it('replaces the panel with explicit profile and family actions on small touch screens', async () => {
  const query = new EventTarget()
  query.matches = true
  const media = vi.spyOn(window, 'matchMedia').mockReturnValue(query)
  try {
    const view = create()
    const nav = vi.fn()
    view.addEventListener('nav', e => nav(e.detail))
    await vi.waitFor(() => expect(view.layout).toBeTruthy())
    const ui = selector => view.shadowRoot.querySelector(selector)
    expect(
      ui('aside, .divider, tree-navigator-panel, .quick-actions')
    ).toBeNull()
    const calls = view.appState.apiGet.mock.calls.length
    view.options().choose(ada)
    await view.updateComplete
    expect(nav).not.toHaveBeenCalled()
    expect(view.appState.apiGet.mock.calls.length).toBe(calls)
    expect(ui('.quick-actions .add')).toBeNull()
    expect(ui('.quick-actions .focus').title).toBe('Focus on person')
    const open = () => ui('.quick-actions md-icon-button:last-child')
    expect(open().title).toBe('Open profile')
    open().click()
    expect(nav).toHaveBeenLastCalledWith({path: 'person/I2'})
    view.options().chooseFamily({handle: 'f', gramps_id: 'F3'})
    await view.updateComplete
    expect(ui('.quick-actions .focus')).toBeNull()
    expect(open().title).toBe('Open family')
    open().click()
    expect(nav).toHaveBeenLastCalledWith({path: 'family/F3'})
    view.chart.node.dispatchEvent(new MouseEvent('click', {bubbles: true}))
    await view.updateComplete
    expect(ui('.quick-actions')).toBeNull()
    query.matches = false
    query.dispatchEvent(new Event('change'))
    await view.updateComplete
    expect(ui('tree-navigator-panel')).toBeTruthy()
    expect(ui('.divider')).toBeTruthy()
    expect(view.grampsId).toBe('I1')
  } finally {
    media.mockRestore()
  }
})

it('changes the name order without reloading the tree', async () => {
  const view = create()
  await vi.waitFor(() => expect(view.layout).toBeTruthy())
  const layout = view.layout
  const draw = vi.spyOn(view, 'draw')
  view.appState.apiGet.mockClear()
  await view.setPreference('nameDisplayFormat', 'Given Name First')
  await view.updateComplete
  expect(view.appState.apiGet).not.toHaveBeenCalled()
  expect(view.layout).toBe(layout)
  expect(draw).toHaveBeenCalled()
})

it('links to the record page if the native previews are unavailable', async () => {
  const panel = document.createElement('tree-navigator-panel')
  panel.appState = {
    i18n: {lang: 'en'},
    permissions: {canEdit: true},
    apiGet: vi.fn(async () => ({
      data: {
        handle: 'A',
        extended: {
          media: [{handle: 'm', gramps_id: 'O1', desc: 'Photo'}],
          events: [{handle: 'e', gramps_id: 'E1', type: 'Birth'}],
        },
      },
    })),
  }
  panel.selection = {handle: 'A', id: 'I2', type: 'person'}
  document.body.append(panel)
  await panel.updateComplete
  await panel.load('links')
  await panel.updateComplete
  expect(
    [...panel.shadowRoot.querySelectorAll('.record-row a')].map(a =>
      a.getAttribute('href')
    )
  ).toEqual(['/event/E1', '/media/O1'])
  expect(
    panel.shadowRoot.querySelector('.record-row md-icon-button')
  ).toBeNull()
})
