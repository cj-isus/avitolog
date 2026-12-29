import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDownRight, Check, CheckCircle2, ChevronDown, CircleHelp, Copy, Info, MessageSquareText, Pencil, RotateCcw, Wallet, MinusCircle } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Editor, type Panel } from "./Editor";
import { compareDemo, flats, initialDemo } from "../../domain/rent-demo";
import type { Search } from "../../domain/purchase";
import { demoDB, readDemo, saveDemo } from "../../data/rent-demo";
import { money } from "../../lib/presentation";
import first from "../../../public/examples/1643383.jpg";
import second from "../../../public/examples/1571468.jpg";
import third from "../../../public/examples/6585759.jpg";
import mark from "../../../../landing/assets/house.svg?inline";

const pictures = [first,second,third];
const badges = {best:"Лучший выбор",fits:"В бюджете",over:"Выше бюджета",unknown:"Нужно уточнить"};
type Comparison = ReturnType<typeof compareDemo>;
type Card = Comparison["cards"][number];
type Launch = (event: MouseEvent<HTMLButtonElement>, edit: Panel["edit"])=>void;

type SectionHeading = "h2" | "h3";

function Apartment({card, index, months, launch, Heading}: {
  card: Card; index: number; months: number; launch: Launch; Heading: SectionHeading;
}) {
  const { row, difference, status, entryIncomplete } = card;
  const { offer, deposit, commission } = row;
  const terms = offer.terms.costs;
  const BadgeIcon = status === "over" ? MinusCircle : status === "unknown" ? CircleHelp : CheckCircle2;
  const edit = (e: MouseEvent<HTMLButtonElement>)=>launch(e,{kind:"fee",index});
  const diff = difference < 0 ? "Не хватает " + money(-difference) : card.dispute ? "Комиссия — " + card.dispute + "?" : entryIncomplete ? "Уточните комиссию" :
    difference === 0 ? "Ровно в бюджет" : "Останется " + money(difference);
  return <article id={offer.id} tabIndex={-1} className={"rent-flat is-"+status} aria-label={offer.title}>
    <div className="rent-image">
      <img src={pictures[index]} alt="" width="660" height="460"/>
      <span className="rent-badge"><BadgeIcon size={15}/>{badges[status]}</span>
      <div className="rent-name"><Heading>{offer.title}</Heading><p>{flats[index]!.details}</p></div>
    </div>
    <div className="rent-body">
      <span className="rent-caption">При въезде</span>
      <strong className="rent-figure">{entryIncomplete && <small>от </small>}{money(card.entry)}</strong>
      <div className="rent-margin">{diff}</div>
      <dl>
        <div><dt>Аренда в месяц</dt><dd>{money(terms.price)}</dd></div>
        <div><dt>Возвратный залог</dt><dd>{money(deposit!)}</dd></div>
        <div><dt>Комиссия{terms.commissionPercent && !!terms.commission && <span> · {terms.commission}%</span>}</dt>
          <dd><button className="rent-edit" onClick={edit} aria-label={"Изменить комиссию · "+offer.title}>
            {commission === null ? "Указать" : money(commission)} <Pencil size={14}/></button></dd>
        </div>
      </dl>
      <div className="rent-period"><span>За {months} мес.</span><strong>{card.spent===null && "от "}{money(card.lowerBound)}</strong></div>
    </div>
  </article>;
}

function OwnerQuestion({result, Heading}: {result: Comparison; Heading: SectionHeading}) {
  const [copy,setCopy]=useState<"idle"|"done"|"error">("idle");
  const text = useRef<HTMLParagraphElement>(null);
  async function copyText(){
    try { await navigator.clipboard.writeText(result.question); setCopy("done"); }
    catch { setCopy("error"); window.getSelection()?.selectAllChildren(text.current!); }
  }
  return <section className="rent-question" aria-labelledby="owner-title">
    <span className="rent-chat"><MessageSquareText size={23}/></span>
    <div><Heading id="owner-title">Что спросить у собственника · {result.ask.row.offer.title}</Heading>
      <p ref={text}>{result.question}</p>
      {copy==="error" && <p role="alert">Текст выделен. Скопируйте его вручную.</p>}</div>
    <Button variant="secondary" onClick={copyText} aria-live="polite">
      {copy==="done" ? <><Check size={17}/> Скопировано</> : <><Copy size={17}/> Скопировать вопрос</>}
    </Button>
  </section>;
}

function Hint({result, months}: {result: Comparison; months: number}) {
  const {winner, runnerUp, delta, cards} = result;
  if (!winner) return <p>{cards.some(c => c.status === "unknown")
    ? "Чтобы проверить бюджет, сначала уточните комиссию."
    : "Все квартиры выше бюджета. Измените бюджет или комиссию."}</p>;
  const name = <strong>«{winner.row.offer.title}»</strong>;
  if (!runnerUp) return <p>Пока в бюджет точно укладывается только {name}.</p>;
  const period = months === 1 ? "За месяц" : months === 12 ? "За год" : months === 24 ? "За два года" : "За " + months + " мес.";
  if (delta === 0) return <p>{period} {name} и «{runnerUp}» обойдутся в одну сумму.</p>;
  return <p>{period} {name} обойдётся на <strong>{money(delta)}</strong> дешевле, чем «{runnerUp}».</p>;
}

