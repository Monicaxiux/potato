const decoder = new TextDecoder()
const encoder = new TextEncoder()
let cachedKeys

function decode(part) {
  return Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
}

export async function allowed(request, env, audience = env.ACCESS_AUDIENCE, email = env.ACCESS_EMAIL) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token || !env.ACCESS_ISSUER || !audience) return false
  try {
    const [header, payload, signature, extra] = token.split('.')
    if (!signature || extra) return false
    const { alg, kid } = JSON.parse(decoder.decode(decode(header)))
    const claims = JSON.parse(decoder.decode(decode(payload)))
    const now = Date.now() / 1000
    if (alg !== 'RS256' || !kid || !claims.exp || claims.exp <= now || claims.nbf > now ||
        claims.iss !== env.ACCESS_ISSUER || !Array.isArray(claims.aud) || !claims.aud.includes(audience) ||
        (email && claims.email?.toLowerCase() !== email.toLowerCase())) return false
    if (cachedKeys?.issuer !== env.ACCESS_ISSUER || cachedKeys.until <= Date.now() || !cachedKeys.keys.has(kid)) {
      const response = await fetch(env.ACCESS_ISSUER + '/cdn-cgi/access/certs')
      if (!response.ok) return false
      const { keys } = await response.json()
      cachedKeys = { issuer: env.ACCESS_ISSUER, until: Date.now() + 300_000, keys: new Map(keys.map(key => [key.kid, key])) }
    }
    const jwk = cachedKeys.keys.get(kid)
    if (!jwk) return false
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(signature), encoder.encode(header + '.' + payload))
  } catch {
    return false
  }
}
