import { http } from './http';
import type { UserRole } from './auth';

export interface PlatformUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  status: 'normal' | 'disabled';
  createdAt: string;
}

export async function fetchUsers(): Promise<PlatformUser[]> {
  const { data } = await http.get<PlatformUser[]>('/users');
  return data;
}

export interface CreateUserPayload {
  username: string;
  displayName: string;
  role: UserRole;
  password: string;
}

export async function createUser(payload: CreateUserPayload): Promise<PlatformUser> {
  const { data } = await http.post<PlatformUser>('/users', payload);
  return data;
}
