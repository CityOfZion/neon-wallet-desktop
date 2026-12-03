import type { BrowserWindow } from 'electron'
import type { CreateCredentialResult, GetCredentialResult } from 'electron-webauthn'
import { createCredential, getCredential } from 'electron-webauthn'
import { match } from 'ts-pattern'

import { mainApi } from '@shared/api/main'
import type {
  TIpcMainAsyncOptions,
  TWebAuthCreateCredentialParams,
  TWebAuthGetCredentialParams,
} from '@shared/types/api'

const UNSUPPORTED_PLATFORM_ERROR = new Error(`Native WebAuthn is not supported on ${process.platform}`)

export class MainWebAuthHelper {
  // The renderer is served from file://, which can never match an rpId. The native layers validate the origin
  // against the rpId (macOS) or put it in clientDataJSON (both), so we vouch for it here. macOS still gates the rpId
  // through the associated domains entitlement.
  static #getCallOptions(rpId: string, window: BrowserWindow) {
    return {
      currentOrigin: `https://${rpId}`,
      topFrameOrigin: undefined,
      nativeWindowHandle: window.getNativeWindowHandle(),
    }
  }

  static async #onCreateCredential({
    args,
    window,
  }: TIpcMainAsyncOptions<TWebAuthCreateCredentialParams>): Promise<CreateCredentialResult> {
    const rpId = args?.rp.id
    if (!rpId) throw new Error('rp.id is required')

    const options = this.#getCallOptions(rpId, window)

    return await match(process.platform)
      .with('darwin', () => createCredential(args, options))
      .with('win32', async () => {
        const { MainWebAuthWindowsHelper } = await import('./web-auth-windows')
        return MainWebAuthWindowsHelper.createCredential(args, options)
      })
      .otherwise(async () => ({
        success: false as const,
        error: 'NotAllowedError' as const,
        errorObject: UNSUPPORTED_PLATFORM_ERROR,
      }))
  }

  static async #onGetCredential({
    args,
    window,
  }: TIpcMainAsyncOptions<TWebAuthGetCredentialParams>): Promise<GetCredentialResult> {
    const rpId = args?.rpId
    if (!rpId) throw new Error('rpId is required')

    const options = this.#getCallOptions(rpId, window)

    return await match(process.platform)
      .with('darwin', () => getCredential(args, options))
      .with('win32', async () => {
        const { MainWebAuthWindowsHelper } = await import('./web-auth-windows')
        return MainWebAuthWindowsHelper.getCredential(args, options)
      })
      .otherwise(async () => ({
        success: false as const,
        error: 'NotAllowedError' as const,
        errorObject: UNSUPPORTED_PLATFORM_ERROR,
      }))
  }

  static setupHandlers() {
    mainApi.listenAsync('webAuth:createCredential', this.#onCreateCredential.bind(this))
    mainApi.listenAsync('webAuth:getCredential', this.#onGetCredential.bind(this))
  }
}
