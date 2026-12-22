import type {
  ColumnKind,
  ExplorerFilter,
  ExplorerQuerySpec,
  FilterOperator,
  PublicTableColumn,
} from "./types";

export const LARGE_TABLE_CONFIRM_BYTES = 100 * 1024 * 1024;
export const RAW_SQL_MAX_PREVIEW_ROWS = 500;

export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

export function quoteStringLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}

export function filterNonFoundryColumns(
  columns: PublicTableColumn[],
): PublicTableColumn[] {
  return columns.filter(
    (col) => !col.name.toLowerCase().startsWith("_foundry_"),
  );
}

export function classifyColumnKind(dataType: string): ColumnKind {
  const normalized = dataType.trim().toLowerCase();
  if (
    normalized.startsWith("list") ||
    normalized.startsWith("struct") ||
    normalized.startsWith("map") ||
    normalized.includes("[]")
  ) {
    return "other";
  }
  if (normalized === "bool" || normalized === "boolean") {
    return "boolean";
  }
  if (
    normalized.startsWith("int") ||
    normalized.startsWith("uint") ||
    normalized === "long" ||
    normalized === "bigint" ||
    normalized === "smallint" ||
    normalized === "tinyint" ||
    normalized === "hugeint" ||
    normalized === "double" ||
    normalized === "float" ||
    normalized.startsWith("float") ||
    normalized.startsWith("decimal") ||
    normalized.startsWith("numeric") ||
    normalized === "real"
  ) {
    return "number";
  }
  if (
    normalized === "date" ||
    normalized.startsWith("timestamp") ||
    normalized === "timestamptz" ||
    normalized === "datetime"
  ) {
    return "date";
  }
  if (
    normalized === "string" ||
    normalized === "utf8" ||
    normalized === "large_string" ||
    normalized === "large_utf8" ||
    normalized.startsWith("varchar") ||
    normalized.startsWith("char") ||
    normalized === "text"
  ) {
    return "text";
  }
  return "other";
}

export function operatorsForColumnKind(kind: ColumnKind): FilterOperator[] {
  switch (kind) {
    case "number":
      return ["eq", "neq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"];
    case "date":
      return ["eq", "gt", "gte", "lt", "lte", "is_null", "is_not_null"];
    case "boolean":
      return ["is_true", "is_false", "is_null", "is_not_null"];
    case "text":
      return ["contains", "equals", "starts_with", "is_null", "is_not_null"];
    case "other":
      return ["contains", "is_null", "is_not_null"];
  }
}

export function operatorRequiresValue(operator: FilterOperator): boolean {
  return (
    operator !== "is_null" &&
    operator !== "is_not_null" &&
    operator !== "is_true" &&
    operator !== "is_false"
  );
}

export function buildSourceOnlyViewSql(
  tableAlias: string,
  virtualFileNames: string[],
  columns: PublicTableColumn[],
): string {
  const safeColumns = filterNonFoundryColumns(columns);
  if (safeColumns.length === 0) {
    throw new Error(`Table "${tableAlias}" has no public source columns.`);
  }
  if (virtualFileNames.length === 0) {
    throw new Error(`Table "${tableAlias}" has no Parquet files.`);
  }

  const projection = safeColumns.map((c) => quoteIdentifier(c.name)).join(", ");
  const filesList = virtualFileNames
    .map((file) => quoteStringLiteral(file))
    .join(", ");
  return `CREATE OR REPLACE VIEW ${quoteIdentifier(tableAlias)} AS SELECT ${projection} FROM read_parquet([${filesList}])`;
}

function compileFilterPredicate(
  filter: ExplorerFilter,
  columnMap: Map<string, PublicTableColumn>,
): string | null {
  const colDef = columnMap.get(filter.column);
  if (!colDef) {
    return null;
  }

  const kind = classifyColumnKind(colDef.type);
  const colIdent = quoteIdentifier(colDef.name);
  const trimmed = filter.value.trim();

  if (filter.operator === "is_null") {
    return `${colIdent} IS NULL`;
  }
  if (filter.operator === "is_not_null") {
    return `${colIdent} IS NOT NULL`;
  }
  if (filter.operator === "is_true") {
    return `${colIdent} = TRUE`;
  }
  if (filter.operator === "is_false") {
    return `${colIdent} = FALSE`;
  }

  if (trimmed.length === 0) {
    return null;
  }

  if (kind === "number") {
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return null;
    }
    const opMap: Partial<Record<FilterOperator, string>> = {
      eq: "=",
      neq: "!=",
      gt: ">",
      gte: ">=",
      lt: "<",
      lte: "<=",
    };
    const sqlOp = opMap[filter.operator];
    if (!sqlOp) {
      return null;
    }
    return `${colIdent} ${sqlOp} ${String(parsed)}`;
  }

  if (kind === "date") {
    const opMap: Partial<Record<FilterOperator, string>> = {
      eq: "=",
      gt: ">",
      gte: ">=",
      lt: "<",
      lte: "<=",
    };
    const sqlOp = opMap[filter.operator];
    if (!sqlOp) {
      return null;
    }
    return `CAST(${colIdent} AS VARCHAR) ${sqlOp} ${quoteStringLiteral(trimmed)}`;
  }

  const textExpr = kind === "text" ? colIdent : `CAST(${colIdent} AS VARCHAR)`;
  if (filter.operator === "equals") {
    return `LOWER(${textExpr}) = LOWER(${quoteStringLiteral(trimmed)})`;
  }
  if (filter.operator === "starts_with") {
    return `${textExpr} ILIKE ${quoteStringLiteral(`${escapeLikePattern(trimmed)}%`)} ESCAPE '\\'`;
  }
  if (filter.operator === "contains") {
    return `${textExpr} ILIKE ${quoteStringLiteral(`%${escapeLikePattern(trimmed)}%`)} ESCAPE '\\'`;
  }

  return null;
}

