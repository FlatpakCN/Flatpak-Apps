import { getDataSource } from '../../../../utils/dataSource';
import { isValidAppId } from '../../../../utils/appId';
import { PublicDataError } from '../../../../utils/errors';
import { throwPublicError } from '../../../../utils/publicRoute';

/**
 * 真实浏览统计：由应用详情页在客户端展示后单独触发一次，
 * 服务端调用上游详情接口（非 countView=0）计一次浏览；响应内容被丢弃。
 */
export default defineEventHandler(async (event) => {
  const appId = decodeURIComponent(getRouterParam(event, 'appId') || '');
  if (!isValidAppId(appId)) {
    throwPublicError(event, new PublicDataError(404, 'invalid', '应用不存在'));
  }
  try {
    await getDataSource().recordAppView(appId, 'zh');
    return { ok: true };
  } catch {
    // 统计失败不影响浏览
    return { ok: false };
  }
});
