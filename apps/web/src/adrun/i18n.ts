import { createContext, useContext } from "react";
import fr from "./locales/fr.json";
import tn from "./locales/tn.json";

/**
 * Textes de l'interface du parcours v2. Aucun texte en dur dans les écrans : tout vient de
 * `locales/fr.json`. `locales/tn.json` porte les mêmes clés, écrites par l'équipe (jamais par une
 * IA) ; une clé absente retombe sur le français.
 */

export const UI_LANGUAGES = ["fr", "tn"] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

export type TextKey = keyof typeof fr;
export type TextVars = Readonly<Record<string, string | number>>;
export type Translate = (key: TextKey, vars?: TextVars) => string;

const TABLES: Readonly<Record<UiLanguage, Partial<Record<TextKey, string>>>> = { fr, tn };

/**
 * Sens d'écriture de chaque langue d'interface. La Derja restera « ltr » tant que l'équipe n'a pas
 * choisi entre lettres arabes et lettres latines (question ouverte du PRD).
 */
export const UI_DIRECTION: Readonly<Record<UiLanguage, "ltr" | "rtl">> = { fr: "ltr", tn: "ltr" };

export function translate(language: UiLanguage, key: TextKey, vars: TextVars = {}): string {
  const template = TABLES[language][key] ?? fr[key];
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

/** Part des textes déjà traduits dans une langue, entre 0 et 1. */
export function translatedShare(language: UiLanguage): number {
  const keys = Object.keys(fr) as TextKey[];
  return keys.filter((key) => TABLES[language][key] !== undefined).length / keys.length;
}

export const isUiLanguage = (value: unknown): value is UiLanguage =>
  UI_LANGUAGES.includes(value as UiLanguage);

export const TextContext = createContext<Translate>((key, vars) => translate("fr", key, vars));

export const useT = (): Translate => useContext(TextContext);
