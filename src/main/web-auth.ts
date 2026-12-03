import { createCredential } from 'electron-webauthn'

import { mainApi } from '@shared/api/main'
import type { TIpcMainAsyncOptions, TWebAuthCreateCredentialParams } from '@shared/types/api'

export class MainWebAuthHelper {
  static async #onCreateCredential({ args, window }: TIpcMainAsyncOptions<TWebAuthCreateCredentialParams>) {
    const rpId = args?.rp.id
    if (!rpId) throw new Error('rp.id is required')

    // The renderer is served from file://, which can never match an rpId. The native layer validates the origin
    // against the rpId, so we vouch for it here; macOS still gates the rpId through the associated domains entitlement.
    return await createCredential(args, {
      currentOrigin: `https://${rpId}`,
      topFrameOrigin: undefined,
      nativeWindowHandle: window.getNativeWindowHandle(),
    })
  }

  static setupHandlers() {
    mainApi.listenAsync('webAuth:createCredential', this.#onCreateCredential.bind(this))
  }
}
