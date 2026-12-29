import { createSearch, newOffer, searchSchema, type Fact, type Offer, type OfferTerms, type Search } from "./purchase.ts";
import { assess, evaluateSearch, offerPlan, totals } from "./decision.ts";
import { money } from "../lib/presentation.ts";

export function shoppingSearch(query: string, budget: number, requirements: string[]) {
  return createSearch({
    kind: "purchase", title: query, query, city: "", budget, moveLimit: null,
    rules: requirements.map(label => label.trim()).filter(Boolean)
      .map((label, index) => ({ id: "r" + index, label, required: true })),
  });
}

export function marketplaceUrl(query: string) {
  const url = new URL("https://www.avito.ru/rossiya");
  url.searchParams.set("q", query.trim());
  return url.href;
}

export function amount(text: string, minimum = 0) {
  const value = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(value))
    throw new Error("Укажите целую сумму в рублях.");
  const result = Number(value.replace(/\s/g, ""));
  if (result < minimum || result > 1_000_000_000) throw new Error("Допустимая сумма от " + minimum + " до 1 млрд рублей.");
  return result;
}

export type OfferInput = {
  title: string; source: string; price: number; delivery: number | null; extra: number | null;
  fixed: boolean; facts: Fact["state"][]; agreement: OfferTerms["agreement"]; reply: string;
};

export function recordOffer(search: Search, data: OfferInput, previous?: Offer) {
  const entry = previous ?? newOffer();
  const reply = data.reply.trim();
  const terms: OfferTerms = {
    ...entry.terms, fixed: data.fixed, agreement: data.agreement,
    costs: {...entry.terms.costs, price: data.price, service: data.delivery, extra: data.extra},
    facts: search.rules.map((rule, i) => ({ruleId: rule.id, state: data.facts[i] ?? "unknown", evidence: ""})),
  };
  // A manually changed price, link or requirement invalidates an old confirmation.
  const sameTerms = previous && previous.source === data.source && previous.title === data.title &&
    JSON.stringify(previous.terms) === JSON.stringify(terms);
  if (data.agreement !== "listing" && !reply && !sameTerms) {
    throw new Error("Добавьте ответ продавца или выберите «По объявлению».");
  }
  if (data.agreement === "confirmed" &&
      (data.delivery === null || data.extra === null || terms.facts.some(f => f.state !== "yes"))) {
    throw new Error("Проверьте доставку, доплаты и требования перед подтверждением.");
  }
  const offer: Offer = {
    ...entry, title: data.title, listedPrice: previous?.listedPrice ?? data.price, source: data.source, terms,
    history: reply ? [...entry.history, {
      id: crypto.randomUUID(), actor: "seller", at: new Date().toISOString(), text: reply, before: previous?.terms,
    }] : entry.history,
  };
  if (previous && !search.offers.some(x => x.id === previous.id)) throw new Error("Объявление уже удалено из подбора.");
  return searchSchema.parse({...search, offers: previous
    ? search.offers.map(x => x.id === previous.id ? offer : x)
    : [...search.offers, offer]});
}

export const scenarios = [
  {
    name: "Ноутбук", query: "Ноутбук для работы", limit: 40000, seller: "Антон",
    requirement: "В ноутбуке 16 ГБ оперативной памяти", missing: "Только 8 ГБ", known: "16 ГБ", short: "16 ГБ памяти",
    titles: ["Ноутбук 14″", "Ноутбук 15″", "Ноутбук 13″"],
    low: 35000, price: 38000, delivery: 1500, counter: 36500, alternative: 38600, shipping: 400,
    reply: "Да, здесь 16 ГБ. Доставка обойдётся в 1 500 ₽.",
  },
  {
    name: "Наушники", query: "Беспроводные наушники", limit: 7500, seller: "Лиза",
    requirement: "Есть активное шумоподавление", missing: "Без шумоподавления", known: "С шумоподавлением", short: "Шумоподавление",
    titles: ["Чёрные", "Синие", "Серебристые"],
    low: 5200, price: 6900, delivery: 700, counter: 6600, alternative: 7350, shipping: 150,
    reply: "Да, шумоподавление работает. За доставку ещё 700 ₽.",
  },
  {
    name: "Фотоаппарат", query: "Камера с объективом", limit: 27000, seller: "Михаил",
    requirement: "Объектив входит в комплект", missing: "Только корпус", known: "С объективом", short: "Нужен объектив",
    titles: ["Зеркальная", "Беззеркальная", "Компактная"],
    low: 22500, price: 26000, delivery: 900, counter: 25000, alternative: 26500, shipping: 0,
    reply: "Да, объектив отдам вместе с камерой. Доставка стоит 900 ₽.",
  },
] as const;
export type Scenario = (typeof scenarios)[number];

// Only this demonstration uses scripted seller replies. It has no network or storage adapter.
export function shoppingStory(item: Scenario) {
  const {price, delivery, counter} = item;
  const start = shoppingSearch(item.query, item.limit, [item.requirement]);
  const make = (index: number, price: number, delivery: number | null, fact: Fact["state"]): OfferInput => ({
    title: item.titles[index]!, source: "", price, delivery, extra: 0, fixed: false, facts: [fact], agreement: "listing", reply: "",
  });
  const first = recordOffer(start, make(0, item.low, 0, "no"));
  const second = recordOffer(first, make(1, price, null, "unknown"));
  const base = recordOffer(second, make(2, item.alternative, item.shipping, "yes"));
  const inspect = (search: Search) => {
    const result = evaluateSearch(search);
    const row = assess(search, search.offers[1]!);
    return {...result, row, plan: offerPlan(search, row, result.ranked)};
  };
  const listed = inspect(base);
  const fresh = recordOffer(base, {...make(1, price, delivery, "yes"), reply: item.reply}, base.offers[1]);
  const answered = inspect(fresh);
  const bid = answered.plan.opening;
  if (!bid || bid >= counter || counter >= price) throw new Error("Проверьте сценарий торга.");
  const counterText = "Могу за " + money(counter) + ". Доставка отдельно.";
  const offer = recordOffer(fresh, {...make(1, counter, delivery, "yes"), agreement: "counter", reply: counterText}, fresh.offers[1]);
  const proposed = inspect(offer);
  const full = totals("purchase", proposed.row.offer.terms.costs).due!;
  const acceptance = "Да, " + money(full) + " вместе с доставкой. Договорились!";
  const agreed = inspect(recordOffer(offer, {...make(1, counter, delivery, "yes"), agreement: "confirmed", reply: acceptance}, offer.offers[1]));
  return {
    steps: [listed, answered, proposed, agreed], bid, full,
    messages: [
      [listed.plan.draft, item.reply],
      ["А за " + money(bid) + " отдадите? Доставку оплачу отдельно.", counterText],
      ["Получается " + money(full) + " с доставкой, всё верно?", acceptance],
    ],
  };
}
