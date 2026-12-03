import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** 账号规则：字母开头，6-20 位字母/数字/下划线/减号 */
export const ACCOUNT_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{5,19}$/;
export const ACCOUNT_RULE_MESSAGE = '账号需以字母开头，6-20 位字母/数字/下划线/减号';

/** 密码规则（对齐抖音）：8-20 位，同时包含字母和数字，可含英文符号、不能有空格 */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7e]{8,20}$/;
export const PASSWORD_RULE_MESSAGE = '密码需 8-20 位，且同时包含字母和数字';

/** 与用户管理保持一致的 scrypt 参数 */
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

/**
 * 校验密码：新账号为 scrypt 哈希；历史数据可能是明文，保留兼容。
 */
export function verifyPassword(password: string, stored: string): boolean {
  if (!stored.startsWith('scrypt:')) return stored === password;

  const [, salt, hash] = stored.split(':');
  if (!salt || !hash) return false;

  const expected = Buffer.from(hash, 'hex');
  if (expected.length === 0) return false;

  const actual = scryptSync(password, salt, expected.length, SCRYPT_OPTIONS);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
