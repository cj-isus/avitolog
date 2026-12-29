import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { initialDemo, changeDemo, compareDemo, markDisputed } from "../src/domain/rent-demo.ts";
import { readDemo, saveDemo } from "../src/data/rent-demo.ts";
import { listSearches, saveSearch, SearchConflict } from "../src/data/purchases.ts";
import { WorkspaceDB } from "../src/data/workspace-db.ts";

const fee = {kind: "fee", index: 2} as const;
const reset = {kind: "reset"} as const;
const limit = {kind: "limit"} as const;

test("Демо аренды • въезд, залог и расходы за год при неполной комиссии", ()=>{
  const result = compareDemo(initialDemo(),12);
  assert.deepEqual(result.cards.map(c=>[c.entry,c.status,c.row.deposit,c.spent,c.lowerBound]),[
    [130000,"over",52000,650000,650000],
    [120000,"best",60000,720000,720000],
    [96000,"unknown",48000,null,576000],
  ]);
  assert.equal(result.winner?.row.offer.id, "park");
  assert.match(result.question,/комиссия.*Сокол/);
});

test("Демо аренды • одинаковый платёж на въезд, выбор меняется со сроком", ()=>{
  const base = initialDemo();
  const next = changeDemo(base,fee,"50","percent");
  const year = compareDemo(next,12);
  assert.equal(year.winner?.entry,120000);
  assert.equal(year.winner?.row.offer.id,"river");
  assert.equal(year.winner?.spent,600000);
  assert.equal(year.delta,120000);
  assert.equal(compareDemo(next,1).winner?.row.offer.id,"park");
  assert.equal(compareDemo(changeDemo(next,fee,"100","percent"),12).winner?.row.offer.id,"park");
  assert.equal(compareDemo(base,12).cards[2]?.status,"unknown");
});

test("Демо аренды • граница бюджета, нулевая и неизвестная комиссия", ()=>{
  const base = initialDemo();
  const exact = changeDemo(base,fee,"29 000","rubles");
  assert.equal(compareDemo(exact,12).winner?.difference,0);
  assert.equal(compareDemo(changeDemo(exact,fee,"29 001","rubles"),12).cards[2]?.status,"over");
  const free = changeDemo(base,fee,"0","percent");
  assert.equal(compareDemo(free,12).winner?.entry,96000);
  assert.equal(compareDemo(changeDemo(free,fee,"0","unknown"),12).cards[2]?.spent,null);
  const tight = compareDemo(changeDemo(base,limit,"95999","rubles"),12);
  assert.equal(tight.winner,undefined);
  assert.ok(tight.cards.every(c=>c.status==="over"));
});

test("Инструкция • при комиссии 50% у Сокола расходы сравняются на второй месяц", ()=>{
  const initial = initialDemo();
  assert.equal(compareDemo(initial, 12).runnerUp, undefined);
  const search = changeDemo(initial, fee, "50", "percent");
  const month = compareDemo(search, 1);
  const year = compareDemo(search, 12);
  assert.deepEqual(month.cards.slice(1).map(c => c.entry), [120000, 120000]);
  assert.deepEqual(month.cards.slice(1).map(c => c.spent), [60000, 72000]);
  assert.deepEqual(year.cards.slice(1).map(c => c.spent), [720000, 600000]);
  assert.equal(month.runnerUp, "Сокол");
  assert.equal(year.runnerUp, "Профсоюзная");
  assert.equal(compareDemo(search, 2).delta, 0);
  assert.equal(compareDemo(search, 3).winner?.row.offer.id, "river");
});

test("Демо аренды • спорные суммы сохраняются до подтверждения", async ()=>{
  const db = new WorkspaceDB("test-dispute-" + crypto.randomUUID());
  try {
    const known = changeDemo(initialDemo(),fee,"50","percent");
    const alternative = changeDemo(known,fee,"100","percent");
    await saveDemo(db,markDisputed(known,2,alternative));
    const disputed = await readDemo(db);
    const result = compareDemo(disputed,12);
    assert.equal(result.winner?.row.offer.id,"park");
    assert.equal(result.cards[2]?.entry,96000);
    assert.equal(result.cards[2]?.spent,null);
    assert.match(result.question,/24\s000 ₽ или 48\s000 ₽/);
    const resolved = compareDemo(await saveDemo(db,changeDemo(disputed,fee,"24000","rubles")),12);
    assert.equal(resolved.winner?.row.offer.id,"river");
    assert.equal(resolved.cards[2]?.dispute,undefined);
    assert.throws(()=>markDisputed(known,2,changeDemo(known,fee,"24000","rubles")));
  } finally { await db.delete(); }
});

test("Демо аренды • ошибочный ввод нельзя принять за нулевую комиссию", ()=>{
  for (const raw of ["", " ", "2 4", "-5", "1.5", "1e2", "1001", "5₽"]) {
    assert.throws(()=>changeDemo(initialDemo(),fee,raw,"percent"));
  }
  assert.throws(()=>changeDemo(initialDemo(),limit,"0","rubles"));
  assert.throws(()=>compareDemo(initialDemo(),0));
});

test("Демо аренды • два подключения, одновременная запись, устаревший сброс и изоляция", async ()=>{
  const id = "test-rent-" + crypto.randomUUID();
  const a = new WorkspaceDB(id), b = new WorkspaceDB(id), personal = new WorkspaceDB(id+"-personal");
  try {
    const original = await saveSearch(personal,{...initialDemo(),example:null,title:"Личный подбор"});
    const [left,right] = await Promise.all([readDemo(a),readDemo(b)]);
    const writes = await Promise.allSettled([
      saveDemo(a,changeDemo(left,fee,"50","percent")),
      saveDemo(b,changeDemo(right,fee,"100","percent")),
    ]);
    assert.equal(writes.filter(r=>r.status==="fulfilled").length,1);
    const rejected = writes.find(r=>r.status==="rejected");
    assert.ok(rejected?.reason instanceof SearchConflict);
    const fresh = await readDemo(b);
    assert.equal(fresh.revision,1);
    await assert.rejects(saveDemo(b,changeDemo(right,reset,"","unknown")), SearchConflict);
    assert.deepEqual(await readDemo(a),fresh);
    const restored = await saveDemo(a,changeDemo(fresh,reset,"","unknown"));
    assert.equal(restored.revision,2);
    assert.equal(compareDemo(await readDemo(b),12).cards[2]?.status,"unknown");
    await assert.rejects(saveDemo(b,fresh),SearchConflict);
    assert.deepEqual(await listSearches(personal),[original]);
  } finally {
    b.close();
    await Promise.all([a.delete(),personal.delete()]);
  }
});
