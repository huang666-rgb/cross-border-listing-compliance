import { http } from './http';

export type CopyStatus = 'draft' | 'adopted';

export interface CopyRecord {
  id: number;
  userId: number | null;
  productId: number | null;
  productName: string;
  platform: string;
  copyType: string;
  /** 目标语种名称：英语 / 德语 / 日语 / 法语 */
  language: string;
  keywords: string[];
  titleTarget: string;
  highlightTarget: string;
  bulletsTarget: string[];
  descriptionTarget: string;
  backendTermsTarget: string;
  titleZh: string;
  highlightZh: string;
  bulletsZh: string[];
  descriptionZh: string;
  backendTermsZh: string;
  score: number;
  status: CopyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCopyInput {
  userId: number;
  productId?: number | null;
  productName: string;
  platform: string;
  copyType: string;
  language?: string;
  keywords?: string[];
  titleTarget?: string;
  highlightTarget?: string;
  bulletsTarget?: string[];
  descriptionTarget?: string;
  backendTermsTarget?: string;
  titleZh?: string;
  highlightZh?: string;
  bulletsZh?: string[];
  descriptionZh?: string;
  backendTermsZh?: string;
  score?: number;
  status?: CopyStatus;
}

export type UpdateCopyInput = Partial<
  Pick<
    CreateCopyInput,
    | 'titleTarget'
    | 'highlightTarget'
    | 'bulletsTarget'
    | 'descriptionTarget'
    | 'backendTermsTarget'
    | 'titleZh'
    | 'highlightZh'
    | 'bulletsZh'
    | 'descriptionZh'
    | 'backendTermsZh'
    | 'score'
    | 'status'
  >
>;

export async function fetchCopies(userId: number): Promise<CopyRecord[]> {
  const { data } = await http.get<CopyRecord[]>('/copies', { params: { userId } });
  return data;
}

export async function createCopy(input: CreateCopyInput): Promise<CopyRecord> {
  const { data } = await http.post<CopyRecord>('/copies', input);
  return data;
}

export async function updateCopy(id: number, input: UpdateCopyInput): Promise<CopyRecord> {
  const { data } = await http.put<CopyRecord>(`/copies/${id}`, input);
  return data;
}

export async function updateCopyStatus(id: number, status: CopyStatus): Promise<CopyRecord> {
  const { data } = await http.put<CopyRecord>(`/copies/${id}/status`, { status });
  return data;
}

export async function deleteCopy(id: number): Promise<void> {
  await http.delete(`/copies/${id}`);
}
