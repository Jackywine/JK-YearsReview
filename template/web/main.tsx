import { icon } from "../src/Mark";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./style.css";
import { edition, editions } from "../src/edition";
import "./press.css";
import "./jade.css";
import "./blueprint.css";
import "./collections.css";
document.documentElement.dataset.edition = edition;
document
  .querySelector('meta[name="theme-color"]')
  ?.setAttribute("content", editions[edition]);
document.body.style.background = editions[edition];
const mount = () =>
  createRoot(document.getElementById("root")!).render(<App />);
Promise.allSettled([
  document.fonts.load('500 56px "Geist Variable"'),
  document.fonts.load('500 31px "Geist Mono Variable"'),
]).then(mount);

const favicon = document.createElement("link");
favicon.rel = "icon";
favicon.href = icon();
document.head.appendChild(favicon);

window.addEventListener("hashchange", () => location.reload());
