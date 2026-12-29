const switcher = document.querySelector(".menu-switch");
const mast = document.querySelector(".mast");
const nav = document.getElementById("main-menu");

function toggle(open) {
  switcher.setAttribute("aria-expanded", String(open));
  mast.classList.toggle("menu-open", open);
}

switcher.hidden = false;
matchMedia("(max-width:790px)").addEventListener("change", () => toggle(false));
switcher.addEventListener("click", () => toggle(!mast.classList.contains("menu-open")));
nav.addEventListener("click", () => toggle(false));
document.addEventListener("pointerdown", event => {
  if (!mast.contains(event.target)) toggle(false);
});
mast.addEventListener("focusout", event => {
  if (!mast.contains(event.relatedTarget)) toggle(false);
});
mast.addEventListener("keydown", event => {
  if (event.key === "Escape" && mast.classList.contains("menu-open")) {
    toggle(false);
    switcher.focus();
  }
});

const copyAddress = document.querySelector(".copy-address button");
if (copyAddress) {
  const address = document.querySelector(".copy-address code");
  const label = copyAddress.querySelector("span");
  let reset;
  copyAddress.addEventListener("click", async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(address.textContent);
      label.textContent = "Скопировано";
    } catch {
      window.getSelection()?.selectAllChildren(address);
      label.textContent = "Выделено";
    }
    reset = setTimeout(() => { label.textContent = "Копировать"; }, 2600);
  });
}
