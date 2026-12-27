import http from 'node:http';

function json(res, status, body, req) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': (req && req.headers.origin) || '*',
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'Content-Type, Authorization',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  });
  res.end(JSON.stringify(body));
}
const ok = (res, data) => json(res, 200, { success: true, data });
const fail = (res, code, message) => json(res, code, { success: false, error: { code, message } });

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

/** 模拟本机 FlatpakCN 服务（只记录写操作，不接触真实系统）。 */
export function createMockRuntime() {
  const state = {
    requests: [],
    installed: [],
    tasks: new Map(),
    taskSeq: 1,
    remotes: [
      {
        name: 'flathub',
        title: 'Flathub',
        url: 'https://dl.flathub.org/repo/',
        scope: 'system',
        installation: 'system',
        enabled: true,
      },
    ],
  };

  function addTask(type, request) {
    const id = `task-${state.taskSeq++}`;
    const task = {
      id,
      task_type: type,
      status: 'completed',
      progress: 100,
      stdout: `${type} ok\n`,
      stderr: '',
      exit_code: 0,
      created_at: new Date().toISOString(),
      request,
    };
    state.tasks.set(id, task);
    return task;
  }

  const server = http.createServer(async (req, res) => {
    // 排除同机其他预览页的后台轮询，保留无 Origin 的 SSR 请求检测。
    if (req.headers.origin && state.browserOrigin && req.headers.origin !== state.browserOrigin) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': req.headers.origin || '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': req.headers['access-control-request-headers'] || 'Content-Type, Authorization',
        'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'access-control-max-age': '600',
      });
      res.end();
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname;
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    state.requests.push({ method: req.method, path, url: req.url, body });

    if (path === '/api/health') {
      ok(res, { status: 'ok', service: 'flatpakcn', mode: 'mock' });
      return;
    }
    if (path === '/api/version') {
      ok(res, {
        version: '0.4.0',
        flatpak_version: 'Flatpak 1.18.0',
        flatpakref_install: true,
        exact_app_refs: true,
        privileged: true,
      });
      return;
    }
    if (state.requiredToken && req.headers.authorization !== 'Bearer ' + state.requiredToken) {
      return fail(res, 401, '凭证无效');
    }
    if (path === '/api/list') {
      const apps = state.installed.filter((app) =>
        url.searchParams.get('runtime') ? app.is_runtime : !app.is_runtime,
      );
      ok(res, { apps, count: apps.length });
      return;
    }
    if (path === '/api/tasks' && req.method === 'GET') {
      ok(res, { tasks: [...state.tasks.values()].reverse() });
      return;
    }
    if (path === '/api/tasks/cleanup' && req.method === 'POST') {
      ok(res, { cleaned: 0 });
      return;
    }
    if (path === '/api/tasks/install' && req.method === 'POST') {
      const task = addTask('install', body);
      state.installed.push({
        app_id: body.app_id,
        name: body.app_id.split('.').pop(),
        installation: body.installation || 'system',
        origin: body.remote || 'flathub',
        branch: body.branch || 'stable',
        arch: 'x86_64',
        reference: `app/${body.app_id}/x86_64/${body.branch || 'stable'}`,
        is_runtime: false,
      });
      ok(res, { task_id: task.id });
      return;
    }
    if (path === '/api/tasks/remove' && req.method === 'POST') {
      const task = addTask('remove', body);
      state.installed = state.installed.filter((app) => !(
        app.app_id === body.app_id &&
        (!body.installation || app.installation === body.installation)
      ));
      ok(res, { task_id: task.id });
      return;
    }
    if (path === '/api/tasks/update' && req.method === 'POST') {
      const task = addTask('update', body);
      ok(res, { task_id: task.id });
      return;
    }
    if (path.startsWith('/api/tasks/')) {
      const parts = path.slice('/api/tasks/'.length).split('/');
      const id = decodeURIComponent(parts[0] || '');
      const task = state.tasks.get(id);
      if (!task) {
        fail(res, 404, 'task not found');
        return;
      }
      if (parts[1] === 'cancel') {
        task.status = 'cancelled';
        ok(res, { id, status: 'cancelled' });
        return;
      }
      ok(res, task);
      return;
    }
    if (path === '/api/remotes' && req.method === 'GET') {
      ok(res, { remotes: state.remotes, count: state.remotes.length });
      return;
    }
    if (path === '/api/remotes/add' && req.method === 'POST') {
      state.remotes.push({
        name: body.name,
        title: body.title || body.name,
        url: body.url,
        scope: body.scope || 'system',
        installation: body.scope || 'system',
        enabled: true,
      });
      ok(res, { remote: state.remotes.at(-1) });
      return;
    }
    if (path === '/api/remotes/modify' && req.method === 'POST') {
      ok(res, { modified: true });
      return;
    }
    if (path === '/api/remotes/delete' && req.method === 'POST') {
      state.remotes = state.remotes.filter((r) => r.name !== body.name);
      ok(res, { deleted: true });
      return;
    }
    if (path === '/api/platform') {
      ok(res, { installed: true, flatpak_version: '1.18.0', package_manager: 'apt' });
      return;
    }
    if (path === '/api/user-data') {
      ok(res, { entries: [], count: 0 });
      return;
    }
    if (path.startsWith('/api/user-data/') && req.method === 'DELETE') {
      ok(res, { deleted: true });
      return;
    }
    if (path === '/api/updates') {
      ok(res, []);
      return;
    }
    if (path === '/api/run' && req.method === 'POST') {
      state.requests.push({ method: 'RUN', path, body });
      ok(res, { started: true, app_id: body.app_id });
      return;
    }
    fail(res, 404, `mock runtime: no route ${req.method} ${path}`);
  });

  return {
    state,
    server,
    async start(port = 0) {
      await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
      return server.address().port;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
