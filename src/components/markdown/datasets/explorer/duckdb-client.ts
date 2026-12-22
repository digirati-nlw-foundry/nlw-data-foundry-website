import * as duckdb from "@duckdb/duckdb-wasm";
import ehWorkerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import mvpWorkerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import duckdbEhWasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import duckdbMvpWasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import {
  buildSourceOnlyViewSql,
  compileVisualQuery,
  RAW_SQL_MAX_PREVIEW_ROWS,
  validateReadOnlySql,
} from "./sql-compiler";
import type {
  ExplorerEngine,
  ExplorerExportFormat,
  ExplorerQueryResult,
  ExplorerQuerySpec,
  PublicDatasetTableItem,
} from "./types";

const LOCAL_BUNDLES: duckdb.DuckDBBundles = {
  mvp: {
    mainModule: duckdbMvpWasmUrl,
    mainWorker: mvpWorkerUrl,
  },
  eh: {
    mainModule: duckdbEhWasmUrl,
    mainWorker: ehWorkerUrl,
  },
};

function formatArrowCell(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : String(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }
  if (value instanceof Uint8Array) {
    return `<binary ${value.byteLength} bytes>`;
  }
  if (typeof value === "object") {
    try {
      const jsonable =
        "toJSON" in value && typeof value.toJSON === "function"
          ? (value as { toJSON: () => unknown }).toJSON()
          : value;
      return JSON.stringify(jsonable, (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      );
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function arrowTableToRows(
  arrowTable: {
    schema: { fields: ReadonlyArray<{ name: string }> };
    numRows: number;
    getChildAt: (index: number) => { get: (rowIdx: number) => unknown } | null;
  },
  limitRows?: number,
): { columns: string[]; rows: (string | null)[][] } {
  const columns = arrowTable.schema.fields.map((field) => field.name);
  const vectors = columns.map((_, idx) => arrowTable.getChildAt(idx));
  const rowCount =
    limitRows !== undefined
      ? Math.min(arrowTable.numRows, limitRows)
      : arrowTable.numRows;

  const rows: (string | null)[][] = [];
  for (let rowIdx = 0; rowIdx < rowCount; rowIdx += 1) {
    const row: (string | null)[] = [];
    for (let colIdx = 0; colIdx < vectors.length; colIdx += 1) {
      const rawValue = vectors[colIdx]?.get(rowIdx);
      row.push(formatArrowCell(rawValue));
    }
    rows.push(row);
  }
  return { columns, rows };
}

export function isExpiredPresignedUrlError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    /\b403\b/.test(message) ||
    /forbidden/i.test(message) ||
    /expired/i.test(message) ||
    /SignatureDoesNotMatch/i.test(message)
  );
}

export async function createDuckDbExplorerEngine(): Promise<ExplorerEngine> {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    throw new Error("DuckDB-WASM requires a browser environment.");
  }

  const bundle = await duckdb.selectBundle(LOCAL_BUNDLES);
  if (!bundle.mainWorker) {
    throw new Error("Unable to resolve DuckDB-WASM worker bundle.");
  }

  const worker = new Worker(bundle.mainWorker);
  const logger = new duckdb.VoidLogger();
  const db = new duckdb.AsyncDuckDB(logger, worker);

  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  await db.open({
    query: {
      castBigIntToDouble: false,
    },
    filesystem: {
      // S3v4 get_object presigned URLs reject HTTP HEAD with 403; use Range GET instead.
      reliableHeadRequests: false,
      allowFullHTTPReads: true,
    },
  });

  const conn = await db.connect();
  let registeredVirtualFiles: string[] = [];

  return {
    async registerTables(tables: PublicDatasetTableItem[]) {
      for (const existing of registeredVirtualFiles) {
        try {
          await db.dropFile(existing);
        } catch {
          // Best-effort cleanup before re-registering fresh presigned URLs
        }
      }
      registeredVirtualFiles = [];

      for (const table of tables) {
        const virtualNames: string[] = [];
        for (let idx = 0; idx < table.parquetFiles.length; idx += 1) {
          const parquet = table.parquetFiles[idx];
          const virtualName = `${table.tableAlias}_${idx}.parquet`;
          await db.registerFileURL(
            virtualName,
            parquet.url,
            duckdb.DuckDBDataProtocol.HTTP,
            false,
          );
          virtualNames.push(virtualName);
          registeredVirtualFiles.push(virtualName);
        }

        const viewSql = buildSourceOnlyViewSql(
          table.tableAlias,
          virtualNames,
          table.columns,
        );
        await conn.query(viewSql);
      }
    },

    async queryVisual(
      spec: Extract<ExplorerQuerySpec, { kind: "visual" }>,
    ): Promise<ExplorerQueryResult> {
      const compiled = compileVisualQuery(spec);
      const countArrow = await conn.query(compiled.countSql);
      const rawCount = countArrow.getChildAt(0)?.get(0);
      const totalRows =
        typeof rawCount === "bigint" ? Number(rawCount) : Number(rawCount ?? 0);

      const rowsArrow = await conn.query(compiled.rowsSql);
      const { columns, rows } = arrowTableToRows(rowsArrow);
      return {
        columns: columns.length > 0 ? columns : compiled.selectedColumns,
        rows,
        totalRows: Number.isFinite(totalRows) ? totalRows : rows.length,
      };
    },

    async queryRawSql(
      sql: string,
      maxRows = RAW_SQL_MAX_PREVIEW_ROWS,
    ): Promise<ExplorerQueryResult> {
      const check = validateReadOnlySql(sql);
      if (!check.ok) {
        throw new Error(`READ_ONLY_SQL_REJECTED:${check.reason}`);
      }

      const cappedSql = `SELECT * FROM (${check.normalizedSql}) AS _foundry_sql_preview LIMIT ${maxRows + 1}`;
      const resultArrow = await conn.query(cappedSql);
      const capped = resultArrow.numRows > maxRows;
      const { columns, rows } = arrowTableToRows(resultArrow, maxRows);
      return {
        columns,
        rows,
        totalRows: rows.length,
        capped,
      };
    },

    async exportQuery(
      exportSql: string,
      format: ExplorerExportFormat,
    ): Promise<Uint8Array> {
      const tmpName = `_foundry_export_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${format}`;
      const copyOptions =
        format === "csv" ? "(HEADER, DELIMITER ',')" : "(FORMAT PARQUET)";

      try {
        await conn.query(`COPY (${exportSql}) TO '${tmpName}' ${copyOptions}`);
        const bytes = await db.copyFileToBuffer(tmpName);
        return new Uint8Array(bytes);
      } finally {
        try {
          await db.dropFile(tmpName);
        } catch {
          // Ignore cleanup errors on temporary export files
        }
      }
    },

    async dispose() {
      try {
        await conn.close();
      } catch {
        // Ignore close errors during teardown
      }
      try {
        await db.terminate();
      } catch {
        // Ignore terminate errors during teardown
      }
      worker.terminate();
    },
  };
}
