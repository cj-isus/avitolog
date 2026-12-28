import { z } from "zod";
import { cleanSource, createSearch, newOffer, searchSchema, type DealEvent, type Offer, type Rule } from "../domain/purchase.ts";
import { money } from "../lib/presentation.ts";

const positive = z.number().int().positive().max(1_000_000_000);
const fee = positive.or(z.literal(0)).nullish();
const optionalText = z.string().nullish();
const roomBook = z.object({
  criteria: z.object({ monthlyAllInMax: positive, depositMaxPct: fee, commissionMaxPct: fee, longTerm: z.boolean().optional(),
    maxListingPrice: positive.nullish(), city: optionalText }),
  excludedOfferIds: z.array(z.string()).optional(),
  screenedRemovedCurrent: z.array(z.object({ id:z.string().or(z.number()) })).optional(),
  rows: z.array(z.object({
    id: z.string().or(z.number()), source: optionalText, url: z.string(), address: z.string(),
    areaRoom: z.union([z.string(), z.number()]).nullish(), floor: optionalText,
    askingRent: positive, utilities: optionalText, commissionPct: fee, depositRUB: fee, depositTerms: optionalText,
    status: optionalText, commute: optionalText, outreach: optionalText, messageSent: optionalText,
    proposedTerms: optionalText, listedDate: optionalText,
  })).min(1).max(250),
});
const bikeBook = z.object({
  criteria: z.object({
    offerRub: z.tuple([fee, positive]), wheelsInches: positive, minimumFrameInches: positive, heightCm: positive.optional(),
  }),
  contacts: z.array(z.object({
    title: z.string(), url: z.string(), asking: positive, sellerPrice: fee, offer: fee, latestOffer: fee, targetCeiling: fee,
    sellerMinimumFirm: z.boolean().nullish(), message: optionalText, fit: optionalText, latestSellerReply: optionalText,
    reply: optionalText, status: optionalText, negotiationState: optionalText, finalSelectionStatus: optionalText,
    finalSelectionReason: optionalText,
  })).min(1).max(250),
});

function rule(label: string): Rule {
  return { id: crypto.randomUUID(), label, required: true };
}
function entry(actor: DealEvent["actor"], text: string, proposal?: number | null): DealEvent {
  return {
    actor, text: text.trim().slice(0, 8000), at: new Date().toISOString(), fromArchive: true,
    id: crypto.randomUUID(), proposal: proposal || undefined,
  };
}
function note(values: (string | null | undefined)[]) {
  return values.filter(Boolean).join("\n").slice(0, 4000);
}
function link(value: string) {
  const clean = cleanSource(value);
  if (!clean) throw new Error("В журнале есть неподдерживаемая ссылка. Проверьте адреса объявлений.");
  return clean;
}

