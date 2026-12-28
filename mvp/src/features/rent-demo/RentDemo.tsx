import { useRef, useState, type MouseEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, CheckCircle2, ChevronDown, CircleHelp, Copy, Info, MessageSquareText, Pencil, RotateCcw, Wallet, MinusCircle } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Editor, type Panel } from "./Editor";
import { compareDemo, flats, initialDemo } from "../../domain/rent-demo";
import type { Search } from "../../domain/purchase";
import { demoDB, readDemo, saveDemo } from "../../data/rent-demo";
import { money } from "../../lib/presentation";
import first from "../../../public/examples/1643383.jpg";
import second from "../../../public/examples/1571468.jpg";
import third from "../../../public/examples/6585759.jpg";

const pictures = [first,second,third];
const badges = {best:"Лучший выбор",fits:"В бюджете",over:"Выше бюджета",unknown:"Нужно уточнить"};
type Comparison = ReturnType<typeof compareDemo>;
type Card = Comparison["cards"][number];
type Launch = (event: MouseEvent<HTMLButtonElement>, edit: Panel["edit"])=>void;

function Apartment({card, index, months, launch}: {card: Card; index:number; months:number; launch:Launch}) {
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
      <div className="rent-name"><h2>{offer.title}</h2><p>{flats[index]!.details}</p></div>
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

function OwnerQuestion({result}: {result: Comparison}) {
  const [copy,setCopy]=useState<"idle"|"done"|"error">("idle");
  const text = useRef<HTMLParagraphElement>(null);
  async function copyText(){
    try { await navigator.clipboard.writeText(result.question); setCopy("done"); }
    catch { setCopy("error"); window.getSelection()?.selectAllChildren(text.current!); }
  }
  return <section className="rent-question" aria-labelledby="owner-title">
    <span className="rent-chat"><MessageSquareText size={23}/></span>
    <div><h2 id="owner-title">Что спросить у собственника · {result.ask.row.offer.title}</h2>
      <p ref={text}>{result.question}</p>
      {copy==="error" && <p role="alert">Текст выделен. Скопируйте его вручную.</p>}</div>
    <Button variant="secondary" onClick={copyText} aria-live="polite">
      {copy==="done" ? <><Check size={17}/> Скопировано</> : <><Copy size={17}/> Скопировать вопрос</>}
    </Button>
  </section>;
}

function Hint({result, months}:{result:Comparison; months:number}) {
  const {winner, delta, cards} = result;
  const count=cards.filter(c=>c.row.ready).length;
  if (!winner) return <p>{cards.some(c=>c.status==="unknown") ? "Пока нет подтверждённого варианта в бюджете. Уточните комиссию." : "Все квартиры выше бюджета. Измените бюджет или комиссию."}</p>;
  return <p><strong>{winner.row.offer.title}</strong>{count === 1 ? " — единственная квартира с известной суммой в бюджете." :
    delta > 0 ? " — экономия " + money(delta) + " за " + months + " мес. по сравнению со следующим вариантом в бюджете." :
    " — минимальные расходы за выбранный срок."}</p>;
}

export function RentDemo(){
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
  if (!current) return <main className="rent-loading" role="status">{!state ? "Открываю сравнение…" :
    <><h1>Не удалось прочитать данные демо</h1><p>Можно продолжить без сохранения. Личные подборы не затронуты.</p>
      <Button onClick={()=>refresh(n=>n+1)}>Повторить</Button> <Button variant="primary" onClick={()=>setLocal(initialDemo())}>Открыть без сохранения</Button></>}
  </main>;
  const result = compareDemo(current, months);
  const launch: Launch = (e, edit)=>{returnTo.current=e.currentTarget;setPanel({edit,base:current});};
  async function save(next: Search){
    if (local) setLocal({...next, revision:local.revision+1});
    else await saveDemo(demoDB,next);
    if(panel?.edit.kind==="reset")setMonths(12);
    setPanel(undefined);
  }
  return <>
    <header className="rent-top"><div className="rent-width">
      <div className="rent-logo"><svg width="35" height="35" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="currentColor"/><path d="M8 19 20 9l12 10v12h-9v-9h-6v9H8Z" fill="#c4f686"/>
      </svg>Авитолог</div><span className="rent-demo-tag">Демо</span>
      <nav aria-label="Демонстрация">
        <Button variant="ghost" aria-label="Как считаем" onClick={e=>launch(e,{kind:"help"})}><CircleHelp size={18}/><span>Как считаем</span></Button>
        <Button variant="ghost" aria-label="Сбросить демо" onClick={e=>launch(e,{kind:"reset"})}><RotateCcw size={17}/><span>Сбросить демо</span></Button>
      </nav>
    </div></header>
    <main className="rent-width" id="workspace-content">
      <section className="rent-intro">
        <div><h1>Сравнение квартир</h1><div aria-live="polite"><Hint result={result} months={months}/></div></div>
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
        {result.cards.map((card,index)=><Apartment key={card.row.offer.id} {...{card,index,months,launch}}/>)}
      </section>
      <p className="rent-note"><Info size={16}/> Залог нужен при въезде. В расходах за срок считаем, что его вернут полностью.</p>
      <OwnerQuestion key={result.question} result={result}/>
      <footer>Все объявления вымышлены. Изменения в демо не затрагивают личные подборы.</footer>
    </main>
    {panel && <Editor key={panel.base.revision} panel={panel} months={months} current={current} returnTo={returnTo}
      close={()=>setPanel(undefined)} refresh={()=>setPanel({...panel,base:current})} save={save}/>}
  </>;
}
