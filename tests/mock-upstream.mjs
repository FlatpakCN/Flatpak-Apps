import http from 'node:http';

export const APPS = {
  'org.mozilla.firefox': {
    id: 'org.mozilla.firefox',
    type: 'desktop-application',
    name: 'Firefox 浏览器',
    summary: '快速、私密的网页浏览器',
    description: '<p>Firefox 是来自 Mozilla 的开源浏览器。</p><script>window.__xss = 1</script><p><a href="javascript:alert(1)">bad</a></p>',
    developer_name: 'Mozilla',
    project_license: 'MPL-2.0',
    icon: '/uploads/logos/firefox.png',
    icons: [{ url: '/uploads/logos/firefox.png', width: 128, height: 128 }],
    screenshots: [],
    releases: [
      { version: '140.0', timestamp: 1750000000, description: '<p>安全更新</p>' },
      { version: '139.0', timestamp: 1740000000, description: '' },
    ],
    urls: { homepage: 'https://www.mozilla.org' },
    categories: ['Network'],
    keywords: ['browser', 'web'],
    is_free_license: true,
  },
  'org.videolan.VLC': {
    id: 'org.videolan.VLC',
    type: 'desktop-application',
    name: 'VLC 媒体播放器',
    summary: '全能的开源媒体播放器',
    description: '<p>VLC 可以播放几乎所有格式的媒体。</p>',
    developer_name: 'VideoLAN',
    project_license: 'GPL-3.0+',
    icon: '/uploads/logos/vlc.png',
    icons: [{ url: '/uploads/logos/vlc.png', width: 128, height: 128 }],
    screenshots: [],
    releases: [{ version: '3.0.21', timestamp: 1745000000, description: '<p>修复问题</p>' }],
    urls: { homepage: 'https://www.videolan.org' },
    categories: ['AudioVideo'],
    keywords: ['player', 'video'],
    is_free_license: true,
  },
  'org.gimp.GIMP': {
    id: 'org.gimp.GIMP',
    type: 'desktop-application',
    name: 'GIMP',
    summary: 'GNU 图像处理程序',
    description: '<p>GIMP 是跨平台图像编辑器。</p>',
    developer_name: 'The GIMP Team',
    project_license: 'GPL-3.0+',
    icon: '/uploads/logos/gimp.png',
    icons: [{ url: '/uploads/logos/gimp.png', width: 128, height: 128 }],
    screenshots: [],
    releases: [{ version: '3.0.0', timestamp: 1751000000, description: '<p>新版本</p>' }],
    urls: { homepage: 'https://www.gimp.org' },
    categories: ['Graphics'],
    keywords: ['image', 'editor'],
    is_free_license: true,
  },
};

const LIST = Object.keys(APPS);
const CATEGORIES = ['AudioVideo', 'Development', 'Education', 'Game', 'Graphics', 'Health', 'Network', 'Office', 'Science', 'System', 'Utility'];
const USER = { id: 7, displayName: '测试用户', username: 'tester', avatar: '' };

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function ok(res, data) {
  json(res, 200, { code: 0, message: 'ok', data });
}

