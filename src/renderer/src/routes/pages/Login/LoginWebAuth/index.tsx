import { Button } from '@renderer/components/Button'

// Native backends (macOS AuthenticationServices, Windows webauthn.dll) work when the app is loaded from file://.
// Other platforms fall back to the renderer's WebAuthn, which only works on a secure origin matching the rpId.
const HAS_NATIVE_WEBAUTHN = ['darwin', 'win32'].includes(window.electron.process.platform)

const RP_ID = 'teressa-overjoyful-contently.ngrok-free.dev'

// TODO: the challenge must come from the server so it can verify the response
const createChallenge = () => crypto.getRandomValues(new Uint8Array(32))

export const LoginWebAuthTabContent = () => {
  const handleRegister = async () => {
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: createChallenge(),
      user: {
        id: new Uint8Array(16),
        name: 'Test',
        displayName: 'Test da silva',
      },
      rp: {
        id: RP_ID,
        name: 'Test',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    }

    if (HAS_NATIVE_WEBAUTHN) {
      const result = await window.api.sendAsync('webAuth:createCredential', publicKey)
      console.log(result)
      return
    }

    const credential = await navigator.credentials.create({ publicKey })
    console.log(credential)
  }

  const handleSignIn = async () => {
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: createChallenge(),
      rpId: RP_ID,
      userVerification: 'preferred',
    }

    if (HAS_NATIVE_WEBAUTHN) {
      const result = await window.api.sendAsync('webAuth:getCredential', publicKey)
      console.log(result)
      return
    }

    const credential = await navigator.credentials.get({ publicKey })
    console.log(credential)
  }

  return (
    <div className="flex flex-col gap-4">
      <Button label="Create passkey" onClick={handleRegister} />
      <Button label="Sign in with passkey" onClick={handleSignIn} />
    </div>
  )
}
