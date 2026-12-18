/**
 * Hachage des mots de passe par PBKDF2-SHA256 natif (WebCrypto).
 *
 * Pourquoi pas le scrypt par défaut de Better Auth : mesuré à ~65 ms de CPU par hachage (05/12/2026),
 * alors que le plan gratuit de Workers limite une requête à 10 ms de CPU (dépassements ponctuels tolérés).
 * PBKDF2 natif à 100 000 itérations : ~13 ms, et 100 000 est le maximum accepté par le runtime Workers.
 * Compromis assumé : l'OWASP recommande 600 000 itérations pour PBKDF2-SHA256. Le format stocke le
 * nombre d'itérations : il pourra être relevé (plan payant) sans invalider les mots de passe existants.
 *
 * Format stocké : `pbkdf2-sha256$<itérations>$<sel base64>$<hachage base64>`.
 */

export const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;
const PREFIX = "pbkdf2-sha256";

const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BITS,
  );
  return new Uint8Array(bits);
}

/** Comparaison en temps constant (pour des tailles égales). */
function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  return `${PREFIX}$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

/** Vérifie un mot de passe. Tout format inconnu ou illisible est refusé. */
export async function verifyPassword(input: {
  readonly hash: string;
  readonly password: string;
}): Promise<boolean> {
  const [prefix, rawIterations, rawSalt, rawHash, ...rest] = input.hash.split("$");
  if (prefix !== PREFIX || rest.length > 0 || rawSalt === undefined || rawHash === undefined) {
    return false;
  }
  const iterations = Number(rawIterations);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS)
    return false;
  const salt = fromBase64(rawSalt);
  const expected = fromBase64(rawHash);
  if (salt === null || expected === null || expected.length !== HASH_BITS / 8) return false;
  return equal(await derive(input.password, salt, iterations), expected);
}
