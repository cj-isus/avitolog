import { money } from "../lib/presentation.ts";
import { contactWarning } from "./contact-index.ts";
import { askingStatistics } from "./evaluation.ts";
import { avitoSource } from "./listing.ts";
import { askedAlready, byRoute, checkedRoute, describeRoute, roomConfirmation, roomProposal, roomQuestions } from "./room-policy.ts";
import { factFor, type Costs, type Offer, type SearchBrief, type SearchKind, type Search } from "./purchase.ts";

export function chargeInRubles(value: number | null, percent: boolean, price: number) {
  if (value === null) return null;
  return percent ? Math.ceil(price * value / 100) : value;
}

export function totals(kind: SearchKind, costs: Costs, price = costs.price) {
  const { service, extra } = costs;
  const rent = kind === "rent";
  const deposit = rent ? chargeInRubles(costs.deposit, costs.depositPercent, price) : 0;
  const commission = rent ? chargeInRubles(costs.commission, costs.commissionPercent, price) : 0;
  const monthly = service === null ? null : price + service;
  const due = monthly === null || extra === null || deposit === null || commission === null
    ? null : monthly + extra + deposit + commission;
  return { total: rent ? monthly : due, due, commission, deposit };
}

function inBudget(brief: SearchBrief, costs: Costs, price = costs.price) {
  const { total, due } = totals(brief.kind, costs, price);
  return total !== null && total <= brief.budget && due !== null &&
    (brief.kind !== "rent" || brief.moveLimit === null || due <= brief.moveLimit);
}

export function feeLimits(brief: SearchBrief, costs: Costs, price = costs.price) {
  if (brief.kind !== "rent") return [];
  const { deposit, commission } = totals(brief.kind, costs, price);
  const issues: string[] = [];
  for (const [label, fee, limit] of [
    ["Залог", deposit, brief.depositLimitPct], ["Комиссия", commission, brief.commissionLimitPct],
  ] as const) {
    if (fee !== null && limit != null && fee > Math.ceil(price * limit / 100)) {
      issues.push(`${label} — максимум ${limit}% от ставки (${money(Math.ceil(price * limit / 100))})`);
    }
  }
  return issues;
}

export function affordable(brief: SearchBrief, costs: Costs, price = costs.price, individualLimit?: number | null) {
  return inBudget(brief, costs, price) && !feeLimits(brief, costs, price).length &&
    (individualLimit == null || price <= individualLimit);
}

// Deposits and commissions may be percentages of the negotiated rent. Search
// integer rubles under both limits, including the rounding of each charge.
export function priceCeiling(brief: SearchBrief, costs: Costs, individualLimit?: number | null) {
  if (totals(brief.kind, costs).due === null) return null;
  let low = 0;
  let high = Math.min(brief.budget, individualLimit ?? Infinity);
  while (low < high) {
    const price = Math.ceil((low + high) / 2);
    if (inBudget(brief, costs, price)) low = price;
    else high = price - 1;
  }
  return feeLimits(brief, costs, low).length ? 0 : low;
}

const labels = {
  ready: "Подходит", confirmed: "Подтверждено", verify: "Уточнить", bargain: "Торг",
  route: "Проверить путь", review: "Отдельно", terms: "Сверить итог", source: "Проверить ссылку",
  counter: "Встречная цена", excluded: "Не подходит", over: "Дороже лимита", blocked: "Есть условие",
  history: "Сверить переписку",
} as const;
export type DecisionStatus = keyof typeof labels;
const isGeneralDelivery = (label: string) => /^(?:(?:нужна |есть |возможна )?доставка|с доставкой|наличие доставки)[.?!]?$/iu.test(label.trim());

