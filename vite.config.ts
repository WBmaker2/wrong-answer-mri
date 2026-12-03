import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mriApiPlugin } from './server/vitePlugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const serverKeys = [
    'OPENCODE_API_KEY',
    'OPENCODE_BASE_URL',
    'OPENCODE_MODEL',
    'OPENCODE_USER_AGENT',
    'OPENCODE_MOCK',
    'OPENCODE_INPUT_COST_PER_MTOK',
    'OPENCODE_OUTPUT_COST_PER_MTOK',
    'MRI_AI_DAILY_CALL_LIMIT',
    'MRI_AI_DAILY_TOKEN_LIMIT',
    'MRI_AI_MONTHLY_COST_LIMIT_USD',
    'MRI_AUTO_CLEANUP_ORPHAN_IMAGES',
    'MRI_ORPHAN_GRACE_HOURS',
    'MRI_TEACHER_CODE',
    'MRI_AI_BUDGET_USD',
    'MRI_UPLOAD_DIR',
  ];
  for (const key of serverKeys) {
    if (!process.env[key] && env[key]) process.env[key] = env[key];
  }

  return {
    plugins: [react(), mriApiPlugin()],
    server: {
      port: 5173,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            firebase: ['firebase/app', 'firebase/auth', 'firebase/app-check'],
          },
        },
      },
    },
  };
});
