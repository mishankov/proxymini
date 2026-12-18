<svelte:options runes={true} />

<script lang="ts">
	import { TAB_OPTIONS } from "$lib/constants";
	import PayloadPanel from "$lib/components/PayloadPanel.svelte";
	import Copy from "@lucide/svelte/icons/copy";
	import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs";
	import type { EnrichedLog, InspectorTab } from "$lib/types";
	import { createEventDispatcher } from "svelte";
	import { byteLength, highlightText, requestPath, safeParseJSON } from "$lib/utils";

	type Props = {
		selected: EnrichedLog;
		activeTab?: InspectorTab;
		search?: string;
		copyBusy: boolean;
	};

	let { copyBusy, selected, activeTab = "overview", search = "" }: Props = $props();

	const dispatch = createEventDispatcher<{
		tabChange: InspectorTab;
		copyLog: void;
		copyValue: { value: string; message: string };
	}>();

	const canonicalRaw = $derived.by(() => {
		return JSON.stringify(
			{
				id: selected.id,
				time: selected.time,
				elapsedMs: selected.elapsedMs,
				method: selected.method,
				proxyUrl: selected.proxyUrl,
				url: selected.url,
				requestHeaders: safeParseJSON(selected.requestHeaders) ?? selected.requestHeaders,
				requestBody: selected.requestBody,
				status: selected.status,
				responseHeaders: safeParseJSON(selected.responseHeaders) ?? selected.responseHeaders,
				responseBody: selected.responseBody
			},
			null,
			2
		);
	});

	function findHeaderValue(entries: Array<{ key: string; value: string }>, headerName: string): string {
		const lookup = headerName.toLowerCase();
		const matched = entries.find((entry) => entry.key.toLowerCase() === lookup);
		return matched?.value ?? "";
	}

	const requestContentType = $derived(findHeaderValue(selected.requestHeadersEntries, "content-type"));
	const responseContentType = $derived(findHeaderValue(selected.responseHeadersEntries, "content-type"));

	const headers = $derived([
		{ name: "Request", raw: selected.requestHeaders, entries: selected.requestHeadersEntries },
		{ name: "Response", raw: selected.responseHeaders, entries: selected.responseHeadersEntries }
	]);
</script>

