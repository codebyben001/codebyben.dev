const button = document.querySelector("#copy-start");
const commands = document.querySelector("#quickstart");
if (navigator.clipboard?.writeText && button && commands) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(commands.textContent);
      button.textContent = "Commands copied";
    } catch {
      const selection = window.getSelection();
      selection?.selectAllChildren(commands);
      button.textContent = "Copy the selected text";
    }
  });
}
