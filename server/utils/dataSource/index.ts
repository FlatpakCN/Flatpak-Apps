import { createPublicApiDataSource } from './publicApi';
import { createEdgeonePostgresDataSource } from './edgeonePostgres';
import type { PublicDataSource } from './types';

let source: PublicDataSource | undefined;

/** 根据部署环境变量选择数据源；默认继续使用现有公共 API。 */
export function getDataSource(): PublicDataSource {
  if (source) return source;
  const config = useRuntimeConfig();
  const name = String(process.env.PUBLIC_DATA_SOURCE || config.dataSource || 'public-api');
  if (name === 'edgeone-postgres') {
    source = createEdgeonePostgresDataSource();
  } else {
    source = createPublicApiDataSource();
  }
  return source;
}
