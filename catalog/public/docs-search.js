const input = document.getElementById("directory-search");
const items = [...document.querySelectorAll("[data-directory-item]")];
input?.addEventListener("input", () => {
  const query = input.value.trim().toLowerCase();
  for (const item of items) {
    item.hidden = query !== "" && !item.textContent.toLowerCase().includes(query);
  }
});
