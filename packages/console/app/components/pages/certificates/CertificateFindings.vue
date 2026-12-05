<script setup lang="ts">
import type { Component } from "vue";

/**
 * A certificate's findings table, as the PDF prints it: one shaded row per
 * group (withheld, left visible, hidden content removed) with its total, then
 * a row per label and its count. `aside` fills the third column of a group's
 * rows when it has one (the policy, when a single policy ran).
 */
export interface CertificateFindingGroup {
	key: string;
	icon: Component;
	title: string;
	rows: { key: string; label: string; count: number }[];
	aside?: string;
}

const props = defineProps<{ groups: CertificateFindingGroup[] }>();

const { n } = useI18n();

const shown = computed(() =>
	props.groups
		.filter((group) => group.rows.length > 0)
		.map((group) => ({
			...group,
			total: group.rows.reduce((sum, row) => sum + row.count, 0),
		})),
);
const hasAside = computed(() => shown.value.some((group) => group.aside));
</script>

<template>
  <table class="w-full text-sm">
    <tbody v-for="group in shown" :key="group.key">
      <tr class="bg-muted/50">
        <th :colspan="hasAside ? 3 : 2" scope="colgroup" class="px-3 py-2 text-left font-normal">
          <span class="flex items-center gap-2 text-foreground">
            <component :is="group.icon" :size="15" class="text-muted-foreground" />
            {{ group.title }}
            <span class="text-muted-foreground">{{ n(group.total) }}</span>
          </span>
        </th>
      </tr>
      <tr
        v-for="row in group.rows"
        :key="row.key"
        class="border-b border-border/60"
      >
        <td class="py-2.5 pr-4 pl-10 text-foreground">{{ row.label }}</td>
        <td
          class="w-24 py-2.5 tabular-nums text-foreground"
          :class="hasAside ? 'text-center' : 'pr-3 text-right'"
        >
          {{ n(row.count) }}
        </td>
        <td
          v-if="hasAside"
          class="hidden py-2.5 pr-3 text-right text-muted-foreground sm:table-cell"
        >
          {{ group.aside ?? "" }}
        </td>
      </tr>
    </tbody>
  </table>
</template>