function summary(app) {
  return {
    id: app.id,
    app_id: app.id,
    name: app.name,
    summary: app.summary,
    description: app.description,
    developer_name: app.developer_name,
    type: app.type,
    project_license: app.project_license,
    icon: app.icon,
    categories: app.categories,
    keywords: app.keywords,
    is_free_license: app.is_free_license,
    screenshots: app.screenshots,
    _localized: true,
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

export function createMockUpstream() {
  const state = {
    emptyWeekly: false,
    counts: {},
    appListRequests: [],
    appDetailRequests: [],
    extraSearchApps: [],
    failList: false,
    failDetail: false,
    delayMs: 0,
    authenticated: false,
    comments: [],
    commentSeq: 1,
    collections: [
      {
        id: 'demo',
        name: '示例应用集',
        description: '用于测试的应用集',
        appCount: 2,
        owner: { id: 1, displayName: 'Tester', avatar: '' },
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    collectionSeq: 1,
    favorites: { app: new Set(), collection: new Set() },
  };

  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'Content-Type');
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname;
    state.counts[path] = (state.counts[path] || 0) + 1;
    if (state.delayMs > 0) await new Promise((r) => setTimeout(r, state.delayMs));

    if (path === '/api/v2/appstream' && req.method === 'GET') {
      state.appListRequests.push(url.search);
      if (state.failList) {
        json(res, 500, { code: -1, message: 'boom', data: null });
        return;
      }
      const page = Math.max(1, Number(url.searchParams.get('page') || 1));
      const pageSize = Math.min(500, Math.max(1, Number(url.searchParams.get('pageSize') || 100)));
      const start = (page - 1) * pageSize;
      const list = LIST.slice(start, start + pageSize);
      ok(res, { list, total: LIST.length, page, pageSize: list.length });
      return;
    }

    if (path.startsWith('/api/v2/appstream/')) {
      const rest = path.slice('/api/v2/appstream/'.length);
      if (rest.endsWith('/downloads')) {
        const body = await readBody(req);
        ok(res, { download_count: 1, action: body.action || null });
        return;
      }
      const appId = decodeURIComponent(rest);
      state.appDetailRequests.push({ appId, query: url.search });
      if (state.failDetail && appId.startsWith('org.gimp')) {
        json(res, 500, { code: -1, message: 'detail failed', data: null });
        return;
      }
      if (appId === 'org.example.Timeout') {
        await new Promise((r) => setTimeout(r, 5000));
        if (!res.writableEnded) ok(res, APPS['org.mozilla.firefox']);
        return;
      }
      if (appId === 'org.example.Error') {
        json(res, 500, { code: -1, message: 'internal error', data: null });
        return;
      }
      if (appId === 'org.example.Corrupt') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{bad json');
        return;
      }
      const app = APPS[appId];
      if (!app) {
        json(res, 404, { code: -1, message: '应用不存在', data: null });
        return;
      }
      ok(res, app);
      return;
    }

    if (path === '/api/v2/collection/category') {
      ok(res, CATEGORIES);
      return;
    }
    if (path.startsWith('/api/v2/collection/category/')) {
      const category = decodeURIComponent(path.slice('/api/v2/collection/category/'.length));
      const page = Number(url.searchParams.get('page') || 1);
      const hitsPerPage = Number(url.searchParams.get('hitsPerPage') || 24);
      const hits = Object.values(APPS).filter((a) =>
        a.categories.some((c) => c.toLowerCase().includes(category.toLowerCase())),
      ).map(summary);
      ok(res, {
        hits,
        query: category,
        processingTimeMs: 0,
        hitsPerPage,
        page,
        totalPages: hits.length ? 1 : 0,
        totalHits: hits.length,
      });
      return;
    }
    if (path.startsWith('/api/v2/collection/')) {
      const type = decodeURIComponent(path.slice('/api/v2/collection/'.length));
      if (type === 'recommended') {
        ok(res, ['org.mozilla.firefox', 'org.videolan.VLC'].map(id => ({
          app_id: id, name: APPS[id].name, summary: APPS[id].summary, icon: APPS[id].icon,
        })));
        return;
      }
      const page = Number(url.searchParams.get('page') || 1);
      const pageSize = Number(url.searchParams.get('pageSize') || 24);
      if (page > 1) {
        ok(res, []);
        return;
      }
      ok(res, Object.values(APPS).slice(0, pageSize).map(summary));
      return;
    }

    if (path === '/api/v2/search') {
      const keyword = (url.searchParams.get('keyword') || '').toLowerCase();
      const developer = (url.searchParams.get('developer') || '').toLowerCase();
      const page = Number(url.searchParams.get('page') || 1);
      const pageSize = Number(url.searchParams.get('pageSize') || 24);
      let list = [...Object.values(APPS), ...state.extraSearchApps];
      if (keyword) {
        list = list.filter((a) =>
          a.name.toLowerCase().includes(keyword) ||
          a.summary.toLowerCase().includes(keyword) ||
          a.id.toLowerCase().includes(keyword),
        );
      }
      if (developer) list = list.filter((a) => a.developer_name.toLowerCase().includes(developer));
      const total = list.length;
      const slice = list.slice((page - 1) * pageSize, page * pageSize).map(summary);
      ok(res, { list: slice, total, page, pageSize });
      return;
    }

    if (path.startsWith('/api/v2/app-collections/for-app/')) {
      ok(res, { list: [], total: 0 });
      return;
    }
    if (path.startsWith('/api/v2/app-collections/')) {
      const kind = path.slice('/api/v2/app-collections/'.length);
      if (kind === 'hot' || kind === 'trending') {
        const limit = Number(url.searchParams.get('limit') || 12);
        const list = Object.values(APPS).slice(0, limit).map(summary);
        ok(res, { list, total: list.length, kind });
        return;
      }
      ok(res, { list: [], total: 0 });
      return;
    }
    if (path === '/api/v2/app-collections') {
      ok(res, { list: state.collections, total: state.collections.length });
      return;
    }

    if (path === '/api/v2/app-picks/app-of-the-day') {
      ok(res, summary(APPS['org.mozilla.firefox']));
      return;
    }
    if (path.startsWith('/api/v2/app-picks/app-of-the-week')) {
      ok(res, { apps: state.emptyWeekly ? [] : Object.values(APPS).map(summary), title: '本周推荐' });
      return;
    }

    if (path === '/api/v2/auth/session') {
      if (req.method === 'DELETE') {
        state.authenticated = false;
        ok(res, { authenticated: false, user: null, loginAvailable: true });
        return;
      }
      ok(res, {
        authenticated: state.authenticated,
        user: state.authenticated ? (state.sessionUser || USER) : null,
        loginAvailable: true,
      });
      return;
    }

    if (path === '/api/v2/user/favorites' && req.method === 'GET') {
      const type = url.searchParams.get('type') || 'app';
      if (!state.authenticated) {
        json(res, 401, { code: -1, message: '请先登录', data: null });
        return;
      }
      if (type === 'collection') {
        const list = state.collections.filter((c) => state.favorites.collection.has(c.id));
        ok(res, { list, total: list.length });
      } else {
        const list = [...state.favorites.app].map((id) => summary(APPS[id])).filter(Boolean);
        ok(res, { list, total: list.length });
      }
      return;
    }
    if (path === '/api/v2/user/favorites' && req.method === 'POST') {
      const body = await readBody(req);
      if (body.type === 'collection') state.favorites.collection.add(String(body.id));
      else state.favorites.app.add(String(body.id));
      ok(res, { favorited: true });
      return;
    }
    if (path.startsWith('/api/v2/user/favorites/') && req.method === 'DELETE') {
      const rest = path.slice('/api/v2/user/favorites/'.length).split('/');
      const type = decodeURIComponent(rest[0] || 'app');
      const id = decodeURIComponent(rest[1] || '');
      if (type === 'collection') state.favorites.collection.delete(id);
      else state.favorites.app.delete(id);
      ok(res, { favorited: false });
      return;
    }

    if (path === '/api/v2/user/collections' && req.method === 'GET') {
      if (!state.authenticated) {
        json(res, 401, { code: -1, message: '请先登录', data: null });
        return;
      }
      const contains = url.searchParams.get('contains');
      const list = state.collections.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        appCount: c.appCount,
        owner: c.owner,
        updatedAt: c.updatedAt,
        ...(contains ? { containsApp: c.id === 'demo' && contains === 'org.mozilla.firefox' } : {}),
      }));
      ok(res, { list, total: list.length });
      return;
    }
    if (path === '/api/v2/user/collections' && req.method === 'POST') {
      const body = await readBody(req);
      const created = {
        id: `c${state.collectionSeq++}`,
        name: body.name || '未命名应用集',
        description: body.description || '',
        appCount: 0,
        owner: USER,
        updatedAt: new Date().toISOString(),
      };
      state.collections.unshift(created);
      ok(res, created);
      return;
    }
    if (path.startsWith('/api/v2/user/collections/')) {
      const rest = path.slice('/api/v2/user/collections/'.length);
      const parts = rest.split('/');
      const id = decodeURIComponent(parts[0] || '');
      const sub = parts[1];
      if (id === 'missing') {
        json(res, 404, { code: -1, message: '应用集不存在', data: null });
        return;
      }
      const collection = state.collections.find((c) => c.id === id) || state.collections[0];
      if (sub === 'apps') {
        if (req.method === 'GET') {
          ok(res, {
            collection: {
              ...collection,
              isOwner: state.authenticated,
              owner: state.authenticated ? USER : collection.owner,
            },
            list: [summary(APPS['org.mozilla.firefox']), summary(APPS['org.videolan.VLC'])],
            isFavorited: state.favorites.collection.has(collection.id),
          });
          return;
        }
        if (req.method === 'POST') {
          const body = await readBody(req);
          collection.appCount = (collection.appCount || 0) + 1;
          ok(res, { added: true, appId: body.appId });
          return;
        }
        if (req.method === 'DELETE') {
          collection.appCount = Math.max(0, (collection.appCount || 0) - 1);
          ok(res, { removed: true });
          return;
        }
      }
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        if (body.name != null) collection.name = body.name;
        if (body.description != null) collection.description = body.description;
        ok(res, collection);
        return;
      }
      if (req.method === 'DELETE') {
        state.collections = state.collections.filter((c) => c.id !== id);
        ok(res, { deleted: true });
        return;
      }
    }

    if (path === '/api/v2/comments') {
      if (req.method === 'GET') {
        const targetType = url.searchParams.get('targetType') || '';
        const targetKey = url.searchParams.get('targetKey') || '';
        const list = state.comments.filter((c) => c.targetType === targetType && c.targetKey === targetKey);
        ok(res, { list, total: list.length });
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const comment = {
          id: state.commentSeq++,
          targetType: body.targetType,
          targetKey: body.targetKey,
          parentId: body.parentId ?? null,
          content: body.content || '',
          createdAt: new Date().toISOString(),
          status: 'visible',
          isPinned: false,
          author: state.authenticated
            ? { id: USER.id, displayName: USER.displayName, username: USER.username, avatar: USER.avatar, isAdmin: false }
            : { id: 99, displayName: '游客', username: 'guest', avatar: '', isAdmin: false },
          replies: [],
        };
        state.comments.unshift(comment);
        ok(res, comment);
        return;
      }
    }

    json(res, 404, { code: -1, message: 'not found', data: null });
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
