import type { ReactNode } from "react";
import { type DatasetBlockLocale, useDatasetBlockText } from "../i18n";

export type Column = { label: string; numeric?: boolean };

export function Table({
  children,
  columns,
  label,
  language,
}: {
  children: ReactNode;
  columns: Column[];
  label: string;
  language?: DatasetBlockLocale;
}) {
  const text = useDatasetBlockText(language);
  const regionLabel = text("scrollableTable").replace("{label}", label);

  return (
    <section
      className="dsb-table-wrap"
      aria-label={regionLabel}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable table region must be keyboard-focusable for WCAG 2.2 AA horizontal overflow navigation.
      tabIndex={0}
    >
      <table aria-label={label}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                className={column.numeric ? "dsb-num" : undefined}
                key={column.label}
                scope="col"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}
