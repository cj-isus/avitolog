// Development-only regression page. Writes only to a disposable database.
import { readDemo, saveDemo } from "../src/data/rent-demo";
import { WorkspaceDB } from "../src/data/workspace-db";
import { SearchConflict } from "../src/data/purchases";
import { changeDemo, compareDemo } from "../src/domain/rent-demo";

async function race() {
  const name = "rent-test-" + crypto.randomUUID();
  const left = new WorkspaceDB(name);
  const right = new WorkspaceDB(name);
  const fee = {kind: "fee",index: 2} as const;
  try {
    const [a,b] = await Promise.all([readDemo(left),readDemo(right)]);
    await saveDemo(left,changeDemo(a,fee,"50","percent"));
    try {
      await saveDemo(right,changeDemo(b,fee,"100","percent"));
      throw new Error("Устаревшая запись принята");
    } catch (error) {
      if (!(error instanceof SearchConflict)) throw error;
    }
    const current = compareDemo(await readDemo(right),12);
    if (current.winner?.row.offer.id !== "river" || current.winner.spent !== 600000)
      throw new Error("Сохранённый выбор изменился");
  } finally {
    right.close();
    await left.delete();
  }
}

async function checkWidth(frame: HTMLIFrameElement) {
  const timeout = performance.now() + 10000;
  while (!frame.contentDocument?.querySelector("article")) {
    if (performance.now() > timeout) throw new Error("Нет карточек при ширине " + frame.width);
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  const doc = frame.contentDocument;
  await doc.fonts.ready;
  const elements = [doc.documentElement,...doc.querySelectorAll("article, dl, dd, .rent-controls, .rent-question")];
  const overflow = elements.find(el=>el.scrollWidth > el.clientWidth + 1);
  if (overflow) throw new Error("Переполнение " + frame.width + " px в " + overflow.tagName);
}

const report = document.querySelector('[role="status"]')!;
Promise.all([race(),...Array.from(document.querySelectorAll("iframe"),checkWidth)])
  .then(()=>{ report.textContent = "PASS · IndexedDB отклонила старую запись. Сокол, 600 000 ₽ за год. Без переполнения на 320, 390 и 820 px."; })
  .catch(e=>{ report.textContent = "FAIL · " + e.message; });
