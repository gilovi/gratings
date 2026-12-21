/** Windows Hello / Touch ID through WebAuthn. The fingerprint itself never reaches the page. */
const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const decode = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))
const random = () => crypto.getRandomValues(new Uint8Array(32))

export const available = async (): Promise<boolean> =>
  'PublicKeyCredential' in window && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()

/** Asks for a finger and returns the id to check against later. */
export async function register(): Promise<string> {
  const made = await navigator.credentials.create({
    publicKey: {
      challenge: random(),
      rp: { name: 'לוח מובילים' },
      user: { id: random(), name: 'מורה', displayName: 'מורה' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    },
  }) as PublicKeyCredential
  return encode(made.rawId)
}

/** True once the owner is recognised; false when refused, cancelled or aborted. */
export async function verify(credential: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const found = await navigator.credentials.get({
      ...(signal && { signal }),
      publicKey: {
        challenge: random(),
        allowCredentials: [{ type: 'public-key', id: decode(credential), transports: ['internal'] }],
        userVerification: 'required',
      },
    }) as PublicKeyCredential
    const flags = new Uint8Array((found.response as AuthenticatorAssertionResponse).authenticatorData)[32]!
    return (flags & 4) !== 0
  } catch {
    return false
  }
}