export function assess(search: SearchBrief, offer: Offer) {
  const { costs, agreement, blocker, fixed } = offer.terms;
  const rent = search.kind === "rent";
  const room = rent ? search.room : undefined;
  const route = checkedRoute(search, offer);
  const values = totals(search.kind, costs);
  const ceiling = priceCeiling(search, costs, offer.priceLimit);
  const fees = feeLimits(search, costs);
  const required = search.rules.filter(rule => rule.required);
  const preferred = search.rules.filter(rule => !rule.required && factFor(offer.terms, rule.id).state === "yes").length;
  const failed = required.filter(rule => factFor(offer.terms, rule.id).state === "no");
  const unknown = required.filter(rule => ["unknown", "conflict"].includes(factFor(offer.terms, rule.id).state));
  const missing: string[] = [];
  if (costs.service === null) missing.push(rent ? "коммунальные платежи" : "доставка");
  if (rent && costs.deposit === null) missing.push("залог");
  if (rent && costs.commission === null) missing.push("комиссия");
  if (costs.extra === null) missing.push("обязательные доплаты");
  const missingLabels = [...unknown.map(rule => rule.label).filter(label => rent || costs.service !== null ||
    !isGeneralDelivery(label)), ...missing];
  const overBy = Math.max(0, (values.total ?? costs.price) - search.budget, costs.price - (offer.priceLimit ?? Infinity));
  const dueOverBy = rent && search.moveLimit !== null ? Math.max(0, (values.due ?? 0) - search.moveLimit) : 0;
  const exceptional = !!room && room.reviewLimit != null && !!route?.shortRoute &&
    values.total != null && values.total > search.budget && values.total <= room.reviewLimit && !dueOverBy &&
    costs.price <= (offer.priceLimit ?? Infinity) && !missingLabels.length && !fees.length && !blocker && !failed.length;
  function decision(status: DecisionStatus, reason: string) {
    return {
      offer, status, label: labels[status], reason, ready: status === "ready" || status === "confirmed",
      preferred, missing, unknown, failed, ceiling, overBy, dueOverBy, fees, route, ...values,
    };
  }
  if (offer.noContact) return decision("excluded", room ? "Переписка с владельцем закрыта." : "Продавец просил больше не писать. Переписка закрыта.");
  const previous = contactWarning(offer);
  if (previous && (blocker || fees.length))
    return decision("blocked", [blocker || fees.join(". ") + ".", previous].join(" "));
  if (previous && offer.roomListing?.watch && !offer.contactMark && !offer.journalContact)
    return decision("blocked", previous);
  if (previous) return decision("history", previous);
  if (room && offer.roomListing?.changedText) return decision("source",
    `Ставка в новой карточке ${money(offer.roomListing.price)}. В подборе была ${money(offer.listedPrice)}. Сверьте условия, прежде чем продолжать.`);
  if (room?.listingLimit != null && (offer.listedPrice || costs.price) > room.listingLimit) {
    return decision("excluded", `Цена в объявлении выше ${money(room.listingLimit)}. Вне диапазона поиска.`);
  }
  if (room?.onlyAvito && offer.source && !avitoSource(offer.source)) return decision("excluded", "Для этого подбора нужны объявления с Авито.");
  if (failed.length) return decision("excluded", "Не выполнено требование «" + failed[0]!.label + "».");
  if (blocker) return decision("blocked", blocker);
  if (room && fixed && (fees.length || dueOverBy || overBy && !exceptional && (values.total ?? costs.price) > (room.reviewLimit ?? search.budget))) {
    return decision("over", "Условия фиксированы. " + (fees.length ? fees.join(". ") + "." : "Цена превышает лимит."));
  }
  if (room?.onlyAvito && !offer.source) return decision("source", "Добавьте ссылку на само объявление Авито, чтобы не перепутать комнаты и ответы.");
  if (fees.length) return decision("blocked", fees.join(". ") + ".");
  if (room && missingLabels.length && (!fixed || !overBy || route?.shortRoute || !route)) {
    return decision("verify", "Нужно уточнить — " + missingLabels.join(", ") + ".");
  }
  if (exceptional) return decision("review", `${describeRoute(route)}. На ${money(overBy)} в месяц выше бюджета. Требуется ваше отдельное решение.`);
  if (room && fixed && overBy && (values.total ?? costs.price) <= (room.reviewLimit ?? 0) && !dueOverBy && !route) {
    return decision("route", "Цена выше обычного бюджета. Сначала проверьте весь маршрут и отметьте, достаточно ли он короткий для отдельного рассмотрения.");
  }
  if (fixed && (overBy || dueOverBy)) {
    return decision("over", `Цена фиксирована. ${dueOverBy ? "При въезде" : "По цене"} превышение на ${money(dueOverBy || overBy)}.`);
  }
  if (missingLabels.length) return decision("verify", "Нужно уточнить — " + missingLabels.join(", ") + ".");
  if (ceiling === 0) {
    const baseLimit = search.budget - (costs.service ?? 0);
    if (room && !fixed && baseLimit > 0 && feeLimits(search, costs, baseLimit).length) {
      return decision("blocked", "При снижении ставки залог или комиссия превысят заданную долю. Уточните, готовы ли их уменьшить.");
    }
    return decision("over", "Обязательные расходы уже исчерпали бюджет.");
  }
  if (ceiling !== null && costs.price > ceiling) {
    return decision("bargain", `Чтобы уложиться в бюджет, нужно снизить ${rent ? "ставку" : "цену"} на ${money(costs.price - ceiling)}.`);
  }
  if (agreement === "counter") return decision("counter", "Встречная цена в бюджете. Запросите подтверждение полной суммы.");
  if (room && agreement !== "confirmed") return decision("terms", "По данным объявления условия подходят. Уточните полную сумму в месяц и при въезде.");
  if (room?.destination && !route) return decision("route", "Условия подтверждены. Для сравнения нужна дорога от дома до входа, включая переходы.");
  if (agreement === "confirmed") return decision("confirmed", "Продавец подтвердил условия. Обязательные требования выполнены.");
  return decision("ready", "По указанным условиям вариант укладывается в бюджет.");
}

