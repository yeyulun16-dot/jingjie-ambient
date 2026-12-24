import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'android' && {
    name: 'offline-android',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/<link\s+[^>]*href="https:\/\/fonts\.[^>]+>/g, '')
          .replace('<html ', '<html data-android ')
          .replace('/src/main.tsx', '/src/android.tsx');
      },
    },
  }],
  server: {
    port: 5173,
    strictPort: false,
  },
}));
