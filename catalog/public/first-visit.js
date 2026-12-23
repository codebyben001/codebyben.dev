document.documentElement.classList.add("js");
const buttons = [...document.querySelectorAll("[data-job]")];
const panels = [...document.querySelectorAll("[data-job-panel]")];
function showJob(id) {
  for (const button of buttons) {
    button.setAttribute("aria-pressed", button.dataset.job === id ? "true" : "false");
  }
  for (const panel of panels) {
    panel.hidden = panel.dataset.jobPanel !== id;
  }
}
if (buttons[0]) showJob(buttons[0].dataset.job);
for (const button of buttons) {
  button.addEventListener("click", () => showJob(button.dataset.job));
}
const copy = document.getElementById("copy-request");
const request = document.getElementById("request-text");
copy?.addEventListener("click", async () => {
  const value = request?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  copy.textContent = "Copied";
});
