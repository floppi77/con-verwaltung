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
    test: { setupFiles: ['./test/apply-migrations.ts'], exclude: [...configDefaults.exclude, '.wrangler/**'] },
  };
});
