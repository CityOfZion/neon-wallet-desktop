import { COSEKeyType, type COSEPublicKey, parseAttestationObject } from '@oslojs/webauthn'
import type {
  CreateCredentialErrorCodes,
  CreateCredentialResult,
  CreateCredentialSuccessData,
  GetCredentialErrorCodes,
  GetCredentialResult,
} from 'electron-webauthn'
import koffi from 'koffi'
import { createPublicKey, type webcrypto } from 'node:crypto'
import { match } from 'ts-pattern'

import type {
  TWebAuthBufferSource,
  TWebAuthCreateCredentialParams,
  TWebAuthCredentialDescriptor,
  TWebAuthGetCredentialParams,
} from '@shared/types/api'

// Bindings for the Windows WebAuthn API (webauthn.dll, Windows 10 1903+). Unlike the renderer's navigator.credentials,
// this API does not check the page origin, so it works when the app is loaded from file://.
// Struct layouts follow webauthn.h: https://github.com/microsoft/webauthn/blob/master/webauthn.h

type TWindowsCallOptions = {
  currentOrigin: string
  nativeWindowHandle: Buffer
}

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000

const WEBAUTHN_AUTHENTICATOR_ATTACHMENT = { any: 0, platform: 1, 'cross-platform': 2 } as const
const WEBAUTHN_USER_VERIFICATION_REQUIREMENT = { any: 0, required: 1, preferred: 2, discouraged: 3 } as const
const WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE = { any: 0, none: 1, indirect: 2, direct: 3, enterprise: 3 } as const

const WEBAUTHN_CTAP_TRANSPORT = {
  usb: 0x1,
  nfc: 0x2,
  ble: 0x4,
  internal: 0x10,
  hybrid: 0x20,
} as const

const WEBAUTHN_CREDENTIAL_TYPE_PUBLIC_KEY = 'public-key'
const WEBAUTHN_HASH_ALGORITHM_SHA_256 = 'SHA-256'

class WebAuthnDll {
  static #instance: WebAuthnDll | undefined

  readonly apiVersion: number

  readonly #makeCredential: koffi.KoffiFunction
  readonly #getAssertion: koffi.KoffiFunction
  readonly #freeCredentialAttestation: koffi.KoffiFunction
  readonly #freeAssertion: koffi.KoffiFunction
  readonly #getErrorName: koffi.KoffiFunction

  readonly #types: ReturnType<typeof WebAuthnDll.defineTypes>

