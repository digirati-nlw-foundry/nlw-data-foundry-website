import { getDataPreviews } from "./data";
import {
  useDatasetBlockLanguage,
  useDatasetBlockPreviews,
  useDatasetBlockText,
} from "./i18n";
import { Empty, Section } from "./parts/Section";
import { Table } from "./parts/Table";
import type { DatasetBlockProps } from "./types";

function formatPreviewRowSummary(
  text: ReturnType<typeof useDatasetBlockText>,
  shown: number,
  total: number | null,
) {
  const shownFormatted = shown.toLocaleString("en-GB");
  if (total !== null && total >= shown) {
    return text("previewRowsOfTotal")
      .replace("{shown}", shownFormatted)
      .replace("{total}", total.toLocaleString("en-GB"));
  }
  const key = shown === 1 ? "previewRowsShownOne" : "previewRowsShownOther";
  return text(key).replace("{shown}", shownFormatted);
}

export function DataPreview({
  frontmatter,
  language: languageProp,
  previews: previewsProp,
}: DatasetBlockProps) {
  const language = useDatasetBlockLanguage(languageProp);
  const text = useDatasetBlockText(language);
  const previews = useDatasetBlockPreviews(previewsProp);
  const entries = getDataPreviews(frontmatter, previews);

  return (
    <Section title={text("dataPreview")}>
      {entries.length === 0 ? (
        <Empty message={text("noPreview")} />
      ) : (
        <div>
          {entries.map((entry) => {
            const rowSummary = formatPreviewRowSummary(
              text,
              entry.rows.length,
              entry.rowCount,
            );
            const hasColumnSubset = entry.columns.length < entry.totalColumns;
            const columnsSummary = hasColumnSubset
              ? text("previewColumnsOfTotal")
                  .replace(
                    "{shown}",
                    entry.columns.length.toLocaleString("en-GB"),
                  )
                  .replace(
                    "{total}",
                    entry.totalColumns.toLocaleString("en-GB"),
                  )
              : null;
            const truncatedNotice = entry.truncated
              ? text("previewTruncatedNotice").replace(
                  "{limit}",
                  entry.cellCharacterLimit.toLocaleString("en-GB"),
                )
              : null;

            return (
              <details
                className="dsb-preview"
                key={entry.filename}
                open={entries.length === 1 ? true : undefined}
              >
                <summary>
                  <span
                    className="dsb-mono dsb-filename"
                    title={entry.filename}
                  >
                    {entry.filename}
                  </span>
                  <span className="dsb-muted">{rowSummary}</span>
                </summary>
                <div className="dsb-panel">
                  {columnsSummary || truncatedNotice ? (
                    <p className="dsb-preview-meta dsb-muted">
                      {[columnsSummary, truncatedNotice]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                  <Table
                    columns={entry.columns.map((column) => ({ label: column }))}
                    label={entry.filename}
                    language={language}
                  >
                    {entry.rows.map((row, rowIndex) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Preview rows are immutable positional slices that may contain duplicate values.
                      <tr key={rowIndex}>
                        {entry.columns.map((column, colIndex) => {
                          const cell = row[colIndex] ?? null;
                          return (
                            <td className="dsb-mono" key={column}>
                              {cell === null ? (
                                <span className="dsb-null">
                                  {text("nullValue")}
                                </span>
                              ) : cell.length > 32 || /[\n\r]/.test(cell) ? (
                                <details className="dsb-cell-detail">
                                  <summary>
                                    <span dir="auto">{cell}</span>
                                  </summary>
                                </details>
                              ) : (
                                cell
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </Section>
  );
}
