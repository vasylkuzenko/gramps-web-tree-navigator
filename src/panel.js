import {LitElement, html, css, nothing} from 'lit'
import {GrampsjsPluginMixin, fireEvent} from '@gramps-web/plugin-sdk'
import {
  mdiClose,
  mdiArrowLeft,
  mdiLayersOutline,
  mdiPlus,
  mdiCrosshairsGps,
  mdiOpenInNew,
  mdiPencil,
  mdiCalendarOutline,
  mdiBookOpenPageVariantOutline,
} from '@mdi/js'
import translations from 'virtual:translations'
import {displayName, loadRecord, loadSources} from './records.js'
import {
  canEmbed,
  canUsePicker,
  nativeEditor,
  canPreviewMedia,
} from './nativeEditor.js'

class DetailPanel extends GrampsjsPluginMixin(LitElement) {
  static get translations() {
    return translations
  }
  static get properties() {
    return {
      selection: {type: Object},
      focusId: {type: String},
      record: {state: true},
      sources: {state: true},
      linked: {state: true},
      previewIndex: {state: true},
      mode: {state: true},
      error: {state: true},
    }
  }
  constructor() {
    super()
    this.rev = 0
    this.mode = 'record'
  }
  willUpdate(changed) {
    const prev = changed.get('appState')
    if (
      changed.has('selection') ||
      (changed.has('appState') &&
        prev?.permissions?.canEdit !== this.appState.permissions?.canEdit)
    ) {
      this.load()
    } else if (
      changed.has('appState') &&
      this.mode === 'links' &&
      !this.linked &&
      (prev?.i18n?.lang !== this.appState.i18n?.lang ||
        prev?.settings?.dateFormat !== this.appState.settings?.dateFormat)
    ) {
      this.load('links')
    }
  }
  disconnectedCallback() {
    this.rev++
    super.disconnectedCallback()
  }
  async load(mode = 'record') {
    const r = ++this.rev
    const current = () => r === this.rev && this.isConnected
    this.error = ''
    this.record = null
    this.sources = []
    this.linked = null
    this.previewIndex = -1
    this.mode = mode
    if (!this.selection) return
    this.renderRoot.querySelector('section')?.scrollTo?.(0, 0)
    const {type, handle} = this.selection
    if (mode === 'record' && canEmbed(this.selection)) return
    try {
      const record = await loadRecord(
        this.appState,
        type,
        handle,
        mode === 'links'
      )
      if (!current()) return
      this.record = record
      const citations = record.extended?.citations
      if (mode === 'links' && citations?.length) {
        this.sources = null
        const sources = await loadSources(this.appState, citations, current)
        if (current()) this.sources = sources
      }
    } catch (e) {
      if (current()) this.error = this._(String(e.message || e))
    }
  }
  button(label, path, action, kind = '', context = '') {
    return html`<md-icon-button
      class=${kind}
      title=${this._(label)}
      aria-label=${context ? this._(label) + ' ' + context : this._(label)}
      @click=${action}
      ><grampsjs-icon .path=${path} color="currentColor"></grampsjs-icon
    ></md-icon-button>`
  }
  render() {
    if (!this.selection)
      return html`<div class="empty">
        <p>${this._('Select a person in the tree to view their details.')}</p>
        <small
          >${this._('Double-click a person to focus the tree on them.')}</small
        >
      </div>`
    const person = this.selection.type === 'person'
    const p = this.record
    const item = this.linked ?? this.selection
    const actions = this.mode === 'record'
    const embedded = (actions || this.linked) && canEmbed(item)
    const editing = embedded && this.appState.permissions?.canEdit
    return html`<header class=${editing ? 'editing' : ''}>
        ${this.mode === 'links'
          ? this.button('Back', mdiArrowLeft, () =>
              this.load(this.linked ? 'links' : undefined)
            )
          : ''}
        ${actions && person && this.selection.id !== this.focusId
          ? this.button(
              'Focus on person',
              mdiCrosshairsGps,
              () =>
                fireEvent(this, 'focus-relative', {
                  gramps_id: this.selection.id,
                }),
              'focus'
            )
          : ''}
        ${actions && person && canUsePicker(this.appState)
          ? this.button(
              'Add relative',
              mdiPlus,
              () =>
                fireEvent(this, 'add-new-person-relation', {
                  handle: this.selection.handle,
                }),
              'add'
            )
          : ''}
        <span class="spacer"></span>
        ${actions
          ? this.button('Linked records', mdiLayersOutline, () =>
              this.load('links')
            )
          : ''}
        ${item.id
          ? html`<a
              href=${'/' + item.type + '/' + encodeURIComponent(item.id)}
              target="_blank"
              rel="noopener"
              aria-label=${this._('Open in new tab')}
              title=${this._('Open in new tab')}
              ><grampsjs-icon
                .path=${mdiOpenInNew}
                color="currentColor"
              ></grampsjs-icon
            ></a>`
          : ''}
        ${this.button('Close', mdiClose, () => fireEvent(this, 'dismiss', {}))}
      </header>
      <section>
        ${this.error
          ? html`<div role="alert">
              ${this.error}
              <md-text-button @click=${() => this.load(this.mode)}
                >${this._('Reload')}</md-text-button
              >
            </div>`
          : ''}
        ${embedded
          ? nativeEditor(item, this.appState)
          : p
          ? this.mode === 'links'
            ? this.links()
            : html`<h2>${person ? displayName(p) : this._('Family')}</h2>`
          : this.error
          ? ''
          : html`<md-circular-progress indeterminate></md-circular-progress>`}
      </section>`
  }
  links() {
    const {extended = {}, profile = {}} = this.record
    const events = extended.events ?? []
    const media = (extended.media ?? []).filter(m => m?.handle && m.gramps_id)
    const refs = new Map(
      (this.record.media_list ?? []).map(ref => [ref.ref, ref])
    )
    return html`<h3>${this._('Linked records')}</h3>
      ${!events.length && !media.length && this.sources?.length === 0
        ? this._('No linked records')
        : ''}
      ${events.length ? html`<h4>${this._('Events')}</h4>` : ''}
      ${events.map((event, index) => {
        const data = profile.events?.[index]
        const type = data?.type || event?.type?.string || event?.type
        return this.linkItem(
          event,
          'event',
          [
            typeof type === 'string' ? this._(type) : '',
            data?.date,
            event?.description,
          ]
            .filter(Boolean)
            .join(' · '),
          event?.media_list?.[0]
        )
      })}
      ${media.length ? html`<h4>${this._('Gallery')}</h4>` : ''}
      ${media.map((obj, index) =>
        this.linkItem(
          obj,
          'media',
          obj?.desc || obj?.path?.split('/').pop(),
          refs.get(obj.handle),
          index
        )
      )}
      ${this.sources?.length ? html`<h4>${this._('Sources')}</h4>` : nothing}
      ${this.sources?.map(source =>
        this.linkItem(source, 'source', source.title, source.media_list?.[0])
      )}
      ${!this.sources && !this.error
        ? html`<md-circular-progress indeterminate></md-circular-progress>`
        : nothing}
      ${media.length && canPreviewMedia()
        ? html` <grampsjs-view-media-lightbox
            active
            .appState=${this.appState}
            .handle=${media[this.previewIndex]?.handle}
            .hideLeftArrow=${this.previewIndex <= 0}
            .hideRightArrow=${this.previewIndex >= media.length - 1}
            @lightbox:left=${() => {
              if (this.previewIndex > 0) this.previewIndex--
            }}
            @lightbox:right=${() => {
              if (this.previewIndex < media.length - 1) this.previewIndex++
            }}
            @rect:clicked=${e =>
              fireEvent(this, 'nav', {path: e.detail.target})}
          ></grampsjs-view-media-lightbox>`
        : nothing}`
  }
  thumbnail(obj, type, ref) {
    const media =
      type === 'media'
        ? obj
        : obj.extended?.media?.find(m => !ref?.ref || m.handle === ref.ref)
    const handle = ref?.ref || media?.handle
    return html`<span class="thumbnail" aria-hidden="true">
      ${handle
        ? html`<grampsjs-img
            handle=${handle}
            size="52"
            square
            cover
            .rect=${ref?.rect ?? []}
            .mime=${media?.mime ?? ''}
            .checksum=${media?.checksum ?? null}
          ></grampsjs-img>`
        : html`<grampsjs-icon
            .path=${type === 'source'
              ? mdiBookOpenPageVariantOutline
              : mdiCalendarOutline}
            color="currentColor"
          ></grampsjs-icon>`}
    </span>`
  }
  linkItem(obj, type, label, ref, index) {
    if (!obj?.gramps_id || !obj.handle) return nothing
    const sel = {type, id: obj.gramps_id, handle: obj.handle}
    const content = html`${this.thumbnail(obj, type, ref)}<span class="caption"
        >${label || sel.id}${label
          ? html`<small>${sel.id}</small>`
          : nothing}</span
      >`
    const openRecord = () => {
      this.linked = sel
      this.renderRoot.querySelector('section')?.scrollTo?.(0, 0)
    }
    const canPreview =
      type !== 'media'
        ? customElements.get('grampsjs-object-preview')
        : canPreviewMedia()
    const preview = e => {
      if (type !== 'media') {
        fireEvent(window, 'object:preview-show', {
          objectType: type,
          grampsId: sel.id,
          anchorRect: e.currentTarget.getBoundingClientRect(),
          pinned: true,
        })
      } else {
        this.previewIndex = index
        this.renderRoot.querySelector('grampsjs-view-media-lightbox').open()
      }
    }
    return html`<div class="record-row">
      ${canPreview
        ? html`<button class="relative" @click=${preview}>${content}</button>`
        : html`<a
            class="relative"
            target="_blank"
            rel="noopener"
            href=${'/' + type + '/' + encodeURIComponent(sel.id)}
            >${content}</a
          >`}
      ${canEmbed(sel) && this.appState.permissions?.canEdit
        ? this.button(
            'Edit',
            mdiPencil,
            openRecord,
            'edit-' + type,
            label || sel.id
          )
        : nothing}
    </div>`
  }
  static get styles() {
    return css`
      :host {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
        overflow: hidden;
      }
      .native-editor {
        display: block;
        margin: 0;
        min-width: 0;
      }
      .thumbnail {
        display: grid;
        place-items: center;
        flex: none;
        width: 52px;
        height: 52px;
        border-radius: 9px;
        overflow: hidden;
        color: var(--md-sys-color-on-surface-variant);
        background: var(--md-sys-color-surface-container-highest, #8882);
      }
      .thumbnail grampsjs-img {
        width: 100%;
      }
      .caption {
        flex: 1;
        min-width: 0;
      }
      .record-row {
        display: flex;
        align-items: center;
      }
      .record-row .relative {
        flex: 1;
        min-width: 0;
      }
      a.relative {
        color: inherit;
        text-decoration: none;
        box-sizing: border-box;
      }
      section {
        padding: 6px 24px 24px;
        overflow: auto;
        overscroll-behavior: contain;
        overflow-wrap: anywhere;
      }
      .empty {
        margin: auto;
        padding: 20px;
        text-align: center;
        line-height: 1.5;
        color: var(--md-sys-color-on-surface-variant);
      }
      .empty p {
        margin: 0 0 6px;
      }
      header,
      .relative,
      header a {
        display: flex;
        align-items: center;
      }
      header {
        padding: 6px 10px;
        flex-wrap: wrap;
        color: var(--md-sys-color-on-surface-variant);
      }
      header.editing {
        box-shadow: inset 0 3px var(--navigator-selection);
      }
      .spacer {
        flex: 1;
      }
      header a {
        border-radius: 50%;
        width: 38px;
        height: 38px;
        justify-content: center;
        color: inherit;
      }
      a:hover,
      .relative:hover {
        background: var(--md-sys-color-surface-container-highest, #8882);
      }
      .focus,
      .add {
        --md-icon-button-state-layer-width: 28px;
        --md-icon-button-state-layer-height: 28px;
        --md-icon-button-icon-size: 19px;
        --md-icon-button-icon-color: white;
        --md-icon-button-hover-icon-color: white;
        --md-icon-button-hover-state-layer-color: white;
        color: white;
        border-radius: 50%;
        width: 28px;
        height: 28px;
        margin: 0 6px;
      }
      .focus {
        background: #895637;
      }
      .add {
        background: #3088cf;
      }
      h2 {
        font-size: 22px;
        line-height: 1.25;
        margin: 14px 0;
      }
      button {
        font: inherit;
        color: inherit;
        cursor: pointer;
        border: 0;
      }
      h4 {
        font-size: 15px;
        margin: 11px 0 8px;
      }
      .relative {
        width: 100%;
        padding: 10px 6px;
        gap: 14px;
        border-radius: 12px;
        background: none;
        text-align: start;
        line-height: 1.4;
      }
      small {
        display: block;
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant);
      }
      [role='alert'] {
        color: var(--md-sys-color-error, #b3261e);
      }
      @media (max-width: 720px) {
        section {
          padding: 0 14px 16px;
        }
      }
    `
  }
}
customElements.define('tree-navigator-panel', DetailPanel)
