import type { LanguagePack } from "../types.js";
import { TN_DERJA_SOURCES } from "./sources.js";

/**
 * Gouvernorats de Tunisie (découpage administratif officiel, 24). Ils servent à localiser une
 * expression du lexique ; ce n'est PAS un découpage dialectal, qui reste à établir avec des
 * relecteurs natifs. Aucune région = expression comprise dans tout le pays.
 */
export const TN_GOVERNORATES = [
  "Ariana",
  "Béja",
  "Ben Arous",
  "Bizerte",
  "Gabès",
  "Gafsa",
  "Jendouba",
  "Kairouan",
  "Kasserine",
  "Kébili",
  "Le Kef",
  "Mahdia",
  "La Manouba",
  "Médenine",
  "Monastir",
  "Nabeul",
  "Sfax",
  "Sidi Bouzid",
  "Siliana",
  "Sousse",
  "Tataouine",
  "Tozeur",
  "Tunis",
  "Zaghouan",
] as const;

/**
 * Premier pack : Derja tunisienne.
 * Les sources sont enregistrées avec leur licence vérifiée ; registres, interdits culturels et
 * relecteurs restent vides tant qu'ils ne sont pas établis avec des relecteurs natifs.
 */
export const tnDerja: LanguagePack = {
  id: "tn-derja",
  country: "TN",
  regions: TN_GOVERNORATES,
  scripts: ["arabic", "latin", "arabizi"],
  registers: [],
  sources: TN_DERJA_SOURCES,
  culturalTaboos: [],
  reviewers: [],
};
