export function installedRef(app) {
  const kind = app.is_runtime ? 'runtime' : 'app';
  if (/^(app|runtime)\/[^/]+\/[^/]+\/[^/]+$/.test(app.reference || '')) return app.reference;
  if (/^[^/]+\/[^/]+\/[^/]+$/.test(app.reference || '')) return `${kind}/${app.reference}`;
  if (!app.app_id || !app.arch || !app.branch) return undefined;
  return `${kind}/${app.app_id}/${app.arch}/${app.branch}`;
}

export function installedKey(app) {
  return [app.installation, installedRef(app) || app.app_id, app.origin].join('|');
}

export function matchingInstance(app, { installation, target_ref: targetRef, branch, arch } = {}) {
  return (!installation || app.installation === installation) &&
    (!targetRef || installedRef(app) === targetRef) &&
    (!branch || app.branch === branch) && (!arch || app.arch === arch);
}

export function flatpakRefUrl(app) {
  if (app?.source_available === false || !app?.flatpakref_url) return '';
  try {
    const url = new URL(app.flatpakref_url);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
        url.pathname.endsWith('.flatpakref')) return url.href;
  } catch { /* older directories can omit the installation link */ }
  return '';
}

export function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

export function flatpakRefCommand(url, installation = 'user') {
  return `flatpak --${installation === 'system' ? 'system' : 'user'} install ${shellQuote(url)}`;
}

export function isFlatParkRemote(remote) {
  try {
    const url = new URL(remote?.url);
    return url.origin === 'https://dl.flatpark.org' && /^\/(?:flatpark\.flatpakrepo)?$/.test(url.pathname);
  } catch {
    return false;
  }
}