function CityPrices({cards}: { cards: Card[] }) {
  return <>{cards.map(({row, entry, entryIncomplete, winner}, index) => (
    <a className={"city-pin pin-" + row.offer.id + (winner ? " pin-choice" : "")}
      href={"#" + row.offer.id} key={row.offer.id}
      aria-label={row.offer.title + ", при въезде " + (entryIncomplete ? "от " : "") + money(entry) +
        ", аренда " + money(row.offer.terms.costs.price) + " в месяц" +
        (winner ? ", лучший вариант за срок" : "") + ". Показать расчёт"}>
      <span className={entry >= 1_000_000 ? "pin-label pin-large" : "pin-label"}>
        <span className="pin-photo" aria-hidden="true">
          <img src={pictures[index]} width="660" height="460" alt="" fetchPriority="low"/>
          <span>{money(row.offer.terms.costs.price)} в месяц</span>
        </span>
        <span>{row.offer.title}</span>
        <strong>{entryIncomplete && "от "}{money(entry)}</strong>
        <ArrowDownRight size={17} aria-hidden="true"/>
      </span>
      <span className="pin-dot" aria-hidden="true"/>
    </a>
  ))}</>;
}

export function RentDemo({skyline = null}: {skyline?: HTMLElement | null}){
  const [retry, refresh] = useState(0);
  const state = useLiveQuery(async()=>{
    try { return {search:await readDemo(demoDB)}; }
    catch { return {search:null}; }
  },[retry]);
  const [local, setLocal] = useState<Search>();
  const [panel,setPanel] = useState<Panel>();
  const [months, setMonths] = useState(12);
  const returnTo = useRef<HTMLElement|null>(null);
  const current = local ?? state?.search;
  const Surface = skyline ? "div" : "main";
  const Title = skyline ? "h2" : "h1";
  const Heading = skyline ? "h3" : "h2";
  const ready = Boolean(current);
  useEffect(() => {
    // The asynchronously loaded comparison moves every section below it.
    const anchor = location.hash.slice(1);
    const inCard = flats.some(flat => flat.id === anchor);
    if (ready && (anchor === "start" || anchor === "faq" || inCard)) {
      const target = document.getElementById(anchor);
      target?.scrollIntoView({block:"start", behavior:"instant"});
      if (inCard && document.activeElement === document.body) target?.focus({preventScroll:true});
    }
  }, [ready]);
  if (!current) return <Surface className="rent-loading" role="status">{!state ? "Открываю сравнение…" :
    <><Title>Не удалось прочитать данные демо</Title><p>Можно продолжить без сохранения. Личные подборы не затронуты.</p>
      <Button onClick={()=>refresh(n=>n+1)}>Повторить</Button> <Button variant="primary" onClick={()=>setLocal(initialDemo())}>Открыть без сохранения</Button></>}
  </Surface>;
  const result = compareDemo(current, months);
  const launch: Launch = (e, edit)=>{returnTo.current=e.currentTarget;setPanel({edit,base:current});};
  async function save(next: Search){
    if (local) setLocal({...next, revision:local.revision+1});
    else await saveDemo(demoDB,next);
    if(panel?.edit.kind==="reset")setMonths(12);
    setPanel(undefined);
  }
  const tools = (
      <nav aria-label="Демонстрация">
        <Button variant="ghost" aria-label="Как считаем" onClick={e=>launch(e,{kind:"help"})}><CircleHelp size={18}/><span>Как считаем</span></Button>
        <Button variant="ghost" aria-label="Сбросить демо" onClick={e=>launch(e,{kind:"reset"})}><RotateCcw size={17}/><span>Сбросить демо</span></Button>
      </nav>
  );
  return <>
    {skyline ? createPortal(<CityPrices cards={result.cards}/>,skyline) : (
      <header className="rent-top"><div className="rent-width">
        <div className="rent-logo"><img width="35" height="35" src={mark} alt=""/>Авитолог</div>
        <span className="rent-demo-tag">Демо</span>
        {tools}
      </div></header>
    )}
    <Surface className="rent-width" id="workspace-content">
      {skyline && <div className="rent-top rent-embedded"><Title>Три квартиры в Москве</Title>{tools}</div>}
      <section className="rent-intro">
        <div>{!skyline && <Title>Сравнение квартир</Title>}<div aria-live="polite"><Hint result={result} months={months}/></div></div>
        <div className="rent-controls">
          <button className="rent-budget" onClick={e=>launch(e,{kind:"limit"})}><Wallet size={20}/>
            <span>Бюджет на въезд<strong>{money(current.moveLimit!)}</strong></span><Pencil size={15}/></button>
          <label className="rent-months">Срок аренды
            <select aria-label="Срок аренды" value={months} onChange={e=>setMonths(Number(e.target.value))}>
              {[1,3,6,12,24].map(n=><option key={n} value={n}>{n} мес.</option>)}
            </select><ChevronDown size={16}/>
          </label>
        </div>
      </section>
      {local && <p role="status">Изменения доступны только до закрытия страницы.</p>}
      <nav className="rent-jump" aria-label="Суммы при въезде">
        {result.cards.map(({row,entry,entryIncomplete,status})=>
          <a href={"#"+row.offer.id} key={row.offer.id} className={"is-"+status}>
            <span>{row.offer.title}</span><strong>{entryIncomplete && "от "}{money(entry)}</strong>
            <ChevronDown size={16}/>
          </a>)}
      </nav>
      <section className="rent-cards" aria-label="Три квартиры">
        {result.cards.map((card,index)=><Apartment key={card.row.offer.id} {...{card,index,months,launch,Heading}}/>)}
      </section>
      <p className="rent-note"><Info size={16}/> Залог нужен при въезде. В расходах за срок считаем, что его вернут полностью.</p>
      <OwnerQuestion key={result.question} result={result} Heading={Heading}/>
      <footer>Все объявления вымышлены. Изменения в демо не затрагивают личные подборы.</footer>
    </Surface>
    {panel && <Editor key={panel.base.revision} panel={panel} months={months} current={current} returnTo={returnTo}
      close={()=>setPanel(undefined)} refresh={()=>setPanel({...panel,base:current})} save={save}/>}
  </>;
}
