<script setup lang="ts">
import {
	FILTER_ROW_CLASS,
	useInFilterMenu,
} from "#console/components/ui/virtual-table/menu";
import { Check, ChevronDown, ChevronRight, Users, X } from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#console/components/ui/popover";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#console/components/ui/command";
import EntityAvatar from "#console/components/avatar/EntityAvatar.vue";
import { personLabel } from "#console/utils/naming";
const assignee = defineModel<string>({ default: "all" });
const { t } = useI18n();
const { members, isLoading } = useMembers();
const { resolveAvatarUrl } = useAvatarUrl();
const open = ref(false);
// Inside the Filter menu, a row that opens its options to the side.
const inMenu = useInFilterMenu();
const selectedMember = computed(() =>
	members.value?.find((member) => member.id === assignee.value),
);
const selectedLabel = computed(() =>
	selectedMember.value
		? personLabel(selectedMember.value)
		: t("reviews.filter.allAssignees"),
);
const candidates = computed(() =>
	(members.value ?? []).map((member) => ({
		id: member.id,
		name: personLabel(member),
		username: member.username,
		avatarUrl: member.avatarUrl,
	})),
);
function choose(accountId: string) {
	assignee.value = accountId === assignee.value ? "all" : accountId;
	open.value = false;
}
</script>
<template>
  <Popover v-model:open="open">
    <PopoverTrigger v-if="inMenu" as-child>
      <button type="button" :class="FILTER_ROW_CLASS">
        <Users :size="14" class="shrink-0 text-muted-foreground" />
        <span class="min-w-0 flex-1 truncate">{{ t("reviews.filter.assignee") }}</span>
        <span class="max-w-28 truncate text-muted-foreground">{{ selectedLabel }}</span>
        <ChevronRight :size="13" class="shrink-0 text-muted-foreground" />
      </button>
    </PopoverTrigger>
    <div v-else class="relative w-64 max-w-full shrink-0">
      <PopoverTrigger as-child>
        <Button variant="outline" size="sm" class="w-full justify-start gap-2 pr-14" :aria-label="t('reviews.filter.assignee')">
          <EntityAvatar v-if="selectedMember" size="sm" class="shrink-0" :name="personLabel(selectedMember)" :src="resolveAvatarUrl(selectedMember.avatarUrl)" />
          <Users v-else :size="16" class="shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate text-left">{{ selectedLabel }}</span>
          <ChevronDown :size="14" class="absolute right-3 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <Button v-if="assignee !== 'all'" variant="ghost" size="icon" class="absolute right-8 top-1/2 size-6 -translate-y-1/2" :aria-label="t('reviews.filter.clearAssignee')" :title="t('reviews.filter.clearAssignee')" @click="choose('all')"><X :size="14" /></Button>
    </div>
    <PopoverContent class="w-64 p-0" :side="inMenu ? 'right' : 'bottom'" align="start" :side-offset="inMenu ? 8 : 4">
      <Command>
        <CommandInput :placeholder="t('reviews.picker.search')" />
        <CommandList>
          <CommandEmpty>{{ isLoading ? t("reviews.picker.loading") : t("reviews.picker.empty") }}</CommandEmpty>
          <CommandGroup>
            <CommandItem :value="t('reviews.filter.allAssignees')" @select="choose('all')"><span class="flex-1">{{ t("reviews.filter.allAssignees") }}</span><Check v-if="assignee === 'all'" :size="14" /></CommandItem>
            <CommandItem v-for="candidate in candidates" :key="candidate.id" :value="`${candidate.name} ${candidate.username} ${candidate.id}`" class="gap-2" @select="choose(candidate.id)">
              <EntityAvatar size="sm" :name="candidate.name" :src="resolveAvatarUrl(candidate.avatarUrl)" />
              <span class="flex min-w-0 flex-1 flex-col"><span class="truncate text-sm">{{ candidate.name }}</span><span class="truncate text-xs text-muted-foreground">{{ candidate.username }}</span></span>
              <Check v-if="assignee === candidate.id" :size="14" class="shrink-0 text-muted-foreground" />
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>
</template>
