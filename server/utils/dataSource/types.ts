/**
 * 公开数据源接口（预留更换 EdgeOne PostgreSQL 等实现的能力）。
 *
 * 页面渲染、Sitemap、SEO 只依赖该接口；第一阶段由 public-api 实现复用现有
 * 公共 API，后续可将 edgeonePostgres 实现接入同一接口，无需改动页面。
 */
export interface AppListParams {
  filter?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface SearchParams {
  keyword?: string;
  category?: string;
  keyword_tag?: string;
  developer?: string;
  type?: string;
  license?: string;
  mobile?: string | boolean;
  free?: string | boolean;
  eol?: string | boolean;
  page?: number;
  pageSize?: number;
  sort?: string;
}

export interface PublicDataSource {
  name: string;
  getAppDetail(appId: string, locale?: string): Promise<any>;
  getAppList(params?: AppListParams): Promise<{ list: any[]; total: number; page: number; pageSize: number }>;
  getSearch(params?: SearchParams): Promise<{ list: any[]; total: number; page: number; pageSize: number }>;
  getCategories(): Promise<string[]>;
  getCategoryApps(category: string, page?: number, hitsPerPage?: number): Promise<any>;
  getCollection(type: string, page?: number, pageSize?: number): Promise<any[]>;
  getRankedApps(kind: 'hot' | 'trending', limit?: number): Promise<{ list: any[]; total: number; kind?: string }>;
  getDailyPick(date?: string): Promise<any>;
  getAppsOfTheWeek(date?: string): Promise<any[]>;
  getAppCollections(limit?: number, keyword?: string, sort?: 'new' | 'hot'): Promise<{ list: any[]; total: number }>;
  getAppCollectionsForApp(appId: string, limit?: number): Promise<{ list: any[]; total: number }>;
  getUserCollectionApps(id: string): Promise<any>;
  recordAppView(appId: string, locale?: string): Promise<void>;
}
