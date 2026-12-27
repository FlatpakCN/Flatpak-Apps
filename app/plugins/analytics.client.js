/**
 * 51.la 统计与 Google AdSense：与原 index.html 一致，在页面 load 之后再注入，
 * 不阻塞首屏；开发模式与本地地址不加载 51.la。
 */
export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;
  const load = () => {
    const host = location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (import.meta.dev || isLocal) return;

    if (!document.getElementById('LA_COLLECT')) {
      const s = document.createElement('script');
      s.charset = 'UTF-8';
      s.id = 'LA_COLLECT';
      s.src = '//sdk.51.la/js-sdk-pro.min.js';
      s.async = true;
      s.onload = () => {
        (window).LA?.init({
          id: '3R3LTySKqkdj0LnC',
          ck: '3R3LTySKqkdj0LnC',
          autoTrack: true,
          hashMode: true,
        });
      };
      document.head.appendChild(s);
    }

    setTimeout(() => {
      if (document.querySelector('script[data-fp-adsense]')) return;
      const ads = document.createElement('script');
      ads.async = true;
      ads.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2635924624816790';
      ads.crossOrigin = 'anonymous';
      ads.setAttribute('data-fp-adsense', '1');
      document.head.appendChild(ads);
    }, 0);
  };

  if (document.readyState === 'complete') load();
  else window.addEventListener('load', load, { once: true });
});
