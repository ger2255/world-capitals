/** Service worker registration, update notice and install prompt. */
export function setupPwa({ onUpdateReady, onOfflineReady, onInstallable }) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    onInstallable(async () => {
      await event.prompt();
      onInstallable(null);
    });
  });
  window.addEventListener('appinstalled', () => onInstallable(null));

  if (!('serviceWorker' in navigator)) return;

  const applyUpdate = (worker) => () => {
    // Reload only the tab that asked for it, once the new version is in control.
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    worker.postMessage('SKIP_WAITING');
  };

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' });
      const announce = (worker) => {
        if (registration.active && worker) onUpdateReady(applyUpdate(worker));
      };
      announce(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed') announce(registration.waiting);
        });
      });
      await navigator.serviceWorker.ready;
      onOfflineReady();
    } catch (error) {
      console.info('Offline mode is unavailable:', error.message);
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
