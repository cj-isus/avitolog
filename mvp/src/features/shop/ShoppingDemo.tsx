import { useMemo, useState } from "react";
import { ArrowRight, Camera, Check, ChevronLeft, Headphones, Laptop, RotateCcw, Search } from "lucide-react";
import { scenarios, shoppingStory, type Scenario } from "../../domain/shopping";
import { money } from "../../lib/presentation";

const tabs = [Laptop, Headphones, Camera];
const phases = ["Уточняем условия", "Предлагаем цену", "Проверяем итог", "Цена подтверждена"];

function Example({item, index}: {item: Scenario; index: number}) {
  const [stage, move] = useState(0);
  const story = useMemo(() => shoppingStory(item), [item]);
  const current = story.steps[stage]!;
  const price = current.row.total;
  const original = item.price + item.delivery;
  const other = item.alternative + item.shipping;
  const next = story.messages[stage]?.[0];
  const reply = story.messages[stage - 1]?.[1];
  const action = ["Получить ответ", "Предложить " + money(story.bid), "Уточнить итог", "Попробовать ещё раз"][stage];
  const explanation = [
    "В объявлении не указаны все условия. Сначала спросим продавца.",
    "С доставкой выходит " + money(original) + ". Другой вариант стоит " + money(other) + ". Есть смысл поторговаться.",
    "Продавец назвал встречную цену. Проверим, сколько нужно заплатить с доставкой.",
    "Вместе с доставкой на " + money(other - story.full) + " дешевле другого подходящего варианта.",
  ][stage];
  const captions = [
    item.missing,
    stage === 0 ? "Доставка неизвестна" : item.known + " · доставка " + money(item.delivery),
    item.known + (item.shipping ? " · доставка " + money(item.shipping) : " · самовывоз"),
  ];
  return <div className="try-window">
    <div className="results">
      <div className="query-line"><Search size={20}/><div><strong>{item.query}</strong><span>{item.short} · до {money(item.limit)}</span></div></div>
      <ol aria-label="Сравнение трёх объявлений">
        {item.titles.map((title,i) => {
          const best = current.best?.offer.title === title;
          const label = best ? (stage === 3 ? "Подтверждено" : "Лучший вариант") : i === 0 ? "Не подходит"
            : i === 2 ? "Подходит" : ["Уточнить", "Торг", "Встречная цена"][stage];
          return <li className={best ? "chosen" : ""} key={title}>
            <span className="shop-photo" aria-hidden="true" style={{backgroundPosition: (i * 50) + "% " + (index * 50) + "%"}}/>
            <div className="listing-data"><div><strong>{title}</strong>
              <span>{i === 1 && price === null && "от "}{money(i === 0 ? item.low : i === 1 ? price ?? item.price : other)}</span>
            </div><p>{captions[i]}</p>
            <small data-tone={best ? "best" : i === 0 ? "out" : i === 2 ? "other" : "wait"}>{best && <Check size={14}/>}{label}</small></div>
          </li>;
        })}
      </ol>
    </div>
    <div className="deal">
      <div className="deal-header">
        <div className="chat-offer">
          <span className="shop-photo" aria-hidden="true" style={{backgroundPosition: "50% " + (index * 50) + "%"}}/>
          <div><strong>{item.seller} · {item.titles[1]}</strong><span>Переписка с продавцом</span></div>
        </div>
        <button type="button" disabled={!stage} onClick={() => move(0)} aria-label="Начать демо сначала"><RotateCcw size={17}/></button>
      </div>
      <div className="track" aria-hidden="true">{phases.map((name,i)=><span key={name} className={i <= stage ? "on" : ""}/>)}</div>
      <div className="round" aria-live="polite" aria-atomic="true">
        <h3>{phases[stage]}</h3>
        <p>{explanation}</p>
        <div className="bubbles" key={stage}>
          {reply && <div className="received"><b>{item.seller}</b>{reply}</div>}
          {next && <div className="outbound"><b>Черновик Авитолога</b>{next}</div>}
          {!next && <div className="agreed"><div><Check size={18}/>Итого с доставкой</div><strong>{money(story.full)}</strong></div>}
        </div>
      </div>
      <div className="round-actions">
        {stage > 0 && <button type="button" className="back" aria-label="Предыдущий шаг" onClick={()=>move(stage-1)}><ChevronLeft size={20}/></button>}
        <button className="shop-button" type="button" onClick={()=>move((stage+1)%phases.length)}>{action}{stage===3 ? <RotateCcw size={18}/> : <ArrowRight size={19}/>}</button>
      </div>
    </div>
  </div>;
}

export function ShoppingDemo() {
  const [index,choose] = useState(0);
  return <>
    <div role="group" className="product-switch" aria-label="Выбор товара">
      {scenarios.map(({name},i)=>{
        const Icon = tabs[i]!;
        return <button key={name} type="button" aria-pressed={index===i} onClick={()=>choose(i)}><Icon size={19}/>{name}</button>;
      })}
    </div>
    <Example item={scenarios[index]!} index={index} key={index}/>
  </>;
}
