<svelte:options runes={true} />

<script lang="ts">
	import Copy from "@lucide/svelte/icons/copy";
	import { detectBodySyntax, formatBodyForDisplay, highlightText, renderPayloadHtml } from "$lib/utils";
	import { createEventDispatcher } from "svelte";

	type Props = {
		title: string;
		copyBusy: boolean;
		value?: string;
		contentType?: string;
		search?: string;
		copyMessage?: string;
		emptyLabel?: string;
	};

	let {
		title,
		copyBusy,
		value = "",
		contentType = "",
		search = "",
		copyMessage = "Copied",
		emptyLabel = "(empty)"
	}: Props = $props();

	const dispatch = createEventDispatcher<{
		copy: {
			value: string;
			message: string;
		};
	}>();

	let expanded = $state(false);
	const syntax = $derived(detectBodySyntax(value, contentType));
	const formattedText = $derived(formatBodyForDisplay(value, syntax));
	const lines = $derived(formattedText.split("\n").length);
	const isLong = $derived(formattedText.length > 900 || lines > 18);
	const renderedHtml = $derived(value ? renderPayloadHtml(value, search, contentType) : highlightText(emptyLabel, search));
</script>

<section>
	<div class="mb-2 flex items-center justify-between gap-2">
		<h3 class="text-[.8125rem]">{title}</h3>
		<div class="flex gap-1">
			{#if isLong}
				<button class="control quiet" onclick={() => (expanded = !expanded)}>
					{expanded ? "Collapse" : "Expand"}
				</button>
			{/if}
			<button class="control quiet" disabled={!value || copyBusy} aria-label={'Copy ' + title}
				onclick={() => dispatch("copy", { value, message: copyMessage })}>
				<Copy size={14}/> Copy
			</button>
		</div>
	</div>
	<pre class="overflow-auto bg-(--canvas) p-4 font-mono text-[.8125rem] leading-6 whitespace-pre-wrap wrap-anywhere"
		class:max-h-64={isLong && !expanded}>{@html renderedHtml}</pre>
</section>
