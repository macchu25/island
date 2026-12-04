/**
 * Ports and URLs for the e2e stack. They differ from dev (3101/5173) so a running `pnpm dev` never gets tested by mistake.
 * E2E_API_PORT and E2E_WEB_PORT move the stack when another worktree's servers hold the default ports. The database
 * stays chemimon_test (the seed refuses to reset any other), so two gates must still not run at the same time.
 */
export const E2E_API_PORT = Number(process.env.E2E_API_PORT ?? 3111);
export const E2E_WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5183);
export const E2E_API_URL = `http://127.0.0.1:${E2E_API_PORT}`;
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;
export const E2E_DATABASE_URL = 'postgresql://chemimon:chemimon@localhost:5433/chemimon_test';
