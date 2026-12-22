import { createContext, useContext } from "react";
import type { DatasetBlockPreviewsMap } from "./data";

export type DatasetBlockLocale = "en" | "cy";

const en = {
  rowLabel: "Row",
  viewRow: "View row",
  copyValue: "Copy",
  copiedValue: "Copied",
  copyFailed: "Copy failed. Select the value to copy it manually.",
  exportScope: "Downloads include all matching rows.",
  exportWarning:
    "Exporting {count} rows may exhaust browser memory. Filter first to reduce the download. Continue?",
  scrollHint: "Scroll across for more columns",

  closeCell: "Close",
  datasetFacts: "Dataset facts",
  currentFiles: "Current files",
  archivedFiles: "Archived files",
  dataDictionary: "Data dictionary",
  dataPreview: "Data preview",
  datasetExplorer: "Interactive data explorer",
  rightsUsage: "Rights and usage",
  versionHistory: "Version history",
  datasetId: "Dataset ID",
  version: "Version",
  title: "Title",
  license: "License",
  fileCount: "File count",
  totalSize: "Total size",
  formats: "Formats",
  ingested: "Ingested",
  file: "File",
  format: "Format",
  size: "Size",
  uploaded: "Uploaded",
  columnName: "Column name",
  dataType: "Data type",
  reuseGuidance: "Reuse guidance",
  citation: "Citation",
  contact: "Contact",
  sensitivityNotice: "Sensitivity notice",
  current: "Current",
  unknown: "unknown",
  bytes: "bytes",
  download: "Download",
  filesOne: "{count} file",
  filesOther: "{count} files",
  columnsOne: "{count} column",
  columnsOther: "{count} columns",
  noFiles: "No files are available.",
  noArchivedFiles: "No archived files are available.",
  noSchema: "No extracted schema metadata is available.",
  noPreview: "No tabular preview is available.",
  noLicense: "No license metadata is available.",
  noVersionHistory: "No version history is available.",
  previewRowsOfTotal: "Showing first {shown} of {total} rows",
  previewRowsShownOne: "{shown} row",
  previewRowsShownOther: "{shown} rows",
  previewColumnsOfTotal: "Showing {shown} of {total} columns",
  previewTruncatedNotice:
    "Sample preview: long cell values are truncated to {limit} characters.",
  nullValue: "NULL",
  scrollableTable: "Scrollable table: {label}",
  explorerNoTables: "No queryable tabular data is available for this dataset.",
  explorerIdleLead:
    "Filter, sort, and export the extracted tables directly in your browser.",
  explorerLaunch: "Explore dataset interactively",
  explorerLaunching: "Loading interactive explorer…",
  explorerQuerying: "Running query…",
  explorerRetracted:
    "This dataset version has been retracted and is no longer available for interactive exploration.",
  explorerLoadError: "Unable to load interactive tables for this dataset.",
  explorerQueryError: "Unable to run query.",
  explorerRetry: "Try again",
  explorerLargeTableTitle: "Large dataset confirmation",
  explorerLargeTableBody:
    "This table is {size} of compressed Parquet data. Loading it will download data slices directly into your browser.",
  explorerLargeTableConfirm: "Load interactive table ({size})",
  explorerCancel: "Cancel",
  explorerTablesLabel: "Dataset tables",
  explorerColumnsToggle: "Columns ({shown}/{total})",
  explorerShowAllColumns: "Show all",
  explorerAddFilter: "Add filter",
  explorerClearFilters: "Clear filters",
  explorerFilterColumn: "Filter column",
  explorerFilterOperator: "Filter condition",
  explorerFilterValue: "Filter value",
  explorerFilterValuePlaceholder: "Enter value…",
  explorerRemoveFilter: "Remove filter",
  explorerOpContains: "contains",
  explorerOpEquals: "equals",
  explorerOpStartsWith: "starts with",
  explorerOpEq: "=",
  explorerOpNeq: "!=",
  explorerOpGt: ">",
  explorerOpGte: ">=",
  explorerOpLt: "<",
  explorerOpLte: "<=",
  explorerOpIsTrue: "is true",
  explorerOpIsFalse: "is false",
  explorerOpIsNull: "is empty",
  explorerOpIsNotNull: "is not empty",
  explorerNoMatches: "No rows match the current filters.",
  explorerRowsSummary: "Showing {start}–{end} of {total} matching rows",
  explorerRowsZero: "0 matching rows",
  explorerSqlRowsSummary: "Showing {shown} rows from SQL query",
  explorerSqlRowsCapped:
    "Preview capped at {limit} rows; downloads include the full query result.",
  explorerPageSize: "Rows per page",
  explorerPageOf: "Page {page} of {total}",
  explorerPrevious: "Previous",
  explorerNext: "Next",
  explorerDownloadCsv: "Download CSV",
  explorerDownloadParquet: "Download Parquet",
  explorerExporting: "Preparing download…",
  explorerSqlHeading: "SQL query",
  explorerSqlHint: "Read-only SELECT queries against available views: {views}",
  explorerSqlInput: "SQL query",
  explorerSqlRun: "Run query",
  explorerSqlReset: "Reset to visual filters",
  explorerSqlErrEmpty: "Enter a SELECT query to run.",
  explorerSqlErrMultiple: "Only a single SQL statement is allowed.",
  explorerSqlErrReadOnly: "Only read-only SELECT or WITH queries are allowed.",
  explorerSqlErrForbidden:
    "This query uses a keyword or function that is not permitted in read-only mode.",
} as const;

