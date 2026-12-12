import { ref } from 'vue';
import { registerSW } from 'virtual:pwa-register';

export const offlineReady = ref(false);
export const isOnline = ref(typeof navigator !== 'undefined' ? navigator.onLine : true);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    isOnline.value = true;
  });
  window.addEventListener('offline', () => {
    isOnline.value = false;
  });

  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    offlineReady.value = true;
  }

  registerSW({
    immediate: true,
    onOfflineReady() {
      offlineReady.value = true;
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration?.active) {
        offlineReady.value = true;
      }
    },
  });
}
