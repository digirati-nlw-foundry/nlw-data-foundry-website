import {
  type DatasetBlockFrontmatter,
  getCurrentFiles,
  getDatasetFacts,
} from "../data";

const PUBLIC_API_ROOT_REGEX =
  /^(https?:\/\/.+?\/api\/foundry)\/public\/datasets\//i;

function readEnvApiRoot(): string | null {
  try {
    const env = (
      import.meta as unknown as {
        env?: Record<string, string | boolean | undefined>;
      }
    ).env;
    const candidate =
      env?.PUBLIC_FOUNDRY_API_URL ?? env?.VITE_PUBLIC_FOUNDRY_API_URL;
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim().replace(/\/$/, "");
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }
  return null;
}

export function readDefaultEnableSqlFlag(): boolean {
  try {
    const env = (
      import.meta as unknown as {
        env?: Record<string, string | boolean | undefined>;
      }
    ).env;
    const raw =
      env?.PUBLIC_DATASET_EXPLORER_SQL_DEFAULT ??
      env?.VITE_DATASET_EXPLORER_SQL_DEFAULT;
    return raw === "true" || raw === true;
  } catch {
    return false;
  }
}

export function resolvePublicTablesEndpoint(
  frontmatter: DatasetBlockFrontmatter,
  explicitApiBaseUrl?: string,
): { url: string; datasetId: string; versionId: number } | null {
  const facts = getDatasetFacts(frontmatter);
  const currentFiles = getCurrentFiles(frontmatter);
  const datasetId = facts.datasetId;
  const versionId =
    facts.targetVersion ??
    (currentFiles.length > 0 ? currentFiles[0].versionId : null);

  if (!datasetId || versionId === null || versionId < 1) {
    return null;
  }

  let apiRoot: string | null =
    explicitApiBaseUrl?.trim().replace(/\/$/, "") ?? null;

  if (!apiRoot) {
    apiRoot = readEnvApiRoot();
  }

  if (!apiRoot) {
    for (const file of currentFiles) {
      if (!file.apiLink) {
        continue;
      }
      const match = file.apiLink.match(PUBLIC_API_ROOT_REGEX);
      if (match?.[1]) {
        apiRoot = match[1].replace(/\/$/, "");
        break;
      }
    }
  }

  const normalizedRoot = apiRoot ?? "/api/foundry";
  return {
    datasetId,
    versionId,
    url: `${normalizedRoot}/public/datasets/${encodeURIComponent(datasetId)}/v${versionId}/tables`,
  };
}
