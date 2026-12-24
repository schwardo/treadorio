// Counts page views with Vercel Web Analytics, on the live site only.
// The part of the address after # can be a save code, which is the key to that factory, so it is
// cut off here before anything is sent.
(() => {
  if (typeof window === 'undefined' || location.hostname !== 'treador.io') return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', e => ({ ...e, url: e.url.split('#')[0] }));
  const s = document.createElement('script');
  s.src = '/_vercel/insights/script.js'; s.defer = true;
  document.head.append(s);
})();
