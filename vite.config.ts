import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'https://apoquiz-zonal.netlify.app/', '/socket.io': { target: 'https://apoquiz-zonal.netlify.app/', ws: true } } },
});
