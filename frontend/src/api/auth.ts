import { http } from './http';

export type UserRole = 'admin' | 'seller';

export interface LoginUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  /** 导入/导出等接口用于识别上传者身份的会话 token */
  token?: string;
}

export async function login(username: string, password: string): Promise<LoginUser> {
  const { data } = await http.post<LoginUser>('/auth/login', { username, password });
  return data;
}

/** 自助注册：成功后直接返回登录态，前端可免登录进入工作台 */
export async function register(username: string, password: string): Promise<LoginUser> {
  const { data } = await http.post<LoginUser>('/auth/register', { username, password });
  return data;
}
