#!/usr/bin/env node
// Puts a cut-out food photo on a WhatsFine cut-paper background.
//
//   node brand/photos.mjs <cutout.png>... [--bleed] [--out <folder>]
//
// Each cut-out is a transparent PNG named for the recipe's Mealie slug, trimmed
// to the food. Out comes <slug>.png, 1600x1200: the food as a sticker (white
// edge, hard forest shadow) on layers of cut paper.
//
// What every card shares: cream and forest, the sticker, the paper grain, and one
// accent per card (the brand kit's rule). What differs: the accent, the shapes, the
// pattern printed on the accent, and which way round it all sits. The slug picks
// them, so a recipe always gets the same card, and an accent too close to the
// food's own color is passed over (no yellow card behind macaroni).
//
// --bleed is for a close-up whose food runs off both sides of the photo: it fills
// the width and runs off the bottom, so no cut edge shows.
// Mealie's card trims 4:3 top and bottom, so the food stays inside the middle 80%
// of the height.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const W = 1600;
const H = 1200;
// The same values as the site's tokens.css.
const FOREST = "#113939";
const CREAM = "#FBF4E6";
const ACCENTS = {
	tomato: { fill: "#F0432B", deep: "#C7301C" },
	punch: { fill: "#FF4D9D", deep: "#D62B7C" },
	electric: { fill: "#1B9CE0", deep: "#1077B0" },
	sun: { fill: "#FFC22E", deep: "#E29A00" },
};

/* ---------- patterns, printed on the accent ---------- */
// `a` is the accent; each fills a shape through url(#print).
const tile = (w, h, body, extra = "") => `<pattern id="print" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${extra}>${body}</pattern>`;
const PATTERNS = {
	dots: () => tile(80, 80, `<circle cx="40" cy="40" r="13" fill="#fff" fill-opacity=".3"/>`),
	bigdots: (a) => tile(180, 180, `<g fill="${a.deep}" fill-opacity=".55"><circle cx="45" cy="45" r="34"/><circle cx="135" cy="135" r="34"/></g>`),
	gingham: (a) => tile(120, 120, `<g fill="${a.deep}" fill-opacity=".38"><rect width="60" height="120"/><rect width="120" height="60"/></g>`),
	stripes: () => tile(96, 96, `<rect width="40" height="96" fill="#fff" fill-opacity=".26"/>`, ` patternTransform="rotate(35)"`),
	check: (a) => tile(120, 120, `<g fill="${a.deep}" fill-opacity=".45"><rect width="60" height="60"/><rect x="60" y="60" width="60" height="60"/></g>`, ` patternTransform="rotate(45)"`),
	squiggle: () => tile(160, 84, `<path d="M-40 42C-20 10 20 10 40 42S100 74 120 42S180 10 200 42" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="13"/>`),
	terrazzo: (a) =>
		tile(
			320,
			320,
			`<g fill="${CREAM}" fill-opacity=".75"><path d="M30 40L78 28L88 66L50 84Z"/><path d="M190 120L232 110L250 150L204 160Z"/><path d="M90 220L128 236L112 272L74 258Z"/><path d="M262 250L300 262L286 294L252 284Z"/></g><g fill="${a.deep}"><path d="M150 30L186 48L170 78L140 64Z"/><path d="M28 150L66 144L74 180L36 190Z"/><path d="M180 220L214 206L230 238L196 256Z"/><path d="M270 50L304 62L292 92L262 84Z"/></g><g fill="${FOREST}"><path d="M110 120L134 112L142 138L116 146Z"/><path d="M262 180L288 190L278 212L254 204Z"/><path d="M20 276L46 268L54 294L28 304Z"/><path d="M150 284L174 290L166 312L144 306Z"/></g>`,
		),
	plus: () => tile(110, 110, `<path d="M55 33V77M33 55H77" stroke="#fff" stroke-opacity=".42" stroke-width="13" stroke-linecap="round"/>`, ` patternTransform="rotate(12)"`),
};

/* ---------- shapes: sheets of cut paper, back to front ---------- */
// p = the patterned accent, d = its deep tone, f = forest, c = cream.
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const rays = (cx, cy, n) =>
	Array.from({ length: n }, (_, i) => {
		const at = (t) => `${(cx + 1900 * Math.cos(t)).toFixed(0)} ${(cy + 1900 * Math.sin(t)).toFixed(0)}`;
		const t = (i / n) * 2 * Math.PI + 0.06;
		return `M${cx} ${cy}L${at(t)}L${at(t + Math.PI / n)}Z`;
	}).join("");
