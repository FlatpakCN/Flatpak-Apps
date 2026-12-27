<script setup>
definePageMeta({ name: 'app-detail' });
import AppDetail from '../../components/AppDetail.vue';
import { appJsonLd, usePageSeo, stripHtml, truncate, SITE_ORIGIN } from '../../composables/usePageSeo.js';

const APP_ID_RE = /^[\w-]+(?:\.[\w-]+)+$/;
const route = useRoute();
const appId = computed(() => {
  const value = route.params.appId;
  return Array.isArray(value) ? value[0] : String(value || '');
});
const valid = computed(() => appId.value.length > 0 && appId.value.length <= 255 && APP_ID_RE.test(appId.value));

const { data: result, pending } = await useAsyncData(
  () => `app-detail:${appId.value}`,
  async () => {
    if (!valid.value) {
      return { ok: false, status: 404, message: '应用不存在' };
    }
    try {
      const app = await $fetch(`/api/public/apps/${encodeURIComponent(appId.value)}`, {
        query: { locale: 'zh' },
      });
      return { ok: true, app };
    } catch (error) {
      const status = Number(error?.statusCode || error?.status || error?.response?.status || 503);
      return {
        ok: false,
        status,
        message: error?.data?.message || error?.message || '应用详情暂时无法加载',
      };
    }
  },
  { dedupe: 'cancel' },
);

const app = computed(() => (result.value?.ok ? result.value.app : null));
const errorStatus = computed(() => (result.value?.ok ? null : result.value?.status || 503));
const errorMessage = computed(() => (result.value?.ok ? '' : result.value?.message || ''));

if (import.meta.server && result.value && !result.value.ok) {
  const event = useRequestEvent();
  event.node.res.setHeader('Cache-Control', 'no-store, max-age=0');
  event.node.res.setHeader('X-Robots-Tag', 'noindex, follow');
  if (result.value.status === 404) {
    event.node.res.statusCode = 404;
  } else {
    event.node.res.setHeader('Retry-After', '60');
    event.node.res.statusCode = 503;
  }
}

if (import.meta.server && result.value && !result.value.ok && result.value.status !== 404) {
  throw createError({
    statusCode: 503,
    statusMessage: 'Service Unavailable',
    message: result.value.message || '应用详情暂时无法加载',
    fatal: true,
  });
}

usePageSeo(() => {
  if (!app.value) {
    const notFound = errorStatus.value === 404;
    return {
      title: `${notFound ? '应用未找到' : '加载失败'} - Flatpak Apps - Linux应用商店`,
      description: notFound ? '未找到该应用，可能不存在、已下架或尚未被收录。' : '应用详情暂时无法加载。',
      path: `/app/${appId.value}`,
      noindex: true,
    };
  }
  const data = app.value;
  const id = data.id || appId.value;
  const summary = data.summary || '';
  const description = truncate([summary, stripHtml(data.description || '')].filter(Boolean).join('。'), 150);
  const canonical = `${SITE_ORIGIN}/app/${encodeURIComponent(id)}`;
  return {
    title: `${data.name || id}${summary ? ` - ${summary}` : ''} - Flatpak Apps - Linux应用商店`,
    description: description || undefined,
    path: `/app/${encodeURIComponent(id)}`,
    image: data.icon || data.icons?.[0]?.url || undefined,
    jsonLd: appJsonLd(data, canonical),
  };
});

// 真实浏览统计：客户端展示后单独触发一次（SSR/缓存读取始终使用 countView=0）
function trackView(id) {
  if (!import.meta.client || !id) return;
  fetch(`/api/public/apps/${encodeURIComponent(id)}/view`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }).catch(() => {});
}

watch(
  () => [app.value?.id || appId.value, Boolean(app.value)],
  ([id, ok]) => {
    if (!import.meta.client || !ok) return;
    const run = () => {
      // 延迟到页面空闲帧，避免与首屏关键资源竞争
      setTimeout(() => trackView(id), 300);
    };
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(run, { timeout: 1000 });
    } else {
      run();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AppDetail
    :initial-app="app"
    :initial-error="app ? '' : errorMessage"
    :initial-error-status="errorStatus"
    :initial-loading="pending"
  />
</template>
