import {LitElement, html, css} from 'lit'
import {GrampsjsPluginMixin, fireEvent} from '@gramps-web/plugin-sdk'
import {
  mdiHomeAccount,
  mdiPlus,
  mdiCrosshairsGps,
  mdiOpenInNew,
  mdiArrowLeft,
  mdiCog,
  mdiFitToScreen,
  mdiTargetAccount,
  mdiDownload,
  mdiAccountSearchOutline,
} from '@mdi/js'
import translations from 'virtual:translations'
import {NavigatorChart} from './charts/NavigatorChart.js'
import {FamilyGraph} from './charts/model/FamilyGraph.js'
import {extendNavigatorData} from './charts/model/extendedPedigree.js'
import {layoutRelationships} from './charts/layout/relationshipLayout.js'
import {chartSvgDocument, downloadSvg} from './charts/svgExport.js'
import {getSymbols} from './symbols.js'
import './panel.js'
import {
  viewSettings,
  pedigreeUrl,
  generations,
  maxGenerations,
} from './viewData.js'
import {displayName, loadRecord} from './records.js'
import {navigatorPath, readRoute} from './navigation.js'
import {relativePicker, canUsePicker} from './nativeEditor.js'

export class TreeNavigator extends GrampsjsPluginMixin(LitElement) {
  static get translations() {
    return translations
  }
  static get properties() {
    return {
      active: {type: Boolean},
      grampsId: {type: String},
      history: {state: true},
      settingsOpen: {state: true},
      compact: {state: true},
      values: {type: Object},
      layout: {state: true},
      selection: {state: true},
      pending: {state: true},
      error: {state: true},

      exporting: {state: true},
    }
  }
  constructor() {
    super()
    this.chart = new NavigatorChart()
    this.revision = 0
    this.addRequest = 0
    this.history = []
    this.values = viewSettings({})
    this.refresh = () => {
      if (this.active) this.load()
    }
    this.active = false
    // Keep phone landscape compact without removing the panel on larger tablets.
    this._smallTouch = window.matchMedia(
      '(any-pointer: coarse) and (max-width: 720px), (any-pointer: coarse) and (max-width: 960px) and (max-height: 500px)'
    )
    this._syncLayout = () => {
      this.compact = this._smallTouch.matches
    }
    this._observer = new ResizeObserver(() => {
      cancelAnimationFrame(this._resizeFrame)
      this._resizeFrame = requestAnimationFrame(() => this.handleResize())
    })
  }
  connectedCallback() {
    super.connectedCallback()
    this._syncLayout()
    this._smallTouch.addEventListener('change', this._syncLayout)
    const config = this.host.getUserConfig()
    this.values = viewSettings(config)
    this._applyPanelWidth(config.panelWidth)
    window.addEventListener('db:changed', this.refresh)
    if (this.hasUpdated) {
      this._observer.observe(this.box)
      this.load()
    }
  }
  disconnectedCallback() {
    this.revision++
    this.setFocusTitle(null)
    this._smallTouch.removeEventListener('change', this._syncLayout)
    this._observer.disconnect()
    cancelAnimationFrame(this._resizeFrame)
    window.removeEventListener('db:changed', this.refresh)
    super.disconnectedCallback()
  }
  firstUpdated() {
    this.box = this.renderRoot.querySelector('#container')
    this.box.append(this.chart.node)
    this._observer.observe(this.box)
  }
  willUpdate(changed) {
    const previous = changed.get('appState')
    if (!this.active) {
      this.selection = null
      this.settingsOpen = false
      this.addRequest++
      if (changed.has('active')) this.load()
      return
    }
    const segment = this.appState.path?.pageId3
    if (
      changed.has('active') ||
      (changed.has('appState') && previous?.path?.pageId3 !== segment)
    ) {
      const route = readRoute(segment)
      if (route.focus && route.focus !== this.grampsId) {
        // Browser history can move the focus independently of the toolbar.
        if (this.history.at(-1) === route.focus)
          this.history = this.history.slice(0, -1)
        else if (this.grampsId && !changed.has('active'))
          this.history = [...this.history.slice(-99), this.grampsId]
        this.grampsId = route.focus
      }
      if (
        this.selection?.id !== route.id ||
        this.selection?.type !== route.type
      ) {
        this.selection = null
        if (route.id) this.restoreSelection(route, segment)
      }
    }
    if (!this.grampsId && this.appState.settings?.homePerson)
      this.grampsId = this.appState.settings.homePerson
    if (changed.has('selection') || changed.has('grampsId')) this.addRequest++
    const localeChanged =
      changed.has('appState') &&
      (previous?.i18n?.lang !== this.appState.i18n?.lang ||
        previous?.settings?.dateFormat !== this.appState.settings?.dateFormat)
    const previousValues = changed.get('values')
    const dataChanged =
      changed.has('values') &&
      ['ancestors', 'descendants', 'expandPartner', 'groupAncestors'].some(
        key => previousValues?.[key] !== this.values[key]
      )
    if (
      changed.has('grampsId') ||
      changed.has('active') ||
      dataChanged ||
      localeChanged
    )
      this.load()
  }
  // Gramps uses the registered view label in both the app bar and the menu.
  // Override only the active locale, without changing the bundled dictionary.
  setFocusTitle(person) {
    const lang = this.appState.i18n?.lang || 'en'
    const name = person && displayName(person)
    const title =
      name && name !== person.gramps_id && name !== '…'
        ? this._('Navigator') + ' · ' + name
        : ''
    if (this.focusTitle === title && this.titleLang === lang) return
    if (title || this.focusTitle) {
      this.host.registerTranslations(
        title
          ? {
              ...translations,
              [lang]: {...translations[lang], Navigator: title},
            }
          : translations
      )
    }
    this.focusTitle = title
    this.titleLang = lang
  }
  updated(changed) {
    const person = this.layout?.root?.person
    this.setFocusTitle(
      this.isConnected && this.active && person?.gramps_id === this.grampsId
        ? person
        : null
    )
    if (
      this.active &&
      !this.appState.path?.pageId3 &&
      (changed.has('active') ||
        changed.has('grampsId') ||
        changed.get('appState')?.path?.pageId3)
    )
      this.navigate(true)
    const formatChanged =
      changed.has('values') &&
      changed.get('values')?.nameDisplayFormat !== this.values.nameDisplayFormat
    if (
      this.active &&
      (changed.has('selection') || changed.has('appState') || formatChanged)
    )
      this.draw()
  }
  async load() {
    const revision = ++this.revision
    const current = () =>
      this.revision === revision && this.active && this.isConnected
    this.error = ''
    if (!this.active || !this.grampsId) {
      this.pending = false
      this.layout = null
      this.graph = null
      this.chart.clear()
      return
    }
    this.pending = true
    try {
      const rows = await this.appState.apiGet(
        pedigreeUrl(this.grampsId, this.values, this.appState.i18n?.lang)
      )
      if (!current()) return
      if (rows.error || !Array.isArray(rows.data))
        throw new Error(rows.error || this._('Request failed'))
      const result = await extendNavigatorData(rows, {
        grampsId: this.grampsId,
        appState: this.appState,
        current,
        values: this.values,
      })
      if (!current()) return
      if (result.error) throw new Error(result.error)
      const graph = new FamilyGraph(result.data)
      const root = graph.personByGrampsId(this.grampsId)
      if (!root) throw new Error(this._('Record unavailable'))
      const layout = await layoutRelationships(graph, root.handle, {
        groupAncestors: this.values.groupAncestors,
      })
      if (!current()) return
      this.layout = layout
      this.graph = graph
      this.draw(true)
    } catch (e) {
      if (current()) {
        this.error = e.message
        this.layout = null
        this.chart.clear()
      }
    } finally {
      if (current()) this.pending = false
    }
  }
  options() {
    return {
      bboxWidth: this.box.clientWidth,
      bboxHeight: this.box.clientHeight,
      // Keep the focus readable on very wide pedigrees.
      fit: this.graph.people().length <= 16 && this.box.clientWidth >= 640,
      nameDisplayFormat: this.values.nameDisplayFormat,
      ...getSymbols(this.appState.settings, s => this._(s)),
      getImageUrl: node => {
        const ref = node.person.media_list?.[0]
        if (!ref?.ref || !this.host.getThumbnailUrl) return ''
        return this.host.getThumbnailUrl({
          handle: ref.ref,
          rect: ref.rect,
          size: 100,
          square: true,
        })
      },
      canEdit: canUsePicker(this.appState),
      selectedHandle:
        this.selection?.type === 'person' ? this.selection.handle : null,
      selectedFamily:
        this.selection?.type === 'family' ? this.selection.handle : null,
      choose: person => this.select(person),
      chooseFamily: family => this.select(family, 'family'),
      focusLabel: this._('Focus on person'),
      addLabel: this._('Add relative'),
      focus: person => this.focusPerson(person),
    }
  }
  draw(animate = false) {
    if (
      !this.layout ||
      !this.active ||
      !this.box?.clientWidth ||
      !this.box.clientHeight
    )
      return
    const duration =
      animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 280
        : 0
    this.chart.update(this.layout, {...this.options(), duration})
  }
  navigate(replace = false) {
    if (this.grampsId && this.appState.path?.page === 'plugin')
      fireEvent(this, 'nav', {
        path: navigatorPath(this.grampsId, this.selection),
        replace,
      })
  }
  async restoreSelection({type, id}, segment) {
    // The selected person may be outside the visible generations.
    const current = () =>
      this.isConnected &&
      this.active &&
      !this.selection &&
      this.appState.path?.pageId3 === segment
    try {
      const endpoint = type === 'family' ? 'families' : 'people'
      const result = await this.appState.apiGet(
        '/api/' + endpoint + '/?gramps_id=' + encodeURIComponent(id)
      )
      if (!current()) return
      const record = result.data?.find(item => item.gramps_id === id)
      if (!record?.handle)
        throw new Error(result.error || this._('Record unavailable'))
      this.selection = {type, id, handle: record.handle}
    } catch (e) {
      if (current()) {
        this.navigate(true)
        fireEvent(this, 'grampsjs:error', {message: e.message})
      }
    }
  }
  select(record, type = 'person') {
    if (!record?.handle) return
    this.selection = {type, handle: record.handle, id: record.gramps_id}
    this.navigate(true)
  }
  focusPerson(person) {
    if (!person?.gramps_id || person.gramps_id === this.grampsId) return
    if (this.grampsId)
      this.history = [...this.history.slice(-99), this.grampsId]
    this.grampsId = person.gramps_id
    this.selection = null
    this.navigate()
  }
  back() {
    if (!this.history.length) return
    this.grampsId = this.history.at(-1)
    this.history = this.history.slice(0, -1)
    this.selection = null
    this.navigate()
  }
  async find() {
    try {
      const picked = await this.host.pickObject({types: ['person']})
      if (picked && this.active && this.isConnected)
        this.focusPerson(picked.object)
    } catch (e) {
      fireEvent(this, 'grampsjs:error', {message: e.message})
    }
  }
  async addRelative(handle) {
    if (!this.active || !handle || !canUsePicker(this.appState)) return
    const request = ++this.addRequest
    const current = () =>
      this.isConnected &&
      this.active &&
      request === this.addRequest &&
      canUsePicker(this.appState)
    try {
      // Use the chart record just like GrampsjsViewTree. A URL can also
      // select a person outside the generations loaded into the chart.
      const person =
        this.graph?.person(handle) ??
        (await loadRecord(this.appState, 'person', handle))
      if (current())
        this.renderRoot
          .querySelector('grampsjs-tree-chart-add-person')
          ?.open(person)
    } catch (e) {
      if (current())
        fireEvent(this, 'grampsjs:error', {message: this._(e.message)})
    }
  }
  async exportSvg() {
    if (!this.layout || this.exporting) return
    this.exporting = true
    try {
      const svg = await chartSvgDocument(
        NavigatorChart,
        this.layout,
        this.options()
      )
      downloadSvg(svg, 'tree-navigator.svg')
    } catch (e) {
      fireEvent(this, 'grampsjs:error', {message: e.message})
    } finally {
      this.exporting = false
    }
  }
  button(label, path, action, disabled = false, kind = '') {
    return html`<md-icon-button
      class=${kind}
      title=${this._(label)}
      aria-label=${this._(label)}
      ?disabled=${disabled}
      @click=${action}
      ><grampsjs-icon .path=${path} color="currentColor"></grampsjs-icon
    ></md-icon-button>`
  }
  async setPreference(name, value) {
    this.values = viewSettings({...this.values, [name]: value})
    await this.saveConfig(this.values)
  }
  async saveConfig(changes) {
    const result = await this.host.setUserConfig({
      ...this.host.getUserConfig(),
      ...changes,
    })
    if (result?.error)
      fireEvent(this, 'grampsjs:error', {message: result.error})
  }
  generationInput(name, label) {
    return html`<md-filled-text-field
      type="number"
      min="1"
      max=${maxGenerations}
      step="1"
      label=${this._(label)}
      .value=${String(this.values[name])}
      @change=${e => {
        const input = e.currentTarget
        const value = generations(Number(input.value), this.values[name])
        input.value = String(value)
        if (value !== this.values[name]) this.setPreference(name, value)
      }}
    ></md-filled-text-field>`
  }
  nameFormatSetting() {
    return html`<md-filled-select
      label=${this._('Name Display Format')}
      menu-positioning="fixed"
      @change=${e => this.setPreference('nameDisplayFormat', e.target.value)}
    >
      ${['Surname First', 'Given Name First'].map(
        value => html`<md-select-option
          value=${value}
          ?selected=${value === this.values.nameDisplayFormat}
        >
          <div slot="headline">${this._(value)}</div>
        </md-select-option>`
      )}
    </md-filled-select>`
  }
  toggleSetting(name, label) {
    return html`<label
      ><md-checkbox
        aria-label=${this._(label)}
        .checked=${this.values[name]}
        @change=${e => this.setPreference(name, e.target.checked)}
      ></md-checkbox
      >${this._(label)}</label
    >`
  }
  renderSettings() {
    return html`<md-dialog
      ?open=${this.settingsOpen}
      @closed=${() => {
        this.settingsOpen = false
      }}
    >
      <div slot="headline">${this._('Settings')}</div>
      <div slot="content" class="settings">
        ${this.generationInput('ancestors', 'Maximum ancestor generations')}
        ${this.generationInput('descendants', 'Maximum descendant generations')}
        ${this.nameFormatSetting()}
        ${this.toggleSetting('expandPartner', 'Expand partner’s tree')}
        ${this.toggleSetting('groupAncestors', 'Group ancestors by partner')}
      </div>
      <div slot="actions">
        <md-text-button
          @click=${() => {
            this.settingsOpen = false
          }}
          >${this._('Close')}</md-text-button
        >
      </div>
    </md-dialog>`
  }
  renderControls() {
    const home = this.appState.settings?.homePerson
    const v = this.chart.viewport
    return html`<div
      id="controls"
      role="group"
      aria-label=${this._('Navigator')}
    >
      ${this.button(
        'Home person',
        mdiHomeAccount,
        () => this.focusPerson({gramps_id: home}),
        !home || home === this.grampsId
      )}
      ${this.button(
        'Back',
        mdiArrowLeft,
        () => this.back(),
        !this.history.length
      )}
      ${this.button('Find person', mdiAccountSearchOutline, this.find)}
      <span></span>
      ${this.button(
        'Center tree',
        mdiTargetAccount,
        () => v.centreRoot(),
        !this.layout
      )}
      ${this.button(
        'Fit to window',
        mdiFitToScreen,
        () => v.fit(),
        !this.layout
      )}
      <span></span>
      ${this.button(
        'Download SVG',
        mdiDownload,
        () => this.exportSvg(),
        this.exporting || !this.layout
      )}
      ${this.button('Settings', mdiCog, () => {
        this.settingsOpen = true
      })}
    </div>`
  }
  zoomKey(e) {
    if (!this.layout || e.ctrlKey || e.metaKey || e.altKey) return
    if (['+', '=', '-'].includes(e.key)) {
      e.preventDefault()
      this.chart.viewport.zoomBy(e.key === '-' ? 0.8 : 1.25)
    }
  }
  render() {
    return html`<div
        class="navigator"
        ?compact=${this.compact}
        @add-new-person-relation=${e => {
          e.stopPropagation()
          this.addRelative(e.detail.handle)
        }}
      >
        <div class="chart" @keydown=${this.zoomKey}>
          ${this.renderControls()}
          <div
            id="container"
            tabindex="0"
            aria-label=${this._('Navigator')}
            @click=${e => {
              if (
                this.compact &&
                this.selection &&
                !e.defaultPrevented &&
                e.target === this.chart.node
              )
                this.dismiss()
            }}
          >
            ${!this.grampsId
              ? html`<div class="start">
                  <md-outlined-button @click=${this.find}
                    >${this._('Find person')}</md-outlined-button
                  >
                </div>`
              : ''}
            ${this.pending
              ? html`<md-circular-progress
                  indeterminate
                ></md-circular-progress>`
              : ''}
            ${this.error
              ? html`<div class="failure" role="alert">
                  ${this.error}<md-text-button @click=${() => this.load()}
                    >${this._('Retry')}</md-text-button
                  >
                </div>`
              : ''}
          </div>
        </div>
        ${this.compact ? this.renderQuickActions() : this.renderPanel()}
      </div>
      ${this.renderSettings()}
      ${this.active ? relativePicker(this.appState) : ''}`
  }
  dismiss() {
    this.selection = null
    this.navigate(true)
  }

