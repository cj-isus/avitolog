import { createSearch, newOffer, searchSchema, type Search, type Offer } from "./purchase.ts";
import { assess, budgetPosition, periodCost } from "./decision.ts";
import { comparePeriod } from "./shortlist.ts";
import { money } from "../lib/presentation.ts";

export const demoId = "rent-comparison-v1";
export const flats = [
  { id: "brick", title: "Академическая", details: "1-комн. · 38 м² · 5 этаж", price: 52000, deposit: 100, percent: true, fee: 50 },
  { id: "park", title: "Профсоюзная", details: "1-комн. · 41 м² · 8 этаж", price: 60000, deposit: 60000, percent: false, fee: 0 },
  { id: "river", title: "Сокол", details: "1-комн. · 35 м² · 3 этаж", price: 48000, deposit: 100, percent: true, fee: null },
] as const;

export function initialDemo(revision = 0): Search {
  // For this brief only cash on move-in is limited. The monthly cap is non-binding.
  const brief = createSearch({ kind: "rent", title: "Сравнение квартир", query: "Квартира", city: "Москва",
    budget: Math.max(...flats.map(f => f.price)), rules: [], moveLimit: 125000 });
  const offers = flats.map(flat => {
    const offer = newOffer();
    return { ...offer, id: flat.id, title: flat.title, listedPrice: flat.price,
      terms: { ...offer.terms, costs: { price: flat.price, service: 0, extra: 0,
        deposit: flat.deposit, depositPercent: flat.percent, commission: flat.fee, commissionPercent: flat.fee !== null } } };
  });
  return searchSchema.parse({ ...brief, id: demoId, example: "flat", revision, offers });
}

export type Edit = { kind: "limit" } | { kind: "fee"; index: number } | { kind: "reset" };
export type Unit = "percent" | "rubles" | "unknown";
const feeRule = "demo-fee";
export function disputedFee(offer: Offer) {
  return offer.terms.facts.find(f => f.ruleId === feeRule && f.state === "conflict")?.evidence;
}

export function markDisputed(base: Search, index: number, proposed: Search) {
  const before = assess(base, base.offers[index]!).commission;
  const after = assess(proposed, proposed.offers[index]!).commission;
  if (before == null || after == null || before === after) throw new Error("Укажите две разные суммы.");
  const uncertain = changeDemo(base, { kind:"fee", index }, "", "unknown");
  if (!uncertain.rules.some(rule => rule.id === feeRule)) {
    uncertain.rules.push({ id: feeRule, label: "Подтверждённая комиссия", required: false });
  }
  uncertain.offers[index]!.terms.facts.push({
    ruleId: feeRule, state: "conflict", evidence: money(before) + " или " + money(after),
  });
  return searchSchema.parse(uncertain);
}

export function changeDemo(base: Search, edit: Edit, input: string, unit: Unit): Search {
  if (edit.kind === "reset") return initialDemo(base.revision);
  const unknown = edit.kind === "fee" && unit === "unknown";
  const percent = edit.kind === "fee" && unit === "percent";
  const text = input.trim();
  if (!unknown && !/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/u.test(text)) {
    throw new Error("Введите целое число без знака и дробной части.");
  }
  const value = Number(text.replace(/\s/g,""));
  if (!unknown && value > (percent ? 1000 : 1_000_000_000)) {
    throw new Error(percent ? "Укажите комиссию до 1 000%." : "Укажите сумму до 1 000 000 000 ₽.");
  }
  if (edit.kind === "limit") {
    if (!value) throw new Error("Бюджет должен быть больше нуля.");
    return searchSchema.parse({ ...base, moveLimit: value });
  }
  if (!base.offers[edit.index]) throw new Error("Квартира не найдена.");
  const offers = base.offers.map((offer, i) => i !== edit.index ? offer : {
    ...offer, terms: { ...offer.terms, facts: offer.terms.facts.filter(f => f.ruleId !== feeRule), costs: { ...offer.terms.costs,
      commission: unknown ? null : value, commissionPercent: percent } },
  });
  return searchSchema.parse({ ...base, offers });
}

export function compareDemo(search: Search, months: number) {
  if (!Number.isInteger(months) || months < 1 || months > 120 || search.moveLimit === null)
    throw new Error("Проверьте срок и бюджет на въезд.");
  const limit = search.moveLimit;
  const rows = search.offers.map(offer => assess(search, offer));
  const { best, next, delta } = comparePeriod(search, rows, months);
  const cards = rows.map(row => {
    const { entry, entryIncomplete } = budgetPosition(search, row);
    const spent = periodCost(row, months);
    const difference = limit - entry;
    const winner = row === best;
    const status: "over" | "unknown" | "best" | "fits" =
      difference < 0 ? "over" : entryIncomplete ? "unknown" : winner ? "best" : "fits";
    return { row, entry, entryIncomplete, difference, status, winner, spent, dispute: disputedFee(row.offer),
      lowerBound: spent ?? (row.total ?? row.offer.terms.costs.price) * months + (row.commission ?? 0) + (row.offer.terms.costs.extra ?? 0) };
  });
  const winner = cards.find(c => c.winner);
  const ask = cards.find(c => c.dispute && c.difference >= 0) ??
    cards.find(c => c.entryIncomplete && c.difference >= 0) ?? winner ??
    cards.reduce((a,b) => a.entry <= b.entry ? a : b);
  const title = ask.row.offer.title;
  const question = ask.dispute
    ? "Здравствуйте! По квартире у метро «" + title + "» у меня две разные суммы комиссии. Сколько нужно заплатить — " + ask.dispute + "? Какая сумма войдёт в договор?"
    : ask.entryIncomplete
    ? "Здравствуйте! Подскажите, какая комиссия за квартиру у метро «" + title + "» в рублях? Есть ли другие платежи при въезде, кроме первого месяца и залога?"
    : "Здравствуйте! Правильно понимаю, что за квартиру у метро «" + title + "» при въезде нужно " +
      money(ask.entry) + ", из них " + money(ask.row.deposit!) + " — возвратный залог? При каких условиях он возвращается полностью?";
  return { cards, winner, runnerUp: next?.offer.title, delta, ask, question };
}
