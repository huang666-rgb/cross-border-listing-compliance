import axios from 'axios';

const STORAGE_KEY = 'crosscopy_user';

export const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000',
  timeout: 10000,
});

/** 自动附带登录会话 token，导入/导出由后端据此决定数据归属 */
http.interceptors.request.use((config) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const token = raw ? (JSON.parse(raw) as { token?: string }).token : '';
    if (token) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }
  } catch {
    // 本地登录信息损坏时按未登录处理，由接口返回 401
  }
  return config;
});
