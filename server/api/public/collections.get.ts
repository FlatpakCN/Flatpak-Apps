import { getDataSource } from '../../utils/dataSource';
import { throwPublicError } from '../../utils/publicRoute';

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const sort = q.sort === 'hot' ? 'hot' : 'new';
  try {
    const data = await getDataSource().getAppCollections(100, '', sort);
    return { list: data.list || [], total: data.total || 0 };
  } catch (error) {
    return throwPublicError(event, error);
  }
});
