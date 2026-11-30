// Make ordering the entry point on the consumer domain.
export function serveMarketplaceHome(req, res, mode) {
  if (mode !== 'pos' || !['GET', 'HEAD'].includes(req.method)) return false;
  if (!/^(?:www\.)?bringness\.de(?::443)?$/i.test(String(req.headers.host || ''))) return false;
  const pathname = new URL(req.url, 'https://bringness.de').pathname;
  if (pathname === '/pos-info.html') {
    req.url = '/index.html' + new URL(req.url, 'https://bringness.de').search;
    return false;
  }
  if (!['/', '/index.html'].includes(pathname)) return false;
  const query = new URL(req.url, 'https://bringness.de').search;
  res.writeHead(302, {location: '/bestellen/' + query, 'cache-control': 'no-store'});
  res.end();
  return true;
}
