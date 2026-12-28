import type { Commute, Offer, RoomPolicy, Rule, SearchBrief } from "./purchase.ts";
import { money } from "../lib/presentation.ts";

export function defaultRoom(): RoomPolicy {
  return { tenant: "unspecified", destination: "", listingLimit: null, reviewLimit: null, longTerm: true };
}

export function refusesChat(text: string) {
  return /(?:только звон(?:ки|ить|ите)|только по телефону|(?:на )?(?:сообщения|смс|чат) не (?:читаю|смотрю|отвечаю)|переписку не веду|не беспокоить меня|не (?:писать|пишите) (?:в (?:этот )?чат|сюда|в сообщения)(?!\p{L}))/iu.test(text);
}

export function checkedRoute(search: SearchBrief, offer: Offer) {
  const route = offer.commute;
  if (!search.room?.destination || !route || !route.evidence.trim()) return null;
  if (route.destination !== search.room.destination || route.origin !== offer.location.trim()) return null;
  return route;
}

export function describeRoute(route: Commute | null) {
  return route ? `${route.minutes} мин ${route.mode === "walk" ? "пешком" : "на транспорте"}` : "Маршрут не проверен";
}

export function byRoute(a: { route: Commute | null }, b: { route: Commute | null }) {
  const group = (route: Commute | null) => !route ? 2 : route.mode === "walk" ? 0 : 1;
  return group(a.route) - group(b.route) || (a.route?.minutes ?? 0) - (b.route?.minutes ?? 0);
}

export function roomGreeting(offer: Offer, room: RoomPolicy) {
  if (offer.history.some(event => event.actor !== "edit" && !event.fromArchive)) return "";
  return "Здравствуйте! Ищу комнату для себя" + (room.longTerm ? " на долгий срок. " : ". ");
}

export function roomConfirmation(monthly: number, entry: number) {
  return `Верно, что ${money(monthly)} в месяц уже с водой, светом и всеми коммунальными платежами, а при въезде всего ${money(entry)}, включая первый месяц, залог и комиссию?`;
}

// A repeat after an incomplete answer should not turn into a message loop.
export function askedAlready(offer: Offer, text: string) {
  const normalize = (s: string) => s.replace(/^Здравствуйте! (?:Ищу комнату для себя(?: на долгий срок)?\. )?/u, "").trim();
  return offer.history.some(event => !event.fromArchive && event.actor === "buyer" && normalize(text) === normalize(event.text));
}

export const closedRoomQuestions = {
  "room-available": "Комната ещё свободна?",
  "room-private": "Комната отдельная, без подселения?",
  "room-term": "Можно снять на длительный срок?",
  man: "Одному парню сдадите?",
  woman: "Одной девушке сдадите?",
} as const;

export function singleRoomQuestion(offer: Offer, room: RoomPolicy) {
  const last = offer.history.at(-1);
  if (!last || last.actor !== "buyer" || last.fromArchive || last.proposal || offer.archived || offer.noContact) return;
  const text = last.text.replace(/^Здравствуйте! (?:Ищу комнату для себя(?: на долгий срок)?\. )?/u, "");
  for (const [id, question] of Object.entries(closedRoomQuestions)) {
    if (text !== question) continue;
    if (id === "man" || id === "woman") return room.tenant === id ? "room-tenant" : undefined;
    if (id === "room-term" && !room.longTerm) return;
    return id;
  }
}

