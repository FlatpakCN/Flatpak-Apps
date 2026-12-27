import { PublicDataError } from '../errors';
import type { PublicDataSource } from './types';

/**
 * EdgeOne PostgreSQL 数据源占位实现。
 *
 * 第一阶段不创建数据库、不接入后台；后续接入时在此实现同一 PublicDataSource 接口
 * （直接读取 EdgeOne PostgreSQL 的公开只读表/视图，不把每次公共访问转发到 MySQL）。
 * 所有方法在未配置前返回 503，避免静默回退到错误实现。
 */
function notConfigured(): never {
  throw new PublicDataError(503, 'upstream', 'EdgeOne PostgreSQL 数据源尚未配置');
}

export function createEdgeonePostgresDataSource(): PublicDataSource {
  return {
    name: 'edgeone-postgres',
    getAppDetail: async () => notConfigured(),
    getAppList: async () => notConfigured(),
    getSearch: async () => notConfigured(),
    getCategories: async () => notConfigured(),
    getCategoryApps: async () => notConfigured(),
    getCollection: async () => notConfigured(),
    getRankedApps: async () => notConfigured(),
    getDailyPick: async () => notConfigured(),
    getAppsOfTheWeek: async () => notConfigured(),
    getAppCollections: async () => notConfigured(),
    getAppCollectionsForApp: async () => notConfigured(),
    getUserCollectionApps: async () => notConfigured(),
    recordAppView: async () => notConfigured(),
  };
}
