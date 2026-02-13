import './style.css';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isAllowedUrl } from '../../shared/allowlist';

import { defineContentScript, createShadowRootUi } from '#imports';

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    if (!isAllowedUrl(window.location.href)) return;

    // Prevent duplicates (fast refresh, SPA navigations, etc)
    if (document.querySelector('assistmd-quickprompt[data-wxt-shadow-root]')) return;

    const ui = await createShadowRootUi(ctx, {
      name: 'assistmd-quickprompt',
      position: 'overlay',
      anchor: 'body',
      onMount(container) {
        const host = document.createElement('div');
        container.append(host);

        const root = ReactDOM.createRoot(host);
        root.render(<App />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });

    ui.mount();
  },
});
