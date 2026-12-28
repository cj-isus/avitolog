import { z } from "zod";
import { avitoSource } from "./listing.ts";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const amount = z.number().int().min(0).max(1_000_000_000);
const positive = amount.positive();
const label = z.string().trim().min(1).max(180);

export const searchKind = z.enum(["purchase", "rent"]);
export type SearchKind = z.infer<typeof searchKind>;

const ruleSchema = z.object({
  id,
  label,
  required: z.boolean(),
});
export type Rule = z.infer<typeof ruleSchema>;

// A room search has two distinct numbers. Asking prices limit intake. Only
// the recurring budget can be used in a message to the owner. The optional
// higher band is for private review and is never an automatic concession.
const roomPolicySchema = z.object({
  destination: z.string().trim().max(200),
  listingLimit: positive.nullable(),
  reviewLimit: positive.nullable(),
  tenant: z.enum(["man", "woman", "unspecified"]),
  longTerm: z.boolean(),
  onlyAvito: z.boolean().optional(),
});
export type RoomPolicy = z.infer<typeof roomPolicySchema>;

export function roomRules(room?: RoomPolicy): Rule[] {
  if (!room) return [];
  const rule = (id: string, label: string) => ({ id: "room-" + id, label, required: true });
  return [
    rule("private", "Отдельная комната без подселения"),
    ...(room.longTerm ? [rule("term", "Можно снять надолго")] : []),
    ...(room.tenant !== "unspecified" ? [rule("tenant", room.tenant === "man" ? "Сдают одному парню" : "Сдают одной девушке")] : []),
    rule("available", "Комната ещё свободна"),
  ];
}

export function withRoomRules<T extends { room?: RoomPolicy; rules: Rule[] }>(brief: T): T {
  const auto = roomRules(brief.room);
  const automatic = new Set(auto.map(rule => rule.label.toLocaleLowerCase("ru")));
  const custom = brief.rules.filter(rule => !/^room-(private|term|tenant|available)$/.test(rule.id) &&
    !automatic.has(rule.label.trim().toLocaleLowerCase("ru")));
  return { ...brief, rules: [...auto, ...custom] };
}

const commuteSchema = z.object({
  mode: z.enum(["walk", "transit"]),
  minutes: z.number().int().min(1).max(1440),
  origin: z.string().trim().min(1).max(200),
  destination: z.string().trim().min(1).max(200),
  evidence: z.string().trim().min(1).max(600),
  shortRoute: z.boolean(),
});
export type Commute = z.infer<typeof commuteSchema>;

const factSchema = z.object({
  ruleId: id,
  state: z.enum(["yes", "no", "unknown", "conflict"]),
  evidence: z.string().max(800),
});
export type Fact = z.infer<typeof factSchema>;

export const costsSchema = z.object({
  price: positive,
  bundled: z.boolean().optional(), // Explicit all-in quote, no invented price/delivery split.
  service: amount.nullable(), // Delivery or monthly utilities, always a cost to the buyer.
  extra: amount.nullable(), // Other mandatory one-time costs. null means unresolved.
  deposit: amount.nullable(),
  depositPercent: z.boolean(),
  commission: amount.nullable(),
  commissionPercent: z.boolean(),
}).superRefine((costs, ctx) => {
  if (costs.bundled && (costs.service !== 0 || costs.extra !== 0)) {
    ctx.addIssue({ code: "custom", message: "Полную цену нельзя складывать с доставкой и доплатами." });
  }
  for (const field of ["deposit", "commission"] as const) {
    if (costs[`${field}Percent`] && (costs[field] ?? 0) > 1000) {
      ctx.addIssue({ code: "custom", path: [field], message: "Проверьте процент от арендной платы." });
    }
  }
});
export type Costs = z.infer<typeof costsSchema>;

const termsSchema = z.object({
  costs: costsSchema,
  facts: z.array(factSchema).max(24),
  fixed: z.boolean(),
  blocker: z.string().trim().max(600),
  agreement: z.enum(["listing", "counter", "confirmed"]),
});
export type OfferTerms = z.infer<typeof termsSchema>;

