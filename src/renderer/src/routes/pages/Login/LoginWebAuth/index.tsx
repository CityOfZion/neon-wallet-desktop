import { Button } from '@renderer/components/Button'

const IS_MAC = window.electron.process.platform === 'darwin'

export const LoginWebAuthTabContent = () => {
  const handleAuthenticate = async () => {
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: new Uint8Array(16),
      user: {
        id: new Uint8Array(16),
        name: 'Test',
        displayName: 'Test da silva',
      },
      rp: {
        id: 'teressa-overjoyful-contently.ngrok-free.dev',
        name: 'Test',
      },
      pubKeyCredParams: [
        {
          type: 'public-key',
          alg: -7,
        },
      ],
    }

    if (IS_MAC) {
      const result = await window.api.sendAsync('webAuth:createCredential', publicKey)
      console.log(result)
      return
    }

    const credential = await navigator.credentials.create({ publicKey })
    console.log(credential)
  }

  return <Button label="Authenticate" onClick={handleAuthenticate} />
}
