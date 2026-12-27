import { getDataSource } from '../../utils/dataSource';
import { rankSearchMatches } from '../../utils/catalog';
import { throwPublicError } from '../../utils/publicRoute';

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const keyword = typeof q.keyword === 'string' ? q.keyword.trim() : '';
  const category = typeof q.category === 'string' ? q.category.trim() : '';
  const page = Number(q.page) > 0 ? Number(q.page) : 1;
  const pageSize = 42;
  if (!keyword) {
    return { content: { list: [], total: 0, page: 1, pageSize } };
  }
  try {
    const data = await getDataSource().getSearch({
      keyword,
      category: category || undefined,
      page,
      pageSize,
    });
    return {
      content: {
        ...data,
        page,
        pageSize: data.pageSize || pageSize,
        list: rankSearchMatches(data.list || [], keyword),
      },
    };
  } catch (error) {
    return throwPublicError(event, error);
  }
});
