<svelte:options runes={true} />

<script lang="ts">
	import DeleteModal from "$lib/components/DeleteModal.svelte";
	import Inspector from "$lib/components/Inspector.svelte";
	import LogList from "$lib/components/LogList.svelte";
	import TopBar from "$lib/components/TopBar.svelte";
	import { DEFAULT_SORT, INITIAL_RENDER_LIMIT, POLL_INTERVAL_MS, RENDER_STEP, TAB_OPTIONS } from "$lib/constants";
	import type { EnrichedLog, InspectorTab, RequestLog, SortOption, StatusFilter } from "$lib/types";
	import { dedupeByID, enrichLog, normalizeText } from "$lib/utils";
	import { onMount, tick } from "svelte";

	let allLogs = $state<EnrichedLog[]>([]);
	let visibleLogs = $state<EnrichedLog[]>([]);
	let selectedLogId = $state<string | null>(null);
	let sort = $state<SortOption>(DEFAULT_SORT);
	let isPaused = $state(false);
	let incomingLogs = $state<EnrichedLog[]>([]);
	let recentlyAddedIds = $state(new Set<string>());
	let renderStart = $state(0);
	let renderLimit = $state(INITIAL_RENDER_LIMIT);
	let searchShortcutCode: string | null = null;
	let activeTab = $state<InspectorTab>("overview");
	let loading = $state(true);
	let failed = $state(false);
	let refreshing = $state(false);
	let deleting = $state(false);
	let deleteFailed = $state(false);
	let currentFetch: AbortController | undefined;
	let copyBusy = $state(false);
	const canDelete = $derived(!deleting && allLogs.length + incomingLogs.length > 0);

	let showDeleteModal = $state(false);
	let toastVisible = $state(false);
	let toastMessage = $state("");

	let searchQuery = $state("");
	let selectedMethods = $state(new Set<string>());
	let selectedStatuses = $state(new Set<StatusFilter>());

	let pollTimer: ReturnType<typeof setInterval> | undefined;
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	const selectedLog = $derived(visibleLogs.find((log) => log.id === selectedLogId) ?? null);
	const incomingCount = $derived(incomingLogs.length);

	// Only explicit navigation should move the window away from incoming requests.
	function revealRow(index: number): void {
		if (index < renderStart || index >= renderStart + renderLimit) {
			renderStart = Math.max(0, Math.min(index - RENDER_STEP, visibleLogs.length - renderLimit));
		}
	}

	function applyFiltersAndSort(): void {
		const search = normalizeText(searchQuery.trim());

		let filtered = allLogs.filter((log) => {
			if (selectedMethods.size > 0 && !selectedMethods.has(log.methodNormalized)) {
				return false;
			}

			if (selectedStatuses.size > 0) {
				if (log.statusClass === "unknown") {
					return false;
				}
				if (!selectedStatuses.has(log.statusClass)) {
					return false;
				}
			}

			if (search && !log.searchBlob.includes(search)) {
				return false;
			}

			return true;
		});

		if (sort === "timeAsc") {
			filtered = filtered.sort((a, b) => a.time - b.time);
		} else if (sort === "statusDesc") {
			filtered = filtered.sort((a, b) => b.status - a.status);
		} else {
			filtered = filtered.sort((a, b) => b.time - a.time);
		}

		visibleLogs = filtered;
		if (!selectedLog) {
			selectedLogId = visibleLogs[0]?.id ?? null;
			renderStart = 0;
		} else {
			renderStart = Math.min(renderStart, Math.max(0, visibleLogs.length - renderLimit));
		}
	}

	function mergeFetchedLogs(enriched: EnrichedLog[], manual: boolean): void {
		const currentIds = new Set(allLogs.map((log) => log.id));
		const incoming = enriched.filter((log) => !currentIds.has(log.id));

		if (isPaused && !manual) {
			incomingLogs = incoming;
			return;
		}

		recentlyAddedIds = new Set(loading ? [] : incoming.map((log) => log.id));

		allLogs = enriched;
		incomingLogs = [];
	}

	async function fetchLogs(manual = false): Promise<void> {
		if (showDeleteModal || refreshing || (currentFetch && !manual)) return;
		currentFetch?.abort();
		const controller = new AbortController();
		currentFetch = controller;
		refreshing = manual || loading;
		try {
			const response = await fetch("/api/logs", { signal: controller.signal });
			if (!response.ok) {
				throw new Error(`Network response was not ok ${response.statusText}`);
			}

			const payload = await response.json();
			if (controller.signal.aborted) return;
			const logs = (Array.isArray(payload) ? payload : []) as RequestLog[];
			const enriched = logs.map(enrichLog);

			failed = false;
			mergeFetchedLogs(enriched, manual);
			applyFiltersAndSort();

			if (manual) {
				showToast("Logs refreshed");
			}
		} catch (error) {
			if (controller.signal.aborted) return;
			console.error("Failed to fetch logs", error);
			failed = true;
			if (manual) showToast("Failed to fetch logs");
		} finally {
			if (currentFetch === controller) {
				loading = false;
				currentFetch = undefined;
				refreshing = false;
			}
		}
	}

	function resetResults(): void {
		renderStart = 0;
		renderLimit = INITIAL_RENDER_LIMIT;
		applyFiltersAndSort();
	}

	function setSearch(value: string): void {
		searchQuery = value;
		resetResults();
	}

	function toggleMethod(value: string): void {
		const next = new Set(selectedMethods);
		if (next.has(value)) {
			next.delete(value);
		} else {
			next.add(value);
		}

		selectedMethods = next;
		resetResults();
	}

	function toggleStatus(value: StatusFilter): void {
		const next = new Set(selectedStatuses);
		if (next.has(value)) {
			next.delete(value);
		} else {
			next.add(value);
		}

		selectedStatuses = next;
		resetResults();
	}

	function setSort(nextSort: SortOption): void {
		sort = nextSort;
		resetResults();
		revealRow(visibleLogs.findIndex((log) => log.id === selectedLogId));
	}

	function setActiveTab(tab: InspectorTab): void {
		activeTab = tab;
	}

	async function moveSelection(delta: number, fromId = selectedLogId): Promise<void> {
		if (visibleLogs.length === 0) {
			return;
		}

		const currentIndex = visibleLogs.findIndex((log) => log.id === fromId);
		const index = currentIndex < 0 ? 0 : currentIndex;
		const next = Math.max(0, Math.min(visibleLogs.length - 1, index + delta));
		selectedLogId = visibleLogs[next].id;

		revealRow(next);
		await tick();
		const row = document.querySelector<HTMLElement>("li button[aria-current]");
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: "nearest" });
	}

	async function cycleTab(direction: number): Promise<void> {
		if (!selectedLog) return;
		const tablist = document.activeElement?.closest('[role="tablist"]');
		const current = TAB_OPTIONS.indexOf(activeTab);
		const next = (current + direction + TAB_OPTIONS.length) % TAB_OPTIONS.length;
		activeTab = TAB_OPTIONS[next];
		if (tablist) {
			await tick();
			tablist.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
		}
	}

	function showMore(previous = false): void {
		const step = previous ? Math.min(renderStart, RENDER_STEP) : RENDER_STEP;
		if (previous) renderStart -= step;
		renderLimit += step;
	}

	function togglePause(): void {
		isPaused = !isPaused;

		if (!isPaused) applyIncoming();
	}

	function applyIncoming(): void {
		if (incomingLogs.length === 0) {
			return;
		}

		allLogs = dedupeByID([...incomingLogs, ...allLogs]);
		incomingLogs = [];
		applyFiltersAndSort();
	}

	function openDeleteModal(): void {
		if (!canDelete) return;
		currentFetch?.abort();
		deleteFailed = false;
		showDeleteModal = true;
	}

	function closeDeleteModal(): void {
		if (!deleting) showDeleteModal = false;
	}

	async function confirmDelete(): Promise<void> {
		if (!showDeleteModal || !canDelete) return;
		deleting = true;
		deleteFailed = false;
		try {
			const response = await fetch("/api/logs", { method: "DELETE" });
			if (!response.ok) {
				throw new Error(`Network response was not ok ${response.statusText}`);
			}

			allLogs = [];
			visibleLogs = [];
			selectedLogId = null;
			incomingLogs = [];
			recentlyAddedIds = new Set<string>();

			showDeleteModal = false;
			showToast("Logs deleted");
		} catch (error) {
			console.error("Failed to delete logs", error);
			deleteFailed = true;
		} finally {
			deleting = false;
		}
	}

	function copyLog() {
		if (selectedLog && !copyBusy) void copyToClipboard(JSON.stringify(selectedLog, null, 2), "Full log copied");
	}

	async function copyToClipboard(value: string, message: string): Promise<void> {
		if (copyBusy) return;
		copyBusy = true;
		try {
			await navigator.clipboard.writeText(value);
			showToast(message);
		} catch (error) {
			console.error("Copy failed", error);
			showToast("Copy failed");
		} finally {
			copyBusy = false;
		}
	}

	function showToast(message: string): void {
		toastMessage = message;
		toastVisible = true;

		if (toastTimer) {
			clearTimeout(toastTimer);
		}
		toastTimer = setTimeout(() => {
			toastVisible = false;
		}, 1800);
	}

	function handleShortcut(event: KeyboardEvent) {
		// The initial slash moves focus into search. Its repeats would replace the draft.
		if (event.repeat && searchShortcutCode === event.code && !event.isComposing) {
			event.preventDefault();
			return;
		}
		if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat ||
			event.metaKey || event.ctrlKey || event.altKey || showDeleteModal) return;
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) {
			if (target.id === "searchInput" && (event.key === "Escape" || event.key === "Enter")) {
				event.preventDefault();
				target.blur();
				if (event.key === "Enter") void moveSelection(0);
			}
			return;
		}

		// Physical keys keep the bindings available on Cyrillic and other layouts.
		const key = event.key.toLowerCase();
		const matches = (letter: string) => /^[a-z]$/.test(key)
			? key === letter
			: event.code === "Key" + letter.toUpperCase();
		if (event.key === "/" || (!event.shiftKey && event.code === "Slash")) {
			searchShortcutCode = event.code;
			const input = document.querySelector<HTMLInputElement>("#searchInput");
			input?.focus();
			input?.select();
		} else if (event.shiftKey) {
			if (matches("d")) openDeleteModal();
			else if (matches("c")) copyLog();
			else return;
		} else if (target instanceof HTMLElement && target.dataset.logId !== undefined && (key === "arrowup" || key === "arrowdown")) {
			void moveSelection(key === "arrowdown" ? 1 : -1, target.dataset.logId);
		} else if (matches("j") || matches("k")) {
			void moveSelection(matches("j") ? 1 : -1);
		} else if (key === "[" || event.code === "BracketLeft") {
			cycleTab(-1);
		} else if (key === "]" || event.code === "BracketRight") {
			cycleTab(1);
		} else if (matches("p")) togglePause();
		else if (matches("r")) void fetchLogs(true);
		else if (matches("i") && incomingCount) applyIncoming();
		else return;
		event.preventDefault();
	}

	onMount(() => {
		void fetchLogs();
		pollTimer = setInterval(() => {
			void fetchLogs(false);
		}, POLL_INTERVAL_MS);

		return () => {
			currentFetch?.abort();
			if (pollTimer) {
				clearInterval(pollTimer);
			}
			if (toastTimer) {
				clearTimeout(toastTimer);
			}
		};
	});
