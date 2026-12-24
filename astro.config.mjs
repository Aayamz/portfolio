// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';

// https://astro.build/config
export default defineConfig({
  site: 'https://aayamsoni.vercel.app',
  output: 'static',
  adapter: vercel(),
  vite: {
    plugins: [tailwindcss()]
  },

  integrations: [
    react(),
    sitemap({
      // /studio is private and unlinked; keep it (and API routes) out of the sitemap.
      filter: (page) => {
        const { pathname } = new URL(page);
        return !pathname.startsWith('/studio') && !pathname.startsWith('/api/');
      },
    }),
  ],
});