  renderQuickActions() {
    if (!this.active || !this.selection) return ''
    const {type, id, handle} = this.selection
    const person = type === 'person'
    return html`<div
      class="quick-actions"
      role="group"
      aria-label=${this._('Navigator')}
    >
      ${person && canUsePicker(this.appState)
        ? this.button(
            'Add relative',
            mdiPlus,
            () => this.addRelative(handle),
            false,
            'add'
          )
        : ''}
      ${person && id !== this.grampsId
        ? this.button(
            'Focus on person',
            mdiCrosshairsGps,
            () => this.focusPerson({gramps_id: id}),
            false,
            'focus'
          )
        : ''}
      ${this.button(person ? 'Open profile' : 'Open family', mdiOpenInNew, () =>
        fireEvent(this, 'nav', {path: type + '/' + id})
      )}
    </div>`
  }

  renderPanel() {
    return html`<div
        class="divider"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        aria-label=${this._('Panel width')}
        @pointerdown=${this._startResize}
        @pointermove=${this._resizePanel}
        @lostpointercapture=${this._finishResize}
        @keydown=${this._resizeKey}
        @dblclick=${() => {
          this._applyPanelWidth(null)
          this.saveConfig({panelWidth: null})
        }}
      ></div>
      <aside>
        <tree-navigator-panel
          .appState=${this.appState}
          .selection=${this.active ? this.selection : null}
          .focusId=${this.grampsId}
          @focus-relative=${e => this.focusPerson(e.detail)}
          @dismiss=${this.dismiss}
        ></tree-navigator-panel>
      </aside>`
  }
  _startResize(event) {
    if (event.button !== 0 || !event.isPrimary) return
    const divider = event.currentTarget
    this._dragStart = {
      pointerId: event.pointerId,
      x: event.clientX,
      width: divider.nextElementSibling.getBoundingClientRect().width,
    }
    divider.setPointerCapture(event.pointerId)
  }

