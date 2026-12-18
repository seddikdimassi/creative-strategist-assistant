import type { EpistemicStatus, Marked } from "./epistemic.js";

/**
 * Extraction déterministe (sans LLM) d'une page produit publique.
 * Sources lues, par ordre de fiabilité : JSON-LD schema.org, JSON embarqué par la boutique
 * (bloc `storefront-bootstrap`), balises meta (Open Graph), balise <title>.
 *
 * Convention de statut :
 *  - `fact`    : donnée affichée par la page (nom, prix, images…). C'est « la page dit X », pas une vérité vérifiée.
 *  - `claim`   : texte marketing de la marque (description, FAQ), non vérifié.
 *  - `unknown` : absent de la page ou non extractible sans IA ; à confirmer avec le client.
 * Rien n'est jamais déduit ni complété : un champ absent reste `unknown`.
 */

export type ExtractionMethod = "json-ld" | "embedded-json" | "meta" | "html" | "none";

/** Confiance par méthode d'extraction : convention fixe, PAS une précision mesurée. */
export const EXTRACTION_CONFIDENCE: Readonly<Record<ExtractionMethod, number>> = {
  "json-ld": 0.9,
  "embedded-json": 0.8,
  meta: 0.7,
  html: 0.5,
  none: 0,
};

export interface ExtractedField<T> extends Marked<T> {
  readonly method: ExtractionMethod;
}

export interface PriceValue {
  /** Valeur telle qu'écrite par la page. */
  readonly raw: string;
  /** Montant numérique, seulement si le format est sans ambiguïté (ex. "45.5"). Sinon `null`. */
  readonly amount: number | null;
  /** Code devise tel qu'écrit par la page (ex. "TND"). */
  readonly currency: string | null;
}

export interface VariantValue {
  readonly name: string | null;
  readonly sku: string | null;
  readonly price: PriceValue | null;
  readonly availability: string | null;
}

export interface FaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface ProductExtraction {
  readonly url: string;
  readonly observedAt: string;
  readonly name: ExtractedField<string | null>;
  readonly brand: ExtractedField<string | null>;
  readonly description: ExtractedField<string | null>;
  readonly price: ExtractedField<PriceValue | null>;
  /** Prix barré affiché par la boutique : une affirmation de la marque (`claim`), pas un prix vérifié. */
  readonly compareAtPrice: ExtractedField<PriceValue | null>;
  readonly availability: ExtractedField<string | null>;
  readonly sku: ExtractedField<string | null>;
  readonly images: ExtractedField<readonly string[]>;
  readonly variants: ExtractedField<readonly VariantValue[]>;
  readonly faq: ExtractedField<readonly FaqItem[]>;
  /** Renseignés seulement si la boutique les expose en données ; sinon `unknown`. */
  readonly benefits: ExtractedField<string | null>;
  readonly delivery: ExtractedField<string | null>;
  /** Non extractibles de façon fiable sans IA : toujours `unknown` à ce stade. */
  readonly ingredients: ExtractedField<string | null>;
  readonly usage: ExtractedField<string | null>;
}

export const EXTRACTION_LIMITS = {
  shortText: 300,
  longText: 4000,
  images: 12,
  variants: 50,
  faq: 30,
  jsonLdBlocks: 30,
  jsonLdBlockChars: 500_000,
  embeddedJsonChars: 2_000_000,
} as const;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asArray = (value: Json | undefined): Json[] =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const code =
        body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : Number(body.slice(1));
      if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Texte lisible : sans balises, entités décodées, espaces normalisés, longueur bornée. */