const eventSchema = z.object({
  id,
  actor: z.enum(["buyer", "seller", "edit"]),
  text: z.string().trim().min(1).max(8000),
  at: z.iso.datetime(),
  fromArchive: z.boolean().optional(),
  closedContact: z.boolean().optional(),
  messengerReceipt: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  before: termsSchema.optional(),
  proposal: positive.optional(),
  proposalBundled: z.boolean().optional(),
  // Store the exact sources used for a seller update, including past corrections.
  citations: z.array(z.string().max(1000)).max(32).optional(),
});
export type DealEvent = z.infer<typeof eventSchema>;

// Keep source links navigable without executing or fetching untrusted content.
export function cleanSource(value: string) {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    const avito = avitoSource(url.href);
    if (avito) return avito.url;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|yclid|gclid|fbclid|from|referrer|share_source)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return null;
  }
}

export const offerSchema = z.object({
  id,
  title: z.string().trim().min(1).max(240),
  location: z.string().trim().max(200),
  commute: commuteSchema.optional(),
  seller: z.string().trim().max(120),
  source: z.string().max(2048).refine(v => cleanSource(v) !== null, "Нужна ссылка с http:// или https://.").transform(v => cleanSource(v)!),
  description: z.string().max(18_000),
  photo: z.string().regex(/^(?:[0-9]{4,10}|data:image\/(?:jpeg|webp|png);base64,[a-zA-Z0-9+/=]+)$/).max(350_000).nullable(),
  listedPrice: positive,
  // Publication and observation are dates provided by a data source. Neither
  // importing a file nor editing a selection is evidence of a new publication.
  publication: z.object({
    publishedAt: z.iso.datetime({ offset: true }),
    observedAt: z.iso.datetime({ offset: true }),
    city: z.string().trim().min(1).max(100),
    category: z.enum(["room", "rent", "purchase"]),
    manual: z.boolean().optional(),
  }).refine(d => Date.parse(d.publishedAt) <= Date.parse(d.observedAt),
    "Дата публикации не может быть позже получения объявления.").optional(),
  roomListing: z.object({
    receivedAt: z.iso.datetime(), price: positive, changedText: z.string().max(18_000).optional(),
    watch: z.literal("mail").optional(),
  }).optional(),
  listedBundled: z.boolean().optional(),
  priceLimit: positive.nullable().optional(),
  noContact: z.boolean().optional(),
  journalContact: z.enum(["sent", "phone", "closed"]).optional(),
  terms: termsSchema,
  favorite: z.boolean(),
  archived: z.boolean(),
  comparisonGroup: z.string().trim().max(100),
  notes: z.string().max(4000),
  history: z.array(eventSchema).max(200),
});
export type Offer = z.infer<typeof offerSchema> & { contactMark?: "sent" | "phone" | "closed" | "unverified" };

export function sourceKey(source: string) {
  const clean = cleanSource(source);
  if (!clean) return "";
  const avito = avitoSource(clean);
  if (avito) return "avito:" + avito.itemId;
  const url = new URL(clean);
  url.hash = "";
  return url.href.replace(/\/$/, "");
}

const unique = (values: string[]) => new Set(values).size === values.length;

