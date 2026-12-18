/**
 * Validation anti-SSRF des URL fournies par un client (lecture de page produit).
 * Règle du projet (README.md) : HTTP(S) seulement, pas d'IP privée ni de localhost.
 *
 * Deux niveaux, à utiliser ensemble :
 *  1. `checkPublicHttpUrl` : contrôle syntaxique de l'URL (avant toute requête, et à chaque redirection).
 *  2. `isPublicIp` : contrôle des adresses renvoyées par la résolution DNS du nom d'hôte.
 */

export const URL_REJECTIONS = [
  "invalid_url",
  "too_long",
  "scheme_not_allowed",
  "credentials_not_allowed",
  "port_not_allowed",
  "ip_literal_not_allowed",
  "host_not_allowed",
] as const;
export type UrlRejection = (typeof URL_REJECTIONS)[number];

export type UrlCheck =
  { readonly ok: true; readonly url: URL } | { readonly ok: false; readonly reason: UrlRejection };

export const MAX_URL_LENGTH = 2048;

/** Suffixes réservés ou internes : jamais une page produit publique. */
const BLOCKED_HOST_SUFFIXES = [
  "localhost",
  "local",
  "localdomain",
  "internal",
  "intranet",
  "lan",
  "home",
  "corp",
  "home.arpa",
  "test",
  "invalid",
  "example",
  "onion",
] as const;

const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * Vérifie qu'une URL est une URL HTTP(S) publique plausible.
 * Le parseur WHATWG normalise les formes exotiques d'IPv4 (décimal, hexadécimal, octal, abrégé),
 * donc tout littéral IP ressort sous forme canonique et est refusé ici.
 */
export function checkPublicHttpUrl(input: string): UrlCheck {
  const trimmed = input.trim();
  if (trimmed.length === 0) return { ok: false, reason: "invalid_url" };
  if (trimmed.length > MAX_URL_LENGTH) return { ok: false, reason: "too_long" };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "scheme_not_allowed" };
  }
  if (url.username !== "" || url.password !== "") {
    return { ok: false, reason: "credentials_not_allowed" };
  }
  // `url.port` est vide pour le port par défaut du schéma (80 / 443).
  if (url.port !== "") return { ok: false, reason: "port_not_allowed" };

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host === "") return { ok: false, reason: "invalid_url" };
  if (host.startsWith("[") || IPV4_LITERAL.test(host)) {
    return { ok: false, reason: "ip_literal_not_allowed" };
  }
  if (!host.includes(".")) return { ok: false, reason: "host_not_allowed" };
  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (host === suffix || host.endsWith(`.${suffix}`)) {
      return { ok: false, reason: "host_not_allowed" };
    }
  }

  return { ok: true, url };
}

/** Plages IPv4 non routables publiquement : [adresse de base, longueur de préfixe]. */
const BLOCKED_IPV4_RANGES: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

function parseIpv4(input: string): number | null {
  if (!IPV4_LITERAL.test(input)) return null;
  let value = 0;
  for (const part of input.split(".")) {
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function isPublicIpv4Value(value: number): boolean {
  for (const [base, prefix] of BLOCKED_IPV4_RANGES) {
    const baseValue = parseIpv4(base);
    if (baseValue === null) continue;
    const size = 2 ** (32 - prefix);
    if (Math.floor(value / size) === Math.floor(baseValue / size)) return false;
  }
  return true;
}

/** Décompose une IPv6 en 8 groupes de 16 bits. Accepte `::`, les crochets et une fin en IPv4 pointée. */
function parseIpv6(input: string): number[] | null {
  let text = input.trim().toLowerCase();
  if (text.startsWith("[") && text.endsWith("]")) text = text.slice(1, -1);
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);
  if (!text.includes(":")) return null;

  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIpv4(tail);
    if (v4 === null) return null;
    const high = Math.floor(v4 / 65536).toString(16);
    const low = (v4 % 65536).toString(16);
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const split = (part: string | undefined): string[] =>
    part === undefined || part === "" ? [] : part.split(":");
  const head = split(halves[0]);
  const rest = halves.length === 2 ? split(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;

  const groups: number[] = [];
  for (const group of [...head, ...new Array<string>(missing).fill("0"), ...rest]) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    groups.push(parseInt(group, 16));
  }
  return groups.length === 8 ? groups : null;
}

function isPublicIpv6Groups(groups: readonly number[]): boolean {
  const g = (index: number): number => groups[index] ?? 0;
  const embeddedV4 = (): number => g(6) * 65536 + g(7);
  const firstFiveZero = g(0) === 0 && g(1) === 0 && g(2) === 0 && g(3) === 0 && g(4) === 0;

  // IPv4 mappée (::ffff:a.b.c.d) : on juge l'IPv4 embarquée.
  if (firstFiveZero && g(5) === 0xffff) return isPublicIpv4Value(embeddedV4());
  // NAT64 (64:ff9b::/96) : idem.
  if (g(0) === 0x64 && g(1) === 0xff9b && g(2) === 0 && g(3) === 0 && g(4) === 0 && g(5) === 0) {
    return isPublicIpv4Value(embeddedV4());
  }
  // Seul l'unicast global (2000::/3) est accepté ; tout le reste (::, ::1, fc00::/7, fe80::/10, ff00::/8…) est refusé.
  if ((g(0) & 0xe000) !== 0x2000) return false;
  // Plages spéciales à l'intérieur de 2000::/3.
  if (g(0) === 0x2001 && g(1) < 0x0200) return false; // 2001::/23 (Teredo, protocoles IETF)
  if (g(0) === 0x2001 && g(1) === 0x0db8) return false; // documentation
  if (g(0) === 0x2002) return false; // 6to4
  if (g(0) === 0x3fff && g(1) < 0x1000) return false; // documentation (3fff::/20)
  return true;
}

/**
 * Indique si une adresse IP (v4 ou v6) est routable publiquement.
 * Toute adresse illisible est considérée comme non publique (refus par défaut).
 */
export function isPublicIp(address: string): boolean {
  const v4 = parseIpv4(address.trim());
  if (v4 !== null) return isPublicIpv4Value(v4);
  const v6 = parseIpv6(address);
  if (v6 !== null) return isPublicIpv6Groups(v6);
  return false;
}
