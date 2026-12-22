export type PublicTableColumn = {
  name: string;
  type: string;
};

export type PublicParquetFileItem = {
  url: string;
  sizeBytes: number;
};

export type PublicDatasetTableItem = {
  tableAlias: string;
  sourceFilename: string;
  rowCount: number | null;
  totalBytes: number;
  columns: PublicTableColumn[];
  parquetFiles: PublicParquetFileItem[];
};

export type PublicDatasetTablesResponse = {
  datasetId: string;
  versionId: number;
  expiresInSeconds: number;
  tables: PublicDatasetTableItem[];
};

export type ColumnKind = "text" | "number" | "boolean" | "date" | "other";

export type FilterOperator =
  | "contains"
  | "equals"
  | "starts_with"
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "is_true"
  | "is_false"
  | "is_null"
  | "is_not_null";

export type ExplorerFilter = {
  id: string;
  column: string;
  operator: FilterOperator;
  value: string;
};

export type ExplorerSort = {
  column: string;
  direction: "asc" | "desc";
} | null;

export type ExplorerPageSize = 25 | 50 | 100;

export type ExplorerQuerySpec =
  | {
      kind: "visual";
      tableAlias: string;
      availableColumns: PublicTableColumn[];
      visibleColumns: string[];
      filters: ExplorerFilter[];
      sort: ExplorerSort;
      limit: ExplorerPageSize;
      offset: number;
    }
  | {
      kind: "sql";
      sql: string;
      maxRows: number;
    };

export type ExplorerQueryResult = {
  columns: string[];
  rows: (string | null)[][];
  totalRows: number;
  capped?: boolean;
};

export type ExplorerExportFormat = "csv" | "parquet";

export interface ExplorerEngine {
  registerTables(tables: PublicDatasetTableItem[]): Promise<void>;
  queryVisual(
    spec: Extract<ExplorerQuerySpec, { kind: "visual" }>,
  ): Promise<ExplorerQueryResult>;
  queryRawSql(sql: string, maxRows?: number): Promise<ExplorerQueryResult>;
  exportQuery(
    exportSql: string,
    format: ExplorerExportFormat,
  ): Promise<Uint8Array>;
  dispose(): Promise<void>;
}
