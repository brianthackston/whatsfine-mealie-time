#!/usr/bin/env node
// Puts a cut-out food photo on a quiet background of ripples.
//
//   node brand/photos.mjs <cutout.png>... [--color <name>] [--bleed] [--out <folder>]
//
// Each cut-out is a transparent PNG named for the recipe's Mealie slug, trimmed
// to the food. Out comes <slug>.png, 1600x1200: the food with a thin white edge and
// a soft shadow, and rings of one pale color that follow the food's own outline
// and fade toward the rim. The outline makes each background its own.
//
// The slug picks the color, so a recipe always gets the same one, and a color too
// close to the food's own is passed over. --color chooses it by hand: use it when
// two recipes that look alike (boxed macaroni) land on the same color.
//
// --bleed is for a close-up whose food runs off both sides of the photo: it fills
// the width and runs off the bottom, so no cut edge shows.
// Mealie's card trims 4:3 top and bottom, so the food stays inside the middle 80%
// of the height.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { Resvg } from "@resvg/resvg-js";

const W = 1600;
const H = 1200;
const FOREST = "#113939"; // as in the site's tokens.css
// [at the food, at the rim]. Softer than the brand kit's accents on purpose: at
// full strength they competed with the food.
const COLORS = {
	butter: ["#F6D173", "#FCEECA"],
	blush: ["#F2A9B8", "#FCE4E8"],
	sky: ["#93C6E0", "#E0EFF7"],
	sage: ["#A6C39A", "#E5EDDF"],
	peach: ["#F4AE88", "#FCE7D9"],
	lilac: ["#BBAADB", "#ECE8F5"],
};
const RINGS = 6;

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t))})`;

function hash(text) {
	let n = 2166136261;
	for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
	n ^= n >>> 15;
	n = Math.imul(n, 2246822507);
	return (n ^ (n >>> 13)) >>> 0;
}

/** The food's average color, from a small render of the cut-out. */
function averageColor(png) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><image href="data:image/png;base64,${png.toString("base64")}" width="64" height="64" preserveAspectRatio="none"/></svg>`;
	const px = new Resvg(svg).render().pixels;
	const sum = [0, 0, 0, 0];
	for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 4; c++) sum[c] += px[i + c]; // premultiplied
	return sum.slice(0, 3).map((v) => (v / sum[3]) * 255);
}

function colorFor(slug, png) {
	const food = averageColor(png);
	const distance = (name) => Math.hypot(...rgb(COLORS[name][0]).map((v, i) => v - food[i]));
	const names = Object.keys(COLORS).sort((a, b) => distance(b) - distance(a));
	const clear = names.filter((name) => distance(name) > 75);
	return clear.length ? clear.sort()[hash(slug) % clear.length] : names[0];
}

function size(png) {
	if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("the cut-out has to be a PNG with a transparent background");
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

/** Each ring is the one inside it, grown: blurred, then cut off hard again. */
function ripples([near, far]) {
	let steps = "";
	let stack = "";
	for (let i = 1; i <= RINGS; i++) {
		steps += `<feGaussianBlur in="ring${i - 1}" stdDeviation="52" result="blur"/>
<feComponentTransfer in="blur" result="ring${i}"><feFuncA type="linear" slope="40" intercept="-2.4"/></feComponentTransfer>
<feFlood flood-color="${mix(near, far, (i - 1) / RINGS)}"/><feComposite in2="ring${i}" operator="in" result="color${i}"/>
`;
		stack = `<feMergeNode in="color${i}"/>${stack}`;
	}
	return `<filter id="ripples" filterUnits="userSpaceOnUse" x="-300" y="-300" width="${W + 600}" height="${H + 600}" color-interpolation-filters="sRGB">
<feComponentTransfer in="SourceAlpha" result="ring0"><feFuncA type="linear" slope="3" intercept="-1"/></feComponentTransfer>
${steps}<feMerge>${stack}</feMerge>
</filter>`;
}

function compose(png, color, bleed) {
	const [pw, ph] = size(png);
	const scale = bleed ? W / pw : Math.min(1240 / pw, 930 / ph);
	const [w, h] = [pw * scale, ph * scale];
	const y = bleed ? Math.max(H * 0.14, H - h) : (H - h) / 2;
	const food = `<image href="data:image/png;base64,${png.toString("base64")}" x="${(W - w) / 2}" y="${y}" width="${w}" height="${h}"/>`;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
${ripples(COLORS[color])}
<filter id="sticker" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">
<feComponentTransfer in="SourceAlpha" result="solid"><feFuncA type="linear" slope="3" intercept="-1"/></feComponentTransfer>
<feMorphology in="solid" operator="dilate" radius="6" result="wide"/>
<feGaussianBlur in="wide" stdDeviation="4" result="soft"/>
<feComponentTransfer in="soft" result="edge"><feFuncA type="linear" slope="6" intercept="-2"/></feComponentTransfer>
<feFlood flood-color="#fff"/><feComposite in2="edge" operator="in" result="white"/>
<feGaussianBlur in="edge" stdDeviation="18" result="haze"/><feOffset in="haze" dy="16" result="moved"/>
<feFlood flood-color="${FOREST}" flood-opacity=".32"/><feComposite in2="moved" operator="in" result="shadow"/>
<feMerge><feMergeNode in="shadow"/><feMergeNode in="white"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
</defs>
<rect width="${W}" height="${H}" fill="${COLORS[color][1]}"/>
<g filter="url(#ripples)">${food}</g>
<g filter="url(#sticker)">${food}</g>
</svg>`;
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { bleed: { type: "boolean" }, color: { type: "string" }, out: { type: "string", default: join(import.meta.dirname, "photos") } },
});
if (!positionals.length) throw new Error("usage: node brand/photos.mjs <cutout.png>... [--color <name>] [--bleed] [--out <folder>]");
if (values.color && !COLORS[values.color]) throw new Error(`--color is one of: ${Object.keys(COLORS).join(", ")}`);
mkdirSync(values.out, { recursive: true });
for (const file of positionals) {
	const slug = basename(file, ".png");
	const png = readFileSync(file);
	const color = values.color ?? colorFor(slug, png);
	writeFileSync(join(values.out, `${slug}.png`), new Resvg(compose(png, color, values.bleed)).render().asPng());
	console.log(`${slug}.png ${color}`);
}
