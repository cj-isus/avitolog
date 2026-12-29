import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUpRight, Check, ChevronDown, Clipboard, ExternalLink, Pencil, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { ZodError } from "zod";
import { WorkspaceDB } from "../../data/workspace-db";
import { listSearches, saveSearch, SearchConflict } from "../../data/purchases";
import type { Fact, Offer, Search } from "../../domain/purchase";
import { evaluateSearch, offerPlan } from "../../domain/decision";
import { amount, marketplaceUrl, recordOffer, shoppingSearch, type OfferInput } from "../../domain/shopping";
import { money } from "../../lib/presentation";
import { installed, readCard } from "./read-card";
import icon from "../../../../landing/assets/avitolog.svg";

const db = new WorkspaceDB("avitolog-public-shop-v1");
const home = installed ? "https://cj-isus.github.io/avitolog/" : "../";
type Editor = { mode: "new" } | { mode: "budget"; base: Search } |
  { mode: "offer"; base: Search; previous?: Offer; prefill?: Awaited<ReturnType<typeof readCard>> };
type Save = (get: () => Search) => void;
type EditorProps = { save: Save; cancel: () => void };
type Compared = ReturnType<typeof evaluateSearch>;

function problem(error: unknown) {
  if (error instanceof ZodError)
    return error.issues.find(issue => issue.code === "custom")?.message ?? "Проверьте названия, ссылки и суммы в форме.";
  if (error instanceof SearchConflict || error instanceof Error && error.name === "Error") return error.message;
  return "Не удалось сохранить подбор. Проверьте, разрешено ли браузеру хранить данные.";
}
const field = (data: FormData, name: string) => String(data.get(name) ?? "").trim();
const cost = (value: string) => value === "" ? null : amount(value);

function BriefForm({ base, save, cancel, canCancel }: EditorProps & { base?: Search; canCancel: boolean }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save(() => {
      const budget = amount(field(form, "budget"), 1);
      if (base) return { ...base, budget };
      const query = field(form, "query");
      if (!query) throw new Error("Укажите товар для поиска.");
      const rules = field(form, "rules").split("\n").map(line => line.trim()).filter(Boolean);
      if (rules.length > 24 || rules.some(line => line.length > 180)) throw new Error("Можно задать до 24 требований по 180 символов.");
      return shoppingSearch(query, budget, rules);
    });
  }
  return <form className="sheet brief" onSubmit={submit}>
    <h1>{base ? "Изменить бюджет" : "Что ищем?"}</h1>
    {!base && <label>Товар<input required name="query" maxLength={180} placeholder="Например, кофемашина"/></label>}
    <label>Бюджет с доставкой, ₽<input required inputMode="numeric" name="budget" placeholder="25 000" defaultValue={base?.budget}/></label>
    {!base && <label>Что обязательно?
      <textarea rows={3} name="rules" placeholder={"Капучинатор\nГарантия до конца года"}/>
      <small>Каждое требование с новой строки. Можно оставить пустым.</small>
    </label>}
    <div className="pair"><button className="primary">{base ? "Пересчитать" : "Создать подбор"}</button>
      {canCancel && <button type="button" onClick={cancel}>Отмена</button>}</div>
  </form>;
}

