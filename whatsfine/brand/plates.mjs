#!/usr/bin/env node
// Paints the recipe plates: one oil-impasto picture of each dish, in the manner
// of brianthackston.com's wardrobe and Laboratory plates, on a WhatsFine ground.
//
//   node brand/plates.mjs [--recipe <slug>]... [--seed <n>] [--dry-run]
//
// plates.json holds a line per recipe (Mealie's slug): what the dish looks like,
// its ground, and the seeds to paint. Several seeds give several to choose from;
// leave only the chosen one. Pictures go to brand/plates/<slug>-<seed>.png
// (gitignored: the same line and seed paint the same picture again).
//
// Runs on the PC that has ComfyUI, which must be up. FLUX.2 Klein 4B, Apache-2.0,
// so the pictures may be published. Node 22+, no dependencies, downloads nothing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cli } from "../seed/lib/mealie.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const COMFY = process.env.COMFY_URL ?? "http://127.0.0.1:8188";
// 4:3, the dish in the middle: Mealie's card and the site's 16:9 and 1:1 crops all keep it.
const width = 1536;
const height = 1152;

const GROUNDS = {
	cream: "warm cream, pale butter and soft apricot, with one thin seam of tomato red low down",
	sun: "sunflower yellow, marigold and warm cream, with a deep forest green lower band",
	tomato: "tomato red, coral and warm cream, with a deep forest green lower band",
	forest: "deep forest green, teal green and sage, with one thin seam of sunflower yellow low down",
};

export const prompt = ({ look, ground }) =>
	`A thick oil impasto painting, heavy visible palette-knife strokes and ridged matte paint, joyful and vivid, of ${look}. ` +
	"The food is plainly recognisable and appetising, painted large and whole in the centre of the canvas with room on every side, on a plain table, in the same thick wet strokes as everything else. " +
	`Behind it, the whole background is undulating horizontal palette-knife impasto bands of ${GROUNDS[ground]}, wall to wall. ` +
	"Museum-quality fine art, rich saturated pigment, not a photograph. Absolutely no text, no letters, no numbers, no logos, no labels, no signature, no people, no hands, no frame, no border.";

const workflow = (text, seed) => ({
	1: { class_type: "UNETLoader", inputs: { unet_name: "flux-2-klein-4b-fp8.safetensors", weight_dtype: "default" } },
	2: { class_type: "CLIPLoader", inputs: { clip_name: "qwen_3_4b.safetensors", device: "default", type: "flux2" } },
	3: { class_type: "VAELoader", inputs: { vae_name: "flux2-vae.safetensors" } },
	4: { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text } },
	5: { class_type: "ConditioningZeroOut", inputs: { conditioning: ["4", 0] } },
	6: { class_type: "CFGGuider", inputs: { cfg: 1, model: ["1", 0], positive: ["4", 0], negative: ["5", 0] } },
	7: { class_type: "RandomNoise", inputs: { noise_seed: seed } },
	8: { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
	9: { class_type: "Flux2Scheduler", inputs: { width, height, steps: 4 } },
	10: { class_type: "EmptyFlux2LatentImage", inputs: { batch_size: 1, width, height } },
	11: { class_type: "SamplerCustomAdvanced", inputs: { guider: ["6", 0], latent_image: ["10", 0], noise: ["7", 0], sampler: ["8", 0], sigmas: ["9", 0] } },
	12: { class_type: "VAEDecode", inputs: { samples: ["11", 0], vae: ["3", 0] } },
	13: { class_type: "SaveImage", inputs: { filename_prefix: "recipe-plate", images: ["12", 0] } },
});

async function paint(text, seed) {
	const res = await fetch(`${COMFY}/prompt`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ prompt: workflow(text, seed) }),
	});
	const { prompt_id: id, ...refused } = await res.json();
	if (!id) throw new Error(`ComfyUI refused the job: ${JSON.stringify(refused).slice(0, 600)}`);
	for (const t0 = Date.now(); Date.now() - t0 < 600_000; ) {
		await new Promise((r) => setTimeout(r, 1000));
		const job = (await (await fetch(`${COMFY}/history/${id}`)).json())[id];
		if (job?.status?.status_str === "error") throw new Error(`ComfyUI: ${JSON.stringify(job.status.messages?.at(-1)).slice(0, 600)}`);
		const image = job?.outputs?.["13"]?.images?.[0];
		if (image) return Buffer.from(await (await fetch(`${COMFY}/view?${new URLSearchParams(image)}`)).arrayBuffer());
	}
	throw new Error("ComfyUI: no picture after ten minutes");
}

const { flag, opt, all } = cli(process.argv.slice(2), ["--recipe", "--seed"]);
const plates = JSON.parse(readFileSync(join(here, "plates.json"), "utf8"));
const wanted = all("--recipe");
for (const slug of wanted) if (!plates[slug]) throw new Error(`no "${slug}" in plates.json`);
mkdirSync(join(here, "plates"), { recursive: true });
for (const slug of wanted.length ? wanted : Object.keys(plates)) {
	const plate = plates[slug];
	for (const seed of opt("--seed") ? [Number(opt("--seed"))] : plate.seeds) {
		if (flag("--dry-run")) {
			console.log(`${slug} ${seed}: ${prompt(plate)}\n`);
			continue;
		}
		const t0 = Date.now();
		writeFileSync(join(here, "plates", `${slug}-${seed}.png`), await paint(prompt(plate), seed));
		console.log(`${slug}-${seed}.png  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
	}
}
