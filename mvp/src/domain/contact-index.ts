import { z } from "zod";
import { sourceKey, type Offer, type Search } from "./purchase.ts";

const states = ["sent", "phone", "closed"] as const;
export type ContactMark = (typeof states)[number];
export type ContactMatches = ReadonlyMap<string, ContactMark>;

export const contactIndex = z.strictObject({
  format: z.literal("avitolog-contacts/1"),
  entries: z.array(z.strictObject({ key: z.string().regex(/^[a-f0-9]{64}$/), state: z.enum(states) })).max(5000),
});
export type ContactIndex = z.infer<typeof contactIndex>;

async function fingerprint(key: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("avitolog-contacts/1\n" + key));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}

export function journalMark(offer: Offer): ContactMark | undefined {
  if (offer.noContact || offer.archived) return "closed";
  if (offer.history.some(e => e.actor === "buyer" || e.actor === "seller")) return "sent";
  return offer.journalContact;
}

// Store only fingerprints of canonical listing IDs and the restriction.
// The index is private data and stays next to the local launcher.
export async function makeContactIndex(searches: Search[]): Promise<ContactIndex> {
  const result = new Map<string, ContactMark>();
  for (const search of searches) {
    if (search.example) continue;
    for (const offer of search.offers) {
      const key = sourceKey(offer.source);
      const state = journalMark(offer);
      if (!key || !state) continue;
      const previous = result.get(key);
      if (!previous || states.indexOf(state) > states.indexOf(previous)) result.set(key, state);
    }
  }
  const entries = await Promise.all([...result].map(async ([key,state]) => ({ key: await fingerprint(key), state })));
  return contactIndex.parse({ format: "avitolog-contacts/1", entries });
}

export async function matchContacts(index: ContactIndex | null, keys: string[]): Promise<ContactMatches> {
  const results = new Map<string, ContactMark>();
  if (!index?.entries.length) return results;
  const candidates = new Map<string, ContactMark>();
  for (const {key, state} of index.entries) {
    const previous = candidates.get(key);
    if (!previous || states.indexOf(state) > states.indexOf(previous)) candidates.set(key,state);
  }
  await Promise.all([...new Set(keys)].filter(Boolean).map(async key => {
    const state = candidates.get(await fingerprint(key));
    if (state) results.set(key, state);
  }));
  return results;
}

// Transient annotations are stripped by the normal search schema on save.
// A genuine, newer seller reply can resume an existing conversation.
export function markSearch(search: Search, marks: ContactMatches, unavailable = false): Search {
  if ((!marks.size && !unavailable) || search.example) return search;
  return { ...search, offers: search.offers.map(offer => {
    const mark = unavailable && offer.source ? "unverified" : marks.get(sourceKey(offer.source));
    return mark ? { ...offer, contactMark: mark } : offer;
  }) };
}

export function contactWarning(offer: Offer, now = Date.now()) {
  const mark = offer.journalContact === "closed" || offer.journalContact === "phone" ?
    offer.journalContact : offer.contactMark ?? offer.journalContact;
  if (mark === "unverified") return "Не удалось сверить журнал контактов. Проверьте прежнюю переписку.";
  if (mark === "phone") return "В журнале указаны только звонки. Сообщение не предлагается.";
  if (mark === "closed") return "Вариант закрыт в журнале. Повторно связываться не нужно.";
  if ((mark === "sent" || offer.history.some(e => e.actor === "buyer" && e.fromArchive)) &&
      !offer.history.some(e => e.actor === "seller" && !e.fromArchive))
    return "По этому объявлению уже писали. Проверьте прежний чат и внесите ответ, если он был.";
  if (offer.roomListing?.watch && !offer.history.some(e => e.actor === "buyer" || e.actor === "seller")) {
    if (!offer.publication) return "В источнике нет времени публикации. Сверьте дату в объявлении.";
    const age = now - Date.parse(offer.publication.publishedAt);
    if (!(age >= 0 && age <= 86_400_000))
      return "Объявление за пределами последних суток. Сверьте актуальность.";
  }
  return "";
}
