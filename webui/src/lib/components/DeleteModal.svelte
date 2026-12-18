<script lang="ts">
	import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent,
		AlertDialogDescription, AlertDialogTitle } from "@ui-sdk/svelte/alert-dialog";
	import { Input } from "@ui-sdk/svelte/input";

	let { open, busy, failed, cancel, confirm }: {
		open: boolean;
		busy: boolean;
		failed: boolean;
		cancel: () => void;
		confirm: () => void;
	} = $props();

	let confirmation = $state("");
	const canConfirm = $derived(confirmation.trim() === "DELETE" && !busy);

	function handleKey(event: KeyboardEvent) {
		if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
		event.preventDefault();
		if (canConfirm && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) confirm();
	}
</script>

<AlertDialog {open} dismissible={!busy} onOpenChange={(next, details) => {
	if (busy || (details.event instanceof KeyboardEvent && (details.event.isComposing || details.event.repeat))) {
		details.cancel();
	} else if (!next) cancel();
}}>
	<AlertDialogBackdrop class="fixed inset-0 bg-black/60" />
	<AlertDialogContent initialFocus="#deleteConfirmInput" class="panel rounded-lg border border-(--edge) fixed inset-0 m-auto h-fit max-h-[95dvh] overflow-auto w-[min(26rem,92vw)] gap-4 p-6">
		<AlertDialogTitle class="text-lg">Delete all logs?</AlertDialogTitle>
		<AlertDialogDescription class="text-slate-300">
			This permanently deletes every request, including filtered logs. Type <strong>DELETE</strong> to confirm.
		</AlertDialogDescription>
		<Input id="deleteConfirmInput" aria-label="Type DELETE to confirm" autocomplete="off" spellcheck={false}
			class="rounded-md border border-slate-500 bg-black/20 px-3 py-2 font-mono"
			bind:value={confirmation} disabled={busy} onkeydown={handleKey} />
		{#if failed}<p role="alert" class="text-rose-300">Couldn’t delete logs. Try again.</p>{/if}
		<div class="flex justify-end gap-2">
			<AlertDialogClose class="control" disabled={busy} aria-keyshortcuts="Escape" title="Cancel (Esc)">Cancel</AlertDialogClose>
			<button class="control border-rose-400 bg-rose-400 text-slate-950 enabled:hover:bg-rose-300 enabled:hover:text-slate-950"
				disabled={!canConfirm} data-agent-confirm="Permanently deletes all request logs"
				aria-keyshortcuts="Enter" title="Delete logs (Enter)" onclick={confirm}>
				{busy ? "Deleting…" : "Delete logs"}
			</button>
		</div>
	</AlertDialogContent>
</AlertDialog>
