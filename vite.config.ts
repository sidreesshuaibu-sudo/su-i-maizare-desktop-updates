import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PackageJsonMeta {
  version?: string;
}

interface AppVersionTemplate {
  channel?: string;
  minSupportedVersion?: string;
  mandatory?: boolean;
  hostingUrl?: string;
  releaseNotes?: string[];
}

function readAppVersionMeta() {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkgRaw = fs.readFileSync(pkgPath, 'utf-8');
  const pkg = JSON.parse(pkgRaw) as PackageJsonMeta;
  const version = (pkg.version || '').trim();
  if (!version) {
    throw new Error('package.json is missing a valid "version" field.');
  }

  let template: AppVersionTemplate = {};
  const publicManifestPath = path.resolve(__dirname, 'public', 'app-version.json');
  if (fs.existsSync(publicManifestPath)) {
    try {
      template = JSON.parse(fs.readFileSync(publicManifestPath, 'utf-8')) as AppVersionTemplate;
    } catch {
      template = {};
    }
  }

  const buildTime = new Date().toISOString();
  return {
    version,
    buildTime,
    channel: template.channel || 'production',
    minSupportedVersion: template.minSupportedVersion || '1.0.0',
    mandatory: Boolean(template.mandatory),
    hostingUrl: template.hostingUrl || 'https://su-i-maizare-3fc63.web.app',
    releaseNotes: Array.isArray(template.releaseNotes) ? template.releaseNotes : [],
  };
}

// Emits dist/app-version.json synced to package.json version & build timestamp
function emitAppVersionJsonPlugin(meta: ReturnType<typeof readAppVersionMeta>): Plugin {
  return {
    name: 'emit-app-version-json',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'app-version.json',
        source: JSON.stringify(meta, null, 2) + '\n',
      });
    },
  };
}

// Plugin to completely neutralize client-side HMR WebSocket in preview sandboxes per environment constraints
function disableHmrClientPlugin() {
  return {
    name: 'disable-hmr-client',
    transform(code: string, id: string) {
      if (id.includes('vite/dist/client/client.mjs')) {
        return code.replace(
          /const createWebSocketModuleRunnerTransport\s*=\s*\([^)]*\)\s*=>\s*\{[\s\S]*?return\s*\{[\s\S]*?\}\s*;\s*\}/,
          'const createWebSocketModuleRunnerTransport = () => ({ connect: async () => {}, disconnect: async () => {}, send: () => {} })'
        );
      }
    },
  };
}

export default defineConfig(() => {
  const versionMeta = readAppVersionMeta();

  return {
    define: {
      __APP_VERSION__: JSON.stringify(versionMeta.version),
      __APP_BUILD_TIME__: JSON.stringify(versionMeta.buildTime),
    },
    plugins: [
      react(),
      tailwindcss(),
      disableHmrClientPlugin(),
      emitAppVersionJsonPlugin(versionMeta),
      VitePWA({
        injectRegister: false,
        registerType: 'prompt',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'icon.svg',
          'apple-splash-1170x2532.png',
        ],
        manifest: {
          id: '/',
          name: 'SU & I MAIZARE Shop Management',
          short_name: 'MAIZARE',
          description:
            'SU & I MAIZARE Shop Management Terminal — Inventory, POS Sales, Customer Debt & Purchase Planner.',
          theme_color: '#070B14',
          background_color: '#070B14',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/dashboard',
          scope: '/',
          categories: ['business', 'finance', 'productivity', 'shopping'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Dashboard',
              short_name: 'Dashboard',
              url: '/dashboard',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Quick Sales',
              short_name: 'Quick Sales',
              url: '/dashboard/quick-sales',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Inventory',
              short_name: 'Inventory',
              url: '/dashboard/inventory',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Purchase Planner',
              short_name: 'Planner',
              url: '/dashboard/purchase-planner',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: false,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // 8 MiB to support bundled app & libraries
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/app-version\.json$/,
            /^\/desktop-updates\//,
            /^\/firebase-messaging-sw\.js$/,
            /^\/manifest\.webmanifest$/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/app-version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/desktop-updates\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: 'index.html',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Disable Vite HMR WebSocket connections in preview sandboxes to prevent console connection errors
      hmr: false,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      },
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: ['**/dist/**', '**/.git/**', '**/.aistudio/**'],
            },
    },
  };
});
