import { http } from './http';

export interface DashboardTrendPoint {
  date: string;
  label: string;
  count: number;
}

export interface DashboardLanguage {
  language: string;
  count: number;
}

export interface DashboardSummary {
  monthCount: number;
  totalCopies: number;
  languageCount: number;
  adoptionRate: number;
  trend: DashboardTrendPoint[];
  languages: DashboardLanguage[];
}

export async function fetchDashboardSummary(userId: number): Promise<DashboardSummary> {
  const { data } = await http.get<DashboardSummary>('/dashboard/summary', {
    params: { userId },
  });
  return data;
}
