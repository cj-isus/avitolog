const controls = document.querySelector(".toggle");
const options = controls.querySelectorAll("button");
const statusLabel = document.querySelector("#status");

function select(option) {
  const { fee, due, balance, fits } = option.dataset;
  for (const button of options) button.setAttribute("aria-pressed", String(button === option));
  document.querySelector("#fee").textContent = fee;
  document.querySelector("#due").textContent = due;
  statusLabel.textContent = balance;
  statusLabel.classList.toggle("fits", fits === "true");
}

for (const button of options) button.addEventListener("click", () => select(button));
select(controls.querySelector('[aria-pressed="true"]'));
controls.hidden = false;
