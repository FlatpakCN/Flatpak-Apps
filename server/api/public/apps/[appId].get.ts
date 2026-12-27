import { getDataSource } from '../../../utils/dataSource';
import { isValidAppId } from '../../../utils/appId';
import { PublicDataError } from '../../../utils/errors';
import { throwPublicError } from '../../../utils/publicRoute';

export default defineEventHandler(async (event) => {
  const appId = decodeURIComponent(getRouterParam(event, 'appId') || '');
  if (!isValidAppId(appId)) {
    setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0');
    throwPublicError(event, new PublicDataError(404, 'invalid', '应用不存在'));
  }
  try {
    const app = await getDataSource().getAppDetail(appId, 'zh');
    if (!app || typeof app !== 'object') {
      throw new PublicDataError(404, 'not_found', '应用不存在');
    }
    return app;
  } catch (error) {
    return throwPublicError(event, error);
  }
});
