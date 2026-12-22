import type { DatasetBlockFrontmatter, DatasetBlockPreviewsMap } from "./data";
import type { DatasetBlockLocale } from "./i18n";

export type DatasetBlockProps = {
  frontmatter: DatasetBlockFrontmatter;
  /** Defaults to the ambient `DatasetBlockLanguage`, then `en`. */
  language?: DatasetBlockLocale;
  /** Optional bounded tabular previews keyed by filename. */
  previews?: DatasetBlockPreviewsMap;
  /** Optional opt-in flag consumed by `<DatasetExplorer enableSql />`. */
  enableSql?: boolean;
};
