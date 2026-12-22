import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type {
  DatasetBlockPreviewsMap,
  DatasetBlockTablePreview,
} from "../components/markdown/datasets";

const PREVIEW_SUFFIX = ".preview.json";

function isSafeSegment(value: string) {
  return (
    value.length > 0 &&
    value !== "." &&
    value !== ".." &&
    !value.includes("/") &&
    !value.includes("\\") &&
    !value.includes("..") &&
    !Array.from(value).some((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || code === 127;
    })
  );
}

function parsePreviewEntry(
  raw: unknown,
  fallbackFilename: string,
): DatasetBlockTablePreview | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.columns) || !Array.isArray(record.rows)) {
    return null;
  }

  const columns = record.columns.filter(
    (item): item is string => typeof item === "string",
  );
  if (columns.length === 0) {
    return null;
  }

  const rows: (string | null)[][] = [];
  for (const row of record.rows) {
    if (!Array.isArray(row)) {
      continue;
    }
    rows.push(
      row.map((cell) =>
        cell === null || cell === undefined ? null : String(cell),
      ),
    );
  }

  const filename =
    typeof record.filename === "string" && record.filename.trim().length > 0
      ? record.filename
      : fallbackFilename;
  const rowCount =
    typeof record.rowCount === "number" && Number.isFinite(record.rowCount)
      ? record.rowCount
      : null;
  const totalColumns =
    typeof record.totalColumns === "number" &&
    Number.isFinite(record.totalColumns)
      ? record.totalColumns
      : columns.length;
  const cellCharacterLimit =
    typeof record.cellCharacterLimit === "number" &&
    Number.isFinite(record.cellCharacterLimit)
      ? record.cellCharacterLimit
      : 200;

  return {
    cellCharacterLimit,
    columns,
    filename,
    rowCount,
    rows,
    totalColumns,
    truncated: Boolean(record.truncated),
    ...(typeof record.versionId === "number" &&
    Number.isFinite(record.versionId)
      ? { versionId: record.versionId }
      : {}),
  };
}

/**
 * Loads Git-baked `public/datasets/{datasetId}/*.preview.json` files from disk
 * during Astro build/dev so `<DataPreview />` renders as static zero-JS HTML.
 */
export function loadDatasetPreviews(
  datasetId: string,
  root = process.env.DATASETS_PREVIEW_ROOT || "./public/datasets",
): DatasetBlockPreviewsMap {
  if (!isSafeSegment(datasetId)) {
    return {};
  }

  const baseDir = resolve(root);
  const targetDir = resolve(baseDir, datasetId);
  const rel = relative(baseDir, targetDir);
  if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) {
    return {};
  }

  if (!existsSync(targetDir)) {
    return {};
  }

  const previews: DatasetBlockPreviewsMap = {};
  const entries = readdirSync(targetDir).sort((left, right) =>
    left.localeCompare(right),
  );

  for (const entry of entries) {
    if (!entry.endsWith(PREVIEW_SUFFIX)) {
      continue;
    }

    const fallbackFilename = entry.slice(0, -PREVIEW_SUFFIX.length);
    try {
      const parsed = JSON.parse(readFileSync(join(targetDir, entry), "utf8"));
      const normalized = parsePreviewEntry(parsed, fallbackFilename);
      if (normalized) {
        previews[normalized.filename] = normalized;
      }
    } catch {
      // Ignore malformed preview sidecars rather than failing the static build.
    }
  }

  return previews;
}
