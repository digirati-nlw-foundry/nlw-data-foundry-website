import { getDataCards } from "./data-cards";
import { getLocalizedString, type Locale } from "./i18n";

declare const __REMOTE_STORES__: { id: string; urls: string[] }[];
export const remoteStores = __REMOTE_STORES__;

export async function storeTitles() {
  const cards = await getDataCards();
  return (id: string, locale: Locale) => {
    const card = cards.find((card) => card.datasetId === id);
    return card ? getLocalizedString(card.title, locale) : id;
  };
}
