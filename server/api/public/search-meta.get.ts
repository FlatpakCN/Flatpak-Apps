import { fetchPopularApps } from '../../utils/catalog';
import { getDataSource } from '../../utils/dataSource';

export default defineEventHandler(async () => {
  const source = getDataSource();
  const [categoriesResult, popularResult] = await Promise.allSettled([
    source.getCategories(),
    fetchPopularApps(source),
  ]);
  return {
    categories: categoriesResult.status === 'fulfilled' ? categoriesResult.value : [],
    popular: popularResult.status === 'fulfilled' ? popularResult.value.slice(0, 6) : [],
  };
});
