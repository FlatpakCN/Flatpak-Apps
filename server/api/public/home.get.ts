import { fetchHomeData } from '../../utils/catalog';
import { throwPublicError } from '../../utils/publicRoute';

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const tab = typeof query.tab === 'string' ? query.tab : 'hot';
  const page = Number(query.page) || 1;
  try {
    return await fetchHomeData({ tab, page });
  } catch (error) {
    return throwPublicError(event, error);
  }
});
