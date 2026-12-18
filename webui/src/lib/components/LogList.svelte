<script lang="ts">
	import Inbox from "@lucide/svelte/icons/inbox";
	import SearchX from "@lucide/svelte/icons/search-x";
	import WifiOff from "@lucide/svelte/icons/wifi-off";
	import { RENDER_STEP } from "$lib/constants";
	import type { EnrichedLog, SortOption } from "$lib/types";
	import { highlightText, requestPath } from "$lib/utils";

	type Props = {
		logs: EnrichedLog[];
		selectedLogId: string | null;
		renderStart: number;
		renderLimit: number;
		totalCount: number;
		search: string;
		recentlyAddedIds: Set<string>;
		sort: SortOption;
		setSort: (sort: SortOption) => void;
		select: (id: string) => void;
		showMore: (previous?: boolean) => void;
		loading: boolean;
		failed: boolean;
	};

	let { logs, selectedLogId, renderStart, renderLimit, totalCount, search, recentlyAddedIds,
		sort, setSort, select, showMore, loading, failed }: Props = $props();
	const renderEnd = $derived(Math.min(renderStart + renderLimit, logs.length));
	const rendered = $derived(logs.slice(renderStart, renderEnd));
	const tabStop = $derived(rendered.find((log) => log.id === selectedLogId) ?? rendered[0]);
</script>

<section class="panel" aria-label="Request logs">
	<div class="panel-heading">
		<div class="flex min-w-0 flex-wrap items-center gap-x-4">
			<h2>Requests <span>{logs.length}{logs.length !== totalCount ? ' / ' + totalCount : ''}</span></h2>
			<span class="hint" title="Next / previous request"><kbd>J</kbd> <kbd>K</kbd></span>
		</div>
		<label class="sort">
			<select aria-label="Sort logs" value={sort} onchange={(event) => setSort(event.currentTarget.value as SortOption)}>
				<option value="timeDesc">Newest first</option>
				<option value="timeAsc">Oldest first</option>
				<option value="statusDesc">Highest status first</option>
			</select>
		</label>
	</div>
	{#if rendered.length === 0}
		<div class="empty">
			{#if loading}
				Loading requests…
			{:else if failed && !totalCount}
				<WifiOff /><h3>Couldn’t load requests</h3>
				<p>Check your connection and try Refresh.</p>
			{:else if totalCount}
				<SearchX /><h3>No matching requests</h3>
				<p>Try a different search or remove a filter.</p>
			{:else}
				<Inbox /><h3>No requests yet</h3>
				<p>Send a request through the proxy to see it here.</p>
			{/if}
		</div>
	{:else}
		<div class="rows">
			<div class="columns" aria-hidden="true">
				<span class="time">Time (UTC)</span><span>Method</span><span>Path</span><span>Status</span><span>Duration</span>
			</div>
			{#if renderStart > 0}
				<button class="control mx-auto my-3 flex" onclick={() => showMore(true)}>Show previous {Math.min(RENDER_STEP, renderStart)}</button>
			{/if}
			<ul aria-label="Requests" aria-keyshortcuts="J K ArrowUp ArrowDown">
				{#each rendered as log (log.id)}
					<li>
						<button data-log-id={log.id} aria-current={selectedLogId === log.id ? "true" : undefined}
							tabindex={tabStop === log ? 0 : -1}
							class:fresh={recentlyAddedIds.has(log.id)}
							title={log.timeFormatted + " UTC\n" + log.proxyUrl + "\n" + log.url}
							onclick={() => select(log.id)}>
							<span class="time">{log.timeFormatted.slice(11)}</span>
							<span class="method truncate">{log.methodNormalized}</span>
							<span class="path truncate">{@html highlightText(requestPath(log), search)}</span>
							<span class="target truncate">{@html highlightText(log.url, search)}</span>
							<span class="http-status" data-status={log.statusClass}>{log.status}</span>
							<span class="duration">{log.elapsedFormatted}</span>
						</button>
					</li>
				{/each}
			</ul>
			{#if logs.length > renderEnd}
				<button class="control mx-auto my-3 flex" onclick={() => showMore()}>Show {Math.min(RENDER_STEP, logs.length - renderEnd)} more ({rendered.length} of {logs.length})</button>
			{/if}
		</div>
	{/if}
</section>

<style>
	section { container-type: inline-size; }
	h2 span { font-size: .8125rem; color: var(--muted); margin-left: .35rem; font-weight: 500; }
	.sort { color: #c4cfdf; font-size: .8125rem; }
	select { min-height: 2rem; field-sizing: content; }
	.rows { overflow: auto; scroll-padding-top: 2.25rem; }
	.columns, li button {
		display: grid;
		grid-template-columns: 5.2rem 4.25rem minmax(0,1fr) 3.25rem 4.8rem;
		column-gap: .75rem;
		align-items: center;
		width: 100%;
		padding: 0 var(--gutter);
		text-align: left;
		border-bottom: 1px solid var(--line);
	}
	.columns {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--raised);
		color: #bac6d8;
		font-weight: 500;
		font-size: .75rem;
		height: 2.25rem;
	}
	li button {
		grid-template-areas: "time method path status duration" "time method target status duration";
		row-gap: .125rem;
		padding-block: .625rem;
		font: .8125rem/1.4 var(--mono);
	}
	li button:hover { background: var(--raised); }
	li button[aria-current] { background: var(--selected); }
	li button[aria-current] .path { font-weight: 700; color: white; }
	li button[aria-current] .target { color: #c2d6e6; }
	li button:focus-visible { outline-offset: -2px; }
	.method { grid-area: method; }
	.path { grid-area: path; }
	.target { grid-area: target; }
	.http-status { grid-area: status; }
	.duration { grid-area: duration; }
	li .time { grid-area: time; }
	.time, .duration, .target { font-size: .75rem; color: var(--muted); }
	.columns span:last-child, .duration { text-align: right; }
	.fresh .time { color: var(--accent); }
	@container (max-width: 560px) {
		.columns, .hint { display: none; }
		.rows { scroll-padding-top: 0; }
		li button {
			grid-template-columns: 4.25rem minmax(0,1fr) 4rem;
			grid-template-areas: "method path status" "time target duration";
			column-gap: .5rem;
			row-gap: .25rem;
		}
		.http-status { text-align: right; }
	}
</style>
