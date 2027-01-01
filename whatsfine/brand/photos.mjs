#!/usr/bin/env node
// Puts a cut-out food photo on the WhatsFine cut-paper background.
//
//   node brand/photos.mjs <cutout.png>... [--bleed] [--out <folder>]
//
// Each cut-out is a transparent PNG named for the recipe's Mealie slug, trimmed
// to the food. Out comes <slug>.png, 1600x1200: the food as a sticker (white
// edge, hard forest shadow) on tomato, cream and forest. The shapes turn four
// ways by slug, so neighbouring cards differ and a recipe always gets the same one.
// --bleed is for a close-up whose food runs off both sides of the photo: it fills
// the width and runs off the bottom, so no cut edge shows.
// The dots match the no-photo panel's at card size. Mealie's card trims 4:3 top
// and bottom, so the food stays inside the middle 80% of the height.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const W = 1600;
const H = 1200;
const FOREST = "#113939";
const TURNS = ["", `translate(${W} 0) scale(-1 1)`, `translate(0 ${H}) scale(1 -1)`, `rotate(180 ${W / 2} ${H / 2})`];

const TOMATO_SHAPE = "M0 0H1600V430C1400 300 1180 360 1010 520C800 720 560 560 360 700C220 800 110 830 0 800Z";
const FOREST_SHAPE = "M1600 820C1420 760 1300 900 1120 960C900 1030 700 960 520 1200H1600Z";

function size(png) {
	if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("the cut-out has to be a PNG with a transparent background");
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

function compose(slug, png, bleed) {
	const [pw, ph] = size(png);
	const scale = bleed ? W / pw : Math.min(1240 / pw, 930 / ph);
	const [w, h] = [pw * scale, ph * scale];
	const y = bleed ? Math.max(H * 0.14, H - h) : (H - h) / 2;
	const turn = TURNS[[...slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % TURNS.length];
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<pattern id="dots" width="80" height="80" patternUnits="userSpaceOnUse"><circle cx="40" cy="40" r="12.5" fill="#fff" fill-opacity=".25"/></pattern>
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
<rect width="${W}" height="${H}" fill="#FBF4E6"/>
<g${turn && ` transform="${turn}"`}><path d="${TOMATO_SHAPE}" fill="#F0432B"/><path d="${TOMATO_SHAPE}" fill="url(#dots)"/><path d="${FOREST_SHAPE}" fill="${FOREST}"/></g>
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
