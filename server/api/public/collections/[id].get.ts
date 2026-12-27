import { getDataSource } from '../../../utils/dataSource';
import { PublicDataError } from '../../../utils/errors';
import { throwPublicError } from '../../../utils/publicRoute';

const COLLECTION_ID_RE = /^[\w-]{1,100}$/;

export default defineEventHandler(async (event) => {
  const id = decodeURIComponent(getRouterParam(event, 'id') || '');
  if (!COLLECTION_ID_RE.test(id)) {
    throwPublicError(event, new PublicDataError(404, 'invalid', '应用集不存在'));
  }
  try {
    const raw: any = await getDataSource().getUserCollectionApps(id);
    const collection = raw?.collection || null;
    return {
      collection,
      list: Array.isArray(raw?.list) ? raw.list : [],
      // 服务端读取不带 Cookie：所有权与收藏态固定为 false，客户端登录后再刷新私有状态
      isOwner: Boolean(collection?.isOwner ?? raw?.isOwner ?? false),
      isFavorited: Boolean(raw?.isFavorited ?? false),
    };
  } catch (error) {
    return throwPublicError(event, error);
  }
});
