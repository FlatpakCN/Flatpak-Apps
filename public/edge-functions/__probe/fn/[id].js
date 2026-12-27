// 临时探测（确认后移除）：验证直接上传部署是否支持边缘函数、[id] 能否匹配带点号的 ID、
// 以及函数内能否请求公共 API。访问 /__probe/fn/<appId> 应返回该应用名称；不存在的应用返回 404。
const API = 'https://api.flatpak.cn';

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export async function onRequest(context) {
  const id = context.params.id;
  const headers = { 'x-probe-fn': '1' };
  let res;
  try {
    res = await fetch(`${API}/api/v2/appstream/${encodeURIComponent(id)}`, { headers: { accept: 'application/json' } });
  } catch (e) {
    return new Response(`probe: fetch failed: ${e?.message || e}`, { status: 502, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }
  if (!res.ok) {
    return new Response(`probe: api status ${res.status}`, { status: res.status === 404 ? 404 : 502, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }
  const body = await res.json();
  const name = body?.data?.name || '(no name)';
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>probe:fn ${escapeHtml(name)}</title></head><body><h1>PROBE fn: ${escapeHtml(name)}</h1><p>id=${escapeHtml(id)}</p></body></html>`;
  return new Response(html, { status: 200, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
}