  private constructor() {
    const lib = koffi.load('webauthn.dll')

    this.#types = WebAuthnDll.defineTypes()

    const getApiVersionNumber = lib.func('__stdcall', 'WebAuthNGetApiVersionNumber', 'uint32_t', [])
    this.apiVersion = getApiVersionNumber()

    this.#makeCredential = lib.func('__stdcall', 'WebAuthNAuthenticatorMakeCredential', 'int32_t', [
      'void *',
      koffi.pointer(this.#types.rpEntity),
      koffi.pointer(this.#types.userEntity),
      koffi.pointer(this.#types.coseCredentialParameters),
      koffi.pointer(this.#types.clientData),
      koffi.pointer(this.#types.makeCredentialOptions),
      koffi.out(koffi.pointer('void *')),
    ])
    this.#getAssertion = lib.func('__stdcall', 'WebAuthNAuthenticatorGetAssertion', 'int32_t', [
      'void *',
      'str16',
      koffi.pointer(this.#types.clientData),
      koffi.pointer(this.#types.getAssertionOptions),
      koffi.out(koffi.pointer('void *')),
    ])
    this.#freeCredentialAttestation = lib.func('__stdcall', 'WebAuthNFreeCredentialAttestation', 'void', ['void *'])
    this.#freeAssertion = lib.func('__stdcall', 'WebAuthNFreeAssertion', 'void', ['void *'])
    this.#getErrorName = lib.func('__stdcall', 'WebAuthNGetErrorName', 'str16', ['int32_t'])
  }

  static get(): WebAuthnDll {
    if (!this.#instance) this.#instance = new WebAuthnDll()
    return this.#instance
  }

  static defineTypes() {
    const extension = koffi.struct({
      pwszExtensionIdentifier: 'str16',
      cbExtension: 'uint32_t',
      pvExtension: 'void *',
    })

    const extensions = koffi.struct({
      cExtensions: 'uint32_t',
      pExtensions: koffi.pointer(extension),
    })

    const credential = koffi.struct({
      dwVersion: 'uint32_t',
      cbId: 'uint32_t',
      pbId: 'uint8_t *',
      pwszCredentialType: 'str16',
    })

    const credentials = koffi.struct({
      cCredentials: 'uint32_t',
      pCredentials: koffi.pointer(credential),
    })

    const rpEntity = koffi.struct({
      dwVersion: 'uint32_t',
      pwszId: 'str16',
      pwszName: 'str16',
      pwszIcon: 'str16',
    })

    const userEntity = koffi.struct({
      dwVersion: 'uint32_t',
      cbId: 'uint32_t',
      pbId: 'uint8_t *',
      pwszName: 'str16',
      pwszIcon: 'str16',
      pwszDisplayName: 'str16',
    })

    const coseCredentialParameter = koffi.struct({
      dwVersion: 'uint32_t',
      pwszCredentialType: 'str16',
      lAlg: 'int32_t',
    })

    const coseCredentialParameters = koffi.struct({
      cCredentialParameters: 'uint32_t',
      pCredentialParameters: koffi.pointer(coseCredentialParameter),
    })

    const clientData = koffi.struct({
      dwVersion: 'uint32_t',
      cbClientDataJSON: 'uint32_t',
      pbClientDataJSON: 'uint8_t *',
      pwszHashAlgId: 'str16',
    })

    // WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS up to version 4
    const makeCredentialOptions = koffi.struct({
      dwVersion: 'uint32_t',
      dwTimeoutMilliseconds: 'uint32_t',
      CredentialList: credentials,
      Extensions: extensions,
      dwAuthenticatorAttachment: 'uint32_t',
      bRequireResidentKey: 'int32_t',
      dwUserVerificationRequirement: 'uint32_t',
      dwAttestationConveyancePreference: 'uint32_t',
      dwFlags: 'uint32_t',
      // Version 2
      pCancellationId: 'void *',
      // Version 3
      pExcludeCredentialList: 'void *',
      // Version 4
      dwEnterpriseAttestation: 'uint32_t',
      dwLargeBlobSupport: 'uint32_t',
      bPreferResidentKey: 'int32_t',
    })

    // WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS up to version 4
    const getAssertionOptions = koffi.struct({
      dwVersion: 'uint32_t',
      dwTimeoutMilliseconds: 'uint32_t',
      CredentialList: credentials,
      Extensions: extensions,
      dwAuthenticatorAttachment: 'uint32_t',
      dwUserVerificationRequirement: 'uint32_t',
      dwFlags: 'uint32_t',
      // Version 2
      pwszU2fAppId: 'str16',
      // Version 3
      pbU2fAppId: 'void *',
      pCancellationId: 'void *',
      // Version 4
      pAllowCredentialList: 'void *',
    })

    // WEBAUTHN_CREDENTIAL_ATTESTATION, version 1 fields
    const credentialAttestationV1Fields = {
      dwVersion: 'uint32_t',
      pwszFormatType: 'str16',
      cbAuthenticatorData: 'uint32_t',
      pbAuthenticatorData: 'void *',
      cbAttestation: 'uint32_t',
      pbAttestation: 'void *',
      dwAttestationDecodeType: 'uint32_t',
      pvAttestationDecode: 'void *',
      cbAttestationObject: 'uint32_t',
      pbAttestationObject: 'void *',
      cbCredentialId: 'uint32_t',
      pbCredentialId: 'void *',
    }
    const credentialAttestationV3Fields = {
      ...credentialAttestationV1Fields,
      // Version 2
      Extensions: extensions,
      // Version 3
      dwUsedTransport: 'uint32_t',
    }
    const credentialAttestationV1 = koffi.struct(credentialAttestationV1Fields)
    const credentialAttestationV3 = koffi.struct(credentialAttestationV3Fields)
    const credentialAttestationV4 = koffi.struct({
      ...credentialAttestationV3Fields,
      // Version 4
      bEpAtt: 'int32_t',
      bLargeBlobSupported: 'int32_t',
      bResidentKey: 'int32_t',
    })

    // WEBAUTHN_ASSERTION, version 1 fields
    const assertionV1Fields = {
      dwVersion: 'uint32_t',
      cbAuthenticatorData: 'uint32_t',
      pbAuthenticatorData: 'void *',
      cbSignature: 'uint32_t',
      pbSignature: 'void *',
      Credential: koffi.struct({
        dwVersion: 'uint32_t',
        cbId: 'uint32_t',
        pbId: 'void *',
        pwszCredentialType: 'str16',
      }),
      cbUserId: 'uint32_t',
      pbUserId: 'void *',
    }
    const assertionV1 = koffi.struct(assertionV1Fields)
    const assertionV4 = koffi.struct({
      ...assertionV1Fields,
      // Version 2
      Extensions: extensions,
      cbCredLargeBlob: 'uint32_t',
      pbCredLargeBlob: 'void *',
      dwCredLargeBlobStatus: 'uint32_t',
      // Version 3
      pHmacSecret: 'void *',
      // Version 4
      dwUsedTransport: 'uint32_t',
    })

    return {
      rpEntity,
      userEntity,
      coseCredentialParameters,
      clientData,
      makeCredentialOptions,
      getAssertionOptions,
      credentialAttestationV1,
      credentialAttestationV3,
      credentialAttestationV4,
      assertionV1,
      assertionV4,
    }
  }

  static #callAsync(fn: koffi.KoffiFunction, args: unknown[]): Promise<number> {
    // The ceremony blocks until the user finishes the Windows Hello dialog, so it runs on a worker thread.
    return new Promise((resolve, reject) => {
      fn.async(...args, (error: unknown, result: number) => (error ? reject(error) : resolve(result)))
    })
  }

  errorName(hresult: number): string {
    return this.#getErrorName(hresult) ?? 'UnknownError'
  }

  async makeCredential(params: {
    hwnd: unknown
    rpEntity: object
    userEntity: object
    coseCredentialParameters: object
    clientData: object
    options: object
  }) {
    const out: [unknown] = [null]
    const hresult = await WebAuthnDll.#callAsync(this.#makeCredential, [
      params.hwnd,
      params.rpEntity,
      params.userEntity,
      params.coseCredentialParameters,
      params.clientData,
      params.options,
      out,
    ])

    if (hresult !== 0 || !out[0]) return { hresult }

    const pointer = out[0]
    try {
      const { dwVersion } = koffi.decode(pointer, this.#types.credentialAttestationV1)
      // Only decode the fields the returned struct version actually has
      const attestation = koffi.decode(
        pointer,
        match(dwVersion as number)
          .when(
            version => version >= 4,
            () => this.#types.credentialAttestationV4
          )
          .when(
            version => version >= 3,
            () => this.#types.credentialAttestationV3
          )
          .otherwise(() => this.#types.credentialAttestationV1)
      )

      return {
        hresult,
        credential: {
          credentialId: readBytes(attestation.pbCredentialId, attestation.cbCredentialId),
          attestationObject: readBytes(attestation.pbAttestationObject, attestation.cbAttestationObject),
          authenticatorData: readBytes(attestation.pbAuthenticatorData, attestation.cbAuthenticatorData),
          usedTransport: dwVersion >= 3 ? (attestation.dwUsedTransport as number) : undefined,
          isResidentKey: dwVersion >= 4 ? Boolean(attestation.bResidentKey) : undefined,
        },
      }
    } finally {
      this.#freeCredentialAttestation(pointer)
    }
  }

  async getAssertion(params: { hwnd: unknown; rpId: string; clientData: object; options: object }) {
    const out: [unknown] = [null]
    const hresult = await WebAuthnDll.#callAsync(this.#getAssertion, [
      params.hwnd,
      params.rpId,
      params.clientData,
      params.options,
      out,
    ])

    if (hresult !== 0 || !out[0]) return { hresult }

    const pointer = out[0]
    try {
      const { dwVersion } = koffi.decode(pointer, this.#types.assertionV1)
      const assertion = koffi.decode(pointer, dwVersion >= 4 ? this.#types.assertionV4 : this.#types.assertionV1)

      return {
        hresult,
        assertion: {
          credentialId: readBytes(assertion.Credential.pbId, assertion.Credential.cbId),
          authenticatorData: readBytes(assertion.pbAuthenticatorData, assertion.cbAuthenticatorData),
          signature: readBytes(assertion.pbSignature, assertion.cbSignature),
          userHandle: assertion.cbUserId ? readBytes(assertion.pbUserId, assertion.cbUserId) : null,
          usedTransport: dwVersion >= 4 ? (assertion.dwUsedTransport as number) : undefined,
        },
      }
    } finally {
      this.#freeAssertion(pointer)
    }
  }
}

function readBytes(pointer: unknown, length: number): Buffer {
  if (!pointer || !length) return Buffer.alloc(0)
  return Buffer.from(koffi.decode(pointer, koffi.array('uint8_t', length, 'Typed')) as Uint8Array)
}

function toBuffer(source: TWebAuthBufferSource): Buffer {
  if (source instanceof ArrayBuffer) return Buffer.from(source)
  return Buffer.from(source.buffer, source.byteOffset, source.byteLength)
}

function toBase64Url(buffer: Buffer): string {
  return buffer.toString('base64url')
}

function buildClientData(type: 'webauthn.create' | 'webauthn.get', challenge: TWebAuthBufferSource, origin: string) {
  const json = Buffer.from(
    JSON.stringify({ type, challenge: toBase64Url(toBuffer(challenge)), origin, crossOrigin: false }),
    'utf-8'
  )

  return {
    json,
    struct: {
      dwVersion: 1,
      cbClientDataJSON: json.length,
      pbClientDataJSON: json,
      pwszHashAlgId: WEBAUTHN_HASH_ALGORITHM_SHA_256,
    },
  }
}

function toCredentialList(descriptors?: TWebAuthCredentialDescriptor[]) {
  const list = (descriptors ?? []).map(descriptor => {
    const id = toBuffer(descriptor.id)
    return { dwVersion: 1, cbId: id.length, pbId: id, pwszCredentialType: WEBAUTHN_CREDENTIAL_TYPE_PUBLIC_KEY }
  })

  return { cCredentials: list.length, pCredentials: list.length ? list : null }
}

function toTransports(usedTransport?: number): CreateCredentialSuccessData['transports'] {
  if (usedTransport === undefined) return []

  return (Object.keys(WEBAUTHN_CTAP_TRANSPORT) as (keyof typeof WEBAUTHN_CTAP_TRANSPORT)[]).filter(
    transport => usedTransport & WEBAUTHN_CTAP_TRANSPORT[transport]
  )
}

function toAttachment(usedTransport?: number): 'platform' | 'cross-platform' {
  return usedTransport !== undefined && usedTransport & WEBAUTHN_CTAP_TRANSPORT.internal ? 'platform' : 'cross-platform'
}

function bigintToBuffer(value: bigint, length?: number): Buffer {
  let hex = value.toString(16)
  if (hex.length % 2) hex = `0${hex}`
  const buffer = Buffer.from(hex, 'hex')
  if (!length || buffer.length >= length) return buffer
  return Buffer.concat([Buffer.alloc(length - buffer.length), buffer])
}

function cosePublicKeyToSpki(publicKey: COSEPublicKey): Buffer {
  const jwk = match(publicKey.type())
    .with(COSEKeyType.EC2, (): webcrypto.JsonWebKey => {
      const { x, y } = publicKey.ec2()
      return {
        kty: 'EC',
        crv: 'P-256',
        x: toBase64Url(bigintToBuffer(x, 32)),
        y: toBase64Url(bigintToBuffer(y, 32)),
      }
    })
    .with(COSEKeyType.RSA, (): webcrypto.JsonWebKey => {
      const { n, e } = publicKey.rsa()
      return { kty: 'RSA', n: toBase64Url(bigintToBuffer(n)), e: toBase64Url(bigintToBuffer(e)) }
    })
    .with(
      COSEKeyType.OKP,
      (): webcrypto.JsonWebKey => ({ kty: 'OKP', crv: 'Ed25519', x: toBase64Url(Buffer.from(publicKey.okp().x)) })
    )
    .otherwise(() => {
      throw new Error(`Unsupported COSE key type: ${publicKey.type()}`)
    })

  return createPublicKey({ key: jwk, format: 'jwk' }).export({ type: 'spki', format: 'der' })
}

export class MainWebAuthWindowsHelper {
  static async createCredential(
    publicKey: TWebAuthCreateCredentialParams,
    { currentOrigin, nativeWindowHandle }: TWindowsCallOptions
  ): Promise<CreateCredentialResult> {
    try {
      const dll = WebAuthnDll.get()
      const userId = toBuffer(publicKey.user.id)
      const clientData = buildClientData('webauthn.create', publicKey.challenge, currentOrigin)
      const selection = publicKey.authenticatorSelection
      const residentKey = selection?.residentKey ?? (selection?.requireResidentKey ? 'required' : 'discouraged')
      const coseParameters = publicKey.pubKeyCredParams.map(param => ({
        dwVersion: 1,
        pwszCredentialType: WEBAUTHN_CREDENTIAL_TYPE_PUBLIC_KEY,
        lAlg: param.alg,
      }))

      const result = await dll.makeCredential({
        hwnd: koffi.decode(nativeWindowHandle, 'void *'),
        rpEntity: { dwVersion: 1, pwszId: publicKey.rp.id, pwszName: publicKey.rp.name, pwszIcon: null },
        userEntity: {
          dwVersion: 1,
          cbId: userId.length,
          pbId: userId,
          pwszName: publicKey.user.name,
          pwszIcon: null,
          pwszDisplayName: publicKey.user.displayName,
        },
        coseCredentialParameters: {
          cCredentialParameters: coseParameters.length,
          pCredentialParameters: coseParameters,
        },
        clientData: clientData.struct,
        options: {
          // Options version 4 (bPreferResidentKey) needs API version 3+
          dwVersion: dll.apiVersion >= 3 ? 4 : 3,
          dwTimeoutMilliseconds: publicKey.timeout ?? DEFAULT_TIMEOUT_MS,
          CredentialList: toCredentialList(publicKey.excludeCredentials),
          Extensions: { cExtensions: 0, pExtensions: null },
          dwAuthenticatorAttachment:
            WEBAUTHN_AUTHENTICATOR_ATTACHMENT[selection?.authenticatorAttachment ?? 'any'] ??
            WEBAUTHN_AUTHENTICATOR_ATTACHMENT.any,
          bRequireResidentKey: residentKey === 'required' ? 1 : 0,
          dwUserVerificationRequirement:
            WEBAUTHN_USER_VERIFICATION_REQUIREMENT[selection?.userVerification ?? 'preferred'] ??
            WEBAUTHN_USER_VERIFICATION_REQUIREMENT.preferred,
          dwAttestationConveyancePreference:
            WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE[publicKey.attestation ?? 'none'] ??
            WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE.none,
          dwFlags: 0,
          pCancellationId: null,
          pExcludeCredentialList: null,
          dwEnterpriseAttestation: 0,
          dwLargeBlobSupport: 0,
          bPreferResidentKey: residentKey === 'preferred' ? 1 : 0,
        },
      })

      if (!result.credential) {
        return { success: false, error: toCreateErrorCode(dll.errorName(result.hresult)) }
      }

      const { credential } = result
      const attestedPublicKey = parseAttestationObject(credential.attestationObject).authenticatorData.credential
        ?.publicKey
      if (!attestedPublicKey) throw new Error('Attestation object has no credential public key')

      const data: CreateCredentialSuccessData = {
        credentialId: toBase64Url(credential.credentialId),
        clientDataJSON: toBase64Url(clientData.json),
        attestationObject: toBase64Url(credential.attestationObject),
        authData: toBase64Url(credential.authenticatorData),
        publicKey: toBase64Url(cosePublicKeyToSpki(attestedPublicKey)),
        publicKeyAlgorithm: attestedPublicKey.algorithm(),
        transports: toTransports(credential.usedTransport),
        authenticatorAttachment: toAttachment(credential.usedTransport),
        extensions: {},
      }

      if (publicKey.extensions?.credProps && credential.isResidentKey !== undefined) {
        data.extensions.credProps = { rk: credential.isResidentKey }
      }

      return { success: true, data }
    } catch (error) {
      return { success: false, error: 'NotAllowedError', errorObject: error as Error }
    }
  }

  static async getCredential(
    publicKey: TWebAuthGetCredentialParams,
    { currentOrigin, nativeWindowHandle }: TWindowsCallOptions
  ): Promise<GetCredentialResult> {
    try {
      if (!publicKey.rpId) throw new Error('rpId is required')

      const dll = WebAuthnDll.get()
      const clientData = buildClientData('webauthn.get', publicKey.challenge, currentOrigin)

      const result = await dll.getAssertion({
        hwnd: koffi.decode(nativeWindowHandle, 'void *'),
        rpId: publicKey.rpId,
        clientData: clientData.struct,
        options: {
          dwVersion: 4,
          dwTimeoutMilliseconds: publicKey.timeout ?? DEFAULT_TIMEOUT_MS,
          CredentialList: toCredentialList(publicKey.allowCredentials),
          Extensions: { cExtensions: 0, pExtensions: null },
          dwAuthenticatorAttachment: WEBAUTHN_AUTHENTICATOR_ATTACHMENT.any,
          dwUserVerificationRequirement:
            WEBAUTHN_USER_VERIFICATION_REQUIREMENT[publicKey.userVerification ?? 'preferred'] ??
            WEBAUTHN_USER_VERIFICATION_REQUIREMENT.preferred,
          dwFlags: 0,
          pwszU2fAppId: null,
          pbU2fAppId: null,
          pCancellationId: null,
          pAllowCredentialList: null,
        },
      })

      if (!result.assertion) {
        return { success: false, error: toGetErrorCode(dll.errorName(result.hresult)) }
      }

      const { assertion } = result

      return {
        success: true,
        data: {
          credentialId: toBase64Url(assertion.credentialId),
          clientDataJSON: toBase64Url(clientData.json),
          authenticatorData: toBase64Url(assertion.authenticatorData),
          signature: toBase64Url(assertion.signature),
          userHandle: assertion.userHandle ? toBase64Url(assertion.userHandle) : null,
          authenticatorAttachment: toAttachment(assertion.usedTransport),
        },
      }
    } catch (error) {
      return { success: false, error: 'NotAllowedError', errorObject: error as Error }
    }
  }
}

// WebAuthNGetErrorName returns W3C DOMException names (e.g. "NotAllowedError")
function toCreateErrorCode(name: string): CreateCredentialErrorCodes {
  return match(name)
    .with('TypeError', 'AbortError', 'SecurityError', 'InvalidStateError', code => code)
    .otherwise(() => 'NotAllowedError')
}

function toGetErrorCode(name: string): GetCredentialErrorCodes {
  return match(name)
    .with('TypeError', 'AbortError', 'SecurityError', code => code)
    .otherwise(() => 'NotAllowedError')
}
