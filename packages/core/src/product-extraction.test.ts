import { describe, expect, it } from "vitest";
import { decodeHtmlEntities, extractProduct, EXTRACTION_LIMITS } from "./product-extraction.js";

const URL = "https://boutique.example.tn/products/serum-eclat";
const AT = "2026-12-05T10:00:00.000Z";

const page = (head: string): string =>
  `<!doctype html><html><head>${head}</head><body><h1>Page</h1></body></html>`;
const jsonLd = (data: unknown): string =>
  `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe("extractProduct — JSON-LD", () => {
  const html = page(
    jsonLd({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Sérum Éclat &amp; Vitamine C",
      brand: { "@type": "Brand", name: "Maison Test" },
      description: "<p>Un sérum <b>léger</b>.</p>\n<p>Peau &quot;lumineuse&quot;.</p>",
      sku: "SER-001",
      image: ["/cdn/serum.jpg", { "@type": "ImageObject", url: "https://cdn.example.tn/b.jpg" }],
      offers: {
        "@type": "Offer",
        price: "45.000",
        priceCurrency: "TND",
        availability: "https://schema.org/InStock",
      },
    }),
  );
  const result = extractProduct(html, URL, AT);

  it("extrait les champs affichés par la page comme `fact` avec source et date", () => {
    expect(result.name).toMatchObject({
      value: "Sérum Éclat & Vitamine C",
      status: "fact",
      method: "json-ld",
      confidence: 0.9,
      producedAt: AT,
      sources: [{ ref: URL, observedAt: AT }],
    });
    expect(result.brand.value).toBe("Maison Test");
    expect(result.sku.value).toBe("SER-001");
    expect(result.availability.value).toBe("InStock");
  });

  it("garde le prix tel qu'écrit et ne calcule un montant que sans ambiguïté", () => {
    expect(result.price.value).toEqual({ raw: "45.000", amount: 45, currency: "TND" });
  });

  it("marque la description comme `claim` et la nettoie de son HTML", () => {
    expect(result.description.status).toBe("claim");
    expect(result.description.value).toBe('Un sérum léger . Peau "lumineuse".');
  });

  it("résout les images en URL absolues", () => {
    expect(result.images.value).toEqual([
      "https://boutique.example.tn/cdn/serum.jpg",
      "https://cdn.example.tn/b.jpg",
    ]);
  });

  it("laisse `unknown` ce qui n'est pas extractible sans IA, sans rien inventer", () => {
    for (const field of [result.ingredients, result.benefits, result.usage, result.delivery]) {
      expect(field).toMatchObject({ value: null, status: "unknown", confidence: 0, sources: [] });
    }
    expect(result.compareAtPrice.status).toBe("unknown");
    expect(result.variants).toMatchObject({ value: [], status: "unknown" });
    expect(result.faq).toMatchObject({ value: [], status: "unknown" });
  });
});

describe("extractProduct — variantes, @graph et FAQ", () => {
  it("lit un ProductGroup avec hasVariant dans un @graph", () => {
    const html = page(
      jsonLd({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", name: "Boutique" },
          {
            "@type": "ProductGroup",
            name: "Huile de figue de barbarie",
            hasVariant: [
              {
                "@type": "Product",
                name: "30 ml",
                sku: "HFB-30",
                offers: { "@type": "Offer", price: 89, priceCurrency: "TND" },
              },
              {
                "@type": "Product",
                name: "50 ml",
                sku: "HFB-50",
                offers: {
                  "@type": "Offer",
                  price: "129,000",
                  priceCurrency: "TND",
                  availability: "http://schema.org/OutOfStock",
                },
              },
            ],
          },
        ],
      }),
    );
    const result = extractProduct(html, URL, AT);
    expect(result.name.value).toBe("Huile de figue de barbarie");
    expect(result.variants.status).toBe("fact");
    expect(result.variants.value).toEqual([
      {
        name: "30 ml",
        sku: "HFB-30",
        price: { raw: "89", amount: 89, currency: "TND" },
        availability: null,
      },
      {
        name: "50 ml",
        sku: "HFB-50",
        // Virgule ambiguë (décimale ou milliers) : pas de montant calculé.
        price: { raw: "129,000", amount: null, currency: "TND" },
        availability: "OutOfStock",
      },
    ]);
    // Le prix principal vient de la première variante.
    expect(result.price.value).toEqual({ raw: "89", amount: 89, currency: "TND" });
  });

  it("crée une variante par offre quand un produit en déclare plusieurs", () => {
    const html = page(
      jsonLd({
        "@type": ["Product"],
        name: "Pack",
        offers: [
          { "@type": "Offer", name: "x1", price: "30.5", priceCurrency: "TND" },
          { "@type": "Offer", name: "x3", price: "75", priceCurrency: "TND" },
        ],
      }),
    );
    const result = extractProduct(html, URL, AT);
    expect(result.variants.value.map((variant) => variant.name)).toEqual(["x1", "x3"]);
    expect(result.price.value?.amount).toBe(30.5);
  });

  it("lit la FAQ comme `claim`", () => {
    const html = page(
      jsonLd({ "@type": "Product", name: "Savon" }) +
        jsonLd({
          "@type": "FAQPage",
          mainEntity: [
            {
              "@type": "Question",
              name: "Livrez-vous partout ?",
              acceptedAnswer: { "@type": "Answer", text: "<p>Oui, sous 48 h.</p>" },
            },
            { "@type": "Question", name: "Sans réponse" },
          ],
        }),
    );
    const result = extractProduct(html, URL, AT);
    expect(result.faq.status).toBe("claim");
    expect(result.faq.value).toEqual([
      { question: "Livrez-vous partout ?", answer: "Oui, sous 48 h." },
    ]);
  });
});

describe("extractProduct — repli sur les balises meta et le titre", () => {
  it("utilise Open Graph quand il n'y a pas de JSON-LD", () => {
    const html = page(`
      <title>Titre de secours</title>
      <meta property="og:title" content="Crème Mains &#233;t&#xE9;">
      <meta content='Hydrate "vite"' property='og:description'>
      <meta property="og:image" content="//cdn.example.tn/creme.png?a=1&amp;b=2">
      <meta property="product:price:amount" content="19.900">
      <meta property="product:price:currency" content="TND">
    `);
    const result = extractProduct(html, URL, AT);
    expect(result.name).toMatchObject({
      value: "Crème Mains été",
      method: "meta",
      confidence: 0.7,
    });
    expect(result.description).toMatchObject({ value: 'Hydrate "vite"', status: "claim" });
    expect(result.images.value).toEqual(["https://cdn.example.tn/creme.png?a=1&b=2"]);
    expect(result.price.value).toEqual({ raw: "19.900", amount: 19.9, currency: "TND" });
    expect(result.brand.status).toBe("unknown");
  });

  it("se rabat sur <title> en dernier recours", () => {
    const result = extractProduct(page("<title> Ma  boutique\n</title>"), URL, AT);
    expect(result.name).toMatchObject({ value: "Ma boutique", method: "html", confidence: 0.5 });
  });

  it("renvoie tout en `unknown` pour une page vide", () => {
    const result = extractProduct("", URL, AT);
    expect(result.name.status).toBe("unknown");
    expect(result.price.status).toBe("unknown");
    expect(result.images.value).toEqual([]);
  });
});

describe("extractProduct — robustesse", () => {
  it("ignore un JSON-LD invalide sans planter et utilise le bloc valide", () => {
    const html = page(
      `<script type="application/ld+json">{ "name": "cassé", </script>` +
        jsonLd({ "@type": "https://schema.org/Product", name: "Valide" }),
    );
    expect(extractProduct(html, URL, AT).name.value).toBe("Valide");
  });

  it("n'exécute rien et ne garde que des images http(s)", () => {
    const html = page(
      jsonLd({
        "@type": "Product",
        name: "<img src=x onerror=alert(1)>Nom &lt;b&gt;gras&lt;/b&gt;",
        image: ["javascript:alert(1)", "data:image/png;base64,AAAA", "https://ok.example.tn/a.jpg"],
      }),
    );
    const result = extractProduct(html, URL, AT);
    expect(result.name.value).toBe("Nom gras");
    expect(result.images.value).toEqual(["https://ok.example.tn/a.jpg"]);
  });

  it("borne les sorties", () => {
    const html = page(
      jsonLd({
        "@type": "Product",
        name: "N".repeat(1000),
        description: "D".repeat(10_000),
        image: Array.from({ length: 40 }, (_, index) => `https://cdn.example.tn/${index}.jpg`),
      }),
    );
    const result = extractProduct(html, URL, AT);
    expect(result.name.value).toHaveLength(EXTRACTION_LIMITS.shortText);
    expect(result.description.value).toHaveLength(EXTRACTION_LIMITS.longText);
    expect(result.images.value).toHaveLength(EXTRACTION_LIMITS.images);
  });
});