export type Decision = ReturnType<typeof assess>;

// Count known charges without promoting a lower bound to the final amount.
// The deposit must be available on move-in, but is not a monthly expense.
export function budgetPosition(search: SearchBrief, row: Decision) {
  const { price, service, extra } = row.offer.terms.costs;
  const rent = search.kind === "rent";
  const amount = row.total ?? (price + (service ?? 0) + (rent ? 0 : (extra ?? 0)));
  const entry = row.due ?? (amount + (rent ? (row.commission ?? 0) + (row.deposit ?? 0) + (extra ?? 0) : 0));
  return { amount, entry, difference: search.budget - amount, incomplete: row.total == null, entryIncomplete: row.due == null };
}

// Money spent for the chosen period, assuming the security deposit returns
// in full. Cash required on day one is still checked separately.
export function periodCost(row: Decision, months: number) {
  const { extra } = row.offer.terms.costs;
  if (!Number.isInteger(months) || months < 1 || months > 120 || row.total === null ||
      row.commission === null || extra === null) return null;
  return row.total * months + row.commission + extra;
}

const order: Record<DecisionStatus, number> = {
  ready: 0, confirmed: 0, counter: 1, verify: 2, bargain: 3, blocked: 4, over: 5, excluded: 6,
  route: 1, terms: 1, review: 1,
  source: 2, history: 5,
};
export function byChoice(a: Decision, b: Decision) {
  return order[a.status] - order[b.status] ||
    byRoute(a, b) ||
    (a.total ?? a.offer.terms.costs.price) - (b.total ?? b.offer.terms.costs.price) ||
    (a.due ?? Infinity) - (b.due ?? Infinity) ||
    b.preferred - a.preferred ||
    Number(b.status === "confirmed") - Number(a.status === "confirmed");
}

export function evaluateSearch(search: Search) {
  const ranked = search.offers.filter(offer => !offer.archived).map(offer => assess(search, offer)).sort(byChoice);
  const best = ranked.find(row => row.ready);
  return { ranked, best };
}

export function askingMarket(search: Search, target: Offer) {
  const group = target.comparisonGroup.trim().toLocaleLowerCase("ru");
  const other = search.offers.filter(offer =>
    group && offer.id !== target.id && !offer.archived && !offer.noContact &&
    !!offer.listedBundled === !!target.terms.costs.bundled &&
    offer.comparisonGroup.trim().toLocaleLowerCase("ru") === group
  );
  return askingStatistics(other.map(offer => ({ id: offer.id, askingPrice: offer.listedPrice })));
}

function greeting(offer: Offer) {
  return offer.history.some(event => event.actor === "buyer" || event.actor === "seller") ? "" : "Здравствуйте! ";
}

