export const config = {
  path: '/api/dmc-vworld-init.js',
};

/**
 * Synchronous parser-blocking loader script for VWorld WebGL 3D API 3.0.
 * VWorld's webglMapInit.js.do internally relies on document.write(), so this
 * endpoint is loaded via <script src="/api/dmc-vworld-init.js"></script> in <head>.
 * Keeping VWORLD_API_KEY in Netlify Environment Variables ensures zero keys in Git or dist/.
 */
export default async function handler(_req, _context) {
  const envKey = (process.env.VWORLD_API_KEY || '').trim();
  const envDomain = (process.env.VWORLD_API_DOMAIN || '').trim();

  const js = `(function () {
  var envKey = ${JSON.stringify(envKey)};
  var envDomain = ${JSON.stringify(envDomain)};
  var localKey = '';
  var localDomain = '';
  try {
    localKey = (localStorage.getItem('dmc_vworld_key') || '').trim();
    localDomain = (localStorage.getItem('dmc_vworld_domain') || '').trim();
  } catch (e) {}

  var apiKey = localKey || envKey;
  var domain = localDomain || envDomain;

  window.__DMC_VWORLD_SOURCE__ = localKey ? 'local' : (envKey ? 'env' : 'none');
  window.__DMC_VWORLD_HAS_ENV__ = Boolean(envKey);

  if (!apiKey) {
    window.__DMC_VWORLD_NO_KEY__ = true;
    return;
  }

  var src = 'https://map.vworld.kr/js/webglMapInit.js.do?version=3.0&apiKey=' + encodeURIComponent(apiKey);
  if (domain) {
    // VWorld checks isUserDomain.indexOf('https:') on HTTPS sites; auto-prefix https:// if omitted
    if (location.protocol === 'https:' && domain.indexOf('http://') !== 0 && domain.indexOf('https://') !== 0) {
      domain = 'https://' + domain;
    }
    src += '&domain=' + encodeURIComponent(domain);
  }
  document.write('<script type="text/javascript" src="' + src + '"><\\/script>');
})();
`;

  return new Response(js, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
