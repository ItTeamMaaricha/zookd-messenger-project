import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'https://zookd-messenger-project.onrender.com',
        changeOrigin: true,
        secure: true,
      },
      '/socket.io': {
        target: 'https://zookd-messenger-project.onrender.com',
        ws: true,
        changeOrigin: true,
        secure: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@messenger/shared': path.resolve(__dirname, './src/shared'),
      '@messenger/api-client': path.resolve(__dirname, './src/api-client'),
    },
  },
});

