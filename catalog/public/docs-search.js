const input = document.getElementById("directory-search");
const controls = document.getElementById("directory-search-controls");
const status = document.getElementById("directory-search-status");
const items = [...document.querySelectorAll("[data-directory-item]")];
const groups = [...document.querySelectorAll("[data-directory-group]")];
if (input && controls && status) {
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    let matches = 0;
    for (const item of items) {
      item.hidden = query !== "" && !item.textContent.toLowerCase().includes(query);
      if (!item.hidden) matches++;
    }
    for (const group of groups) {
      group.hidden = query !== "" && !group.querySelector("[data-directory-item]:not([hidden])");
    }
    if (!query) status.textContent = "";
    else if (!matches) status.textContent = "No matching entries. Try a tool or job name.";
    else status.textContent = matches + (matches === 1 ? " matching entry." : " matching entries.");
  };
  input.addEventListener("input", filter);
  window.addEventListener("pageshow", filter);
  filter();
  controls.hidden = false;
}
