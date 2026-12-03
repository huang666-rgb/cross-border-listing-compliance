import { describe, expect, it } from 'vitest';
import { ComplianceService } from './compliance.service.js';
import type { CheckCopyDto } from './compliance.dto.js';

const service = new ComplianceService();

const base: CheckCopyDto = {
  platform: '亚马逊',
  title: 'Full Face Motorcycle Helmet, ABS Shell, for Adults',
  highlight: 'Full-face helmet sized by head circumference',
  bullets: [
    'Fit by head circumference, not bike model. S 55-56 / M 57-58 / L 59-60 cm.',
    'ABS outer shell with EPS liner for a comfortable fit.',
    'Removable, washable inner liner and quick-release buckle.',
    'Front intake and rear exhaust vents aid airflow.',
    'Openable wide-view visor for easy cleaning.',
  ],
  description: 'A full-face helmet sized by head circumference. Head size chart available.',
  backendTerms: 'street touring commuter visor washable liner',
  certs: [],
};

describe('ComplianceService', () => {
  it('合规头盔文案应无 error', () => {
    const result = service.check({ ...base, category: '头盔' });
    expect(result.passed).toBe(true);
    expect(result.summary.errors).toBe(0);
    expect(result.summary.isSafetyPart).toBe(true);
  });

  it('应拦截头盔按车型适配', () => {
    const result = service.check({
      ...base,
      category: '头盔',
      title: 'Full Face Helmet for CB650R CBR650R 2019-2023',
    });
    const hit = result.issues.find((item) => item.category === '安全件适配错误');
    expect(hit).toBeDefined();
    expect(hit?.level).toBe('error');
    expect(hit?.detail).toContain('CB650R');
  });

  it('车型品牌名一律拦截', () => {
    const result = service.check({
      ...base,
      category: '头盔',
      highlight: 'Compatible with Honda CB650R models',
    });
    expect(result.issues.some((item) => item.category === '商标风险')).toBe(true);
  });

  it('无证据安全宣称应给 warning', () => {
    const result = service.check({
      ...base,
      category: '头盔',
      bullets: ['ABS shell absorbs impact energy for maximum protection.'],
    });
    const hit = result.issues.find((item) => item.category === '无证据安全宣称');
    expect(hit?.level).toBe('warning');
  });

  it('未声明认证应拦截，合规声明应通过', () => {
    const withClaim = service.check({
      ...base,
      category: '头盔',
      description: 'DOT approved full face helmet.',
    });
    expect(withClaim.issues.some((item) => item.category === '认证违规')).toBe(true);

    const declared = service.check({
      ...base,
      category: '头盔',
      description: 'DOT full face helmet.',
      certs: ['DOT'],
    });
    expect(declared.issues.some((item) => item.category === '认证违规')).toBe(false);
  });

  it('后台字段措辞写进正文应拦截', () => {
    const result = service.check({
      ...base,
      description: 'Helmet for commuting. Backend terms: helmet touring commuter.',
    });
    expect(result.issues.some((item) => item.category === '后台信息泄漏')).toBe(true);
  });

  it('标题超 75 字符应拦截', () => {
    const result = service.check({ ...base, title: 'A'.repeat(80) });
    const hit = result.issues.find((item) => item.field === '标题' && item.category === '字数超限');
    expect(hit?.level).toBe('error');
  });

  it('非安全件不触发车型适配规则', () => {
    const result = service.check({
      ...base,
      category: '尾灯',
      title: 'Tail Light for CB650R',
    });
    expect(result.issues.some((item) => item.category === '安全件适配错误')).toBe(false);
  });

  it('头盔缺尺码信息应给 warning', () => {
    const result = service.check({
      ...base,
      category: '头盔',
      description: 'A helmet for daily riding.',
      bullets: ['Durable shell.', 'Comfortable liner.', 'Good airflow.', 'Clear visor.', 'Easy to wear.'],
    });
    expect(result.issues.some((item) => item.category === '尺码信息缺失')).toBe(true);
  });

  it('配件标题车型代号无适配声明应给 warning', () => {
    const result = service.check({
      platform: '亚马逊',
      category: '水箱护罩',
      brand: 'LONCIN',
      title: 'LONCIN CB650R Radiator Guard 304 Stainless Steel Grille 1 Pack',
    });
    const hit = result.issues.find((item) => item.category === '适配声明' && item.level === 'warning');
    expect(hit).toBeDefined();
    expect(hit?.detail).toContain('CB650R');
  });

  it('配件显式适配声明不应误判商标风险', () => {
    const result = service.check({
      platform: '亚马逊',
      category: '水箱护罩',
      brand: 'LONCIN',
      title: 'LONCIN Radiator Guard for Honda CB650R 2019-2023, 304 Stainless Steel Grille, 1 Pack',
    });
    expect(result.issues.some((item) => item.category === '商标风险')).toBe(false);
    expect(result.issues.some((item) => item.category === '适配声明' && item.level === 'warning')).toBe(false);
  });
});
