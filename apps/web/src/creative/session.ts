import { parseRuns, serializeRuns, type CreativeRun } from "@jalgha/core";

/**
 * Enregistrement des Creative Runs dans le navigateur (prototype, phase 1) : aucune table, aucun
 * appel réseau. Une clé par compte, pour que deux comptes sur le même navigateur ne se mélangent pas.
 */
const key = (userId: string): string => `csa.runs.${userId}`;

export function loadRuns(userId: string): CreativeRun[] {
  try {
    return parseRuns(window.localStorage.getItem(key(userId)));
  } catch {
    // Stockage indisponible (navigation privée stricte…) : on travaille sans enregistrement.
    return [];
  }
}

/** Rend `false` si l'enregistrement a échoué : l'écran le dit au lieu de le cacher. */
export function saveRuns(userId: string, runs: readonly CreativeRun[]): boolean {
  try {
    window.localStorage.setItem(key(userId), serializeRuns(runs));
    return true;
  } catch {
    return false;
  }
}

/** Les runs, du plus récemment modifié au plus ancien. */
export function sortRuns(runs: readonly CreativeRun[]): CreativeRun[] {
  return [...runs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
