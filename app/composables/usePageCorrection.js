// 搜索、组合筛选的结果可能随应用上下架缩短，保留原条件并纠正页码。
export function usePageCorrection(getResult, page) {
  const route = useRoute();
  const router = useRouter();
  function target() {
    const data = getResult();
    if (!data || page.value <= 1 || data.page !== page.value) return;
    const last = Math.max(1, Math.ceil(data.total / (data.pageSize || 42)));
    if (page.value <= last) return;
    return {
      path: route.path,
      query: { ...route.query, page: last > 1 ? String(last) : undefined },
      hash: route.hash,
    };
  }
  if (import.meta.client) {
    watch(getResult, () => {
      const to = target();
      if (to) router.replace(to);
    }, { flush: 'post' });
  }
  const to = target();
  if (to) return navigateTo(to, { replace: true, redirectCode: 302 });
}
