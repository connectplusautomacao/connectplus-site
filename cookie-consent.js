(function () {
  const script = document.currentScript;
  const measurementId = script?.dataset.gaId || '';
  const key = 'connectplus-cookie-preferences-v1';
  const maxAge = 180 * 24 * 60 * 60 * 1000;
  const banner = document.getElementById('cookieBanner');
  const dialog = document.getElementById('cookiePreferences');
  const analyticsToggle = document.getElementById('analyticsConsent');
  let stored = null;

  try {
    stored = JSON.parse(localStorage.getItem(key) || 'null');
    if (!stored || !Number.isFinite(stored.savedAt) || Date.now() - stored.savedAt > maxAge) stored = null;
  } catch {
    stored = null;
  }

  let analyticsAllowed = stored?.analytics === true;
  let analyticsLoaded = false;

  function savePreference(allowAnalytics) {
    analyticsAllowed = allowAnalytics;
    stored = { analytics: allowAnalytics, savedAt: Date.now() };
    try { localStorage.setItem(key, JSON.stringify(stored)); } catch {}
    banner.hidden = true;
    if (dialog.open) dialog.close();
    if (analyticsAllowed) loadAnalytics();
    else disableAnalytics();
  }

  function loadAnalytics() {
    if (!measurementId || !analyticsAllowed) return;
    if (analyticsLoaded) {
      window.gtag('consent', 'update', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
      });
      return;
    }
    analyticsLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    const loader = document.createElement('script');
    loader.async = true;
    loader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    loader.onload = function () {
      window.gtag('config', measurementId, { send_page_view: false });
      window.gtag('event', 'page_view', { page_title: document.title, page_location: `${location.origin}${location.pathname}`, page_path: location.pathname });
    };
    document.head.appendChild(loader);
  }

  function disableAnalytics() {
    if (typeof window.gtag === 'function') {
      window.gtag('consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
      });
    }
    document.cookie.split(';').forEach((entry) => {
      const name = entry.split('=')[0].trim();
      if (/^_ga($|_)/.test(name) || /^_gid$/.test(name) || /^_gat($|_)/.test(name)) {
        document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
      }
    });
  }

  function openPreferences() {
    if (analyticsToggle) analyticsToggle.checked = analyticsAllowed;
    if (dialog?.showModal) dialog.showModal();
  }

  if (banner && !stored) banner.hidden = false;
  if (analyticsAllowed) loadAnalytics();
  else disableAnalytics();

  document.querySelectorAll('[data-cookie-accept]').forEach(button => button.addEventListener('click', () => savePreference(true)));
  document.querySelectorAll('[data-cookie-reject]').forEach(button => button.addEventListener('click', () => savePreference(false)));
  document.querySelectorAll('[data-cookie-settings]').forEach(button => button.addEventListener('click', openPreferences));
  document.querySelectorAll('[data-cookie-save]').forEach(button => button.addEventListener('click', () => savePreference(Boolean(analyticsToggle?.checked))));
  document.querySelectorAll('[data-cookie-close]').forEach(button => button.addEventListener('click', () => dialog?.close()));

  window.cpTrackAnalyticsEvent = function (eventName) {
    if (analyticsAllowed && analyticsLoaded && typeof window.gtag === 'function') {
      window.gtag('event', eventName);
    }
  };
})();

;(() => {
  // Only fixed event names pass through the existing consent gate.
  const track = name => window.cpTrackAnalyticsEvent?.(name);
  document.addEventListener('click', event => {
    const target = event.target.closest?.('#guide-download, a[href]');
    if (!target) return;
    if (target.closest('#guide-download')) {
      track('guide_download_click');
    } else if (target.hostname === 'wa.me' || target.hostname === 'api.whatsapp.com') {
      track('whatsapp_click');
    }
  }, true);
  function observeGuide() {
    const download = document.getElementById('guide-download');
    const form = document.getElementById('guide-signup');
    if (!download || !form) return;
    const observer = new MutationObserver(() => {
      if (!form.hidden || download.hidden) return;
      observer.disconnect();
      track('guide_signup_success');
    });
    observer.observe(download, { attributes: true, attributeFilter: ['hidden'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observeGuide, {once:true});
  else observeGuide();
})();