  _resizePanel(event) {
    const divider = event.currentTarget
    if (!divider.hasPointerCapture(event.pointerId) || !this._dragStart) return
    this._dragStart.value = this._setPanelWidth(
      divider,
      this._dragStart.width + this._dragStart.x - event.clientX
    )
  }

  _finishResize(event) {
    if (this._dragStart?.pointerId !== event.pointerId) return
    const {value} = this._dragStart
    this._dragStart = null
    if (value != null) this.saveConfig({panelWidth: value})
  }

  _resizeKey(event) {
    const divider = event.currentTarget
    const width = divider.nextElementSibling.getBoundingClientRect().width
    const steps = {
      ArrowLeft: width + 20,
      ArrowRight: width - 20,
      Home: 0,
      End: Infinity,
    }
    if (!Object.hasOwn(steps, event.key)) return
    event.preventDefault()
    const panelWidth = this._setPanelWidth(divider, steps[event.key])
    this.saveConfig({panelWidth})
  }

  _setPanelWidth(divider, width) {
    const grid = divider.parentElement
    const total = grid.clientWidth
    const value = Math.min(
      total * 0.65,
      Math.max(Math.min(280, total * 0.45), width)
    )
    this._applyPanelWidth(value)
    return value
  }

  _applyPanelWidth(width) {
    if (Number.isFinite(width) && width > 0)
      this.style.setProperty('--panel-width', width + 'px')
    else this.style.removeProperty('--panel-width')
  }

