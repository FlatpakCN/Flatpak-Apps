<script setup>
import FilterPage from '../../components/FilterPage.vue';
import { normalizeCanonical, usePageSeo, SITE_NAME, SITE_ORIGIN } from '../../composables/usePageSeo.js';
import { CATEGORY_NAMES, SUBCATEGORIES } from '../../services/categories.js';

definePageMeta({ name: 'filter' });

const route = useRoute();
const category = computed(() => typeof route.params.category === 'string'
  ? route.params.category.toLowerCase() || 'all'
  : 'all');
const categoryName = computed(() => CATEGORY_NAMES[category.value] || category.value);
const subcategory = computed(() => (SUBCATEGORIES[category.value] || [])
  .some(([value]) => value === route.query.subcategory) ? route.query.subcategory : '');
const tag = computed(() => typeof route.query.keyword_tag === 'string' ? route.query.keyword_tag.trim() : '');
const scope = computed(() => route.query.scope === 'recommended' ? 'recommended' : 'all');
const sort = computed(() => {
  const sorts = scope.value === 'recommended'
    ? ['popular', 'created', 'updated', 'name']
    : ['popular', 'created', 'updated'];
  return sorts.includes(route.query.sort) ? route.query.sort : 'default';
});
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
});

const { data, error, refresh, pending } = await useAsyncData(
  () => `filter-catalog:${category.value}:${subcategory.value}:${tag.value}:${scope.value}:${sort.value}:${page.value}`,
  () => $fetch('/api/public/catalog', {
    query: {
      category: category.value === 'all' ? '' : category.value,
      subcategory: subcategory.value,
      keyword_tag: tag.value,
      scope: scope.value,
      sort: sort.value,
      page: page.value,
      pageSize: 42,
    },
  }),
  { server: false },
);

const catalog = computed(() => data.value?.catalog || { list: [], total: 0, page: 1, pageSize: 42 });
const isFiltered = computed(() => Boolean(
  subcategory.value || tag.value || scope.value !== 'all' || sort.value !== 'default',
));
watch([data, pending], ([result]) => {
  if (!result || pending.value) return;
  const knownCategory = Object.hasOwn(CATEGORY_NAMES, category.value) ||
    result.categories?.some(name => String(name).toLowerCase() === category.value);
  if (!knownCategory && (result.categoriesAvailable || catalog.value.total === 0)) {
    showError({ statusCode: 404, statusMessage: 'Not Found', message: '分类不存在' });
  } else if (!isFiltered.value && page.value > Math.max(1, Math.ceil(catalog.value.total / catalog.value.pageSize))) {
    showError({ statusCode: 404, statusMessage: 'Not Found', message: '分类页码超出范围' });
  }
}, { immediate: true, flush: 'post' });
await usePageCorrection(() => isFiltered.value && !pending.value && !error.value && data.value?.catalog, page);

const errorMessage = computed(() => (error.value
  ? (error.value.data?.message || error.value.message || '读取应用目录失败')
  : ''));

usePageSeo(() => {
  const pageSuffix = page.value > 1 ? ` - 第 ${page.value} 页` : '';
  const title = tag.value ? `「${tag.value}」标签` : categoryName.value;
  const descBase = tag.value ? `Flatpak「${tag.value}」标签下的应用列表` : `${categoryName.value} 分类下的 Flatpak 应用列表`;
  const count = catalog.value.total ? `，共 ${catalog.value.total} 款` : '';
  const description = `${descBase}${count}，可在 Flatpak Apps 中查看详情并安装。`;
  const path = `/filter/${category.value}`;
  return {
    title: `${title}${pageSuffix} - Flatpak Apps - Linux 应用商店`,
    description,
    path,
    page: isFiltered.value ? 1 : page.value,
    noindex: isFiltered.value,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: `${title}${pageSuffix}`,
      description,
      url: normalizeCanonical(path, isFiltered.value ? 1 : page.value),
      isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_ORIGIN}/` },
    },
  };
});
</script>

<template>
  <FilterPage
    :catalog-data="catalog"
    :available-categories="data?.categories || []"
    :loading="pending || (!data && !error)"
    :error="errorMessage"
    @retry="refresh()"
  />
</template>