export type DatasetBlockMessageId = keyof typeof en;

const cy: Record<DatasetBlockMessageId, string> = {
  rowLabel: "Rhes",
  viewRow: "Gweld rhes",
  copyValue: "Copïo",
  copiedValue: "Wedi copïo",
  copyFailed: "Methodd y copïo. Dewiswch y gwerth i'w gopïo â llaw.",
  exportScope: "Mae'r lawrlwythiadau'n cynnwys pob rhes sy'n cyfateb.",
  exportWarning:
    "Gall allforio {count} o resi ddefnyddio holl gof y porwr. Hidliwch yn gyntaf i leihau maint y lawrlwythiad. Parhau?",
  scrollHint: "Sgroliwch ar draws i weld mwy o golofnau",

  closeCell: "Cau",
  datasetFacts: "Ffeithiau'r set ddata",
  currentFiles: "Ffeiliau cyfredol",
  archivedFiles: "Ffeiliau wedi'u harchifo",
  dataDictionary: "Geiriadur data",
  dataPreview: "Rhagolwg data",
  datasetExplorer: "Archwiliwr data rhyngweithiol",
  rightsUsage: "Hawliau a defnydd",
  versionHistory: "Hanes fersiynau",
  datasetId: "ID set ddata",
  version: "Fersiwn",
  title: "Teitl",
  license: "Trwydded",
  fileCount: "Nifer y ffeiliau",
  totalSize: "Cyfanswm y maint",
  formats: "Fformatau",
  ingested: "Mewnforiwyd",
  file: "Ffeil",
  format: "Fformat",
  size: "Maint",
  uploaded: "Uwchlwythwyd",
  columnName: "Enw'r golofn",
  dataType: "Math o ddata",
  reuseGuidance: "Canllawiau ailddefnyddio",
  citation: "Dyfyniad",
  contact: "Cyswllt",
  sensitivityNotice: "Hysbysiad sensitifrwydd",
  current: "Cyfredol",
  unknown: "anhysbys",
  bytes: "beit",
  download: "Lawrlwytho",
  filesOne: "{count} ffeil",
  filesOther: "{count} ffeil",
  columnsOne: "{count} colofn",
  columnsOther: "{count} colofn",
  noFiles: "Nid oes ffeiliau ar gael.",
  noArchivedFiles: "Nid oes ffeiliau wedi'u harchifo ar gael.",
  noSchema: "Nid oes metadata sgema wedi'i echdynnu ar gael.",
  noPreview: "Nid oes rhagolwg tabl ar gael.",
  noLicense: "Nid oes metadata trwydded ar gael.",
  noVersionHistory: "Nid oes hanes fersiynau ar gael.",
  previewRowsOfTotal: "Yn dangos y {shown} rhes gyntaf o {total}",
  previewRowsShownOne: "{shown} rhes",
  previewRowsShownOther: "{shown} rhes",
  previewColumnsOfTotal: "Yn dangos {shown} o {total} o golofnau",
  previewTruncatedNotice:
    "Rhagolwg sampl: mae gwerthoedd celloedd hir wedi'u cwtogi i {limit} nod.",
  nullValue: "NULL",
  scrollableTable: "Tabl sgroliadwy: {label}",
  explorerNoTables:
    "Nid oes data tabl y gellir ei holi ar gael ar gyfer y set ddata hon.",
  explorerIdleLead:
    "Hidlir, didolir ac allforir y tablau a echdynnwyd yn uniongyrchol yn eich porwr.",
  explorerLaunch: "Archwilio'r set ddata yn rhyngweithiol",
  explorerLaunching: "Yn llwytho'r archwiliwr rhyngweithiol…",
  explorerQuerying: "Yn rhedeg ymholiad…",
  explorerRetracted:
    "Mae'r fersiwn hon o'r set ddata wedi'i thynnu'n ôl ac nid yw ar gael ar gyfer archwilio rhyngweithiol mwyach.",
  explorerLoadError:
    "Methu llwytho tablau rhyngweithiol ar gyfer y set ddata hon.",
  explorerQueryError: "Methu rhedeg yr ymholiad.",
  explorerRetry: "Rhowch gynnig arall arni",
  explorerLargeTableTitle: "Cadarnhad set ddata fawr",
  explorerLargeTableBody:
    "Mae'r tabl hwn yn {size} o ddata Parquet cywasgedig. Bydd ei lwytho yn lawrlwytho darnau o ddata yn uniongyrchol i'ch porwr.",
  explorerLargeTableConfirm: "Llwytho tabl rhyngweithiol ({size})",
  explorerCancel: "Canslo",
  explorerTablesLabel: "Tablau'r set ddata",
  explorerColumnsToggle: "Colofnau ({shown}/{total})",
  explorerShowAllColumns: "Dangos pob un",
  explorerAddFilter: "Ychwanegu hidlydd",
  explorerClearFilters: "Clirio hidlyddion",
  explorerFilterColumn: "Colofn hidlydd",
  explorerFilterOperator: "Amod hidlydd",
  explorerFilterValue: "Gwerth hidlydd",
  explorerFilterValuePlaceholder: "Rhowch werth…",
  explorerRemoveFilter: "Dileu hidlydd",
  explorerOpContains: "yn cynnwys",
  explorerOpEquals: "yn hafal i",
  explorerOpStartsWith: "yn dechrau gyda",
  explorerOpEq: "=",
  explorerOpNeq: "!=",
  explorerOpGt: ">",
  explorerOpGte: ">=",
  explorerOpLt: "<",
  explorerOpLte: "<=",
  explorerOpIsTrue: "yn wir",
  explorerOpIsFalse: "yn anwir",
  explorerOpIsNull: "yn wag",
  explorerOpIsNotNull: "ddim yn wag",
  explorerNoMatches: "Dim rhesi yn cyfateb i'r hidlyddion presennol.",
  explorerRowsSummary: "Yn dangos {start}–{end} o {total} o resi sy'n cyfateb",
  explorerRowsZero: "0 o resi sy'n cyfateb",
  explorerSqlRowsSummary: "Yn dangos {shown} rhes o'r ymholiad SQL",
  explorerSqlRowsCapped:
    "Mae'r rhagolwg wedi'i gyfyngu i {limit} rhes; mae lawrlwythiadau yn cynnwys y canlyniad llawn.",
  explorerPageSize: "Rhesi fesul tudalen",
  explorerPageOf: "Tudalen {page} o {total}",
  explorerPrevious: "Blaenorol",
  explorerNext: "Nesaf",
  explorerDownloadCsv: "Lawrlwytho CSV",
  explorerDownloadParquet: "Lawrlwytho Parquet",
  explorerExporting: "Yn paratoi lawrlwythiad…",
  explorerSqlHeading: "Ymholiad SQL",
  explorerSqlHint:
    "Ymholiadau SELECT darllen-yn-unig ar olygfeydd sydd ar gael: {views}",
  explorerSqlInput: "Ymholiad SQL",
  explorerSqlRun: "Rhedeg ymholiad",
  explorerSqlReset: "Ailosod i hidlyddion gweledol",
  explorerSqlErrEmpty: "Rhowch ymholiad SELECT i'w redeg.",
  explorerSqlErrMultiple: "Dim ond un datganiad SQL a ganiateir.",
  explorerSqlErrReadOnly:
    "Dim ond ymholiadau SELECT neu WITH darllen-yn-unig a ganiateir.",
  explorerSqlErrForbidden:
    "Mae'r ymholiad hwn yn defnyddio allweddair neu swyddogaeth nas caniateir mewn modd darllen-yn-unig.",
};

