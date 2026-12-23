import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { contentDirectory } from "../config/content.mjs";

const localizedString = z.object({
  en: z.string().min(1),
  cy: z.string().min(1),
});

const localizedLink = z.object({
  href: z.string().min(1),
  label: localizedString,
  description: localizedString.optional(),
});

const dataTable = z.object({
  caption: localizedString,
  columns: z.array(localizedString).min(1),
  rows: z.array(z.array(z.string())).min(1),
});

const downloads = z.object({
  name: localizedString,
  format: z.string().min(1),
  size: z.string().min(1),
  version: z.string().min(1),
  href: z.string().min(1),
});

const versionEntry = z.object({
  version: z.string().min(1),
  date: z.string().min(1),
  note: localizedString,
  links: z.array(localizedLink).optional(),
});

const datasetFile = z.object({
  file_name: z.string().min(1),
  file_url: z.string().min(1),
  file_size_bytes: z.number().int().nonnegative().optional(),
  content_type: z.string().min(1).optional(),
  sha256: z.string().min(1).optional(),
  ingested_at: z.string().min(1).optional(),
  api_link: z.string().min(1).optional(),
  version_id: z.number().int().positive().optional(),
  has_extracted_data: z.boolean().nullable().optional(),
  data_table_identifier: z.string().nullable().optional(),
  extracted_schema: z.record(z.string(), z.string()).nullable().optional(),
});

const datasetFileVersions = z.record(z.string(), z.array(datasetFile));

const datasetFiles = z.object({
  active: datasetFileVersions.optional(),
  archived: datasetFileVersions.optional(),
});

const dataCards = defineCollection({
  loader: glob({
    pattern: "**/*.{en,cy}.{md,mdx}",
    base: contentDirectory("data-cards"),
  }),
  schema: z.object({
    dataset_id: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
    description: z.string().optional(),
    shortDescription: z.string().max(300).optional(),
    coverImage: z.string().max(262_167).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
    coverImageHeroPosition: z.number().min(0).max(100).optional(),
    license: z.string().optional(),
    ingested_at: z.string().min(1).optional(),
    action: z.string().min(1).optional(),
    target_version: z.number().int().positive().optional(),
    total_size_bytes: z.number().int().nonnegative().optional(),
    total_file_count: z.number().int().nonnegative().optional(),
    file_formats: z.array(z.string()).optional(),
    files: datasetFiles.optional(),
    featured: z.boolean().optional(),
    featuredOrder: z.number().optional(),
    accent: z.string().optional(),
    tags: z.array(z.string()).optional(),
    institutions: z.array(z.string()).optional(),
    rights: z.string().optional(),
    team: z.string().optional(),
    updated: z.string().optional(),
    reuse_guidance: z.string().optional(),
    citation: z.string().optional(),
    contact: z.string().optional(),
    sensitivity_notice: z.string().optional(),
  }),
});

const exhibitions = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: contentDirectory("exhibitions") }),
  schema: z.object({
    title: localizedString,
    summary: localizedString,
    theme: localizedString,
    featured: z.boolean().optional(),
    featuredOrder: z.number().optional(),
    accent: z.string().optional(),
    manifestUrl: z.string().optional(),
    iiifStore: z.string().optional(),
    tags: z.array(localizedString).optional(),
    relatedDatasets: z.array(z.string()).optional(),
    externalLinks: z.array(localizedLink).optional(),
  }),
});

const pages = defineCollection({
  loader: glob({
    pattern: "**/*.{en,cy}.{md,mdx}",
    base: contentDirectory("pages"),
    // Both translations use the same route slug. Keep their loader IDs distinct.
    generateId: ({ entry }) => entry,
  }),
  schema: z.object({
    slug: z.string().min(1).optional(),
    section: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    intro: z.string().min(1).optional(),
  }),
});

export const collections = { exhibitions, dataCards, pages };
