import type { RowDataPacket } from 'mysql2';

export type UserRole = 'admin' | 'seller';

export type UserStatus = 'normal' | 'disabled';

export interface UserRow extends RowDataPacket {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  passwordHash: string;
  createdAt: Date;
}

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
}

/** 登录结果：附带本次会话 token，导入导出等接口据此识别上传者身份 */
export interface LoginResult extends PublicUser {
  token: string;
}

export interface UserItem extends PublicUser {
  status: UserStatus;
  createdAt: Date;
}
