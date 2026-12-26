import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Content Security Policy of the built website (npm run build). Scripts may only come from the site itself –
// no inline scripts, no eval, no other domains – so even if some text slipped through as HTML, the browser
// would refuse to run it (XSS). Images: the site, OpenStreetMap tiles, data:/blob: (generated files).
// Requests: the site and the API (VITE_API_URL). Not in development: Vite's dev server needs inline scripts.
// frame-ancestors (clickjacking) cannot be set in a <meta> tag: the host sends it as a header (see README).
function contentSecurityPolicy(apiUrl) {
  let api = '';
  try { api = apiUrl ? new URL(apiUrl).origin : ''; } catch { /* relative URL: same site */ }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",   // style attributes only (React / Leaflet / animations); styles cannot run script
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
    "font-src 'self' data:",
    `connect-src 'self'${api ? ` ${api}` : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
    "manifest-src 'self'",
  ].join('; ');
}

const cspPlugin = () => {
  let apiUrl = '';
  return {
    name: 'clinicfinder-csp',
    apply: 'build',
    configResolved(config) { apiUrl = config.env.VITE_API_URL || ''; },   // from .env / .env.production
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(apiUrl) }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head' },
    ],
  };
};

export default defineConfig({
  plugins: [react(), cspPlugin()],
  base: process.env.VITE_BASE || '/',
  server: { port: 5173 },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Only split heavy libraries by their own path so shared deps (scheduler, etc.) stay in the entry chunk.
        manualChunks(id) {
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'react';
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run|@babel)\//.test(id)) return 'react';
          if (/node_modules\/framer-motion\//.test(id)) return 'motion';
          if (/node_modules\/(three|three-stdlib|@react-three|troika|camera-controls|maath|meshline|stats-gl)/.test(id)) return 'three';
          if (/node_modules\/(recharts|d3-|victory-vendor)/.test(id)) return 'charts';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{js,jsx}'],
    setupFiles: ['tests/setup.js'],
    // Unit tests check pure functions (validators, dates, allergies…) and never call the API
    env: { VITE_API_URL: '' },
  },
});
