import { fetchCatalogPage } from '../../utils/catalog';
import { getDataSource } from '../../utils/dataSource';
import { throwPublicError } from '../../utils/publicRoute';

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const str = (value: unknown) => (typeof value === 'string' ? value : '');
  const query = {
    category: str(q.category),
    subcategory: str(q.subcategory),
    keyword_tag: str(q.keyword_tag),
    scope: str(q.scope),
    sort: str(q.sort),
    page: Number(q.page) || 1,
    pageSize: Number(q.pageSize) || 42,
  };
  try {
    const source = getDataSource();
    const [catalog, categoriesResult] = await Promise.all([
      fetchCatalogPage(query, source),
      source.getCategories().then(
        (list) => ({ ok: true as const, list }),
        () => ({ ok: false as const, list: [] as string[] }),
      ),
    ]);
    return {
      catalog,
      categories: categoriesResult.ok ? categoriesResult.list : [],
      categoriesAvailable: categoriesResult.ok,
    };
  } catch (error) {
    return throwPublicError(event, error);
  }
});