function OfferForm({ item, save, cancel }: EditorProps & { item: Extract<Editor, { mode: "offer" }> }) {
  const { base, previous, prefill } = item;
  const terms = previous?.terms;
  const [remove, setRemove] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save(() => {
      const title = field(form, "title");
      if (!title) throw new Error("Укажите название объявления.");
      return recordOffer(base, {
        title, source: field(form, "source"), price: amount(field(form, "price"), 1),
        delivery: cost(field(form, "delivery")), extra: cost(field(form, "extra")),
        facts: base.rules.map(rule => field(form, rule.id) as Fact["state"]),
        fixed: form.has("fixed"), agreement: field(form, "agreement") as OfferInput["agreement"], reply: field(form, "reply"),
      }, previous);
    });
  }
  return <form className="sheet" onSubmit={submit}>
    <div className="bar"><h1>{previous ? "Условия и ответ" : "Новое объявление"}</h1>
      <button type="button" aria-label="Закрыть" onClick={cancel}><X/></button></div>
    {prefill && <p>Проверьте название, цену и ссылку. Добавьте доставку и остальные условия.</p>}
    <label>Название<input name="title" maxLength={240} required defaultValue={previous?.title ?? prefill?.title} placeholder="Модель, цвет или имя продавца"/></label>
    <label>Ссылка на объявление<input type="url" name="source" maxLength={2048} placeholder="https://…" defaultValue={previous?.source ?? prefill?.source}/></label>
    <div className="figures">
      <label>Цена, ₽<input name="price" required inputMode="numeric" defaultValue={terms?.costs.price ?? prefill?.price}/></label>
      <label>Доставка, ₽<input name="delivery" inputMode="numeric" placeholder="—" defaultValue={terms?.costs.service ?? ""}/></label>
      <label>Доплаты, ₽<input name="extra" inputMode="numeric" placeholder="—" defaultValue={terms ? terms.costs.extra ?? "" : 0}/></label>
    </div>
    <small>Поставьте 0, если платить не нужно. Оставьте поле пустым, если сумма неизвестна.</small>
    <label className="check"><input type="checkbox" name="fixed" defaultChecked={terms?.fixed}/>Продавец не торгуется</label>
    {base.rules.map(rule => <label key={rule.id}>{rule.label}
      <select name={rule.id} defaultValue={terms?.facts.find(f => f.ruleId === rule.id)?.state ?? "unknown"}>
        <option value="unknown">Нужно уточнить</option><option value="yes">Да</option>
        <option value="no">Нет</option><option value="conflict">Данные противоречат друг другу</option>
      </select></label>)}
    <label>Ответ продавца<textarea name="reply" rows={2} maxLength={8000} placeholder="Если продавец уже ответил"/>
      <small>Внесите новую цену, доставку и характеристики в поля выше. Текст сохранится в истории.</small></label>
    <label>Статус условий<select name="agreement" defaultValue={terms?.agreement ?? "listing"}>
      <option value="listing">По объявлению</option><option value="counter">Встречная цена продавца</option>
      <option value="confirmed">Продавец подтвердил итог</option></select></label>
    <div className="pair"><button className="primary">Сохранить</button>
      <button type="button" onClick={cancel}>Отмена</button>
      {previous && <button type="button" aria-label="Удалить объявление" onClick={() => setRemove(!remove)}><Trash2/></button>}</div>
    {previous && remove && <div className="remove">Удалить вариант и его историю?
      <button type="button" onClick={() => save(() => ({ ...base, offers: base.offers.filter(o => o.id !== previous.id) }))}>Да, удалить</button></div>}
  </form>;
}

function Suggestion({ text, title }: { text: string; title: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setFeedback("Скопировано"); }
    catch { setFeedback("Выделите и скопируйте текст вручную."); }
  }
  return <div className="suggestion">
    <h3>{title}</h3><p>{text}</p>
    <button onClick={copy}>{feedback === "Скопировано" ? <Check/> : <Clipboard/>}Скопировать</button>
    <small aria-live="polite">{feedback || "Отправьте текст сами в чате продавца."}</small>
  </div>;
}

function Comparison({ search, edit }: { search: Search; edit: (offer: Offer) => void }) {
  const { ranked, best }: Compared = evaluateSearch(search);
  if (!ranked.length) return <div className="sheet empty">
    <ShoppingBag/><h2>Добавьте первый вариант</h2>
    <p>{installed ? "Откройте объявление и нажмите значок Авитолога на этой вкладке. Затем выберите «Из открытой вкладки»." :
      "Выберите объявление и нажмите «Вручную». Укажите цену и доставку. Если чего-то не хватает, Авитолог подготовит вопрос продавцу."}</p>
  </div>;
  return <section className="results" aria-label="Сравнение">
    <h2>Сравнение <span>{ranked.length}</span></h2>
    {ranked.map(row => {
      const { offer, total, status } = row;
      const { costs } = offer.terms;
      const plan = offerPlan(search, row, ranked);
      const lead = best?.offer.id === offer.id;
      return <article className={"sheet option" + (lead ? " lead" : "")} key={offer.id}>
        <div className="bar">
          <span className="tag" data-good={row.ready}>{lead && ranked.length > 1 ? "Выбор · " : ""}{row.label}</span>
          {offer.source && <a className="source" href={offer.source} rel="noreferrer" target="_blank">Объявление <ExternalLink/></a>}
        </div>
        <div className="price"><h3>{offer.title}</h3><strong>{total == null ? "Итог неизвестен" : money(total)}</strong></div>
        <p className="breakdown">Цена {money(costs.price)} · доставка {costs.service == null ? "?" : money(costs.service)}
          {costs.extra !== 0 && " · доплаты " + (costs.extra === null ? "?" : money(costs.extra))}</p>
        <p>{row.reason}</p>
        {offer.history.length > 0 && <details><summary>Ответы продавца · {offer.history.length}</summary>
          {offer.history.map(item => <p className="history" key={item.id}>{item.text}</p>)}</details>}
        {plan.draft && <Suggestion key={plan.draft} title={plan.action} text={plan.draft}/>}
        <button className="edit" onClick={() => edit(offer)}><Pencil/>{status === "confirmed" ? "Изменить условия" : "Ответ и условия"}</button>
      </article>;
    })}
  </section>;
}

