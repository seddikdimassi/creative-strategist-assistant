import { parseAdRuns, serializeAdRuns, type AdRun } from "@jalgha/core";
import { isUiLanguage, type UiLanguage } from "./i18n.js";

/**
 * Enregistrement dans le navigateur (pas encore de table ni d'appel serveur). Une clé par compte,
 * pour que deux comptes sur le même navigateur ne se mélangent pas.
 */
const runsKey = (userId: string): string => `csa.adruns.${userId}`;
const LANGUAGE_KEY = "csa.ui-language";

export function loadAdRuns(userId: string): AdRun[] {
  try {
    return parseAdRuns(window.localStorage.getItem(runsKey(userId)));
  } catch {
    // Stockage indisponible (navigation privée stricte…) : on travaille sans enregistrement.
    return [];
  }
}

/** Rend `false` si l'enregistrement a échoué : l'écran le dit au lieu de le cacher. */
export function saveAdRuns(userId: string, runs: readonly AdRun[]): boolean {
  try {
    window.localStorage.setItem(runsKey(userId), serializeAdRuns(runs));
    return true;
  } catch {
    return false;
  }
}

/** Du plus récemment modifié au plus ancien. */
export function sortAdRuns(runs: readonly AdRun[]): AdRun[] {
  return [...runs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function loadUiLanguage(): UiLanguage {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_KEY);
    return isUiLanguage(stored) ? stored : "fr";
  } catch {
    return "fr";
  }
}

export function saveUiLanguage(language: UiLanguage): void {
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Sans stockage, le choix vaut pour cette visite seulement.
  }
}