export type CompiledVisualQuery = {
  selectedColumns: string[];
  rowsSql: string;
  countSql: string;
  exportSql: string;
};

export function compileVisualQuery(
  spec: Extract<ExplorerQuerySpec, { kind: "visual" }>,
): CompiledVisualQuery {
  const safeAvailable = filterNonFoundryColumns(spec.availableColumns);
  const columnMap = new Map(safeAvailable.map((c) => [c.name, c]));

  const requestedVisible = spec.visibleColumns.filter((name) =>
    columnMap.has(name),
  );
  const selectedColumns =
    requestedVisible.length > 0
      ? requestedVisible
      : safeAvailable.map((c) => c.name);

  if (selectedColumns.length === 0) {
    throw new Error("No valid columns selected.");
  }

  const selectClause = selectedColumns.map(quoteIdentifier).join(", ");
  const fromClause = `FROM ${quoteIdentifier(spec.tableAlias)}`;

  const predicates = spec.filters
    .map((filter) => compileFilterPredicate(filter, columnMap))
    .filter((predicate): predicate is string => predicate !== null);
  const whereClause =
    predicates.length > 0 ? ` WHERE ${predicates.join(" AND ")}` : "";

  let orderClause = "";
  if (spec.sort && columnMap.has(spec.sort.column)) {
    const dir = spec.sort.direction === "desc" ? "DESC" : "ASC";
    orderClause = ` ORDER BY ${quoteIdentifier(spec.sort.column)} ${dir} NULLS LAST`;
  }

  const limit = Math.max(1, Math.min(1000, Math.floor(spec.limit)));
  const offset = Math.max(0, Math.floor(spec.offset));

  const exportSql = `SELECT ${selectClause} ${fromClause}${whereClause}${orderClause}`;
  const rowsSql = `${exportSql} LIMIT ${limit} OFFSET ${offset}`;
  const countSql = `SELECT COUNT(*) AS total ${fromClause}${whereClause}`;

  return {
    selectedColumns,
    rowsSql,
    countSql,
    exportSql,
  };
}

export type SqlValidationReason =
  | "empty"
  | "multiple_statements"
  | "not_read_only"
  | "forbidden_keyword";

export type SqlValidationResult =
  | { ok: true; normalizedSql: string }
  | { ok: false; reason: SqlValidationReason };

const FORBIDDEN_SQL_TOKENS = new Set([
  "ATTACH",
  "DETACH",
  "COPY",
  "EXPORT",
  "IMPORT",
  "INSTALL",
  "LOAD",
  "PRAGMA",
  "SET",
  "RESET",
  "CALL",
  "CREATE",
  "ALTER",
  "DROP",
  "INSERT",
  "UPDATE",
  "DELETE",
  "TRUNCATE",
  "REPLACE",
  "MERGE",
  "VACUUM",
  "CHECKPOINT",
  "READ_PARQUET",
  "READ_CSV",
  "READ_CSV_AUTO",
  "READ_JSON",
  "READ_JSON_AUTO",
  "READ_NDJSON",
  "READ_NDJSON_AUTO",
  "READ_TEXT",
  "READ_BLOB",
  "GLOB",
]);

function stripCommentsAndLiterals(sql: string): string {
  let out = "";
  let i = 0;
  const len = sql.length;
  while (i < len) {
    const ch = sql[i];
    const next = i + 1 < len ? sql[i + 1] : "";

    // Single-line comment
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < len && sql[i] !== "\n") i += 1;
      out += " ";
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(sql[i] === "*" && sql[i + 1] === "/")) i += 1;
      i += 2;
      out += " ";
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      i += 1;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      out += " '' ";
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i += 1;
      while (i < len) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i += 1;
          break;
        }
        i += 1;
      }
      out += ' "" ';
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

export function validateReadOnlySql(rawSql: string): SqlValidationResult {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { ok: false, reason: "empty" };
  }

  const stripped = stripCommentsAndLiterals(trimmed).trim();
  if (!stripped) {
    return { ok: false, reason: "empty" };
  }

  // Strip a single trailing semicolon on both stripped and raw SQL
  const strippedWithoutTrailingSemi = stripped.replace(/;\s*$/, "").trim();
  if (strippedWithoutTrailingSemi.includes(";")) {
    return { ok: false, reason: "multiple_statements" };
  }

  const tokens = strippedWithoutTrailingSemi
    .toUpperCase()
    .match(/[A-Z_][A-Z0-9_]*/g);

  if (!tokens || tokens.length === 0) {
    return { ok: false, reason: "empty" };
  }

  if (tokens[0] !== "SELECT" && tokens[0] !== "WITH") {
    return { ok: false, reason: "not_read_only" };
  }

  for (const token of tokens) {
    if (FORBIDDEN_SQL_TOKENS.has(token)) {
      return { ok: false, reason: "forbidden_keyword" };
    }
  }

  const normalizedSql = trimmed.replace(/;\s*$/, "").trim();
  return { ok: true, normalizedSql };
}
