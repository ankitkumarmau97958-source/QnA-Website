const set = (t) => { document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); };
export const initTheme = () =>
  set(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
export const toggleTheme = () => set(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
