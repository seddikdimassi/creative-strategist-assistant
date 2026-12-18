/** Identifiant de tenant typé : toute opération métier doit en recevoir un. */
export type TenantId = string & { readonly __brand: "TenantId" };

export interface TenantScoped {
  readonly tenantId: TenantId;
}