describe("extractProduct — JSON embarqué par la boutique (storefront-bootstrap)", () => {
  const PAGE = "https://www.boutique.example.tn/product/lampe-solaire";
  const bootstrap = (data: unknown): string =>
    `<script id="storefront-bootstrap" type="application/json">${JSON.stringify({ version: 1, data })}</script>`;
  const lamp = {
    name: "Lampe solaire",
    sku: null,
    urlSlug: "lampe-solaire",
    salePrice: 29,
    priceBeforeDiscount: 89,
    shippingFee: 7,
    freeShipping: false,
    inStock: true,
    imageUrls: ["https://cdn.example.tn/lampe.webp"],
    description: null,
    preparedDescriptionHtml: "<h1>مصباح شمسي</h1><p>ضوّ &amp; موسيقى</p>",
    priceTiers: [{ qty: 1, price: 29, label: "" }],
    benefits: [],
    rating: 4.8,
    reviewCount: 2399,
  };
  const html = page(
    `<meta property="og:title" content="Lampe solaire — boutique">` +
      bootstrap({ store: { currency: "TND" }, products: [lamp] }),
  );
  const result = extractProduct(html, PAGE, AT);

  it("lit nom, prix, stock et images, avec la devise de la boutique", () => {
    expect(result.name).toMatchObject({
      value: "Lampe solaire",
      status: "fact",
      method: "embedded-json",
      confidence: 0.8,
    });
    expect(result.price.value).toEqual({ raw: "29", amount: 29, currency: "TND" });
    expect(result.availability.value).toBe("InStock");
    expect(result.images.value).toEqual(["https://cdn.example.tn/lampe.webp"]);
  });

  it("marque le prix barré comme une affirmation de la marque", () => {
    expect(result.compareAtPrice).toMatchObject({
      value: { raw: "89", amount: 89, currency: "TND" },
      status: "claim",
    });
  });

  it("lit les frais de livraison et la description HTML", () => {
    expect(result.delivery).toMatchObject({
      value: "Frais de livraison : 7 TND",
      status: "fact",
      method: "embedded-json",
    });
    expect(result.description).toMatchObject({ value: "مصباح شمسي ضوّ & موسيقى", status: "claim" });
  });

  it("n'invente rien : palier unique, bénéfices vides et preuve sociale ne sont pas repris", () => {
    expect(result.variants.status).toBe("unknown");
    expect(result.benefits.status).toBe("unknown");
    expect(result.brand.status).toBe("unknown");
    expect(JSON.stringify(result)).not.toContain("2399");
  });

  it("lit les paliers de quantité et la livraison gratuite", () => {
    const pack = {
      ...lamp,
      freeShipping: true,
      benefits: ["Sans fil", "Étanche"],
      priceTiers: [
        { qty: 1, price: 29, label: "" },
        { qty: 2, price: 49, label: "Pack duo" },
      ],
    };
    const packed = extractProduct(
      page(bootstrap({ store: { currency: "TND" }, products: [pack] })),
      PAGE,
      AT,
    );
    expect(packed.delivery.value).toBe("Livraison gratuite");
    expect(packed.benefits).toMatchObject({ value: "Sans fil · Étanche", status: "claim" });
    expect(packed.variants.value).toEqual([
      {
        name: "Quantité : 1",
        sku: null,
        price: { raw: "29", amount: 29, currency: "TND" },
        availability: null,
      },
      {
        name: "Pack duo",
        sku: null,
        price: { raw: "49", amount: 49, currency: "TND" },
        availability: null,
      },
    ]);
  });

  it("choisit le produit par son slug et n'en devine aucun en cas de doute", () => {
    const other = { ...lamp, name: "Autre produit", urlSlug: "autre" };
    const both = page(bootstrap({ store: { currency: "TND" }, products: [other, lamp] }));
    expect(extractProduct(both, PAGE, AT).name.value).toBe("Lampe solaire");
    const elsewhere = extractProduct(both, "https://www.boutique.example.tn/", AT);
    expect(elsewhere.name.status).toBe("unknown");
    expect(elsewhere.price.status).toBe("unknown");
  });

  it("préfère le JSON-LD standard quand les deux existent, et ignore un bloc invalide", () => {
    const mixed = page(
      jsonLd({ "@type": "Product", name: "Nom JSON-LD" }) +
        bootstrap({ store: { currency: "TND" }, products: [lamp] }),
    );
    const merged = extractProduct(mixed, PAGE, AT);
    expect(merged.name).toMatchObject({ value: "Nom JSON-LD", method: "json-ld" });
    expect(merged.price).toMatchObject({ method: "embedded-json" });

    const broken = page(`<script id="storefront-bootstrap" type="application/json">{oups</script>`);
    expect(extractProduct(broken, PAGE, AT).price.status).toBe("unknown");
  });
});

describe("decodeHtmlEntities", () => {
  it("décode les entités nommées et numériques et laisse les inconnues", () => {
    expect(decodeHtmlEntities("a &amp; b &lt;c&gt; &#39;d&#x27; &inconnue; &#0;")).toBe(
      "a & b <c> 'd' &inconnue; &#0;",
    );
  });
});