const scallops = (y, n) => `M0 0H${W}V${y}${`a${W / n / 2} ${W / n / 2} 0 0 1 ${-W / n} 0`.repeat(n)}Z`;
// A Matisse-like frond: a stem with rounded lobes, drawn about the origin.
const FROND = "M0 250C-14 190-10 150-16 120C-60 150-120 130-130 90C-90 70-40 76-18 92C-20 70-20 50-20 34C-64 54-116 30-122-12C-80-26-36-14-18 8C-18-20-16-44-12-66C-50-60-88-92-86-132C-46-132-14-108-6-84C-6-130 0-170 10-200C34-170 40-128 26-84C42-106 76-122 110-112C104-72 64-46 26-50C26-30 26-8 24 10C46-12 88-22 126-4C114 36 66 56 26 38C26 54 28 74 28 94C54 76 102 74 134 98C116 138 64 150 28 124C30 156 32 196 24 250Z";
const frond = (x, y, s, r) => ({ d: FROND, t: `translate(${x} ${y}) rotate(${r}) scale(${s})` });

const SHAPES = {
	waves: [
		["p", "M0 0H1600V430C1400 300 1180 360 1010 520C800 720 560 560 360 700C220 800 110 830 0 800Z"],
		["f", "M1600 820C1420 760 1300 900 1120 960C900 1030 700 960 520 1200H1600Z"],
	],
	burst: [
		["p", "M0 0H1600V1200H0Z"],
		["c", rays(800, 600, 11)],
		["f", "M0 1200V960C180 900 330 1000 470 1040C620 1090 700 1130 760 1200Z"],
	],
	hills: [
		["d", circle(1190, 360, 300)],
		["f", circle(1250, 1210, 560)],
		["p", circle(330, 1260, 800)],
		["d", circle(930, 1440, 420)],
	],
	rainbow: [
		["f", circle(0, 1200, 1480)],
		["c", circle(0, 1200, 1220)],
		["p", circle(0, 1200, 980)],
		["d", circle(0, 1200, 420)],
	],
	table: [
		["f", "M0 0H1600V700H0Z"],
		["c", circle(800, 560, 520)],
		["p", "M0 790C300 760 520 800 800 780C1100 758 1340 800 1600 776V1200H0Z"],
	],
	awning: [
		["p", scallops(520, 6)],
		["f", scallops(150, 8)],
		["d", "M0 1040C400 1010 900 1060 1600 1020V1200H0Z"],
	],
	strips: [
		["p", "M-40 -40H760L380 1240H-40Z"],
		["f", "M1180 -40H1640V1240H800Z"],
		["d", "M1390 -40H1500L1120 1240H1010Z"],
	],
	leaves: [
		["p", "M0 0H1600V1200H0Z"],
		["c", "M230 190C460 40 790 120 1090 90C1400 70 1530 300 1480 590C1450 840 1500 1030 1210 1090C900 1150 640 1060 400 1100C130 1120 110 840 130 620C150 420 70 300 230 190Z"],
		["f", frond(200, 940, 1.05, -28)],
		["f", frond(1420, 250, 1.05, 150)],
		["d", frond(1390, 1010, 0.75, 35)],
		["d", frond(190, 200, 0.75, 205)],
	],
};

