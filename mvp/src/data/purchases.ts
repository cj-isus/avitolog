import type { WorkspaceDB } from "./workspace-db.ts";
import { searchSchema, type Search } from "../domain/purchase.ts";
import { importJournal } from "./journal-import.ts";

const prefix = "purchase:";
const keyFor = (id: string) => prefix + id;

export class SearchConflict extends Error {
  constructor() {
    super("Подбор изменился в другом окне. Откройте актуальную карточку и повторите изменение.");
  }
}

// Separate records keep old bike listings and v1 import/export independent.
// Compare revisions inside the same transaction so a stale panel cannot
// silently discard a new seller response from the full-size window.
export async function listSearches(db: WorkspaceDB) {
  const rows = await db.settings.where("key").startsWith(prefix).toArray();
  return rows.map(({ value }) => searchSchema.parse(value)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveSearch(db: WorkspaceDB, input: Search) {
  const key = keyFor(input.id);
  const next = searchSchema.parse({ ...input, updatedAt: new Date().toISOString(), revision: input.revision + 1 });
  return db.transaction("rw", db.settings, async () => {
    const current = await db.settings.get(key);
    const revision = current ? searchSchema.parse(current.value).revision : 0;
    if (revision !== input.revision) {
      throw new SearchConflict();
    }
    await db.settings.put({ key, value: next });
    return next;
  });
}

// Decode before opening a write transaction. All files become separate copies
// or none of them do, even if IndexedDB runs out of storage mid-import.
export async function importSearches(db: WorkspaceDB, files: Pick<File, "size" | "text">[]) {
  if (!files.length) throw new Error("Выберите хотя бы один файл подбора.");
  if (files.reduce((sum, file) => sum + file.size, 0) > maxFileSize) throw new Error("За один раз можно перенести до 32 МБ.");
  const searches = await Promise.all(files.map(readSearch));
  return db.transaction("rw", db.settings, async () => {
    const saved: Search[] = [];
    for (const search of searches) saved.push(await saveSearch(db, search));
    return saved;
  });
}

export async function deleteArchivedSearch(db: WorkspaceDB, search: Search) {
  if (search.example || !search.archived) throw new Error("Перед удалением перенесите личный подбор в архив.");
  return db.transaction("rw", db.settings, async () => {
    const key = keyFor(search.id);
    const stored = searchSchema.parse((await db.settings.get(key))?.value);
    if (stored.revision !== search.revision || !stored.archived || stored.example) {
      throw new Error("В другом окне подбор уже изменился. Откройте его заново.");
    }
    await db.settings.delete(key);
    await db.settings.delete("room-run:" + search.id);
  });
}

export function asNewSearch(input: unknown): Search {
  const search = searchSchema.parse(input);
  return { ...search, id: crypto.randomUUID(), revision: 0, example: null, archived: false };
}

const maxFileSize = 32 * 1024 * 1024;

export async function readSearch(file: Pick<File, "size" | "text">) {
  if (file.size > maxFileSize) throw new Error("Для переноса подбора нужен файл до 32 МБ.");
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("Файл не удалось прочитать. Выберите JSON, сохранённый из подбора.");
  }
  if (typeof data === "object" && data && "schemaVersion" in data && data.schemaVersion === 1) {
    throw new Error("Это файл велорадара. Загрузите его в разделе «Велорадар».");
  }
  return importJournal(data) ?? asNewSearch(data);
}

export function saveDownload(search: Search) {
  const contents = JSON.stringify(searchSchema.parse(search), null, 2);
  const blob = new Blob([contents], { type: "application/json" });
  if (blob.size > maxFileSize) throw new Error("Подбор с фотографиями больше 32 МБ. Уберите часть снимков перед экспортом.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.download = search.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100) + ".json";
    link.href = url;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
