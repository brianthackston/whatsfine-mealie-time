// Adds the WhatsFine stylesheet to Mealie's pages on their way through
// Cloudflare. Files in public/ (fonts, the stylesheet, the home-screen icons)
// are served before this runs; everything else goes to Mealie unchanged.
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		// ORIGIN is only for local tests (wrangler dev --var ORIGIN:http://localhost:9925).
		const res = await fetch(env.ORIGIN ? new Request(env.ORIGIN + url.pathname + url.search, request) : request);
		if (!res.headers.get("content-type")?.startsWith("text/html")) return res;
		return new HTMLRewriter()
			.on("head", { element: (head) => head.append('<link rel="stylesheet" href="/wf/wf.css">', { html: true }) })
			.transform(res);
	},
};