</script>

<svelte:head><title>Request logs · ProxyMini</title></svelte:head>
<svelte:window onkeydown={handleShortcut}
	onkeyup={(event) => { if (event.code === searchShortcutCode) searchShortcutCode = null; }}
	onblur={() => { searchShortcutCode = null; }} />

<div class="workspace">
	<TopBar search={searchQuery} {selectedMethods} {selectedStatuses} {isPaused} {incomingCount}
		{loading} {refreshing} {failed} {canDelete} {setSearch} {toggleMethod} {toggleStatus} {togglePause}
		refresh={() => fetchLogs(true)} {openDeleteModal} {applyIncoming} />

	<main class:empty-list={!selectedLog}>
		<LogList logs={visibleLogs} {selectedLogId} {renderStart} {renderLimit} totalCount={allLogs.length}
			search={searchQuery} {recentlyAddedIds} {sort} {setSort} {loading} {failed}
			select={(id) => (selectedLogId = id)} {showMore} />

		{#if selectedLog}
			<Inspector selected={selectedLog} {activeTab} search={searchQuery} {copyBusy}
				on:tabChange={(event) => setActiveTab(event.detail)}
				on:copyLog={copyLog}
				on:copyValue={(event) => copyToClipboard(event.detail.value, event.detail.message)} />
		{/if}
	</main>

	{#if showDeleteModal}
		<DeleteModal open={showDeleteModal} busy={deleting} failed={deleteFailed} cancel={closeDeleteModal} confirm={confirmDelete} />
	{/if}

	<div role="status" class="fixed bottom-12 left-1/2 z-10 -translate-x-1/2 rounded-md bg-slate-100 px-4 py-2 text-slate-900 empty:hidden">{toastVisible ? toastMessage : ""}</div>
</div>

<style>
	.workspace {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		height: 100dvh;
		min-height: 30rem;
	}
	main {
		display: grid;
		grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
		gap: 1px;
		background: var(--line);
		border-top: 1px solid var(--line);
	}
	@media (max-width: 850px) {
		.workspace { height: auto; min-height: 100dvh; }
		main { grid-template-columns: minmax(0, 1fr); grid-template-rows: clamp(16rem, 38dvh, 30rem) auto; }
	}
	main.empty-list { grid-template-columns: minmax(0, 1fr); grid-template-rows: 1fr; }
</style>
