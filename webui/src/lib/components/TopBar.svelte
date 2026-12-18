<script lang="ts">
	import Pause from "@lucide/svelte/icons/pause";
	import Play from "@lucide/svelte/icons/play";
	import RefreshCw from "@lucide/svelte/icons/refresh-cw";
	import Search from "@lucide/svelte/icons/search";
	import Trash2 from "@lucide/svelte/icons/trash-2";
	import { Input } from "@ui-sdk/svelte/input";
	import { Toggle } from "@ui-sdk/svelte/toggle";
	import { METHOD_OPTIONS, POLL_INTERVAL_MS, STATUS_OPTIONS } from "$lib/constants";
	import type { StatusFilter } from "$lib/types";

	type Props = {
		search: string;
		selectedMethods: Set<string>;
		selectedStatuses: Set<StatusFilter>;
		isPaused: boolean;
		incomingCount: number;
		canDelete: boolean;
		loading: boolean;
		failed: boolean;
		refreshing: boolean;
		setSearch: (value: string) => void;
		toggleMethod: (method: string) => void;
		toggleStatus: (status: StatusFilter) => void;
		togglePause: () => void;
		refresh: () => void;
		openDeleteModal: () => void;
		applyIncoming: () => void;
	};

	let { search, selectedMethods, selectedStatuses, isPaused, incomingCount, canDelete, loading,
		failed, refreshing, setSearch, toggleMethod, toggleStatus, togglePause, refresh,
		openDeleteModal, applyIncoming }: Props = $props();
</script>

<header>
	<div class="masthead">
		<h1>
			<svg width="31" height="31" viewBox="0 0 32 32" fill="none" aria-hidden="true">
				<path d="M4 11h22l-7-7m9 17H6l7 7" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
			ProxyMini
		</h1>
		<span class="state" class:paused={isPaused || loading} class:failed role="status">
			<span>{failed ? "Refresh failed" : loading ? "Loading" : isPaused ? "Paused" : "Live"}</span>
			{#if !failed && !loading && !isPaused}<span class="interval">· every {POLL_INTERVAL_MS / 1000}s</span>{/if}
		</span>
		<div class="actions">
			{#if incomingCount}
				<button class="control incoming" title="Show incoming requests (I)" aria-keyshortcuts="I" onclick={applyIncoming}>
					{incomingCount} new
				</button>
			{/if}
			<button class="control quiet" title={isPaused ? "Resume (P)" : "Pause (P)"} aria-keyshortcuts="P"
				aria-label={isPaused ? "Resume auto refresh" : "Pause auto refresh"} onclick={togglePause}>
				{#if isPaused}<Play size={15} />{:else}<Pause size={15} />{/if}
				<span>{isPaused ? "Resume" : "Pause"}</span><kbd>P</kbd>
			</button>
			<button class="control quiet" title="Refresh logs (R)" aria-label="Refresh logs now" aria-keyshortcuts="R"
				disabled={refreshing} onclick={refresh}>
				<RefreshCw size={15} /><span>{refreshing ? "Refreshing…" : "Refresh"}</span><kbd>R</kbd>
			</button>
			<button class="control quiet delete" title="Delete all logs (Shift+D)" aria-keyshortcuts="Shift+D"
				aria-label="Delete all logs" disabled={!canDelete} onclick={openDeleteModal}>
				<Trash2 size={17} />
			</button>
		</div>
	</div>
	<div class="filters">
		<div class="search">
			<Search size={17} />
			<Input id="searchInput" type="search" placeholder="Search URLs, headers, bodies…"
				aria-label="Search logs" aria-keyshortcuts="/" title="Search (/), focus result (Enter), leave search (Esc)" value={search} onValueChange={setSearch} />
			<kbd>/</kbd>
		</div>
		<fieldset aria-label="Method filters">
			{#each METHOD_OPTIONS as method (method)}
				<Toggle pressed={selectedMethods.has(method)} onPressedChange={() => toggleMethod(method)}
					aria-label={'Toggle ' + method + ' filter'}>{method}</Toggle>
			{/each}
		</fieldset>
		<fieldset aria-label="Status filters">
			{#each STATUS_OPTIONS as status (status)}
				<Toggle pressed={selectedStatuses.has(status)} onPressedChange={() => toggleStatus(status)}
					aria-label={'Toggle ' + status + ' filter'}>{status}</Toggle>
			{/each}
		</fieldset>
	</div>
</header>

<style>
	.masthead, h1, .state, .actions, .filters, fieldset, .search {
		display: flex;
		align-items: center;
	}
	header { padding: 0 var(--gutter); }
	.masthead { gap: 1.25rem; min-height: 4rem; }
	h1 { gap: .65rem; font-size: 1.3rem; letter-spacing: -.035em; font-weight: 700; }
	h1 svg, .incoming { color: var(--accent); }
	.state { gap: .45rem; font-size: .8125rem; color: var(--good); }
	.state::before { content: ""; width: .46rem; height: .46rem; border-radius: 50%; background: currentColor; }
	.interval { color: var(--muted); }
	.paused { color: var(--warn); }
	.failed, .delete:hover:enabled { color: var(--bad); }
	.actions { gap: .5rem; margin-left: auto; }
	.delete { margin-left: .5rem; }
	.filters { gap: 1.25rem; margin-bottom: .875rem; }
	.search {
		flex: 1;
		gap: .65rem;
		padding: 0 .75rem;
		color: var(--muted);
		min-height: 2.5rem;
		background: var(--surface);
		border: 1px solid var(--edge);
		border-radius: 5px;
	}
	.search:focus-within { border-color: var(--accent); }
	.search :global(input) { width: 100%; min-width: 0; outline: none; color: #ecf1fa; }
	.search :global(input::placeholder) { color: var(--muted); }
	fieldset { gap: 2px; }
	fieldset :global(button) {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: .4rem;
		flex: 1;
		height: 2rem;
		padding: 0 .65rem;
		border-radius: 5px;
		font: 500 .78125rem var(--mono);
		color: #becada;
	}
	fieldset :global(button:hover) { background: var(--raised); color: white; }
	fieldset :global(button[aria-pressed="true"]) { color: white; background: #325776; font-weight: 700; }
	@media (max-width: 1030px) {
		.filters { flex-wrap: wrap; gap: .625rem; }
		.search { flex-basis: 100%; }
		fieldset { flex: auto; }
	}
	@media (max-width: 690px) {
		.masthead { gap: .5rem; min-height: 3.75rem; flex-wrap: wrap; padding: .5rem 0; }
		h1 { font-size: 1.125rem; gap: .4rem; }
		h1 svg { width: 24px; }
		.actions { gap: .25rem; }
		.actions button { min-width: 2.25rem; padding: 0 .375rem; margin: 0; }
		.actions span, .interval, kbd { display: none; }
		.filters { margin-bottom: .375rem; gap: .25rem; }
		fieldset { width: 100%; }
		fieldset :global(button) { flex: 1 0 auto; padding: 0; font-size: .75rem; height: 2.25rem; }
	}
</style>
