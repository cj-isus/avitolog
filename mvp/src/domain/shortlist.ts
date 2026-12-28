import type { Search } from "./purchase.ts";
import { byChoice, periodCost, type Decision } from "./decision.ts";
import { describeRoute } from "./room-policy.ts";
import { money } from "../lib/presentation.ts";

export function nameOf(row: Decision) {
  return [row.offer.title, row.offer.location].filter(Boolean).join(" · ");
}

export function comparePeriod(search: Search, list: Decision[], months: number) {
  const rent = search.kind === "rent";
  const byValue = (row: Decision) => rent ? periodCost(row, months) : row.total;
  const eligible = list.filter(row => row.ready);
  const byPeriod = eligible.toSorted((a, b) => byValue(a)! - byValue(b)! || a.due! - b.due!);
  const best = byPeriod[0];
  const preferred = search.room ? eligible.toSorted(byChoice)[0] : best;
  const next = byPeriod[1];
  const delta = best && next ? byValue(next)! - byValue(best)! : 0;
  const cheapestEntry = eligible.toSorted((a, b) => a.due! - b.due!)[0];
  const lessCash = best && cheapestEntry && best.due! > cheapestEntry.due!
    ? { row: cheapestEntry, difference: best.due! - cheapestEntry.due! } : null;
  let crossover: { lowRent: Decision; lowFees: Decision; fromMonth: number } | null = null;
  if (rent && eligible.length > 1) {
    const lowRent = eligible.toSorted((a, b) => a.total! - b.total! || periodCost(a, 1)! - periodCost(b, 1)!)[0]!;
    const lowFees = eligible.toSorted((a, b) => periodCost(a, 1)! - periodCost(b, 1)! || a.total! - b.total!)[0]!;
    const saving = lowFees.total! - lowRent.total!;
    const upfront = periodCost(lowRent, 1)! - periodCost(lowFees, 1)! + saving;
    if (saving > 0 && upfront > saving) {
      // Only a pairwise statement: other offers can be best in between.
      crossover = { lowRent, lowFees, fromMonth: Math.floor(upfront / saving) + 1 };
    }
  }
  return { rent, best, next, byPeriod, delta, lessCash, crossover, byValue, preferred };
}

// Export only the fields shown to the user. Seller details, messages, private
// notes, budget ceilings and evidence never belong in the short version.
export function shortText(search: Search, list: Decision[], months: number, links: boolean) {
  const { rent, best, byPeriod, delta, lessCash, crossover, byValue, preferred } = comparePeriod(search, list, months);
  const lines = [
    search.title + (search.example ? " · учебный пример" : ""),
    `Проверено вариантов — ${list.length}. Подходят по указанным условиям — ${byPeriod.length}.`,
  ];
  if (best) {
    if (search.room && preferred?.route) {
      lines.push("", `По времени в пути — ${nameOf(preferred)} · ${describeRoute(preferred.route)}.`);
      lines.push(`Самый дешёвый за ${months} мес. — ${nameOf(best)} · ${money(byValue(best)!)}.`);
    } else lines.push("", `Мой выбор — ${nameOf(best)}.`);
    if (delta > 0) lines.push(`Дешевле следующего подходящего варианта на ${money(delta)}${rent ? " за выбранный срок" : ""}.`);
    if (rent && lessCash) lines.push(`При въезде ${nameOf(lessCash.row)} потребует на ${money(lessCash.difference)} меньше.`);
    if (crossover) lines.push(`С ${crossover.fromMonth}-го месяца ${nameOf(crossover.lowRent)} дешевле, чем ${nameOf(crossover.lowFees)}.`);
    lines.push("", "Подходящие варианты");
    const ordered = search.room ? byPeriod.toSorted(byChoice) : byPeriod;
    for (const [i, row] of ordered.slice(0, 5).entries()) {
      lines.push(`${i + 1}. ${nameOf(row)}` + (row.route ? " · " + describeRoute(row.route) : ""),
        rent ? `${money(row.total!)} в месяц · ${money(row.due!)} при въезде · ${money(byValue(row)!)} за ${months} мес.` :
          `${money(row.total!)} со всеми расходами`,
        row.status === "confirmed" ? "Сумма подтверждена продавцом." : "По указанным условиям, требуется подтверждение продавца.");
      if (links && row.offer.source) lines.push(row.offer.source);
    }
    if (byPeriod.length > 5) lines.push(`И ещё ${byPeriod.length - 5} подходящих вариантов.`);
  } else lines.push("", "Пока нет варианта с проверенными обязательными условиями в бюджете.");
  const exception = list.filter(row => row.status === "review");
  if (exception.length) {
    lines.push("", "Отдельно · дороже основного бюджета");
    for (const row of exception.slice(0, 3)) {
      lines.push(`• ${nameOf(row)} · ${describeRoute(row.route)} · ${money(row.total!)} в месяц · ${money(row.due!)} при въезде.`);
      if (links && row.offer.source) lines.push(row.offer.source);
    }
  }
  const verify = list.filter(row => ["verify", "counter", "route", "terms", "source", "history"].includes(row.status));
  if (verify.length) {
    lines.push("", "Что осталось уточнить");
    for (const row of verify.slice(0, 3)) {
      const needs = row.status === "history" ? "сверить прежнюю переписку" :
        row.status === "route" ? "проверить дорогу" : row.status === "source" ? "сверить ссылку" :
        row.status === "counter" || row.status === "terms" ? "подтвердить итоговую сумму" : [...row.missing, ...row.unknown.map(r => r.label)].join(", ");
      lines.push(`• ${nameOf(row)} — ${needs}.`);
      if (links && row.offer.source) lines.push(row.offer.source);
    }
  }
  if (rent) lines.push("", "В расходах за срок учтены комиссия и разовые доплаты. Возвратный залог входит только в сумму при въезде.");
  return lines.join("\n");
}
