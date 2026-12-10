'use client';
import { createContext, useContext } from 'react';
import { can } from '@/lib/rbac/policy';
import type { AuthzContext, Permission, ResourceRef } from '@/lib/rbac/types';

const Ctx = createContext<AuthzContext | null>(null);

export function AuthzProvider({ value, children }: { value: AuthzContext; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCan() {
  const ctx = useContext(Ctx);
  return (p: Permission, r?: ResourceRef) => !!ctx && can(ctx, p, r);
}

/**
 * Menampilkan anak hanya bila berhak. HANYA UNTUK UI: keputusan keamanan tetap di server
 * (guardPage / requirePermission), karena kode klien bisa dimanipulasi.
 */
export function Can({ permission, resource, children }: {
  permission: Permission; resource?: ResourceRef; children: React.ReactNode;
}) {
  const allowed = useCan();
  return allowed(permission, resource) ? <>{children}</> : null;
}
