import { expect, test } from "@playwright/test";

const logs = ["orders", "customers", "invoices"].map((path, i) => ({
	id: String(i), time: 1800000000 - i, elapsedMs: 20 + i, method: i === 1 ? "POST" : "GET",
	proxyUrl: "https://proxy.example/api/" + path,
	url: "https://internal.example/" + path,
	requestHeaders: "{}", requestBody: "", status: i ? 404 : 200,
	responseHeaders: '{"Content-Type":["application/json"]}', responseBody: '{"name":"猫"}'
}));

test("navigate requests and tabs, filter, and preserve the search draft", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: logs }));
	await page.goto("/app/");
	const rows = page.getByRole("listitem");
	await expect(rows).toHaveCount(3);
	await expect(page.getByRole("table")).toContainText("14 bytes");
	await page.keyboard.press("j");
	await expect(rows.nth(1).getByRole("button")).toBeFocused();
	await page.keyboard.press("]");
	await expect(page.getByRole("tab", { selected: true })).toHaveText("request");
	await page.keyboard.press("[");
	await page.keyboard.press("k");
	await expect(rows.first().getByRole("button")).toBeFocused();
	await page.keyboard.press("/");
	const search = page.getByRole("searchbox");
	await expect(search).toBeFocused();
	await page.keyboard.type("customers");
	await expect(rows).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(search).toHaveValue("customers");
	await page.keyboard.press("p");
	await expect(page.getByText("Paused", { exact: true })).toBeVisible();
	await page.keyboard.press("Shift+d");
	const dialog = page.getByRole("alertdialog");
	await expect(dialog.getByRole("textbox")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(search).toHaveValue("customers");
	await search.fill("");
	await page.getByRole("button", { name: "Toggle GET filter" }).click();
	await expect(rows).toHaveCount(2);
	await page.getByRole("button", { name: "Toggle 4xx filter" }).click();
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toContainText("invoices");
});

test("guard actions during composition, key repeat and deletion", async ({ page }) => {
	let deletes = 0;
	await page.route("**/api/logs", async route => {
		if (route.request().method() === "DELETE") {
			deletes++;
			return route.fulfill({ status: 204 });
		}
		return route.fulfill({ json: deletes ? [] : logs });
	});
	await page.goto("/app/");
	await expect(page.getByRole("listitem")).toHaveCount(3);
	const body = page.locator("body");
	for (const flags of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }]) {
		await body.dispatchEvent("keydown", { key: "з", code: "KeyP", ...flags });
		await expect(page.getByText("Live", { exact: true })).toBeVisible();
	}
	await body.dispatchEvent("keydown", { key: "з", code: "KeyP" });
	await expect(page.getByText("Paused", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Delete all logs" }).click();
	const dialog = page.getByRole("alertdialog");
	const input = dialog.getByRole("textbox");
	await input.fill("DELETE");
	await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
	await input.dispatchEvent("keydown", { key: "Enter", repeat: true });
	await expect(dialog).toBeVisible();
	await input.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(page.getByText("No requests yet")).toBeVisible();
	expect(deletes).toBe(1);
});

test("recover from a failed load and wrap long URLs on a phone", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 812 });
	await page.route("**/api/logs", route => route.fulfill({ status: 503 }));
	await page.goto("/app/");
	await expect(page.getByText("Couldn’t load requests")).toBeVisible();
	await page.route("**/api/logs", route => route.fulfill({ json: [{ ...logs[0], url: "a".repeat(500) }] }));
	await page.keyboard.press("r");
	await expect(page.getByRole("listitem")).toHaveCount(1);
	await expect(page.getByRole("tabpanel")).toContainText("a".repeat(500));
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	const tabs = page.getByRole("tablist");
	expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
	for (const tab of await page.getByRole("tab").all()) {
		await expect(tab).toHaveCSS("white-space", "nowrap");
	}
});

test("pause the stream, accept incoming requests and copy the selected log", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.clock.install();
	let count = 1;
	await page.route("**/api/logs", route => route.fulfill({ json: logs.slice(0, count) }));
	await page.goto("/app/");
	await expect(page.getByRole("listitem")).toHaveCount(1);
	await page.keyboard.press("p");
	count = 3;
	await page.clock.fastForward(3100);
	await expect(page.getByRole("button", { name: "2 new" })).toBeVisible();
	await expect(page.getByRole("listitem")).toHaveCount(1);
	await page.keyboard.press("i");
	await expect(page.getByRole("listitem")).toHaveCount(3);
	await page.keyboard.press("/");
	await page.keyboard.type("customers");
	await page.keyboard.press("Enter");
	await expect(page.getByRole("listitem").getByRole("button")).toBeFocused();
	await page.keyboard.press("Shift+c");
	await expect(page.getByText("Full log copied")).toBeVisible();
	expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toMatchObject(logs[1]);
});

test("keep focus and selection when navigating and cancelling deletion", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: logs }));
	await page.goto("/app/");
	const remove = page.getByRole("button", { name: "Delete all logs" });
	await remove.click();
	const dialog = page.getByRole("alertdialog");
	await expect(dialog.getByRole("textbox")).toBeFocused();
	await page.keyboard.press("p");
	await expect(dialog.getByRole("textbox")).toHaveValue("p");
	await expect(dialog.getByRole("button", { name: "Delete logs" })).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(remove).toBeFocused();
	await page.getByRole("combobox").selectOption("timeAsc");
	await expect(page.getByRole("listitem").first()).toContainText("invoices");
	await page.locator("li button[aria-current]").press("ArrowUp");
	await expect(page.locator("li button[aria-current]")).toContainText("customers");
	await page.getByRole("tab", { name: "overview" }).press("ArrowRight");
	await expect(page.getByRole("tab", { selected: true })).toHaveText("request");
	await page.keyboard.press("]");
	await expect(page.getByRole("tabpanel")).toContainText("猫");
});