export function propose(search: Search, offer: Offer, value: number) {
  if (search.room) return roomProposal(search, offer, value);
  return greeting(offer) + (search.kind === "rent"
    ? `Готовы рассмотреть ${money(value)} в месяц за аренду при остальных условиях из объявления?`
    : offer.terms.costs.bundled ? `Рассмотрите ${money(value)} за всё вместе с доставкой?`
      : `Рассмотрите ${money(value)} за товар при тех же условиях получения?`);
}

export function questions(search: Search, row: Decision) {
  if (search.room) return roomQuestions(search, row);
  const { costs } = row.offer.terms;
  const rent = search.kind === "rent";
  const pending = row.unknown.map(rule => rule.label.trim().replace(/[.?]+$/u, ""))
    .filter(label => rent || costs.service !== null || !isGeneralDelivery(label));
  const asks: string[] = [];
  for (const label of pending) {
    if (/^можно с /iu.test(label)) asks.push("Можно ли с " + label.slice(8) + "?");
    else if (/^до метро (?:≤|до|не больше|не более)/iu.test(label)) asks.push("Сколько минут идти пешком до метро?");
    else if (/^комната ещё свободна$/iu.test(label)) asks.push("Комната ещё свободна?");
    else if (/^можно снять надолго$/iu.test(label)) asks.push("Рассматриваете долгосрочную аренду?");
    else if (/^без пятен$/iu.test(label)) asks.push("Есть ли пятна на обивке?");
    else asks.push(label + "?");
  }
  if (costs.service === null) asks.push(rent ? "Сколько в месяц выходит за коммунальные услуги вместе со счётчиками?" :
    "Возможна доставка и сколько она будет стоить?");
  if (rent && costs.deposit === null && costs.commission === null) asks.push("Какие залог и комиссия при въезде?");
  else if (rent && costs.deposit === null) asks.push("Какой нужен залог?");
  else if (rent && costs.commission === null) asks.push("Есть ли комиссия и сколько она составляет?");
  if (costs.extra === null) asks.push("Есть ещё обязательные разовые доплаты? Если да, сколько?");
  return greeting(row.offer) + asks.slice(0, 5).join(" ");
}

