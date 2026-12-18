// "Copy" puts the command on the clipboard and says so for 2 seconds.
for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  let timer = 0;
  button.setAttribute("aria-live", "polite");
  button.addEventListener("click", async () => {
    const done = await navigator.clipboard.writeText(button.dataset.copy ?? "").then(() => true, () => false);
    button.textContent = done ? "Copied" : "Select it";
    clearTimeout(timer);
    timer = window.setTimeout(() => { button.textContent = "Copy"; }, 2000);
  });
}