/* ---------- choosing ---------- */
function hash(text) {
	let n = 2166136261;
	for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
	n ^= n >>> 15;
	n = Math.imul(n, 2246822507);
	return (n ^ (n >>> 13)) >>> 0;
}
const pick = (list, text) => list[hash(text) % list.length];
const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** The food's average color, from a small render of the cut-out. */
function averageColor(png) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><image href="data:image/png;base64,${png.toString("base64")}" width="64" height="64" preserveAspectRatio="none"/></svg>`;
	const px = new Resvg(svg).render().pixels;
	const sum = [0, 0, 0, 0];
	for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 4; c++) sum[c] += px[i + c]; // premultiplied
	return sum.slice(0, 3).map((v) => (v / sum[3]) * 255);
}

// Tomato is the kit's color for recipes, so it gets two chances in five.
const WEIGHTED = ["tomato", "tomato", "punch", "electric", "sun"];
function accentFor(slug, food) {
	const clear = WEIGHTED.filter((name) => Math.hypot(...rgb(ACCENTS[name].fill).map((v, i) => v - food[i])) > 100);
	return ACCENTS[pick(clear, `${slug}:accent`)];
}

/* ---------- drawing ---------- */
function size(png) {
	if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("the cut-out has to be a PNG with a transparent background");
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

// A touch larger than the picture, so no sheet's own edge shows at the rim.
const TURNS = ["translate(-16 -12) scale(1.02)", `translate(${W + 16} -12) scale(-1.02 1.02)`];

function compose(slug, png, bleed) {
	const [pw, ph] = size(png);
	const scale = bleed ? W / pw : Math.min(1240 / pw, 930 / ph);
	const [w, h] = [pw * scale, ph * scale];
	const y = bleed ? Math.max(H * 0.14, H - h) : (H - h) / 2;

	const accent = accentFor(slug, averageColor(png));
	const shapes = pick(Object.values(SHAPES), `${slug}:shape`);
	const print = pick(Object.values(PATTERNS), `${slug}:print`)(accent);
	const turn = pick(TURNS, `${slug}:turn`);
	const ink = { p: accent.fill, d: accent.deep, f: FOREST, c: CREAM };
	const sheets = shapes
		.map(([name, shape]) => {
			const at = shape.t ? ` transform="${shape.t}"` : "";
			const path = (fill) => `<path d="${shape.d ?? shape}"${at} fill="${fill}"/>`;
			return `<g filter="url(#sheet)">${path(ink[name])}${name === "p" ? path("url(#print)") : ""}</g>`;
		})
		.join("\n");

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
${print}
<filter id="sheet" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
<feOffset in="SourceAlpha" dx="7" dy="9" result="under"/>
<feFlood flood-color="${FOREST}" flood-opacity=".3"/><feComposite in2="under" operator="in" result="shade"/>
<feMerge><feMergeNode in="shade"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="5" seed="${hash(slug) % 97}"/>
<feDiffuseLighting surfaceScale="2.6" diffuseConstant="1.13" lighting-color="#fff"><feDistantLight azimuth="235" elevation="62"/></feDiffuseLighting>
</filter>
<filter id="sticker" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
<feComponentTransfer in="SourceAlpha" result="solid"><feFuncA type="linear" slope="3" intercept="-1"/></feComponentTransfer>
<feMorphology in="solid" operator="dilate" radius="11" result="wide"/>
<feGaussianBlur in="wide" stdDeviation="5" result="soft"/>
<feComponentTransfer in="soft" result="edge"><feFuncA type="linear" slope="6" intercept="-2"/></feComponentTransfer>
<feFlood flood-color="#fff" result="white"/><feComposite in="white" in2="edge" operator="in" result="sticker"/>
<feOffset in="edge" dx="20" dy="20" result="moved"/>
<feFlood flood-color="${FOREST}" result="forest"/><feComposite in="forest" in2="moved" operator="in" result="shadow"/>
<feMerge><feMergeNode in="shadow"/><feMergeNode in="sticker"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
</defs>
<rect width="${W}" height="${H}" fill="${CREAM}"/>
<g transform="${turn}">
${sheets}
</g>
<rect width="${W}" height="${H}" filter="url(#grain)" style="mix-blend-mode:multiply" opacity=".5"/>
<g filter="url(#sticker)"><image href="data:image/png;base64,${png.toString("base64")}" x="${(W - w) / 2}" y="${y}" width="${w}" height="${h}"/></g>
</svg>`;
}

const args = process.argv.slice(2);
const bleed = args.includes("--bleed");
if (bleed) args.splice(args.indexOf("--bleed"), 1);
const at = args.indexOf("--out");
const out = at < 0 ? join(import.meta.dirname, "photos") : args.splice(at, 2)[1];
if (!out || !args.length) throw new Error("usage: node brand/photos.mjs <cutout.png>... [--bleed] [--out <folder>]");
mkdirSync(out, { recursive: true });
for (const file of args) {
	const slug = basename(file, ".png");
	writeFileSync(join(out, `${slug}.png`), new Resvg(compose(slug, readFileSync(file), bleed)).render().asPng());
	console.log(`${slug}.png`);
}
