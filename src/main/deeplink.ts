import { app } from 'electron'
import path from 'path'

import { mainApi } from '@shared/api/main'
import { SharedConstantsHelper } from '@shared/helpers/SharedConstantsHelper'

export class MainDeeplinkHelper {
  static initialUri: string | undefined = undefined

  static #onOpenUrl(_event: Electron.Event, url: string) {
    this.initialUri = url

    mainApi.send('deeplink:connection', url)
  }

  static #onGetInitialUri() {
    return this.initialUri
  }

  static #onResetInitialUri() {
    this.initialUri = undefined
  }

  static setupProtocol() {
    if (!process.defaultApp) {
      SharedConstantsHelper.DEEPLINK_PROTOCOLS.forEach(protocol => app.setAsDefaultProtocolClient(protocol))

      return
    }

    if (process.argv.length < 2) return

    SharedConstantsHelper.DEEPLINK_PROTOCOLS.forEach(protocol =>
      app.setAsDefaultProtocolClient(protocol, process.execPath, [path.resolve(process.argv[1])])
    )
  }

  static setupHandler() {
    app.on('open-url', this.#onOpenUrl.bind(this))

    mainApi.listenAsync('deeplink:getInitialUri', this.#onGetInitialUri.bind(this))
    mainApi.listenAsync('deeplink:resetInitialUri', this.#onResetInitialUri.bind(this))
  }
}
