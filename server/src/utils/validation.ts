import type { Context } from 'hono';

/**
 * Reusable Zod validator hook for Hono routes so validation failures
 * always return a clean, readable Indonesian `error` string.
 */
export const zodErrorHook = (result: { success: boolean; error?: any }, c: Context) => {
  if (!result.success) {
    const firstMsg = result.error?.issues?.[0]?.message || 'Data permintaan tidak valid';
    return c.json({ success: false, error: firstMsg, issues: result.error?.issues }, 400);
  }
};
