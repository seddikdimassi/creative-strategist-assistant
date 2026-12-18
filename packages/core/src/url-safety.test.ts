import { describe, expect, it } from "vitest";
import { checkPublicHttpUrl, isPublicIp, MAX_URL_LENGTH } from "./url-safety.js";

const reasonOf = (input: string): string => {
  const result = checkPublicHttpUrl(input);
  return result.ok ? "ok" : result.reason;
};

describe("checkPublicHttpUrl", () => {
  it("accepte une URL produit HTTPS publique", () => {
    const result = checkPublicHttpUrl("  https://boutique.example.tn/products/serum?variant=1 ");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url.hostname).toBe("boutique.example.tn");
  });

  it("accepte HTTP et un domaine internationalisé", () => {
    expect(reasonOf("http://shop.example.com/p/1")).toBe("ok");
    expect(reasonOf("https://متجر.example.com/")).toBe("ok");
  });

  it.each([
    ["", "invalid_url"],
    ["pas une url", "invalid_url"],
    ["//shop.example.com/p", "invalid_url"],
    ["ftp://shop.example.com/p", "scheme_not_allowed"],
    ["file:///etc/passwd", "scheme_not_allowed"],
    ["javascript:alert(1)", "scheme_not_allowed"],
    ["data:text/html,<h1>x</h1>", "scheme_not_allowed"],
    ["https://user:secret@shop.example.com/", "credentials_not_allowed"],
    ["https://user@shop.example.com/", "credentials_not_allowed"],
    ["https://shop.example.com:8443/", "port_not_allowed"],
    ["http://shop.example.com:22/", "port_not_allowed"],
  ])("refuse %s (%s)", (input, reason) => {
    expect(reasonOf(input)).toBe(reason);
  });

  it.each([
    "http://127.0.0.1/",
    "http://10.0.0.5/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://8.8.8.8/",
    // Formes exotiques normalisées par le parseur WHATWG.
    "http://2130706433/",
    "http://0x7f.0.0.1/",
    "http://0177.0.0.1/",
    "http://127.1/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[fd00::1]/",
  ])("refuse le littéral IP %s", (input) => {
    expect(reasonOf(input)).toBe("ip_literal_not_allowed");
  });

  it.each([
    "http://localhost/",
    "http://LOCALHOST./",
    "http://api.localhost/",
    "http://intranet/",
    "http://printer.local/",
    "http://db.internal/",
    "http://router.lan/",
    "http://nas.home.arpa/",
    "http://hidden.onion/",
  ])("refuse l'hôte interne %s", (input) => {
    expect(reasonOf(input)).toBe("host_not_allowed");
  });

  it("refuse une URL trop longue", () => {
    expect(reasonOf(`https://shop.example.com/${"a".repeat(MAX_URL_LENGTH)}`)).toBe("too_long");
  });
});

describe("isPublicIp", () => {
  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "104.20.23.154",
    "172.15.255.255",
    "172.32.0.1",
    "100.63.255.255",
  ])("accepte l'IPv4 publique %s", (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
  ])("refuse l'IPv4 non publique %s", (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it.each(["2606:4700:4700::1111", "2a00:1450:4007:80e::200e", "[2606:4700::6812:179a]"])(
    "accepte l'IPv6 publique %s",
    (ip) => {
      expect(isPublicIp(ip)).toBe(true);
    },
  );

  it.each([
    "::",
    "::1",
    "fc00::1",
    "fd12:3456:789a::1",
    "fe80::1%eth0",
    "ff02::1",
    "2001:db8::1",
    "2002:7f00:1::1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::192.168.0.1",
  ])("refuse l'IPv6 non publique %s", (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it("juge l'IPv4 embarquée dans une IPv6 mappée", () => {
    expect(isPublicIp("::ffff:8.8.8.8")).toBe(true);
  });

  it.each(["", "exemple.com", "999.1.1.1", "1.2.3", ":::1", "12345::1", "g::1"])(
    "refuse par défaut une adresse illisible (%s)",
    (ip) => {
      expect(isPublicIp(ip)).toBe(false);
    },
  );
});