export const searchSchema = z.object({
  schemaVersion: z.literal(2),
  id,
  revision: z.number().int().nonnegative(),
  title: label,
  kind: searchKind,
  query: z.string().trim().min(1).max(320),
  city: z.string().trim().max(100),
  budget: positive,
  moveLimit: positive.nullable(),
  depositLimitPct: amount.max(1000).nullable().optional(),
  commissionLimitPct: amount.max(1000).nullable().optional(),
  room: roomPolicySchema.optional(),
  rules: z.array(ruleSchema).max(24),
  offers: z.array(offerSchema).max(250),
  archived: z.boolean(),
  example: z.enum(["flat", "laptop", "sofa"]).nullable(),
  updatedAt: z.iso.datetime(),
}).superRefine((search, ctx) => {
  const problem = (message: string) => ctx.addIssue({ code: "custom", message });
  if (search.room) {
    if (search.kind !== "rent") problem("Условия комнаты доступны только для аренды жилья.");
    if (roomRules(search.room).some(r => !search.rules.some(rule => rule.id === r.id && rule.required && rule.label === r.label))) {
      problem("Проверьте обязательные условия поиска комнаты.");
    }
    if (search.room.reviewLimit != null && search.room.reviewLimit <= search.budget) {
      problem("Лимит для отдельного рассмотрения должен быть больше основного бюджета.");
    }
    if (search.room.reviewLimit != null && !search.room.destination) problem("Укажите, до какого места проверять короткий маршрут.");
  }
  if (!unique(search.rules.map(rule => rule.id)) ||
      !unique(search.rules.map(rule => rule.label.toLocaleLowerCase("ru")))) problem("Требования повторяются.");
  if (!unique(search.offers.map(offer => offer.id))) problem("Повторяются идентификаторы объявлений.");
  if (!unique(search.offers.map(offer => sourceKey(offer.source)).filter(Boolean))) problem("Это объявление уже есть в подборе. Проверьте также архив.");
  const ruleIds = new Set(search.rules.map(rule => rule.id));
  for (const offer of search.offers) {
    if (search.kind === "rent" && offer.terms.costs.bundled) problem("Для аренды укажите ставку и платежи отдельно.");
    if (!unique(offer.history.map(event => event.id))) problem("В переписке повторяется запись.");
    if (!unique(offer.terms.facts.map(fact => fact.ruleId)) || offer.terms.facts.some(fact => !ruleIds.has(fact.ruleId))) {
      problem("Условия объявления не совпадают с требованиями подбора.");
    }
  }
});
export type Search = z.infer<typeof searchSchema>;
export type SearchBrief = Pick<Search, "title" | "kind" | "city" | "query" | "budget" | "moveLimit" | "depositLimitPct" | "commissionLimitPct" | "rules" | "room">;

export function createSearch(brief: SearchBrief): Search {
  return searchSchema.parse({
    ...withRoomRules(brief), id: crypto.randomUUID(), schemaVersion: 2, revision: 0,
    updatedAt: new Date().toISOString(), offers: [], example: null, archived: false,
  });
}

export function copyBrief(search: Search) {
  const { kind, title, query, city, rules, budget, moveLimit, commissionLimitPct, depositLimitPct, room } = search;
  return createSearch({ kind, title, query, city, rules, budget, moveLimit, commissionLimitPct, depositLimitPct, room });
}

export function newOffer(): Offer {
  return {
    id: crypto.randomUUID(), title: "", seller: "", location: "", source: "", description: "",
    listedPrice: 0, photo: null, comparisonGroup: "", favorite: false, archived: false, notes: "", history: [],
    terms: {
      costs: { price: 0, service: null, extra: 0, deposit: null, commission: null, commissionPercent: false, depositPercent: false },
      facts: [], fixed: false, blocker: "", agreement: "listing",
    },
  };
}

export function factFor(terms: OfferTerms, ruleId: string): Fact {
  return terms.facts.find(fact => fact.ruleId === ruleId) ?? { ruleId, state: "unknown", evidence: "" };
}

export function changeBrief(search: Search, brief: SearchBrief): Search {
  brief = withRoomRules(brief);
  if (search.kind !== brief.kind && search.offers.length) {
    throw new Error("Сменить вид подбора можно до добавления объявлений.");
  }
  // An answer to a reworded requirement cannot prove the new requirement.
  const retained = new Set(brief.rules.filter(next => search.rules.some(
    old => old.id === next.id && old.label === next.label,
  )).map(rule => rule.id));
  const keep = (terms: OfferTerms) => ({ ...terms, facts: terms.facts.filter(fact => retained.has(fact.ruleId)) });
  return { ...search, ...brief, offers: search.offers.map(offer => ({
    ...offer, commute: brief.room?.destination === search.room?.destination ? offer.commute : undefined,
    terms: keep(offer.terms), history: offer.history.map(event =>
      event.before ? { ...event, before: keep(event.before) } : event),
  })) };
}

export function readableProblem(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues.find(issue => issue.code === "custom")?.message ??
      "Проверьте название, суммы и длину полей. Допустимы целые суммы до 1 млрд ₽.";
  }
  return error instanceof Error ? error.message : "Не удалось сохранить данные.";
}
