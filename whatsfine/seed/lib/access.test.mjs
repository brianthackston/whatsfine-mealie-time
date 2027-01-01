import assert from "node:assert/strict";
import { test } from "node:test";
import { accessHeaders } from "./mealie.mjs";

test("Access headers need both halves of the service token", () => {
	assert.deepEqual(accessHeaders({}), {});
	assert.deepEqual(accessHeaders({ CF_ACCESS_CLIENT_ID: "a" }), {});
	assert.deepEqual(accessHeaders({ CF_ACCESS_CLIENT_ID: "a", CF_ACCESS_CLIENT_SECRET: "b" }), {
		"CF-Access-Client-Id": "a",
		"CF-Access-Client-Secret": "b",
	});
});