export function offerPlan(search: Search, row: Decision, ranked: Decision[]) {
  const { offer, ceiling } = row;
  const { costs, fixed } = offer.terms;
  const market = askingMarket(search, offer);
  const other = ranked.find(r => r.ready && r.offer.id !== offer.id);
  const recurring = search.kind === "rent";
  const expenses = row.total === null ? null : row.total - costs.price;
  const betterAt = other?.total == null || expenses === null ? null : other.total - expenses - 1;
  const faster = search.room && other && byRoute(row, other) < 0;
  const target = ceiling == null ? null : Math.min(ceiling, faster ? Infinity : betterAt ?? Infinity, costs.price - 1);
  const active = !fixed && !offer.archived && ["ready", "bargain", "counter", "terms", "review"].includes(row.status);
  const previous = offer.history.findLast(event => event.actor === "buyer" && event.proposal && !event.fromArchive);
  const lastBid = previous && !!previous.proposalBundled === !!costs.bundled ? previous.proposal! : null;
  const step = costs.price >= 100_000 ? 1000 : costs.price >= 10_000 ? 500 : costs.price >= 1000 ? 100 : 1;
  const limit = target ?? 0;
  const midpoint = lastBid === null ? null : (lastBid + costs.price) / 2;
  const anchor = midpoint === null ? Math.min(costs.price * 0.95, market.median ?? Infinity, limit)
    : Math.min(midpoint, limit);
  const round = anchor < step * 10 ? Math.max(1, step / 10) : step;
  const rounded = Math.floor(anchor / round) * round;
  const reserve = lastBid === null && rounded === ceiling && rounded - round >= costs.price * 0.75 &&
    !feeLimits(search, costs, rounded - round).length ? round : 0;
  const candidate = lastBid !== null && rounded <= lastBid ? Math.floor(anchor) : rounded - reserve;
  const exhausted = active && lastBid !== null && (candidate <= lastBid || lastBid >= costs.price);
  // Avoid recommending implausibly low opening bids. Show the real price
  // ceiling and the required discount so the buyer can decide independently.
  const steep = active && !exhausted && target !== null && (candidate < costs.price * 0.75 || candidate < 1);
  const feeConflict = active && !steep && feeLimits(search, costs, candidate).length > 0;
  const opening = active && target !== null && !steep && !feeConflict && !exhausted ? candidate : null;
  const estimate = opening === null ? null : totals(search.kind, costs, opening);
  const hello = greeting(offer);
  const confirmation = row.total !== null && row.due !== null ? hello + (search.room
    ? roomConfirmation(row.total, row.due)
    : recurring
    ? `Верно, что с коммунальными платежами будет ${money(row.total)} в месяц, а при въезде вместе с залогом и комиссией — ${money(row.due)}?`
    : `Уточню итог: за товар со всеми обязательными расходами получается ${money(row.total)}. Подтверждаете?`) : "";
  const offerText = opening === null ? "" : propose(search, offer, opening);
  let draft = "";
  let action = "";
  if (offer.archived || offer.noContact || contactWarning(offer) || search.room && ["over", "excluded", "source", "route"].includes(row.status)) {
    // Excluded sellers must not get an actionable draft even when imported.
  } else if (row.status === "verify") {
    action = "Уточнить условия";
    draft = questions(search, row);
  } else if (search.room && row.status === "blocked") {
    action = "Уточнить условия въезда";
    if (!offer.terms.blocker && !fixed) draft = row.fees.length ? roomQuestions(search, row) :
      hello + "Если договоримся о меньшей ставке, получится уменьшить и платежи при въезде пропорционально ставке?";
  } else if (row.status === "blocked") {
    action = "Проверить ограничение";
    draft = hello + (row.fees.length ? "Можно ли уменьшить " +
      [row.fees.some(fee => fee.startsWith("Залог")) && "залог", row.fees.some(fee => fee.startsWith("Комиссия")) && "комиссию"].filter(Boolean).join(" и ") +
      " при сохранении остальных условий?" : "Подскажите, какие условия сейчас действуют? Можете подтвердить полную сумму со всеми расходами?");
  } else if (row.status === "counter" && (opening === null || !other || row.total! <= other.total! || faster) ||
      row.status === "terms" && opening === null ||
      row.status === "ready" && (fixed || steep || exhausted)) {
    action = "Подтвердить сумму";
    draft = confirmation;
  } else if (opening !== null) {
    action = lastBid === null ? "Предложить свою цену" : "Ответить встречной ценой";
    draft = offerText;
  } else if (feeConflict) {
    action = "Уточнить доплаты";
    draft = hello + "При снижении ставки можно будет пропорционально уменьшить залог и комиссию?";
  } else if (steep) {
    action = "Узнать предел торга";
    draft = hello + "Подскажите, какую минимальную цену вы готовы рассмотреть при тех же условиях?";
  } else if (row.status === "confirmed") {
    action = recurring ? "Договориться о просмотре" : "Проверить перед покупкой";
    draft = recurring ? "Когда удобно приехать на просмотр и сверить условия договора?" :
      "Подскажите, пожалуйста, как можно проверить состояние и комплектность перед оплатой?";
  }
  if (search.room && draft && askedAlready(offer, draft)) draft = "";
  return { market, other, betterAt, opening, estimate, target, draft, action, steep, feeConflict, offerText, exhausted, lastBid, reserve,
    confirmation: offer.noContact || offer.archived ? "" : confirmation };
}

export function describeLead(search: Search, best: Decision, ranked: Decision[]) {
  const next = ranked.find(row => row.ready && row.offer.id !== best.offer.id);
  const delta = next?.total != null && best.total != null ? next.total - best.total : 0;
  if (search.room && best.route) {
    const diff = delta === 0 ? "" : ` На ${money(Math.abs(delta))} в месяц ${delta > 0 ? "дешевле" : "дороже"} следующего варианта.`;
    return `${describeRoute(best.route)} до места назначения. Условия подтверждены.${diff}`;
  }
  if (delta > 0) return `На ${money(delta)}${search.kind === "rent" ? " в месяц" : ""} дешевле следующего подходящего варианта.`;
  if (next && next.due && best.due && best.due < next.due) return `При въезде дешевле на ${money(next.due - best.due)} при той же ставке.`;
  return next ? "Минимальная полная цена среди подходящих вариантов." : "Единственный вариант, у которого все обязательные условия известны и выполнены.";
}