<section class="panel" aria-label="Request details">
	<div class="details">
		<div class="summary">
			<h2>
				<span class="method">{selected.methodNormalized}</span>
				{@html highlightText(requestPath(selected), search)}
			</h2>
			<button class="control quiet" disabled={copyBusy} onclick={() => dispatch("copyLog")}
				aria-label="Copy log JSON" aria-keyshortcuts="Shift+C" title="Copy log JSON (Shift+C)">
				<Copy size={15} /> Copy JSON
			</button>
			<div class="metadata">
				<span class="http-status" data-status={selected.statusClass}>HTTP {selected.status}</span>
				<span>{selected.elapsedFormatted}</span>
				<span>{selected.timeFormatted} UTC</span>
			</div>
		</div>
		<Tabs value={activeTab} onValueChange={(tab) => dispatch("tabChange", tab as InspectorTab)}>
			<TabsList class="tabs" aria-label="Inspector tabs" aria-keyshortcuts="[ ]" title="Previous / next tab ([ / ])">
				{#each TAB_OPTIONS as tab (tab)}
					<TabsTab value={tab}>{tab}</TabsTab>
				{/each}
				<span class="tab-hint ml-auto self-center" aria-hidden="true"><kbd>[</kbd> <kbd>]</kbd></span>
			</TabsList>
			<TabsPanel value="overview">
				<dl>
					<dt>Proxy URL</dt>
					<dd>{@html highlightText(selected.proxyUrl || "—", search)}</dd>
					<dt>Target URL</dt>
					<dd>{@html highlightText(selected.url || "—", search)}</dd>
					<dt>Request ID</dt>
					<dd>{@html highlightText(selected.id, search)}</dd>
				</dl>
				<table aria-label="Payload summary">
					<thead><tr><td></td><th>Request</th><th>Response</th></tr></thead>
					<tbody>
						<tr><th>Body size</th><td>{byteLength(selected.requestBody)} bytes</td><td>{byteLength(selected.responseBody)} bytes</td></tr>
						<tr><th>Headers</th><td>{selected.requestHeadersEntries.length}</td><td>{selected.responseHeadersEntries.length}</td></tr>
					</tbody>
				</table>
			</TabsPanel>
			<TabsPanel value="request">
				<PayloadPanel {copyBusy} title="Request body" value={selected.requestBody} contentType={requestContentType} {search}
					copyMessage="Request body copied" on:copy={(event) => dispatch("copyValue", event.detail)} />
			</TabsPanel>
			<TabsPanel value="response">
				<PayloadPanel {copyBusy} title="Response body" value={selected.responseBody} contentType={responseContentType} {search}
					copyMessage="Response body copied" on:copy={(event) => dispatch("copyValue", event.detail)} />
			</TabsPanel>
			<TabsPanel value="headers">
				{#each headers as group (group.name)}
					<div class="flex items-center justify-between">
						<h3>{group.name} headers</h3>
						<button class="control quiet" disabled={!group.raw || copyBusy} aria-label={'Copy ' + group.name + ' headers'}
							onclick={() => dispatch("copyValue", { value: group.raw, message: group.name + " headers copied" })}>
							<Copy size={14} /> Copy
						</button>
					</div>
					<dl class="headers">
						{#each group.entries as header (header.key)}
							<dt>{@html highlightText(header.key, search)}</dt>
							<dd>{@html highlightText(header.value, search)}</dd>
						{:else}
							<dd>No headers</dd>
						{/each}
					</dl>
				{/each}
			</TabsPanel>
			<TabsPanel value="raw">
				<PayloadPanel {copyBusy} title="Log JSON" value={canonicalRaw} {search} copyMessage="Log JSON copied"
					on:copy={(event) => dispatch("copyValue", event.detail)} />
			</TabsPanel>
		</Tabs>
	</div>
</section>

<style>
	section { container-type: inline-size; }
	.details { overflow: auto; overflow-wrap: anywhere; }
	.summary {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: baseline;
		gap: .375rem 1rem;
		padding: .75rem var(--gutter);
	}
	h2 { font: 600 1rem/1.5 var(--mono); }
	.method { margin-right: .35rem; font-size: .9375rem; }
	.metadata {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: .4rem 1.25rem;
		color: var(--muted);
		font: .8125rem/1.5 var(--mono);
	}
	.details :global(.tabs) {
		display: flex;
		gap: 1.5rem;
		padding: 0 var(--gutter);
		overflow-x: auto;
		border-bottom: 1px solid var(--line);
	}
	.details :global([role="tab"]) {
		height: 2.75rem;
		text-transform: capitalize;
		white-space: nowrap;
		color: var(--muted);
		font-size: .875rem;
		font-weight: 500;
		outline-offset: -2px;
	}
	.details :global([role="tab"]:hover) { color: white; }
	.details :global([aria-selected="true"]) { color: var(--accent); box-shadow: inset 0 -2px var(--accent); }
	.details :global([role="tabpanel"]) { padding: var(--gutter); outline-offset: -2px; }
	dt, th { font-size: .8125rem; font-weight: 500; color: var(--muted); }
	dd, tbody td { font: .8125rem/1.65 var(--mono); }
	dl { display: grid; grid-template-columns: 6.25rem minmax(0,1fr); gap: 1rem; margin-bottom: 1.5rem; }
	dt { line-height: 1.65; }
	table { width: 100%; text-align: right; }
	th, td { padding: .625rem 0; border-top: 1px solid var(--line); }
	tbody th { text-align: left; }
	.headers { margin: .75rem 0 1.25rem; grid-template-columns: 36% 1fr; gap: .75rem; }
	.headers dt { color: var(--accent); font-family: var(--mono); }

	@container (max-width: 550px) {
		.tab-hint { display: none; }
	}
	@container (max-width: 470px) {
		.summary { gap: .25rem .5rem; }
		.summary button { padding: 0; }
		h2, .method { font-size: .875rem; }
		.metadata, .http-status { font-size: .75rem; }
		.details :global(.tabs) { gap: .8rem; justify-content: space-between; }
		.details :global([role="tab"]) { font-size: .75rem; }
		.metadata { gap: .25rem .75rem; }
		dl:not(.headers) { grid-template-columns: 1fr; gap: .125rem; }
		dt:not(:first-child) { margin-top: .75rem; }
		.headers dt { margin-top: 0; }
	}
	@container (max-width: 345px) {
		.details :global(.tabs) { padding: 0 .5rem; gap: .4rem; }
	}
</style>
