import { useState, type FormEvent, type RefObject } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Field } from "../../components/ui/Field";
import { Dialog } from "../../components/ui/Dialog";
import type { Search } from "../../domain/purchase";
import { changeDemo, compareDemo, markDisputed, type Edit, type Unit } from "../../domain/rent-demo";
import { SearchConflict } from "../../data/purchases";
import { money } from "../../lib/presentation";

export type Panel = { base: Search; edit: Edit | {kind: "help"} };
type Props = {
  panel: Panel; current: Search; months: number; returnTo: RefObject<HTMLElement|null>;
  close: () => void; refresh: () => void; save: (next: Search) => Promise<void>;
};

export function Editor({ panel, current, months, returnTo, close, refresh, save }: Props) {
  const { base, edit } = panel;
  const target = edit.kind === "fee" ? base.offers[edit.index] : undefined;
  const costs = target?.terms.costs;
  const [unit, setUnit] = useState<Unit>(costs?.commissionPercent || costs?.commission === null ? "percent" : "rubles");
  const [text, setText] = useState(String(costs ? costs.commission ?? "" : base.moveLimit));
  const [touched, touch] = useState(false);
  const [disputed, setDisputed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [conflict, setConflict] = useState(false);
  const stale = current.revision !== base.revision || conflict;
  const title = edit.kind === "reset" ? "Сбросить демо?" : edit.kind === "help" ? "Как считаем" :
    target ? "Комиссия · " + target.title : "Бюджет на въезд";
  const subtitle = edit.kind === "reset" ? "Вернутся исходные комиссии, бюджет 125 000 ₽ и срок 12 месяцев." :
    edit.kind === "help" ? "В примере три вымышленные квартиры. Все дополнительные платежи равны нулю." :
    target ? "Аренда — " + money(target.listedPrice) + " в месяц." : "Сколько денег вы готовы внести при подписании договора?";
  let next: Search | undefined;
  let error = "";
  try {
    if (edit.kind !== "help") next = changeDemo(base, edit, text, unit);
  } catch (e) {
    error = e instanceof Error ? e.message : "Проверьте значение.";
  }
  const original = edit.kind === "fee" ? compareDemo(base, months).cards[edit.index] : undefined;
  const before = original?.row.commission;
  const after = next && edit.kind === "fee" ? compareDemo(next, months).cards[edit.index]?.row.commission : null;
  const changed = before != null && after != null && before !== after;
  if (next && edit.kind === "fee" && changed && disputed) next = markDisputed(base,edit.index,next);
  const preview = next && compareDemo(next, months);
  const choice = preview?.winner?.row.offer.title;
  const row = edit.kind === "fee" ? preview?.cards[edit.index] : undefined;
  const available = original && original.difference + (original.row.commission ?? 0);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || stale) return;
    if (!next) { touch(true); return; }
    setBusy(true);
    setFailure("");
    try { await save(next); }
    catch (e) {
      if (e instanceof SearchConflict) setConflict(true);
      else setFailure("Не удалось сохранить. Проверьте доступ к хранилищу браузера и попробуйте ещё раз.");
      setBusy(false);
    }
  }

  return <Dialog open onOpenChange={open=>{if(!open && !busy) close();}} title={title}
    description={subtitle} className="rent-modal" returnFocus={returnTo}>
    {edit.kind === "help" ? <div className="rent-help">
      <section><h3>Деньги на въезд</h3><p>Первый месяц аренды + возвратный залог + комиссия. Проценты считаем от месячной ставки. Неизвестная комиссия даёт только нижнюю границу суммы.</p></section>
      <section><h3>Расходы за срок</h3><p>Месячную ставку умножаем на срок аренды и один раз прибавляем комиссию. Предполагаем, что при выезде залог вернут полностью.</p></section>
      <section><h3>Как выбираем</h3><p>Сначала проверяем бюджет на въезд. Среди вариантов с известной суммой выбираем самый дешёвый за весь срок. При равных расходах выбираем меньший платёж на въезде.</p></section>
      <Button variant="primary" onClick={close}>Понятно</Button>
    </div> : <form onSubmit={submit} noValidate>
      {edit.kind === "reset" ? <p>Изменения в примере будут сброшены во всех вкладках этого браузера. Личные подборы сохранятся.</p> : <>
        {target && <div role="group" aria-label="Как указана комиссия" className="rent-units">
          {([["percent","В процентах"],["rubles","В рублях"],["unknown","Неизвестна"]] as const).map(([id,label])=>
            <button type="button" key={id} aria-pressed={unit===id} onClick={()=>{
              if(unit===id) return;
              setText(""); touch(false); setUnit(id); setDisputed(false);
            }}>{label}</button>)}
        </div>}
        {unit !== "unknown" && <Field label={target ? unit === "percent" ? "Комиссия, %" : "Комиссия, ₽" : "Сумма, ₽"}
          error={touched && error} hint={available != null ? available >= 0 ? "В пределах бюджета — до " + money(available) + "." :
          "Даже без комиссии не хватает " + money(-available) + "." : undefined}>
          <Input name="amount" inputMode="numeric" autoComplete="off" value={text} placeholder={unit==="percent" ? "Например, 50" : "Введите сумму"}
            onFocus={e=>e.currentTarget.select()} onChange={e=>{setText(e.target.value); touch(true);}}/>
        </Field>}
        {unit==="percent" && <div className="rent-presets">{[0,30,50,100].map(n=>
          <button type="button" key={n} onClick={()=>{setText(String(n));touch(true);}}>{n}%</button>)}</div>}
        {original?.dispute && <p className="rent-issue">Указаны разные комиссии — {original.dispute}. Введите подтверждённую сумму.</p>}
        {changed && <label className="rent-issue">
          <input type="checkbox" checked={disputed} onChange={e=>setDisputed(e.target.checked)}/>
          <span>Пока неясно, какая комиссия верна — {money(before)} или {money(after)}. Уточнить у собственника.</span>
        </label>}
        <div className="rent-preview" aria-live="polite">
          {preview ? <>
            {row && <span>На въезд <strong>{row.entryIncomplete && "от "}{money(row.entry)}</strong></span>}
            <span>{choice ? "Выбор по расходам" : "Нет варианта с подтверждённой суммой в бюджете"} <strong>{choice}</strong></span>
          </> : <span>Введите сумму или процент для пересчёта.</span>}
        </div>
      </>}
      {stale && <div className="rent-conflict" role="alert">
        <strong><TriangleAlert size={18}/> Подбор изменён в другой вкладке</strong>
        <p>Ваш черновик не сохранён. Откройте свежие данные и проверьте сумму перед изменением.</p>
        <Button size="sm" onClick={refresh}>Показать актуальные данные</Button>
      </div>}
      {failure && <p role="alert">{failure}</p>}
      <div className="rent-actions">
        <Button disabled={busy} variant="ghost" onClick={close}>Отмена</Button>
        <Button disabled={busy || stale} variant="primary" type="submit">
          {busy ? "Сохраняю…" : edit.kind === "reset" ? "Сбросить" : "Применить"} <ArrowRight size={17}/>
        </Button>
      </div>
    </form>}
  </Dialog>;
}
