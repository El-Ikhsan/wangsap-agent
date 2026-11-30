import type { AuditLog, Viewer } from '@recap/core';
import type { Services } from '@recap/services';

/** Yang dibutuhkan setiap tool: services, viewer (dari token), dan pencatat audit. */
export interface ToolContext {
  services: Services;
  viewer: Viewer;
  audit(action: string, params: unknown): Promise<void>;
}

export function toolContext(deps: {
  services: Services;
  audit: AuditLog;
  viewer: Viewer;
}): ToolContext {
  const { services, viewer } = deps;
  return {
    services,
    viewer,
    audit: (action, params) =>
      deps.audit.audit({ recruiterId: viewer.recruiterId, source: 'mcp', action, params }),
  };
}

/** Hasil tool sebagai teks JSON. */
export const json = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});
