import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mriApiPlugin } from './server/vitePlugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const serverKeys = [
    'GEMINI_BASE_URL',
    'GEMINI_MODEL',
    'GEMINI_INPUT_COST_PER_MTOK',
    'GEMINI_OUTPUT_COST_PER_MTOK',
    'MRI_AI_INPUT_COST_PER_MTOK',
    'MRI_AI_OUTPUT_COST_PER_MTOK',
    'MRI_CREDENTIAL_SECRET',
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
