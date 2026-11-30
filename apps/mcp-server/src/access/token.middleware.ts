import type { RecruiterStore, Viewer } from '@recap/core';

/**
 * Dev: token statis "token:email" dari MCP_DEV_TOKENS.
 * Production: ganti dengan OAuth/SSO perusahaan — kontraknya tetap (token → Viewer).
 */
export function createAuthenticator(
  recruiters: Pick<RecruiterStore, 'findViewerByEmail'>,
  devTokens: string | undefined,
) {
  const map = new Map(
    (devTokens ?? '')
      .split(',')
      .map((p) => p.trim().split(':'))
      .filter((p): p is [string, string] => p.length === 2 && Boolean(p[0]) && Boolean(p[1])),
  );

  return async (authHeader: string | undefined): Promise<Viewer | null> => {
    const token = authHeader?.replace(/^Bearer\s+/i, '');
    const email = token ? map.get(token) : undefined;
    return email ? recruiters.findViewerByEmail(email) : null;
  };
}
