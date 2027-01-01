import {html, LitElement} from 'lit'
import {GrampsjsPluginMixin, fireEvent} from '@gramps-web/plugin-sdk'
import {navigatorPath} from './navigation.js'
import {mdiCompassOutline} from '@mdi/js'
import translations from 'virtual:translations'
import {TreeNavigator} from './tree.js'

class PersonLink extends GrampsjsPluginMixin(LitElement) {
  static get translations() {
    return translations
  }
  static get properties() {
    return {data: {attribute: false}}
  }
  render() {
    if (!this.data?.gramps_id) return null
    return html`<md-filled-button
      @click=${() =>
        fireEvent(this, 'nav', {path: navigatorPath(this.data.gramps_id)})}
    >
      <grampsjs-icon
        slot="icon"
        .path=${mdiCompassOutline}
        color="currentColor"
      ></grampsjs-icon>
      ${this._('Show in Navigator')}
    </md-filled-button>`
  }
}

export async function register(host) {
  await host.ready()
  class Navigator extends TreeNavigator {
    get host() {
      return host
    }
  }
  customElements.define('tree-navigator-view', Navigator)
  customElements.define('tree-navigator-person-link', PersonLink)
  host.registerTranslations(translations)
  host.registerObjectSection({
    name: 'person-link',
    tag: 'tree-navigator-person-link',
    title: 'Navigator',
    objectTypes: ['person'],
    condition: data => Boolean(data?.gramps_id),
  })
  host.registerView({
    name: 'browse',
    tag: 'tree-navigator-view',
    title: 'Navigator',
    icon: mdiCompassOutline,
  })
}
