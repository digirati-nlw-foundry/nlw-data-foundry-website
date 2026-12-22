import { createElement, type ComponentType } from "react";
import {
  blockRegistry,
  DatasetBlockLanguage,
  DatasetBlockPreviews,
  datasetBlockNames,
  type DatasetBlockFrontmatter,
  type DatasetBlockLocale,
  type DatasetBlockPreviewsMap,
} from "../components/markdown/datasets";

/**
 * MDX `components` map for `<DatasetFacts />` etc. Astro renders each React
 * component in its own root, so frontmatter, locale, and build-time previews
 * are bound by closure and provided via ambient context for nested sub-parts.
 */
export function bindDatasetBlocks(
  frontmatter: DatasetBlockFrontmatter,
  language: DatasetBlockLocale,
  previews?: DatasetBlockPreviewsMap,
) {
  return Object.fromEntries(
    datasetBlockNames.map((name) => {
      const Block = blockRegistry[name];
      const Bound: ComponentType = () =>
        createElement(
          DatasetBlockLanguage.Provider,
          { value: language },
          createElement(
            DatasetBlockPreviews.Provider,
            { value: previews },
            createElement(Block, { frontmatter, language, previews }),
          ),
        );
      Bound.displayName = name;
      return [name, Bound];
    }),
  );
}