export function BuyerPanel() {
  const data = useLiveQuery(async () => {
    try { return { rows: await listSearches(db), failed: false }; }
    catch { return { rows: [], failed: true }; }
  }, []);
  const [picked, setPicked] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const rows = data?.rows ?? [];
  const current = rows.find(item => item.id === picked) ?? rows[0];
  const mode = editor?.mode ?? (current ? "compare" : "new");
  useEffect(() => { window.scrollTo(0, 0); }, [mode, current?.id]);
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);
  function change(next: Editor | null = null) { setError(""); setEditor(next); }
  async function save(get: () => Search) {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await saveSearch(db, get());
      setPicked(saved.id);
      change();
    } catch (reason) { setError(problem(reason)); }
    finally { setBusy(false); }
  }
  async function capture(base: Search) {
    setBusy(true);
    try { change({ mode: "offer", base, prefill: await readCard() }); }
    catch (reason) { setError(problem(reason)); }
    finally { setBusy(false); }
  }
  return <main>
    <header><a href={home} target={installed ? "_blank" : undefined} rel="noreferrer"><img alt="" width="36" height="36" src={icon}/>Авитолог</a>
      <a href={home + (installed ? "#how" : "#install")} target={installed ? "_blank" : undefined} rel="noreferrer">
        {installed ? "Как пользоваться" : "Установить в Chrome"} <ArrowUpRight/></a></header>
    {!data ? <p role="status">Открываем подборы…</p> : data.failed ?
      <p role="alert">Хранилище браузера недоступно. Разрешите хранение данных для Авитолога и обновите страницу.</p> :
      <fieldset disabled={busy}>
        {error && <p role="alert" tabIndex={-1} ref={alert}>{error}</p>}
        {editor?.mode === "offer" ? <OfferForm item={editor} save={save} cancel={() => change()}/> :
          editor?.mode === "budget" || editor?.mode === "new" || !current ?
            <BriefForm key={mode} base={editor?.mode === "budget" ? editor.base : undefined} save={save} cancel={() => change()} canCancel={Boolean(current)}/> :
            <>
              <section className="sheet search">
                <div className="bar">
                  <label className="switch">
                    <select aria-label="Мои подборы" value={current.id} onChange={e => { setPicked(e.target.value); change(); }}>
                      {rows.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
                    </select><ChevronDown/>
                  </label>
                  <button onClick={() => change({ mode: "new" })} aria-label="Новый подбор"><Plus/></button>
                </div>
                <button className="budget" onClick={() => change({ mode: "budget", base: current })}>До {money(current.budget)} с доставкой <Pencil/></button>
                {!!current.rules.length && <p>{current.rules.map(rule => rule.label).join(" · ")}</p>}
                <a className="primary" target="_blank" rel="noreferrer" href={marketplaceUrl(current.query)}>Искать на Авито <ArrowUpRight/></a>
                <div className="pair">
                  {installed && <button onClick={() => capture(current)}>Из открытой вкладки</button>}
                  <button onClick={() => change({ mode: "offer", base: current })}><Plus/>Вручную</button>
                </div>
              </section>
              <Comparison search={current} edit={previous => change({ mode: "offer", base: current, previous })}/>
            </>}
      </fieldset>}
    <footer>Подборы сохраняются в этом браузере. <a href="./NOTICE.txt" target="_blank" rel="noreferrer">Лицензии</a></footer>
  </main>;
}