type RoomFacts = { offer: Offer; unknown: Rule[]; fees: string[]; overBy: number; dueOverBy: number };
export function roomQuestions(search: SearchBrief, row: RoomFacts) {
  const room = search.room!;
  const { offer, unknown } = row;
  const { costs, fixed } = offer.terms;
  const ids = new Set(unknown.map(r => r.id));
  const questions: string[] = [];
  const conflictingMeters = costs.service === null && costs.price > 0 &&
    /вс[её] включено/iu.test(offer.description) &&
    /(?:кроме|без|плюс|\+)\s*сч[её]тчик|сч[её]тчики отдельно/iu.test(offer.description);
  const askMeters = conflictingMeters && !offer.history.some(e=>e.actor==="buyer" && !e.fromArchive);
  if (askMeters) {
    questions.push(`В ${money(costs.price)} входят вода и свет по счётчикам или за них нужно платить отдельно?`);
  }
  if (ids.has("room-available")) questions.push(closedRoomQuestions["room-available"]);
  if (ids.has("room-tenant") && room.tenant !== "unspecified") questions.push(closedRoomQuestions[room.tenant]);
  if (ids.has("room-private")) questions.push(closedRoomQuestions["room-private"]);
  if (ids.has("room-term")) questions.push(closedRoomQuestions["room-term"]);
  const feeTerms: string[] = [];
  for (const [k, label, limit] of [["deposit", "залог", search.depositLimitPct], ["commission", "комиссию", search.commissionLimitPct]] as const) {
    if (limit == null || costs[k] == null) continue;
    const tooHigh = costs[`${k}Percent`]
      ? costs[k]! > limit : costs[k]! > Math.ceil(costs.price * limit / 100);
    if (tooHigh) feeTerms.push(limit ? `снизить ${label} до ${limit}% от ставки` : `убрать ${label}`);
  }
  if (feeTerms.length && !fixed) questions.splice(2, 0, "Можно " + feeTerms.join(" и ") + "?");
  if (costs.service === null && !askMeters) {
    const asked = offer.history.some(event => !event.fromArchive && event.actor === "buyer" && /водой и светом/iu.test(event.text));
    questions.push(asked ? "Можно зафиксировать полную сумму в месяц вместе со счётчиками? Какая получится?" :
      "Сколько в месяц вместе с коммуналкой, водой и светом?");
  }
  if (costs.deposit === null && costs.commission === null) questions.push("Какой залог и есть ли комиссия?");
  else if (costs.deposit === null) questions.push("Какой нужен залог?");
  else if (costs.commission === null) questions.push("Есть ли комиссия и сколько?");
  if (costs.extra === null) questions.push("Есть ещё разовые платежи при въезде?");
  for (const rule of unknown.filter(r => !r.id.startsWith("room-"))) {
    if (room.destination && rule.label.toLocaleLowerCase("ru").includes(room.destination.toLocaleLowerCase("ru")) ||
      /(?:\+?7|8)[ ()\d-]{10,}|\S+@\S+|https?:\/\//iu.test(rule.label)) continue;
    questions.push(rule.label.replace(/[.?]+$/u, "") + "?");
  }
  if (!questions.length) return "";
  // Keep the first exchange short. Resolve the next missing facts only after
  // receiving a reply. Neither a private destination nor a limit is a fact.
  const draft = roomGreeting(offer, room) + questions.slice(0, 3).join(" ");
  const last = offer.history.at(-1);
  const previous = offer.history.at(-2);
  if (last?.actor === "seller" && !last.fromArchive && /^(?:да|верно|ага)[.! ]*$/iu.test(last.text) &&
      previous?.actor === "buyer" && !previous.fromArchive && previous.text.split("?").length > 2) {
    return questions.find(q => Object.values(closedRoomQuestions).some(item => item === q) && !askedAlready(offer, q)) ?? "";
  }
  return askedAlready(offer, draft) ? "" : draft;
}

export function roomProposal(search: SearchBrief, offer: Offer, price: number) {
  const monthly = offer.terms.costs.service;
  if (!search.room || monthly == null || price + monthly > search.budget) return "";
  const summary = monthly ? `${money(price)} за аренду плюс ${money(monthly)} за коммунальные услуги со светом, всего ${money(price + monthly)} в месяц` :
    `${money(price)} в месяц со всеми коммунальными платежами, включая свет`;
  return roomGreeting(offer, search.room) + "Рассмотрите " + summary + " при остальных условиях из объявления?";
}