  handleResize() {
    this.draw()
    const divider = this.renderRoot.querySelector('.divider')
    if (!divider || !divider.parentElement.clientWidth) return
    const total = divider.parentElement.clientWidth
    divider.setAttribute(
      'aria-valuemin',
      Math.round(Math.min(280, total * 0.45))
    )
    divider.setAttribute('aria-valuemax', Math.round(total * 0.65))
    divider.setAttribute(
      'aria-valuenow',
      divider.nextElementSibling.offsetWidth
    )
  }

  static get styles() {
    return [
      css`
        :host {
          display: block;
        }
        .navigator {
          --navigator-selection: #64b5f6;
          display: grid;
          grid-template-columns: minmax(0, 1fr) 0 clamp(
              min(280px, 45%),
              var(--panel-width, clamp(370px, 37%, 640px)),
              65%
            );
          height: var(--grampsjs-content-height, calc(100dvh - 64px));
          min-height: 0;
          color: var(--md-sys-color-on-surface);
          --grampsjs-chart-person-box: var(
            --md-sys-color-surface-container-highest,
            #e6e6e6
          );
          --grampsjs-chart-link: var(--md-sys-color-outline, #999);
          --grampsjs-body-font-color-90: var(--md-sys-color-on-surface, #222);
        }
        aside {
          display: flex;
          flex-direction: column;
          min-height: 0;
          min-width: 0;
          box-shadow: inset 0 1px var(--md-sys-color-outline-variant, #8885);
          border-inline-start: 1px solid
            var(--md-sys-color-outline-variant, #8885);
        }
        .chart {
          display: flex;
          flex-direction: column;
          min-height: 0;
          container-type: inline-size;
        }
        #controls,
        .settings label {
          display: flex;
          align-items: center;
        }
        #controls {
          flex: none;
          align-self: flex-start;
          margin: 8px 12px 0;
          background-color: var(--md-sys-color-surface-container-low);
          border-radius: 16px;
          height: 40px;
          padding: 0 10px 0 5px;
          --md-icon-button-icon-size: 26px;
          --md-icon-button-icon-color: var(
            --grampsjs-body-font-color-35,
            color-mix(in srgb, currentColor 45%, transparent)
          );
          --md-icon-button-disabled-icon-color: var(
            --grampsjs-body-font-color-10,
            color-mix(in srgb, currentColor 15%, transparent)
          );
          --md-icon-button-disabled-icon-opacity: 1;
        }
        #controls span {
          width: 1px;
          height: 24px;
          margin: 0 8px;
          background-color: var(--grampsjs-body-font-color-10, #8884);
        }
        @container (max-width: 354px) {
          #controls {
            margin: 6px 4px 0;
            padding: 0;
            --md-icon-button-state-layer-width: min(
              40px,
              calc((100cqw - 18px) / 7)
            );
          }
          #controls span {
            margin: 0 2px;
          }
        }
        .settings {
          display: grid;
          gap: 16px;
          min-width: min(300px, 65vw);
        }
        .settings label {
          cursor: pointer;
          gap: 10px;
        }
        #container {
          touch-action: none;
          position: relative;
          flex: 1;
          min-height: 0;
          overflow: hidden;
        }
        #container:focus:not(:focus-visible) {
          outline: none;
        }
        #container svg {
          height: 100%;
          width: 100%;
          display: block;
        }
        .start,
        .failure,
        md-circular-progress {
          position: absolute;
          z-index: 1;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
        }
        .failure {
          display: flex;
          align-items: center;
          background: var(--md-sys-color-surface-container-high, #eee);
          border-radius: 16px;
          padding: 8px 20px;
          width: max-content;
          max-width: 85%;
        }
        .navigator #container,
        .navigator #container svg * {
          -webkit-user-select: none;
          user-select: none;
        }
        .divider {
          position: relative;
          z-index: 4;
          width: 12px;
          justify-self: center;
          cursor: col-resize;
          touch-action: none;
          user-select: none;
        }
        .divider::before {
          content: '';
          position: absolute;
          inset: 0 5px;
        }
        .divider:is(:hover, :focus-visible, :active)::before {
          background: var(--navigator-selection);
        }
        /* The circle itself shows keyboard focus via :focus-visible. */
        .navigator-card :is(.navigator-focus, .add-person-btn):focus,
        .navigator .family-chip:focus {
          outline: none;
        }
        /* Scale the disc around its local origin, preserving the SVG
           translation of the button and the position of its icon. */
        .navigator-card
          :is(.navigator-focus, .add-person-btn)
          > circle:first-of-type {
          transform-origin: 0 0;
          stroke: transparent;
          stroke-width: 1.25;
        }
        .navigator-card
          :is(.navigator-focus, .add-person-btn):is(:hover, :focus-visible)
          > circle:first-of-type {
          opacity: 1;
          filter: brightness(1.18);
          stroke: rgb(255 255 255 / 75%);
        }
        .navigator .family-chip[role='button'] {
          transform-box: fill-box;
          transform-origin: center;
        }
        .navigator .family-chip:is(:hover, :focus-visible) {
          filter: brightness(1.18) drop-shadow(0 0 3px rgb(187 131 93 / 65%));
        }
        .navigator
          .family-chip[aria-pressed='false']:is(:hover, :focus-visible) {
          stroke: var(--md-sys-color-primary, #bb835d);
          stroke-width: 2.5;
        }
        @media (prefers-reduced-motion: no-preference) {
          .navigator .family-chip[role='button'] {
            transition: transform 140ms ease-out, filter 140ms ease-out,
              stroke 140ms ease-out;
          }
          .navigator .family-chip:is(:hover, :focus-visible) {
            transform: scale(1.15);
          }
          .navigator .family-chip:active {
            transform: scale(0.96);
            transition-duration: 65ms;
          }
          .navigator-card
            :is(.navigator-focus, .add-person-btn)
            > circle:first-of-type {
            transition: transform 140ms ease-out, filter 140ms ease-out,
              stroke 140ms ease-out;
          }
          .navigator-card
            :is(.navigator-focus, .add-person-btn):is(:hover, :focus-visible)
            > circle:first-of-type {
            transform: scale(1.17);
          }
          .navigator-card
            :is(.navigator-focus, .add-person-btn):active
            > circle:first-of-type {
            transform: scale(0.96);
            transition-duration: 65ms;
          }
        }
        @media (hover: hover) {
          .navigator-card:not(:hover):not(:focus-within)
            :is(.navigator-focus, .add-person-btn) {
            opacity: 0;
            pointer-events: none;
          }
        }
        @media (hover: none) {
          .navigator-card:not(.navigator-selected):not(:focus-within)
            :is(.navigator-focus, .add-person-btn) {
            opacity: 0;
            pointer-events: none;
          }
        }
        .navigator[compact] {
          position: relative;
          grid-template-columns: minmax(0, 1fr);
          grid-template-rows: minmax(0, 1fr);
        }
        .navigator[compact] :is(.add-person-btn, .navigator-focus) {
          display: none;
        }
        .quick-actions {
          position: absolute;
          bottom: calc(12px + env(safe-area-inset-bottom, 0px));
          justify-self: center;
          display: flex;
          align-items: center;
          padding: 6px 8px;
          gap: 8px;
          --md-icon-button-icon-color: var(--md-sys-color-on-surface-variant);
          border-radius: 28px;
          background: var(--md-sys-color-surface-container-high, #292929);
          box-shadow: 0 2px 10px #0004;
        }
        .quick-actions :is(.add, .focus) {
          border-radius: 50%;
          --md-icon-button-icon-color: white;
          --md-icon-button-hover-icon-color: white;
          --md-icon-button-focus-icon-color: white;
        }
        .quick-actions .add {
          background: #3088cf;
        }
        .quick-actions .focus {
          background: #895637;
        }
        @media (max-width: 720px) {
          .divider {
            display: none;
          }
          .navigator {
            grid-template-columns: minmax(0, 1fr);
            grid-template-rows: 58% 42%;
          }
        }
      `,
    ]
  }
}
