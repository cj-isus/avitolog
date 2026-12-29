import test from "node:test";
import assert from "node:assert/strict";
import { amount, marketplaceUrl, recordOffer, scenarios, shoppingSearch, shoppingStory, type OfferInput } from "../src/domain/shopping.ts";
import { evaluateSearch, offerPlan } from "../src/domain/decision.ts";

for (const item of scenarios) {
  test("Покупка • " + item.name + " от открытого вопроса до подтверждения", () => {
    const {steps, messages, bid, full} = shoppingStory(item);
    assert.deepEqual(steps.map(x => x.row.status), ["verify", item.price + item.delivery > item.limit ? "bargain" : "ready", "counter", "confirmed"]);
    assert.equal(steps[0]!.row.total, null);
    assert.match(messages[0]![0]!, /доставк/);
    assert.equal(steps[1]!.row.total, item.price + item.delivery);
    assert.ok(bid + item.delivery <= item.limit);
    assert.equal(steps[2]!.best?.offer.title, item.titles[2]);
    assert.equal(steps[3]!.best?.offer.title, item.titles[1]);
    assert.equal(full, item.counter + item.delivery);
    assert.ok(full < item.alternative + item.shipping);
  });
}

const spec: OfferInput = {
  title: "Письменный стол", source: "https://example.com/id", price: 9800, delivery: 600, extra: 100, facts: ["yes"],
  fixed: false, agreement: "listing", reply: "",
};
const empty = () => shoppingSearch("Стол", 10000, ["Ширина 120 см"]);

test("Рабочая область • полная цена, ограничения и отсутствие самовольного подтверждения", () => {
  const search = recordOffer(empty(), spec);
  const {ranked} = evaluateSearch(search);
  const target = ranked[0]!;
  assert.equal(target.total, 10500);
  assert.equal(target.ceiling, 9300);
  assert.ok(offerPlan(search, target, ranked).opening! <= target.ceiling!);
  assert.throws(() => recordOffer(search, {...spec, agreement:"confirmed"}, search.offers[0]));
  assert.throws(() => recordOffer(search, {...spec, agreement:"confirmed", delivery:null, reply:"ок"}, search.offers[0]));
  const confirmed = recordOffer(search, {...spec, agreement:"confirmed", price:9000, reply:"Да, подтверждаю"}, search.offers[0]);
  assert.equal(evaluateSearch(confirmed).best?.total,9700);
  assert.equal(confirmed.offers[0]!.listedPrice, 9800);
  assert.throws(() => recordOffer(confirmed, {...spec, price:9100, agreement:"confirmed"}, confirmed.offers[0]));
  assert.throws(() => recordOffer(search, spec));
});

test("Рабочая область • не торгуется при отказе, не выбирает неподтверждённые условия", () => {
  for (const data of [{fixed:true}, {delivery:null}, {facts:["conflict"] as const}, {facts:["no"] as const}]) {
    const search = recordOffer(empty(), {...spec, ...data, facts:[...("facts" in data && data.facts ? data.facts : spec.facts)]});
    const {ranked, best} = evaluateSearch(search);
    assert.equal(best, undefined);
    assert.equal(offerPlan(search, ranked[0]!, ranked).opening,null);
  }
});
test("Поиск • ссылка не содержит личные условия и правильно экранирует запрос", () => {
  const query = "Плёнка 36 × 24 & фильтр + чехол";
  const link = new URL(marketplaceUrl(query));
  assert.equal(link.origin, "https://www.avito.ru");
  assert.deepEqual([...link.searchParams], [["q", query]]);
  assert.equal(amount("40 000",1),40000);
  for (const raw of ["", "-2", "1e5", "0", "1000000001", "2 5"]) assert.throws(() => amount(raw, 1));
});
