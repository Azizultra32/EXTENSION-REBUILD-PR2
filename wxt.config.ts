import { defineConfig } from 'wxt';

const PROD_MATCHES = [
  // TODO: tighten this for production distribution.
  // Example:
  // 'https://*.your-ehr.com/*',
];

export default defineConfig({
  srcDir: 'src',
  extensionApi: 'chrome',
  modules: ['@wxt-dev/module-react'],
  manifest: ({ mode }) => ({
    name: 'AssistMD',
    description: 'Side-panel clinical copilot with an in-page MiniDoc overlay.',
    action: {
      default_title: 'AssistMD',
      default_icon: {
        16: 'icon-16.png',
        32: 'icon-32.png',
        48: 'icon-48.png',
        128: 'icon-128.png',
      },
    },
    icons: {
      16: 'icon-16.png',
      32: 'icon-32.png',
      48: 'icon-48.png',
      128: 'icon-128.png',
    },
    permissions: [
      'storage',
      // Side Panel permission is required when using the Side Panel API.
      'sidePanel',
    ],
    // Dev speed: allow running on any page while iterating.
    // Prod: lock this down to EHR domains or use optional host permissions.
    host_permissions: mode === 'development' ? ['<all_urls>'] : PROD_MATCHES,
  }),
});
