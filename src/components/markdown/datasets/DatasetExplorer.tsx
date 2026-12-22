import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { getCurrentFiles, getDataDictionaries } from "./data";
import {
  readDefaultEnableSqlFlag,
  resolvePublicTablesEndpoint,
} from "./explorer/api-url";
import {
  classifyColumnKind,
  compileVisualQuery,
  filterNonFoundryColumns,
  LARGE_TABLE_CONFIRM_BYTES,
  operatorRequiresValue,
  operatorsForColumnKind,
  quoteIdentifier,
  RAW_SQL_MAX_PREVIEW_ROWS,
  type SqlValidationReason,
  validateReadOnlySql,
} from "./explorer/sql-compiler";
import type {
  ExplorerEngine,
  ExplorerExportFormat,
  ExplorerFilter,
  ExplorerPageSize,
  ExplorerQueryResult,
  ExplorerSort,
  FilterOperator,
  PublicDatasetTableItem,
  PublicDatasetTablesResponse,
} from "./explorer/types";
import { formatBytes } from "./format";
import {
  type DatasetBlockMessageId,
  useDatasetBlockLanguage,
  useDatasetBlockText,
} from "./i18n";
import { Empty, Section } from "./parts/Section";
import type { DatasetBlockProps } from "./types";

export type DatasetExplorerProps = DatasetBlockProps & {
  /** Override public Foundry API base URL (otherwise derived from frontmatter). */
  apiBaseUrl?: string;
  /** Optional custom engine loader (used for deterministic tests). */
  engineLoader?: () => Promise<ExplorerEngine>;
  /** Optional custom fetch implementation (used for deterministic tests). */
  fetcher?: typeof fetch;
};

type ExplorerStatus =
  | "idle"
  | "launching"
  | "confirm_large"
  | "ready"
  | "retracted"
  | "empty"
  | "error";

const PAGE_SIZES: readonly ExplorerPageSize[] = [25, 50, 100];

const OPERATOR_LABEL_IDS: Record<FilterOperator, DatasetBlockMessageId> = {
  contains: "explorerOpContains",
  equals: "explorerOpEquals",
  starts_with: "explorerOpStartsWith",
  eq: "explorerOpEq",
  neq: "explorerOpNeq",
  gt: "explorerOpGt",
  gte: "explorerOpGte",
  lt: "explorerOpLt",
  lte: "explorerOpLte",
  is_true: "explorerOpIsTrue",
  is_false: "explorerOpIsFalse",
  is_null: "explorerOpIsNull",
  is_not_null: "explorerOpIsNotNull",
};

const SQL_VALIDATION_ERROR_IDS: Record<
  SqlValidationReason,
  DatasetBlockMessageId
> = {
  empty: "explorerSqlErrEmpty",
  multiple_statements: "explorerSqlErrMultiple",
  not_read_only: "explorerSqlErrReadOnly",
  forbidden_keyword: "explorerSqlErrForbidden",
};

function looksLikeExpiredPresignedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    /\b403\b/.test(message) ||
    /forbidden/i.test(message) ||
    /expired/i.test(message) ||
    /SignatureDoesNotMatch/i.test(message)
  );
}

function triggerBrowserDownload(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Keep the grid lightweight. Only format a value when the reader opens it.
// Indenting JSON as text preserves large integers and the original key order.
function inspectValue(value: string) {
  if (value.length > 100_000 || !/^\s*[[{]/.test(value)) return value;
  try {
    JSON.parse(value);
  } catch {
    return value;
  }
  let depth = 0;
  const newline = () => `\n${"  ".repeat(Math.min(depth, 24))}`;
  return value.replace(/"(?:\\.|[^"\\])*"|\s+|[[\]{}:,]/g, (token) => {
    if (token.startsWith('"')) return token;
    if (token === "[" || token === "{") {
      depth++;
      return token + newline();
    }
    if (token === "]" || token === "}") {
      depth--;
      return newline() + token;
    }
    if (token === ",") return token + newline();
    if (token === ":") return ": ";
    return "";
  });
}

type GridRow = Record<string, string | null>;