export const datasetBlockMessages = { en, cy } as const;

/** Optional ambient language; every block also accepts an explicit `language` prop. */
export const DatasetBlockLanguage = createContext<DatasetBlockLocale>("en");

/** Optional ambient tabular previews; blocks also accept an explicit `previews` prop. */
export const DatasetBlockPreviews = createContext<
  DatasetBlockPreviewsMap | undefined
>(undefined);

export function useDatasetBlockLanguage(language?: DatasetBlockLocale) {
  const inherited = useContext(DatasetBlockLanguage);
  return language ?? inherited;
}

export function useDatasetBlockPreviews(previews?: DatasetBlockPreviewsMap) {
  const inherited = useContext(DatasetBlockPreviews);
  return previews ?? inherited;
}

export type DatasetBlockText = ((id: DatasetBlockMessageId) => string) & {
  count: (kind: "files" | "columns", count: number) => string;
};

export function createDatasetBlockText(
  language: DatasetBlockLocale,
): DatasetBlockText {
  const table = datasetBlockMessages[language];
  const text = ((id: DatasetBlockMessageId) => table[id]) as DatasetBlockText;
  text.count = (kind, count) => {
    const id = `${kind}${count === 1 ? "One" : "Other"}` as const;
    return table[id].replace("{count}", count.toLocaleString("en-GB"));
  };
  return text;
}

const cachedDatasetBlockText: Record<DatasetBlockLocale, DatasetBlockText> = {
  en: createDatasetBlockText("en"),
  cy: createDatasetBlockText("cy"),
};

export function useDatasetBlockText(language?: DatasetBlockLocale) {
  return cachedDatasetBlockText[useDatasetBlockLanguage(language)];
}
