export interface ConsumeRecord {
  id?: number;
  province: string;
  code: string;
  name: string;
  category: string;
  spec: string;
  unit: string;
  price: string;
  notes: string;
  source_file: string;
  source_row: number;
  raw_text: string;
}

export interface SearchIntent {
  province: string | null;
  code: string | null;
  name: string | null;
  category: string | null;
  keywords: string[];
}

export interface SearchResult extends ConsumeRecord {
  _score: number;
}

export interface ProvinceStats {
  province: string;
  cnt: number;
}

export interface Stats {
  total: number;
  provinces: ProvinceStats[];
}