function cleanText(value: Json | undefined, limit: number): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = decodeHtmlEntities(String(value).replace(/<[^>]*>/g, " "))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text === "") return null;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function toAbsoluteHttpUrl(value: Json | undefined, base: string): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(decodeHtmlEntities(value.trim()), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Dernier segment d'un type schema.org : "https://schema.org/Product" → "Product". */
function schemaTypes(node: JsonObject): string[] {
  return asArray(node["@type"])
    .filter((type): type is string => typeof type === "string")
    .map((type) => type.slice(Math.max(type.lastIndexOf("/"), type.lastIndexOf(":")) + 1));
}

function parseJsonLdBlocks(html: string): JsonObject[] {
  const nodes: JsonObject[] = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let blocks = 0;
  for (const match of html.matchAll(pattern)) {
    const attributes = match[1] ?? "";
    if (!/type\s*=\s*["']?\s*application\/ld\+json/i.test(attributes)) continue;
    if (++blocks > EXTRACTION_LIMITS.jsonLdBlocks) break;
    const body = (match[2] ?? "")
      .replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, "")
      .replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, "")
      .trim();
    if (body === "" || body.length > EXTRACTION_LIMITS.jsonLdBlockChars) continue;
    let parsed: Json;
    try {
      parsed = JSON.parse(body) as Json;
    } catch {
      continue; // JSON-LD invalide : ignoré, jamais « réparé ».
    }
    collectNodes(parsed, nodes, 0);
  }
  return nodes;
}

function collectNodes(value: Json, out: JsonObject[], depth: number): void {
  if (depth > 4 || out.length > 500) return;
  if (Array.isArray(value)) {
    for (const item of value) collectNodes(item, out, depth + 1);
    return;
  }
  if (!isObject(value)) return;
  out.push(value);
  if (value["@graph"] !== undefined) collectNodes(value["@graph"], out, depth + 1);
}

function parseMetaTags(html: string): Map<string, string[]> {
  const tags = new Map<string, string[]>();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map<string, string>();
    for (const attr of match[0].matchAll(
      /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
    )) {
      const name = attr[1];
      if (name === undefined) continue;
      attributes.set(name.toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    const key = (attributes.get("property") ?? attributes.get("name"))?.toLowerCase();
    const content = attributes.get("content");
    if (key === undefined || content === undefined || content.trim() === "") continue;
    const existing = tags.get(key);
    if (existing) existing.push(content);
    else tags.set(key, [content]);
  }
  return tags;
}

function parsePrice(
  rawValue: Json | undefined,
  currencyValue: Json | undefined,
): PriceValue | null {
  const raw = cleanText(rawValue, 40);
  if (raw === null) return null;
  const amount = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : null;
  return { raw, amount, currency: cleanText(currencyValue, 10) };
}

/** Première offre exploitable d'un nœud Product (Offer, liste d'offres ou AggregateOffer). */
function firstOffer(node: JsonObject): JsonObject | null {
  for (const offer of asArray(node["offers"])) {
    if (!isObject(offer)) continue;
    if (schemaTypes(offer).includes("AggregateOffer") && offer["lowPrice"] === undefined) {
      const nested = asArray(offer["offers"]).find(isObject);
      if (nested) return nested;
    }
    return offer;
  }
  return null;
}

function offerPrice(offer: JsonObject): PriceValue | null {
  const spec = asArray(offer["priceSpecification"]).find(isObject);
  const raw = offer["price"] ?? offer["lowPrice"] ?? spec?.["price"];
  const currency = offer["priceCurrency"] ?? spec?.["priceCurrency"];
  return parsePrice(raw, currency);
}

function offerAvailability(offer: JsonObject): string | null {
  const value = offer["availability"];
  if (typeof value !== "string") return null;
  return cleanText(value.slice(value.lastIndexOf("/") + 1), 40);
}

function entityName(value: Json | undefined): string | null {
  if (isObject(value)) return cleanText(value["name"], EXTRACTION_LIMITS.shortText);
  return cleanText(value, EXTRACTION_LIMITS.shortText);
}

function imageUrls(value: Json | undefined, base: string): string[] {
  const urls: string[] = [];
  for (const item of asArray(value)) {
    const url = toAbsoluteHttpUrl(
      isObject(item) ? (item["url"] ?? item["contentUrl"]) : item,
      base,
    );
    if (url !== null && !urls.includes(url)) urls.push(url);
    if (urls.length >= EXTRACTION_LIMITS.images) break;
  }
  return urls;
}

function variantsOf(product: JsonObject): VariantValue[] {
  const variants: VariantValue[] = [];
  const push = (source: JsonObject, offer: JsonObject | null): void => {
    if (variants.length >= EXTRACTION_LIMITS.variants) return;
    variants.push({
      name: cleanText(source["name"], EXTRACTION_LIMITS.shortText),
      sku: cleanText(source["sku"], 80),
      price: offer ? offerPrice(offer) : null,
      availability: offer ? offerAvailability(offer) : null,
    });
  };

  const declared = asArray(product["hasVariant"]).filter(isObject);
  if (declared.length > 0) {
    for (const variant of declared) push(variant, firstOffer(variant));
    return variants;
  }
  // Plusieurs offres sur un même produit = une variante par offre.
  const offers = asArray(product["offers"])
    .filter(isObject)
    .flatMap((offer) =>
      schemaTypes(offer).includes("AggregateOffer")
        ? asArray(offer["offers"]).filter(isObject)
        : [offer],
    );
  if (offers.length > 1) for (const offer of offers) push(offer, offer);
  return variants;
}

function faqOf(nodes: readonly JsonObject[]): FaqItem[] {
  const items: FaqItem[] = [];
  for (const node of nodes) {
    if (!schemaTypes(node).includes("FAQPage")) continue;
    for (const entry of asArray(node["mainEntity"])) {
      if (!isObject(entry)) continue;
      const question = cleanText(entry["name"], EXTRACTION_LIMITS.shortText);
      const accepted = asArray(entry["acceptedAnswer"]).find(isObject);
      const answer = cleanText(accepted?.["text"], EXTRACTION_LIMITS.longText);
      if (question === null || answer === null) continue;
      items.push({ question, answer });
      if (items.length >= EXTRACTION_LIMITS.faq) return items;
    }
  }
  return items;
}

interface StorefrontData {
  readonly product: JsonObject;
  readonly currency: Json | undefined;
}

/**
 * Lit le JSON public embarqué par certaines boutiques dans
 * `<script id="storefront-bootstrap" type="application/json">` (observé le 05/12/2026).
 * Format non documenté : seuls les champs observés sont lus, tout le reste est ignoré.
 * Le produit retenu est celui dont `urlSlug` correspond à l'URL, ou l'unique produit du bloc.
 */
function storefrontData(html: string, pageUrl: string): StorefrontData | null {
  const match =
    /<script\b[^>]*\bid\s*=\s*["']storefront-bootstrap["'][^>]*>([\s\S]*?)<\/script\s*>/i.exec(
      html,
    );
  const body = match?.[1]?.trim();
  if (body === undefined || body === "" || body.length > EXTRACTION_LIMITS.embeddedJsonChars) {
    return null;
  }
  let parsed: Json;
  try {
    parsed = JSON.parse(body) as Json;
  } catch {
    return null;
  }
  if (!isObject(parsed) || !isObject(parsed["data"])) return null;
  const data = parsed["data"];
  const products = asArray(data["products"]).filter(isObject);

  let slug = "";
  try {
    slug = decodeURIComponent(new URL(pageUrl).pathname.split("/").filter(Boolean).pop() ?? "");
  } catch {
    // URL ou encodage illisible : on ne retient un produit que s'il est seul.
  }
  const product =
    products.find((candidate) => slug !== "" && candidate["urlSlug"] === slug) ??
    (products.length === 1 ? products[0] : undefined);
  if (product === undefined) return null;

  const store = isObject(data["store"]) ? data["store"] : null;
  return { product, currency: store?.["currency"] };
}

function storefrontDelivery({ product, currency }: StorefrontData): string | null {
  if (product["freeShipping"] === true) return "Livraison gratuite";
  const fee = product["shippingFee"];
  if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0) return null;
  const unit = cleanText(currency, 10);
  return `Frais de livraison : ${fee}${unit === null ? "" : ` ${unit}`}`;
}

/** Paliers de prix par quantité (packs) : une variante par palier, s'il y en a plusieurs. */
function storefrontTiers({ product, currency }: StorefrontData): VariantValue[] {
  const tiers = asArray(product["priceTiers"]).filter(isObject);
  if (tiers.length < 2) return [];
  const variants: VariantValue[] = [];
  for (const tier of tiers.slice(0, EXTRACTION_LIMITS.variants)) {
    const quantity = tier["qty"];
    variants.push({
      name:
        cleanText(tier["label"], EXTRACTION_LIMITS.shortText) ??
        (typeof quantity === "number" ? `Quantité : ${quantity}` : null),
      sku: null,
      price: parsePrice(tier["price"], currency),
      availability: null,
    });
  }
  return variants;
}

function storefrontBenefits(product: JsonObject): string | null {
  const items = asArray(product["benefits"])
    .map((item) => cleanText(item, EXTRACTION_LIMITS.shortText))
    .filter((item): item is string => item !== null);
  return items.length === 0 ? null : cleanText(items.join(" · "), EXTRACTION_LIMITS.longText);
}

/**
 * Extrait les données produit d'une page HTML déjà téléchargée.
 * @param html      contenu HTML (taille bornée par l'appelant)
 * @param pageUrl   URL finale de la page (après redirections), déjà validée
 * @param observedAt date ISO 8601 du téléchargement
 */
export function extractProduct(
  html: string,
  pageUrl: string,
  observedAt: string,
): ProductExtraction {
  const source = { ref: pageUrl, observedAt };

  function found<T>(
    value: T,
    method: ExtractionMethod,
    status: EpistemicStatus,
  ): ExtractedField<T> {
    return {
      value,
      status,
      method,
      sources: [source],
      confidence: EXTRACTION_CONFIDENCE[method],
      producedAt: observedAt,
    };
  }
  function unknown<T>(empty: T): ExtractedField<T> {
    return {
      value: empty,
      status: "unknown",
      method: "none",
      sources: [],
      confidence: 0,
      producedAt: observedAt,
    };
  }
  /** Premier candidat non vide, dans l'ordre de fiabilité. */
  function pick<T>(
    status: EpistemicStatus,
    candidates: readonly (readonly [T | null, ExtractionMethod])[],
  ): ExtractedField<T | null> {
    for (const [value, method] of candidates) {
      if (value !== null) return found<T | null>(value, method, status);
    }
    return unknown<T | null>(null);
  }
  function pickList<T>(
    status: EpistemicStatus,
    candidates: readonly (readonly [readonly T[], ExtractionMethod])[],
  ): ExtractedField<readonly T[]> {
    for (const [value, method] of candidates) {
      if (value.length > 0) return found(value, method, status);
    }
    return unknown<readonly T[]>([]);
  }

  const nodes = parseJsonLdBlocks(html);
  const product =
    nodes.find((node) => schemaTypes(node).includes("Product")) ??
    nodes.find((node) => schemaTypes(node).includes("ProductGroup")) ??
    null;
  const variants = product ? variantsOf(product) : [];
  const offer =
    (product ? firstOffer(product) : null) ??
    asArray(product?.["hasVariant"])
      .filter(isObject)
      .map(firstOffer)
      .find((candidate) => candidate !== null) ??
    null;

  const store = storefrontData(html, pageUrl);
  const embedded = store?.product ?? null;
  const embeddedStock = embedded?.["inStock"];

  const meta = parseMetaTags(html);
  const metaText = (key: string, limit: number): string | null =>
    cleanText(meta.get(key)?.[0], limit);
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);

  const metaPrice = parsePrice(
    meta.get("product:price:amount")?.[0] ?? meta.get("og:price:amount")?.[0],
    meta.get("product:price:currency")?.[0] ?? meta.get("og:price:currency")?.[0],
  );
  const metaImages = imageUrls(
    [...(meta.get("og:image:secure_url") ?? []), ...(meta.get("og:image") ?? [])],
    pageUrl,
  );

  const { shortText, longText } = EXTRACTION_LIMITS;

  return {
    url: pageUrl,
    observedAt,
    name: pick("fact", [
      [product ? cleanText(product["name"], shortText) : null, "json-ld"],
      [embedded ? cleanText(embedded["name"], shortText) : null, "embedded-json"],
      [metaText("og:title", shortText), "meta"],
      [cleanText(titleMatch?.[1], shortText), "html"],
    ]),
    brand: pick("fact", [
      [product ? entityName(product["brand"]) : null, "json-ld"],
      [metaText("product:brand", shortText), "meta"],
    ]),
    description: pick("claim", [
      [product ? cleanText(product["description"], longText) : null, "json-ld"],
      [
        embedded
          ? (cleanText(embedded["description"], longText) ??
            cleanText(embedded["preparedDescriptionHtml"], longText))
          : null,
        "embedded-json",
      ],
      [metaText("og:description", longText), "meta"],
      [metaText("description", longText), "meta"],
    ]),
    price: pick("fact", [
      [offer ? offerPrice(offer) : null, "json-ld"],
      [store ? parsePrice(store.product["salePrice"], store.currency) : null, "embedded-json"],
      [metaPrice, "meta"],
    ]),
    compareAtPrice: pick("claim", [
      [
        store ? parsePrice(store.product["priceBeforeDiscount"], store.currency) : null,
        "embedded-json",
      ],
    ]),
    availability: pick("fact", [
      [offer ? offerAvailability(offer) : null, "json-ld"],
      [
        typeof embeddedStock === "boolean" ? (embeddedStock ? "InStock" : "OutOfStock") : null,
        "embedded-json",
      ],
      [metaText("product:availability", 40), "meta"],
    ]),
    sku: pick("fact", [
      [product ? cleanText(product["sku"], 80) : null, "json-ld"],
      [embedded ? cleanText(embedded["sku"], 80) : null, "embedded-json"],
    ]),
    images: pickList("fact", [
      [product ? imageUrls(product["image"], pageUrl) : [], "json-ld"],
      [
        embedded ? imageUrls(embedded["imageUrls"] ?? embedded["imageUrl"], pageUrl) : [],
        "embedded-json",
      ],
      [metaImages, "meta"],
    ]),
    variants: pickList("fact", [
      [variants, "json-ld"],
      [store ? storefrontTiers(store) : [], "embedded-json"],
    ]),
    faq: pickList("claim", [[faqOf(nodes), "json-ld"]]),
    benefits: pick("claim", [[embedded ? storefrontBenefits(embedded) : null, "embedded-json"]]),
    delivery: pick("fact", [[store ? storefrontDelivery(store) : null, "embedded-json"]]),
    ingredients: unknown<string | null>(null),
    usage: unknown<string | null>(null),
  };
}
