import { createIiifAstroServer } from "iiif-hss/astro/server";

import { fetchPublicResource } from "iiif-hss/library";

export const iiif = createIiifAstroServer({preferDevBuild:!import.meta.env.PROD, fetchFn: fetchPublicResource});
