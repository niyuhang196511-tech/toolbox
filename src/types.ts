export interface Province {
  province: string;
  cnt: number;
}

export interface Stats {
  total: number;
  provinces: Province[];
}

export interface SearchIntent {
  province: string;
  code: string;
  name: string;
  category: string;
  keywords: string[];
}

export interface Consumable {
  id: number;
  province: string;
  source_file: string;
  source_row: number;
  raw_text: string;
  code: string;
  name: string;
  category: string;
  spec: string;
  unit: string;
  price: string | number;
  notes: string;
}

export interface XlsxRow {
  cells: string[];
  isTarget?: boolean;
}

export interface ViewerContext {
  type: 'xlsx' | 'text' | 'unknown';
  headers?: string[];
  rows?: XlsxRow[];
  textContext?: string;
  fileUrl?: string;
  keywords?: string[];
}
