import { demoId, initialDemo, flats } from "../domain/rent-demo.ts";
import { listSearches, saveSearch } from "./purchases.ts";
import { WorkspaceDB } from "./workspace-db.ts";
import type { Search } from "../domain/purchase.ts";

export const demoDB = new WorkspaceDB("avitolog-portfolio-rent-v1");

// No seed write on mount. Two untouched tabs can safely race to save revision 0.
export async function readDemo(store: WorkspaceDB) {
  const snapshot = (await listSearches(store)).find(s => s.id === demoId);
  if (!snapshot) return initialDemo();
  if (snapshot.example !== "flat" || snapshot.kind !== "rent" || snapshot.moveLimit == null ||
    snapshot.offers.length !== flats.length || snapshot.offers.some((o, i) => o.id !== flats[i]?.id))
    throw new Error("Повреждены данные примера.");
  return snapshot;
}

export function saveDemo(store: WorkspaceDB, snapshot: Search) {
  if (snapshot.id !== demoId || snapshot.example !== "flat") throw new Error("Нужен демонстрационный подбор.");
  return saveSearch(store, snapshot);
}
