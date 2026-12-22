export const datasetBlockNames = [
  "DatasetFacts",
  "CurrentFiles",
  "ArchivedFiles",
  "VersionHistory",
  "DataDictionary",
  "DataPreview",
  "DatasetExplorer",
  "RightsUsage",
] as const;

export type DatasetBlockName = (typeof datasetBlockNames)[number];
