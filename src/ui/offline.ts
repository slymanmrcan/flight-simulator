/** Only the production build has a complete, versioned list of static files. */
export async function prepareOffline(status: HTMLElement) {
  if (!import.meta.env.PROD) return;
  status.hidden = false;
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    status.textContent = 'Çevrimdışı uçuş için HTTPS ve destekleyen bir tarayıcı gerekiyor.';
    return;
  }
  status.textContent = 'Çevrimdışı uçuş hazırlanıyor…';
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    const update = () => {
      if (registration.active?.state === 'activated' || worker?.state === 'activated') {
        status.textContent = 'Çevrimdışı uçuş hazır';
      } else if (worker?.state === 'redundant') {
        status.textContent = 'İndirme tamamlanamadı. İnternete bağlanıp yeniden aç.';
      }
    };
    worker?.addEventListener('statechange', update);
    update();
  } catch {
    status.textContent = 'Çevrimdışı uçuş hazırlanamadı. İnternete bağlanıp yeniden aç.';
  }
}