function ExplorerGrid({
  offset,
  text,
  columns,
  rows,
  tableLabel,
  sort,
  sortable,
  onToggleSort,
  nullLabel,
  regionLabel,
  emptyLabel,
}: {
  offset: number;
  text: ReturnType<typeof useDatasetBlockText>;
  columns: string[];
  rows: (string | null)[][];
  tableLabel: string;
  sort: ExplorerSort;
  sortable: boolean;
  onToggleSort: (column: string) => void;
  nullLabel: string;
  regionLabel: string;
  emptyLabel: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [copyStatus, setCopyStatus] = useState<{
    column: string;
    message: string;
  } | null>(null);
  const scrollArea = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (selected !== null) {
      dialog.current?.showModal();
      const list = dialog.current?.querySelector("dl");
      if (list) list.scrollTop = 0;
    }
  }, [selected]);
  useEffect(() => {
    const area = scrollArea.current;
    if (!area || rows.length === 0) return;
    area.scrollTop = 0;
    const measure = () => setWide(area.scrollWidth > area.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [rows]);
  const tableData = useMemo<GridRow[]>(
    () =>
      rows.map((row) => {
        const record: GridRow = {};
        for (let idx = 0; idx < columns.length; idx += 1) {
          record[columns[idx]] = row[idx] ?? null;
        }
        return record;
      }),
    [columns, rows],
  );

  // Lead with the record, keeping repeated project metadata and exported column order intact.
  const displayColumns = useMemo(() => {
    const order = columns.map((name, index) => ({ name, index }));
    if (!sortable || !columns.includes("madoc_canvas_id")) return order;
    const first = [
      "madoc_canvas_id",
      "canvas_label",
      "annotation_index",
      "body_text",
      "field_key",
      "contribution_data",
      "status",
      "annotation_count",
      "search_text",
      "manifest_label",
    ];
    const rank = (name: string) =>
      first.includes(name) ? first.indexOf(name) : first.length;
    return order.sort((a, b) => rank(a.name) - rank(b.name));
  }, [columns, sortable]);

  const columnDefs = useMemo<ColumnDef<GridRow>[]>(
    () =>
      displayColumns.map(({ name: col }) => ({
        id: col,
        accessorFn: (row) => row[col] ?? null,
        header: () => col,
        cell: (info) => {
          const val = info.getValue<string | null>();
          if (val === null) {
            return <span className="dsb-null">{nullLabel}</span>;
          }
          return (
            <span className="dsb-grid-value">
              {val.length > 100 ? `${val.slice(0, 100)}…` : val}
            </span>
          );
        },
      })),
    [displayColumns, nullLabel],
  );

  const table = useReactTable({
    data: tableData,
    columns: columnDefs,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
  });

  if (rows.length === 0) {
    return <p className="dsb-empty">{emptyLabel}</p>;
  }

  return (
    <>
      {wide && <div className="dsb-scroll-hint">{text("scrollHint")} →</div>}
      <section
        ref={scrollArea}
        className="dsb-table-wrap dsb-explorer-table-wrap"
        aria-label={regionLabel}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable table region must be keyboard-focusable for WCAG 2.2 AA horizontal overflow navigation.
        tabIndex={0}
      >
        <table aria-label={tableLabel}>
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                <th scope="col" className="dsb-row-index">
                  {text("rowLabel")}
                </th>
                {headerGroup.headers.map((header) => {
                  const colName = header.column.id;
                  const isSorted = sortable && sort?.column === colName;
                  const ariaSort: "ascending" | "descending" | "none" =
                    !isSorted
                      ? "none"
                      : sort.direction === "asc"
                        ? "ascending"
                        : "descending";
                  const indicator = !isSorted
                    ? "⇅"
                    : sort.direction === "asc"
                      ? "▲"
                      : "▼";

                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={sortable ? ariaSort : undefined}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          className="dsb-sort-btn"
                          onClick={() => onToggleSort(colName)}
                        >
                          <span>
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                          </span>
                          <span
                            className="dsb-sort-indicator"
                            aria-hidden="true"
                          >
                            {indicator}
                          </span>
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                <td className="dsb-row-index">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="dsb-cell-open"
                    aria-label={`${text("viewRow")} ${(offset + row.index + 1).toLocaleString("en-GB")}`}
                    onClick={() => setSelected(row.index)}
                  >
                    {(offset + row.index + 1).toLocaleString("en-GB")}{" "}
                    <span aria-hidden="true">↗</span>
                  </button>
                </td>
                {row.getVisibleCells().map((cell) => (
                  <td className="dsb-mono" key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <dialog
          className="dsb-cell-dialog"
          ref={dialog}
          aria-labelledby={titleId}
          onClose={() => {
            setSelected(null);
            setCopyStatus(null);
          }}
        >
          <form method="dialog">
            <strong id={titleId}>
              {text("rowLabel")}{" "}
              {selected !== null &&
                (offset + selected + 1).toLocaleString("en-GB")}{" "}
              · {tableLabel}
            </strong>
            <button type="submit" className="dsb-btn">
              {text("closeCell")}
            </button>
          </form>
          <dl className="dsb-row-values">
            {selected !== null &&
              rows[selected] &&
              displayColumns.map(({ name: column, index }) => {
                const value = rows[selected][index] ?? null;
                return (
                  <div key={column}>
                    <dt>
                      {column}
                      {value !== null && (
                        <button
                          type="button"
                          className="dsb-btn dsb-btn--sm"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(value);
                              setCopyStatus({
                                column,
                                message: text("copiedValue"),
                              });
                            } catch {
                              setCopyStatus({
                                column,
                                message: text("copyFailed"),
                              });
                            }
                          }}
                        >
                          {text("copyValue")}
                        </button>
                      )}
                    </dt>
                    <dd>
                      {copyStatus?.column === column && (
                        <span role="status">{copyStatus.message}</span>
                      )}
                      {value === null ? (
                        <span className="dsb-null">{nullLabel}</span>
                      ) : value.length > 160 ||
                        /[\r\n]/.test(value) ||
                        (/^\s*[[{]/.test(value) && value.length > 2) ? (
                        <details>
                          <summary>
                            <span className="dsb-grid-value">
                              {value.slice(0, 100)}
                            </span>
                          </summary>
                          <pre
                            // biome-ignore lint/a11y/noNoninteractiveTabindex: Allow keyboard scrolling of long JSON.
                            tabIndex={0}
                            title={column}
                            dir="auto"
                          >
                            {inspectValue(value)}
                          </pre>
                        </details>
                      ) : (
                        <span dir="auto">{value}</span>
                      )}
                    </dd>
                  </div>
                );
              })}
          </dl>
        </dialog>
      </section>
    </>
  );
}

export function DatasetExplorer({
  frontmatter,
  language: languageProp,
  enableSql,
  apiBaseUrl,
  engineLoader,
  fetcher,
}: DatasetExplorerProps) {
  const language = useDatasetBlockLanguage(languageProp);
  const text = useDatasetBlockText(language);
  const idPrefix = useId();

  const isSqlEnabled = enableSql ?? readDefaultEnableSqlFlag();

  const frontmatterTables = useMemo(() => {
    const dictionaries = getDataDictionaries(frontmatter);
    if (dictionaries.length > 0) {
      return dictionaries.map((d) => ({
        filename: d.filename,
        columnCount: Object.keys(d.schema).filter(
          (name) => !name.toLowerCase().startsWith("_foundry_"),
        ).length,
      }));
    }
    return getCurrentFiles(frontmatter)
      .filter((file) => file.hasExtractedData)
      .map((file) => ({
        filename: file.filename,
        columnCount: file.extractedSchema
          ? Object.keys(file.extractedSchema).filter(
              (name) => !name.toLowerCase().startsWith("_foundry_"),
            ).length
          : 0,
      }));
  }, [frontmatter]);

  const endpoint = useMemo(
    () => resolvePublicTablesEndpoint(frontmatter, apiBaseUrl),
    [frontmatter, apiBaseUrl],
  );

  const [status, setStatus] = useState<ExplorerStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manifest, setManifest] = useState<PublicDatasetTablesResponse | null>(
    null,
  );
  const [manifestExpiresAt, setManifestExpiresAt] = useState<number>(0);
  const [activeAlias, setActiveAlias] = useState<string | null>(null);
  const [confirmedAliases, setConfirmedAliases] = useState<Set<string>>(
    () => new Set(),
  );

  const [visibleColumns, setVisibleColumns] = useState<string[]>([]);
  const [filters, setFilters] = useState<ExplorerFilter[]>([]);
  const [sort, setSort] = useState<ExplorerSort>(null);
  const [pageSize, setPageSize] = useState<ExplorerPageSize>(25);
  const [pageIndex, setPageIndex] = useState<number>(0);

  const [sqlDraft, setSqlDraft] = useState<string>("");
  const [activeSql, setActiveSql] = useState<string | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);

  const [result, setResult] = useState<ExplorerQueryResult | null>(null);
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const engineRef = useRef<ExplorerEngine | null>(null);
  const filterCounterRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      const current = engineRef.current;
      engineRef.current = null;
      if (current) {
        void current.dispose();
      }
    };
  }, []);

  const activeTable: PublicDatasetTableItem | null = useMemo(() => {
    if (!manifest || manifest.tables.length === 0) {
      return null;
    }
    return (
      manifest.tables.find((t) => t.tableAlias === activeAlias) ??
      manifest.tables[0]
    );
  }, [manifest, activeAlias]);

  const activeSafeColumns = useMemo(
    () => (activeTable ? filterNonFoundryColumns(activeTable.columns) : []),
    [activeTable],
  );

  const fetchTablesManifest = useCallback(async (): Promise<
    | { ok: true; data: PublicDatasetTablesResponse; expiresAt: number }
    | { ok: false; kind: "retracted" | "error"; message: string }
  > => {
    if (!endpoint) {
      return {
        ok: false,
        kind: "error",
        message: text("explorerLoadError"),
      };
    }

    const fetchFn = fetcher ?? globalThis.fetch;
    try {
      const response = await fetchFn(endpoint.url, {
        headers: { Accept: "application/json" },
      });
      if (response.status === 403) {
        return {
          ok: false,
          kind: "retracted",
          message: text("explorerRetracted"),
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          kind: "error",
          message: `${text("explorerLoadError")} (HTTP ${response.status})`,
        };
      }
      const data = (await response.json()) as PublicDatasetTablesResponse;
      const ttlSeconds = Math.max(60, (data.expiresInSeconds ?? 900) - 30);
      return {
        ok: true,
        data,
        expiresAt: Date.now() + ttlSeconds * 1000,
      };
    } catch (err) {
      return {
        ok: false,
        kind: "error",
        message:
          err instanceof Error && err.message
            ? `${text("explorerLoadError")} (${err.message})`
            : text("explorerLoadError"),
      };
    }
  }, [endpoint, fetcher, text]);

  const ensureEngineReady = useCallback(
    async (tables: PublicDatasetTableItem[]): Promise<ExplorerEngine> => {
      if (!engineRef.current) {
        const loader =
          engineLoader ??
          (async () => {
            const mod = await import("./explorer/duckdb-client");
            return mod.createDuckDbExplorerEngine();
          });
        engineRef.current = await loader();
      }
      await engineRef.current.registerTables(tables);
      return engineRef.current;
    },
    [engineLoader],
  );

  const refreshManifestAndRegister =
    useCallback(async (): Promise<PublicDatasetTablesResponse | null> => {
      const refreshed = await fetchTablesManifest();
      if (!refreshed.ok) {
        setStatus(refreshed.kind === "retracted" ? "retracted" : "error");
        setErrorMessage(refreshed.message);
        return null;
      }
      setManifest(refreshed.data);
      setManifestExpiresAt(refreshed.expiresAt);
      if (engineRef.current && refreshed.data.tables.length > 0) {
        await engineRef.current.registerTables(refreshed.data.tables);
      }
      return refreshed.data;
    }, [fetchTablesManifest]);

  const initializeTableState = useCallback((table: PublicDatasetTableItem) => {
    const cols = filterNonFoundryColumns(table.columns).map((c) => c.name);
    setActiveAlias(table.tableAlias);
    setVisibleColumns(cols);
    setFilters([]);
    setSort(null);
    setPageIndex(0);
    setActiveSql(null);
    setSqlError(null);
    setSqlDraft(`SELECT * FROM ${quoteIdentifier(table.tableAlias)} LIMIT 50`);
  }, []);

  const handleLaunch = useCallback(async () => {
    setErrorMessage(null);
    setStatus("launching");

    const fetched = await fetchTablesManifest();
    if (!fetched.ok) {
      setStatus(fetched.kind === "retracted" ? "retracted" : "error");
      setErrorMessage(fetched.message);
      return;
    }

    const tables = fetched.data.tables ?? [];
    if (tables.length === 0) {
      setManifest(fetched.data);
      setStatus("empty");
      return;
    }

    setManifest(fetched.data);
    setManifestExpiresAt(fetched.expiresAt);

    const firstTable = tables[0];
    initializeTableState(firstTable);

    if (
      firstTable.totalBytes > LARGE_TABLE_CONFIRM_BYTES &&
      !confirmedAliases.has(firstTable.tableAlias)
    ) {
      setStatus("confirm_large");
      return;
    }

    try {
      await ensureEngineReady(tables);
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(
        err instanceof Error && err.message
          ? `${text("explorerLoadError")} (${err.message})`
          : text("explorerLoadError"),
      );
    }
  }, [
    confirmedAliases,
    ensureEngineReady,
    fetchTablesManifest,
    initializeTableState,
    text,
  ]);

  const handleConfirmLargeTable = useCallback(async () => {
    if (!manifest || !activeTable) {
      return;
    }
    setConfirmedAliases((prev) => {
      const next = new Set(prev);
      next.add(activeTable.tableAlias);
      return next;
    });
    setStatus("launching");
    setErrorMessage(null);
    try {
      await ensureEngineReady(manifest.tables);
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(
        err instanceof Error && err.message
          ? `${text("explorerLoadError")} (${err.message})`
          : text("explorerLoadError"),
      );
    }
  }, [activeTable, ensureEngineReady, manifest, text]);

  const handleSelectTable = useCallback(
    (table: PublicDatasetTableItem) => {
      initializeTableState(table);
      setResult(null);
      if (
        table.totalBytes > LARGE_TABLE_CONFIRM_BYTES &&
        !confirmedAliases.has(table.tableAlias)
      ) {
        setStatus("confirm_large");
      } else if (status === "confirm_large") {
        setStatus("ready");
      }
    },
    [confirmedAliases, initializeTableState, status],
  );

  // Execute active visual or SQL query whenever state changes in `ready` mode.
  useEffect(() => {
    if (status !== "ready" || !activeTable || !engineRef.current) {
      return;
    }

    let cancelled = false;

    async function runQuery() {
      if (!activeTable || !engineRef.current) {
        return;
      }

      setErrorMessage(null);
      setSqlError(null);

      const executeOnce = async (): Promise<ExplorerQueryResult> => {
        if (manifestExpiresAt > 0 && Date.now() >= manifestExpiresAt) {
          const refreshed = await refreshManifestAndRegister();
          if (!refreshed) {
            throw new Error("MANIFEST_REFRESH_ABORTED");
          }
        }
        const engine = engineRef.current;
        if (!engine) {
          throw new Error("Explorer engine unavailable.");
        }
        if (activeSql !== null) {
          return engine.queryRawSql(activeSql, RAW_SQL_MAX_PREVIEW_ROWS);
        }
        return engine.queryVisual({
          kind: "visual",
          tableAlias: activeTable.tableAlias,
          availableColumns: activeSafeColumns,
          visibleColumns,
          filters,
          sort,
          limit: pageSize,
          offset: pageIndex * pageSize,
        });
      };

      try {
        let queryResult: ExplorerQueryResult;
        try {
          queryResult = await executeOnce();
        } catch (firstErr) {
          if (
            firstErr instanceof Error &&
            firstErr.message === "MANIFEST_REFRESH_ABORTED"
          ) {
            return;
          }
          if (looksLikeExpiredPresignedError(firstErr)) {
            const refreshed = await refreshManifestAndRegister();
            if (!refreshed) {
              return;
            }
            queryResult = await executeOnce();
          } else {
            throw firstErr;
          }
        }

        if (!cancelled) {
          setResult(queryResult);
        }
      } catch (err) {
        if (!cancelled) {
          const rawMessage =
            err instanceof Error ? err.message : String(err ?? "");
          if (activeSql !== null) {
            setSqlError(
              rawMessage
                ? `${text("explorerQueryError")} (${rawMessage})`
                : text("explorerQueryError"),
            );
          } else {
            setErrorMessage(
              rawMessage
                ? `${text("explorerQueryError")} (${rawMessage})`
                : text("explorerQueryError"),
            );
          }
        }
      } finally {
        if (!cancelled) {
          setIsQuerying(false);
        }
      }
    }

    const delay =
      filters.some((f) => f.value !== "") && activeSql === null ? 250 : 0;
    setIsQuerying(true);
    const timer = setTimeout(() => void runQuery(), delay);
    return () => {
      clearTimeout(timer);
      cancelled = true;
    };
  }, [
    status,
    activeTable,
    activeSafeColumns,
    visibleColumns,
    filters,
    sort,
    pageSize,
    pageIndex,
    activeSql,
    manifestExpiresAt,
    refreshManifestAndRegister,
    text,
  ]);

  const handleToggleColumn = (columnName: string) => {
    setVisibleColumns((prev) => {
      if (prev.includes(columnName)) {
        if (prev.length <= 1) {
          return prev;
        }
        return prev.filter((name) => name !== columnName);
      }
      const nextSet = new Set([...prev, columnName]);
      return activeSafeColumns
        .map((c) => c.name)
        .filter((name) => nextSet.has(name));
    });
  };

  const handleAddFilter = () => {
    if (activeSafeColumns.length === 0) {
      return;
    }
    const firstCol = activeSafeColumns[0];
    const kind = classifyColumnKind(firstCol.type);
    const defaultOp = operatorsForColumnKind(kind)[0];
    filterCounterRef.current += 1;
    setFilters((prev) => [
      ...prev,
      {
        id: `f-${filterCounterRef.current}`,
        column: firstCol.name,
        operator: defaultOp,
        value: "",
      },
    ]);
    setPageIndex(0);
    setActiveSql(null);
  };

  const handleUpdateFilter = (
    id: string,
    patch: Partial<Omit<ExplorerFilter, "id">>,
  ) => {
    setFilters((prev) =>
      prev.map((item) => {
        if (item.id !== id) {
          return item;
        }
        if (patch.column && patch.column !== item.column) {
          const nextCol = activeSafeColumns.find(
            (c) => c.name === patch.column,
          );
          const kind = classifyColumnKind(nextCol?.type ?? "string");
          const allowedOps = operatorsForColumnKind(kind);
          return {
            ...item,
            column: patch.column,
            operator: allowedOps[0],
            value: "",
          };
        }
        return { ...item, ...patch };
      }),
    );
    setPageIndex(0);
    setActiveSql(null);
  };

  const handleRemoveFilter = (id: string) => {
    setFilters((prev) => prev.filter((item) => item.id !== id));
    setPageIndex(0);
    setActiveSql(null);
  };

  const handleToggleSort = (columnName: string) => {
    setSort((prev) => {
      if (!prev || prev.column !== columnName) {
        return { column: columnName, direction: "asc" };
      }
      if (prev.direction === "asc") {
        return { column: columnName, direction: "desc" };
      }
      return null;
    });
    setPageIndex(0);
    setActiveSql(null);
  };

  const handleRunSql = () => {
    const validation = validateReadOnlySql(sqlDraft);
    if (!validation.ok) {
      setSqlError(text(SQL_VALIDATION_ERROR_IDS[validation.reason]));
      return;
    }
    setSqlError(null);
    setActiveSql(validation.normalizedSql);
  };

  const handleExport = async (format: ExplorerExportFormat) => {
    if (!activeTable || !engineRef.current || isExporting) {
      return;
    }

    const count = result?.totalRows ?? 0;
    if (
      (count > 100_000 || result?.capped) &&
      !window.confirm(
        text("exportWarning").replace(
          "{count}",
          result?.capped
            ? `${count.toLocaleString("en-GB")}+`
            : count.toLocaleString("en-GB"),
        ),
      )
    )
      return;
    let exportSql: string;
    if (activeSql !== null) {
      const validation = validateReadOnlySql(activeSql);
      if (!validation.ok) {
        setSqlError(text(SQL_VALIDATION_ERROR_IDS[validation.reason]));
        return;
      }
      exportSql = validation.normalizedSql;
    } else {
      exportSql = compileVisualQuery({
        kind: "visual",
        tableAlias: activeTable.tableAlias,
        availableColumns: activeSafeColumns,
        visibleColumns,
        filters,
        sort,
        limit: pageSize,
        offset: 0,
      }).exportSql;
    }

    setIsExporting(true);
    setErrorMessage(null);
    try {
      const runExport = async () => {
        if (manifestExpiresAt > 0 && Date.now() >= manifestExpiresAt) {
          const refreshed = await refreshManifestAndRegister();
          if (!refreshed) {
            return null;
          }
        }
        return engineRef.current?.exportQuery(exportSql, format) ?? null;
      };

      let bytes: Uint8Array | null;
      try {
        bytes = await runExport();
      } catch (firstErr) {
        if (looksLikeExpiredPresignedError(firstErr)) {
          const refreshed = await refreshManifestAndRegister();
          if (!refreshed) {
            return;
          }
          bytes = await runExport();
        } else {
          throw firstErr;
        }
      }

      if (bytes) {
        const mime =
          format === "csv"
            ? "text/csv;charset=utf-8"
            : "application/vnd.apache.parquet";
        triggerBrowserDownload(
          bytes,
          `${activeTable.tableAlias}-filtered.${format}`,
          mime,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? "");
      setErrorMessage(
        msg
          ? `${text("explorerQueryError")} (${msg})`
          : text("explorerQueryError"),
      );
    } finally {
      setIsExporting(false);
    }
  };

  if (frontmatterTables.length === 0) {
    return (
      <Section title={text("datasetExplorer")}>
        <Empty message={text("explorerNoTables")} />
      </Section>
    );
  }

  const totalRows = result?.totalRows ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const rangeStart = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const rangeEnd = Math.min(totalRows, (pageIndex + 1) * pageSize);

  const liveSummary = (() => {
    if (isQuerying) {
      return text("explorerQuerying");
    }
    if (!result) {
      return "";
    }
    if (activeSql !== null) {
      return text("explorerSqlRowsSummary").replace(
        "{shown}",
        result.rows.length.toLocaleString("en-GB"),
      );
    }
    if (totalRows === 0) {
      return text("explorerRowsZero");
    }
    return text("explorerRowsSummary")
      .replace("{start}", rangeStart.toLocaleString("en-GB"))
      .replace("{end}", rangeEnd.toLocaleString("en-GB"))
      .replace("{total}", totalRows.toLocaleString("en-GB"));
  })();

  return (
    <Section title={text("datasetExplorer")}>
      {status === "idle" ? (
        <div className="dsb-explorer-idle">
          <p className="dsb-muted">{text("explorerIdleLead")}</p>
          <ul className="dsb-explorer-summary-list">
            {frontmatterTables.map((table) => (
              <li key={table.filename}>
                <span className="dsb-mono dsb-filename" title={table.filename}>
                  {table.filename}
                </span>
                {table.columnCount > 0 ? (
                  <span className="dsb-badge">
                    {text.count("columns", table.columnCount)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="dsb-explorer-actions">
            <button
              type="button"
              className="dsb-btn dsb-btn--primary"
              onClick={() => void handleLaunch()}
            >
              {text("explorerLaunch")}
            </button>
          </div>
        </div>
      ) : null}

      {status === "launching" ? (
        <p className="dsb-muted" role="status" aria-live="polite">
          {text("explorerLaunching")}
        </p>
      ) : null}

      {status === "retracted" ? (
        <div className="dsb-notice" role="status">
          <div>
            <p>{text("explorerRetracted")}</p>
          </div>
        </div>
      ) : null}

      {status === "empty" ? <Empty message={text("explorerNoTables")} /> : null}

      {status === "error" ? (
        <div className="dsb-explorer-error" role="alert">
          <p>{errorMessage ?? text("explorerLoadError")}</p>
          <button
            type="button"
            className="dsb-btn"
            onClick={() => void handleLaunch()}
          >
            {text("explorerRetry")}
          </button>
        </div>
      ) : null}

      {status === "confirm_large" && activeTable ? (
        <section
          className="dsb-notice"
          aria-label={text("explorerLargeTableTitle")}
          aria-live="polite"
        >
          <div className="dsb-explorer-confirm">
            <h3>{text("explorerLargeTableTitle")}</h3>
            <p>
              {text("explorerLargeTableBody").replace(
                "{size}",
                formatBytes(activeTable.totalBytes, text("bytes")).label,
              )}
            </p>
            <div className="dsb-explorer-actions">
              <button
                type="button"
                className="dsb-btn dsb-btn--primary"
                onClick={() => void handleConfirmLargeTable()}
              >
                {text("explorerLargeTableConfirm").replace(
                  "{size}",
                  formatBytes(activeTable.totalBytes, text("bytes")).label,
                )}
              </button>
              <button
                type="button"
                className="dsb-btn"
                onClick={() => setStatus("idle")}
              >
                {text("explorerCancel")}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {status === "ready" && manifest && activeTable ? (
        <div className="dsb-explorer-shell">
          {manifest.tables.length > 1 ? (
            <fieldset
              className="dsb-explorer-tabs"
              aria-label={text("explorerTablesLabel")}
            >
              {manifest.tables.map((table) => {
                const selected = table.tableAlias === activeTable.tableAlias;
                return (
                  <button
                    key={table.tableAlias}
                    type="button"
                    aria-pressed={selected}
                    className={`dsb-tab${selected ? " dsb-tab--active" : ""}`}
                    onClick={() => handleSelectTable(table)}
                  >
                    <span
                      className="dsb-mono dsb-filename"
                      title={table.sourceFilename}
                    >
                      {table.sourceFilename}
                    </span>
                    {table.rowCount !== null ? (
                      <span className="dsb-badge">
                        {table.rowCount.toLocaleString("en-GB")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </fieldset>
          ) : (
            <div className="dsb-explorer-table-head">
              <span
                className="dsb-mono dsb-filename"
                title={activeTable.sourceFilename}
              >
                {activeTable.sourceFilename}
              </span>
              <span className="dsb-badge">
                {formatBytes(activeTable.totalBytes, text("bytes")).label}
              </span>
            </div>
          )}

          <div className="dsb-explorer-toolbar">
            <div className="dsb-explorer-toolbar-group">
              <button
                type="button"
                className="dsb-btn"
                onClick={handleAddFilter}
              >
                {text("explorerAddFilter")}
              </button>

              {filters.length > 0 ? (
                <button
                  type="button"
                  className="dsb-btn"
                  onClick={() => {
                    setFilters([]);
                    setActiveSql(null);
                    setPageIndex(0);
                  }}
                >
                  {text("explorerClearFilters")}
                </button>
              ) : null}

              <details className="dsb-explorer-picker">
                <summary className="dsb-btn">
                  {text("explorerColumnsToggle")
                    .replace("{shown}", String(visibleColumns.length))
                    .replace("{total}", String(activeSafeColumns.length))}
                </summary>
                <div className="dsb-explorer-picker-menu">
                  <div className="dsb-explorer-picker-head">
                    <button
                      type="button"
                      className="dsb-btn dsb-btn--sm"
                      onClick={() =>
                        setVisibleColumns(activeSafeColumns.map((c) => c.name))
                      }
                    >
                      {text("explorerShowAllColumns")}
                    </button>
                  </div>
                  <ul className="dsb-explorer-picker-list">
                    {activeSafeColumns.map((col) => {
                      const checked = visibleColumns.includes(col.name);
                      const disabled = checked && visibleColumns.length <= 1;
                      return (
                        <li key={col.name}>
                          <label>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => handleToggleColumn(col.name)}
                            />
                            <span className="dsb-mono">{col.name}</span>
                            <span className="dsb-muted">({col.type})</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </details>
            </div>

            <div className="dsb-explorer-toolbar-group">
              <button
                type="button"
                className="dsb-btn"
                disabled={
                  isExporting ||
                  isQuerying ||
                  !result ||
                  !!errorMessage ||
                  !!sqlError
                }
                onClick={() => void handleExport("csv")}
              >
                {isExporting
                  ? text("explorerExporting")
                  : text("explorerDownloadCsv")}
              </button>
              <button
                type="button"
                className="dsb-btn"
                disabled={
                  isExporting ||
                  isQuerying ||
                  !result ||
                  !!errorMessage ||
                  !!sqlError
                }
                onClick={() => void handleExport("parquet")}
              >
                {isExporting
                  ? text("explorerExporting")
                  : text("explorerDownloadParquet")}
              </button>
            </div>
          </div>

          <div className="dsb-export-scope">{text("exportScope")}</div>
          {filters.length > 0 ? (
            <div className="dsb-explorer-filters">
              {filters.map((filter) => {
                const colDef = activeSafeColumns.find(
                  (c) => c.name === filter.column,
                );
                const kind = classifyColumnKind(colDef?.type ?? "string");
                const operators = operatorsForColumnKind(kind);
                const needsValue = operatorRequiresValue(filter.operator);

                return (
                  <div className="dsb-filter-row" key={filter.id}>
                    <select
                      aria-label={text("explorerFilterColumn")}
                      className="dsb-input"
                      value={filter.column}
                      onChange={(event) =>
                        handleUpdateFilter(filter.id, {
                          column: event.target.value,
                        })
                      }
                    >
                      {activeSafeColumns.map((col) => (
                        <option key={col.name} value={col.name}>
                          {col.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={text("explorerFilterOperator")}
                      className="dsb-input"
                      value={filter.operator}
                      onChange={(event) =>
                        handleUpdateFilter(filter.id, {
                          operator: event.target.value as FilterOperator,
                        })
                      }
                    >
                      {operators.map((op) => (
                        <option key={op} value={op}>
                          {text(OPERATOR_LABEL_IDS[op])}
                        </option>
                      ))}
                    </select>

                    {needsValue ? (
                      <input
                        aria-label={text("explorerFilterValue")}
                        className="dsb-input"
                        type={kind === "number" ? "number" : "text"}
                        placeholder={text("explorerFilterValuePlaceholder")}
                        value={filter.value}
                        onChange={(event) =>
                          handleUpdateFilter(filter.id, {
                            value: event.target.value,
                          })
                        }
                      />
                    ) : null}

                    <button
                      type="button"
                      className="dsb-btn dsb-btn--sm"
                      aria-label={text("explorerRemoveFilter")}
                      onClick={() => handleRemoveFilter(filter.id)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {isSqlEnabled ? (
            <details className="dsb-explorer-sql">
              <summary>{text("explorerSqlHeading")}</summary>
              <div className="dsb-panel">
                <p className="dsb-muted dsb-preview-meta">
                  {text("explorerSqlHint").replace(
                    "{views}",
                    manifest.tables.map((t) => t.tableAlias).join(", "),
                  )}
                </p>
                <label className="dsb-sr-only" htmlFor={`${idPrefix}-sql`}>
                  {text("explorerSqlInput")}
                </label>
                <textarea
                  id={`${idPrefix}-sql`}
                  className="dsb-sql-textarea dsb-mono"
                  rows={4}
                  value={sqlDraft}
                  onChange={(event) => setSqlDraft(event.target.value)}
                />
                {sqlError ? (
                  <p className="dsb-explorer-inline-error" role="alert">
                    {sqlError}
                  </p>
                ) : null}
                <div className="dsb-explorer-actions">
                  <button
                    type="button"
                    className="dsb-btn dsb-btn--primary"
                    disabled={isQuerying}
                    onClick={handleRunSql}
                  >
                    {text("explorerSqlRun")}
                  </button>
                  {activeSql !== null ? (
                    <button
                      type="button"
                      className="dsb-btn"
                      onClick={() => {
                        setActiveSql(null);
                        setSqlError(null);
                      }}
                    >
                      {text("explorerSqlReset")}
                    </button>
                  ) : null}
                </div>
              </div>
            </details>
          ) : null}

          {errorMessage ? (
            <div className="dsb-explorer-inline-error" role="alert">
              {errorMessage}
            </div>
          ) : null}

          <div
            className="dsb-explorer-status"
            aria-live="polite"
            aria-busy={isQuerying}
          >
            <span className="dsb-muted">{liveSummary}</span>
            {activeSql !== null && result?.capped ? (
              <span className="dsb-muted">
                {" · "}
                {text("explorerSqlRowsCapped").replace(
                  "{limit}",
                  String(RAW_SQL_MAX_PREVIEW_ROWS),
                )}
              </span>
            ) : null}
          </div>

          {result ? (
            <ExplorerGrid
              offset={activeSql === null ? pageIndex * pageSize : 0}
              text={text}
              columns={result.columns}
              rows={result.rows}
              tableLabel={activeTable.sourceFilename}
              sort={sort}
              sortable={activeSql === null}
              onToggleSort={handleToggleSort}
              nullLabel={text("nullValue")}
              regionLabel={text("scrollableTable").replace(
                "{label}",
                activeTable.sourceFilename,
              )}
              emptyLabel={text("explorerNoMatches")}
            />
          ) : null}

          {activeSql === null ? (
            <div className="dsb-explorer-footer">
              <label className="dsb-explorer-pagesize">
                <span className="dsb-muted">{text("explorerPageSize")}</span>
                <select
                  aria-label={text("explorerPageSize")}
                  className="dsb-input"
                  value={pageSize}
                  onChange={(event) => {
                    const next = Number(event.target.value) as ExplorerPageSize;
                    setPageSize(next);
                    setPageIndex(0);
                  }}
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>

              <div className="dsb-explorer-pager">
                <button
                  type="button"
                  className="dsb-btn dsb-btn--sm"
                  disabled={pageIndex <= 0 || isQuerying}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                >
                  {text("explorerPrevious")}
                </button>
                <span className="dsb-muted">
                  {text("explorerPageOf")
                    .replace("{page}", (pageIndex + 1).toLocaleString("en-GB"))
                    .replace("{total}", totalPages.toLocaleString("en-GB"))}
                </span>
                <button
                  type="button"
                  className="dsb-btn dsb-btn--sm"
                  disabled={pageIndex + 1 >= totalPages || isQuerying}
                  onClick={() =>
                    setPageIndex((p) => Math.min(totalPages - 1, p + 1))
                  }
                >
                  {text("explorerNext")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