// Old research notebooks carry summaries as well as messages. Summaries are
// kept as private notes, never repackaged as a seller's exact words.
function rooms(book: z.infer<typeof roomBook>) {
  const { criteria, rows } = book;
  const search = createSearch({
    title: "Комнаты · из журнала", query: "снять комнату" + (criteria.longTerm ? " на длительный срок" : ""),
    city: criteria.city?.slice(0,100) || "", kind: "rent", budget: criteria.monthlyAllInMax, moveLimit: null,
    commissionLimitPct: criteria.commissionMaxPct ?? null, depositLimitPct: criteria.depositMaxPct ?? null,
    room: { tenant:"unspecified", longTerm:!!criteria.longTerm, destination:"", listingLimit:criteria.maxListingPrice ?? null,
      onlyAvito:false, reviewLimit:null },
    rules: [],
  });
  const offers = rows.map((row): Offer => {
    const offer = newOffer();
    const included = /(?:ку|жкх) и сч[её]тчики включены|сч[её]тчики и (?:ку|жкх) включены|вс[её] включено|включены вода, электричество и прочие ку/iu.test(row.utilities ?? "")
      && !/не подтвержден|отдельно|без сч[её]тчик|примерно|кроме|исключая|если|возможно/iu.test(row.utilities ?? "");
    const location = row.address.trim();
    offer.title = ["Комната" + (row.areaRoom ? ` ${row.areaRoom} м²` : ""), row.floor && `этаж ${row.floor}`, row.source].filter(Boolean).join(" · ").slice(0, 240);
    offer.location = location.slice(0, 200);
    offer.source = link(row.url);
    offer.listedPrice = row.askingRent;
    Object.assign(offer.terms.costs, {
      price: row.askingRent, service: included ? 0 : null, deposit: row.depositRUB ?? null, commission: row.commissionPct ?? null,
      commissionPercent: true, extra: null,
    });
    offer.terms.fixed = /без торга|торга нет/iu.test(row.status ?? "");
    offer.archived = !!book.excludedOfferIds?.includes(String(row.id)) ||
      !!book.screenedRemovedCurrent?.some(item => String(item.id) === String(row.id)) ||
      /исключено|объявлени[ея]\s*снят[оы]|сдан[ао]\s*$/iu.test(row.status ?? "");
    const outreach = row.outreach ?? "";
    if (/только\s*(?:показать\s*)?телефон|только звонки/iu.test(outreach)) offer.journalContact = "phone";
    else if (!/(?<!\p{L})не\s*(?:отправ|подтвержд[её]н|удалось)|попытк/iu.test(outreach) &&
      /подтверждена отправка|сообщение подтверждено|отправлено|получен ответ|текст виден в переписке/iu.test(outreach))
      offer.journalContact = "sent";
    offer.description = note([row.utilities, row.depositTerms, row.status, row.listedDate]);
    offer.notes = note([row.commute, row.outreach, row.proposedTerms]);
    if (row.messageSent?.trim()) offer.history.push(entry("buyer", row.messageSent));
    return offer;
  });
  return searchSchema.parse({ ...search, offers });
}

function bikes(book: z.infer<typeof bikeBook>) {
  const { criteria, contacts } = book;
  const search = createSearch({
    title: "Велосипеды · из журнала", query: `велосипед ${criteria.wheelsInches} рама ${criteria.minimumFrameInches}`,
    kind: "purchase", city: "", budget: criteria.offerRub[1], moveLimit: null,
    rules: [rule(`Колёса ${criteria.wheelsInches}″`), rule(`Рама от ${criteria.minimumFrameInches}″`)],
  });
  const offers = contacts.map((row): Offer => {
    const offer = newOffer();
    offer.title = row.title.trim().slice(0, 240);
    offer.source = link(row.url);
    offer.listedPrice = row.asking;
    offer.priceLimit = row.targetCeiling || null;
    offer.terms.costs.price = row.sellerPrice || row.asking;
    offer.terms.fixed = row.sellerMinimumFirm === true;
    if (/^(?:delivered|read|sent)_ui_confirmed/u.test(row.status ?? "")) offer.journalContact = "sent";
    offer.noContact = row.negotiationState === "do_not_contact" || row.status === "seller_opted_out_stop" ||
      /не писать/iu.test(row.finalSelectionStatus ?? "");
    offer.archived = offer.noContact || /^(deleted|stop_|parked_)/u.test(row.negotiationState ?? "") ||
      /исключ[её]н|продан|вне отбора|не отобран|выше потолка/iu.test(row.finalSelectionStatus ?? "");
    offer.description = row.fit?.slice(0, 18_000) ?? "";
    offer.notes = note([row.finalSelectionStatus, row.finalSelectionReason, row.latestSellerReply || row.reply,
      row.latestOffer && row.latestOffer !== row.offer ? "Последнее предложение покупателя — " + money(row.latestOffer) : ""]);
    if (row.message?.trim() && /^(?:delivered|read|sent)_ui_confirmed|^seller_opted_out_stop$/u.test(row.status ?? "")) {
      offer.history.push(entry("buyer", row.message, row.offer));
    }
    if (row.latestSellerReply?.trim() || row.reply?.trim()) {
      offer.history.push(entry("edit", "Сводка переговоров из журнала\n" + (row.latestSellerReply || row.reply)));
    }
    return offer;
  });
  return searchSchema.parse({ ...search, offers });
}

export function importJournal(data: unknown) {
  if (!data || typeof data !== "object" || "schemaVersion" in data) return null;
  if ("rows" in data && "criteria" in data) return rooms(roomBook.parse(data));
  if ("contacts" in data && "criteria" in data) return bikes(bikeBook.parse(data));
  return null;
}