test("highlight the whole selected row and keep keyboard focus distinct", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: logs }));
	await page.goto("/app/");
	const rows = page.getByRole("listitem").getByRole("button");
	await rows.nth(1).click();
	const selected = page.locator('li button[aria-current="true"]');
	await expect(selected).toContainText("customers");
	await expect(selected).toHaveCSS("box-shadow", "none");
	await expect(selected).toHaveCSS("border-left-width", "0px");
	const idle = await rows.first().evaluate(row => getComputedStyle(row).backgroundColor);
	await expect(selected).not.toHaveCSS("background-color", idle);
	await page.keyboard.press("j");
	await expect(selected).toContainText("invoices");
	await expect(selected).toBeFocused();
	await expect(selected).toHaveCSS("outline-style", "solid");
	await page.getByRole("searchbox").fill("no-such-request");
	await expect(page.getByText("No matching requests")).toBeVisible();
	await expect(page.getByRole("region", { name: "Request details" })).toHaveCount(0);
});

test("holding the search shortcut does not replace a draft", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: logs }));
	await page.goto("/app/");
	await expect(page.getByRole("listitem")).toHaveCount(3);
	const search = page.getByRole("searchbox");
	await search.fill("orders");
	await search.press("Escape");
	await page.keyboard.down("/");
	await page.keyboard.down("/");
	await page.keyboard.up("/");
	expect(await search.inputValue()).toBe("orders");
	await page.keyboard.press("/");
	await expect(search).toHaveValue("/");
});

const entries = Array.from({ length: 1200 }, (_, i) => ({
	...logs[0], id: String(i), time: logs[0].time - i, proxyUrl: "https://example.test/" + i
}));

test("keep a distant selection without rendering the entire sorted log", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: entries }));
	await page.goto("/app/");
	const rows = page.getByRole("listitem");
	await expect(rows).toHaveCount(500);
	await page.getByRole("combobox").selectOption("timeAsc");
	await expect(page.locator("li button[aria-current] .path")).toHaveText("/0");
	await expect(rows).toHaveCount(500);
	await page.getByRole("button", { name: "Show previous 250" }).click();
	await expect(rows).toHaveCount(750);
	await page.getByRole("combobox").selectOption("timeDesc");
	await expect(rows).toHaveCount(500);
	await expect(rows.first()).toContainText("/0");
});

test("brackets move tab focus only when navigating inside the tab list", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: logs }));
	await page.goto("/app/");
	const row = page.locator("li button[aria-current]");
	await row.press("]");
	await expect(row).toBeFocused();
	await page.getByRole("tab", { name: "request" }).press("]");
	await expect(page.getByRole("tab", { name: "response" })).toHaveAttribute("aria-selected", "true");
	await expect(page.getByRole("tab", { selected: true })).toBeFocused();
	await page.keyboard.press("ArrowLeft");
	await expect(page.getByRole("tab", { selected: true })).toHaveText("request");
});

test("highlight the original query string without matching HTML entities", async ({ page }) => {
	await page.route("**/api/logs", route => route.fulfill({ json: [{ ...logs[0], proxyUrl: "https://proxy.example/?a=b&c=d" }] }));
	await page.goto("/app/");
	const heading = page.getByRole("region", { name: "Request details" }).getByRole("heading");
	await expect(heading).toContainText("?a=b&c=d");
	await page.getByRole("searchbox").fill("a");
	await expect(heading.locator("mark").first()).toHaveText("a");
	expect(await heading.innerText()).toContain("?a=b&c=d");
});

for (const paused of [false, true]) {
	test(`keep the newest requests visible on ${paused ? "accepting a batch" : "live refresh"}`, async ({ page }) => {
		await page.clock.install();
		let start = 700;
		await page.route("**/api/logs", route => route.fulfill({ json: entries.slice(start) }));
		await page.goto("/app/");
		const paths = page.locator("li .path");
		await expect(paths.first()).toHaveText("/700");
		if (paused) await page.keyboard.press("p");
		start = 0;
		await page.clock.fastForward(3100);
		if (paused) {
			await expect(page.getByRole("button", { name: "700 new" })).toBeVisible();
			await page.keyboard.press("i");
		}
		await expect(paths.first()).toHaveText("/0");
		await expect(paths).toHaveCount(500);
		await expect(page.locator("li button").first()).toHaveAttribute("tabindex", "0");
		await expect(page.getByRole("heading", { name: "GET /700" })).toBeVisible();
		if (paused) {
			await page.keyboard.press("k");
			await expect(page.locator("li button[aria-current] .path")).toHaveText("/699");
		} else {
			await page.getByRole("combobox").press("Tab");
			await expect(page.locator("li button").first()).toBeFocused();
			await page.keyboard.press("ArrowDown");
			await expect(page.locator("li button[aria-current] .path")).toHaveText("/1");
		}
		await expect(paths).toHaveCount(500);
	});
}
