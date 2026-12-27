// Regenerate just the Factory link preview with the catalog's own fonts and artwork.
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

const asset = (file) => new URL(`./public/${file}`, import.meta.url);
const fonts = [
  ["Instrument Serif", "instrument-serif-latin-400-normal.BVbkICAY.woff"],
  ["IBM Plex Mono", "ibm-plex-mono-latin-400-normal.VQZwGNOI.woff"],
].map(([name, file]) => ({ name, data: readFileSync(asset(`_astro/${file}`)), weight: 400 }));

function line(children, style) {
  return { type: "div", props: { children, style: { display: "flex", ...style } } };
}

const copy = line(
  [
    line("CODEBYBEN   /   SOFTWARE FACTORY", { color: "#914011", fontSize: 23, letterSpacing: 1 }),
    line("Factory", { fontFamily: "Instrument Serif", fontSize: 172, letterSpacing: -6 }),
    line("npx skills add codebyben.dev", { fontSize: 23, letterSpacing: -0.5 }),
  ],
  {
    boxSizing: "border-box",
    width: 1200,
    height: 630,
    padding: "145px 54px",
    background: "#f3ead6",
    color: "#211a14",
    fontFamily: "IBM Plex Mono",
    flexDirection: "column",
    justifyContent: "space-between",
  },
);
const svg = await satori(copy, { width: 1200, height: 630, fonts });
const rails = readFileSync(asset("factory-kit.svg"), "utf8").trim();
const page = readFileSync(asset("factory-kit.html"), "utf8");
if (!page.includes(rails)) throw new Error("Factory illustration drifted from the page");
const card = svg.replace(
  "</svg>",
  `<g transform="translate(555 109) scale(.73)">${rails}</g></svg>`,
);
writeFileSync(asset("og/factory-kit.png"), new Resvg(card).render().asPng());
