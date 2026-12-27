import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, SETUP_CODE: 'test-einrichtungscode' } },
      }),
    ],
    // 20 statt 5 Sekunden je Test: Einige warten absichtlich mehrere Sekunden (Wecker), das reicht auf langsamen Rechnern sonst nicht
    test: { testTimeout: 20000, setupFiles: ['./test/apply-migrations.ts'], exclude: [...configDefaults.exclude, '.wrangler/**'] },
  };
});
