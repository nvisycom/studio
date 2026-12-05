<script setup lang="ts">
import { encode } from "uqr";

/**
 * A QR code for a link, drawn in the current text color so it reads on either
 * theme. One path for all dark modules keeps the SVG small.
 */
const props = defineProps<{
	value: string;
	/** Rendered width and height, in pixels. */
	size?: number;
	label: string;
}>();

const qr = computed(() => {
	const { size, data } = encode(props.value, { ecc: "M", border: 0 });
	let path = "";
	data.forEach((row, y) => {
		row.forEach((dark, x) => {
			if (dark) path += `M${x} ${y}h1v1h-1z`;
		});
	});
	return { size, path };
});
</script>

<template>
  <svg
    :width="size ?? 88"
    :height="size ?? 88"
    :viewBox="`0 0 ${qr.size} ${qr.size}`"
    shape-rendering="crispEdges"
    role="img"
    :aria-label="label"
    class="dark:rounded-sm dark:bg-white dark:p-1 dark:text-black"
  >
    <path :d="qr.path" fill="currentColor" />
  </svg>
</template>
