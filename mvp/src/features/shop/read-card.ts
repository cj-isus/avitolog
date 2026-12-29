import { extractVisibleListing } from "../../integrations/avito/extract";

export const installed = location.protocol === "chrome-extension:";
type Selection = ReturnType<typeof extractVisibleListing>;
type BrowserAccess = {
  tabs: { query(options: { active: true; currentWindow: true }): Promise<Array<{ id?: number; url?: string }>> };
  scripting: {
    executeScript(options: { target: { tabId: number }; func: typeof extractVisibleListing }):
      Promise<Array<{ result?: Selection }>>;
  };
};

// The worker opens the panel only. No host permissions, background polling,
// inbox access or connection to a running desktop service are required.
export async function readCard() {
  const api = (globalThis as { chrome?: BrowserAccess }).chrome;
  if (!installed || !api) throw new Error("Откройте панель в Chrome либо добавьте объявление вручную.");
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null || !tab.url) throw new Error("Нажмите значок Авитолога на вкладке объявления, затем повторите.");
  if (!/^https:\/\/(?:www\.)?avito\.ru\//i.test(tab.url))
    throw new Error("Откройте отдельное объявление на Авито и нажмите значок расширения на этой вкладке.");
  const [page] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: extractVisibleListing })
    .catch(() => []);
  if (!page?.result) throw new Error("Не удалось прочитать одно объявление. Проверьте вкладку или добавьте вариант вручную.");
  const { title, askingPrice, sourceUrl } = page.result;
  return { title, price: askingPrice, source: sourceUrl };
}
