<script setup lang="ts">
import { CheckCheck, CircleAlert, Inbox, Loader2 } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { toast } from "vue-sonner";
import { HeaderSocket } from "#console/components/layout/header";
import { Button } from "#console/components/ui/button";
import { EmptyState, SectionHeader } from "#console/components/shared";

/**
 * The inbox: what happened in this workspace that concerns you, newest first,
 * grouped by day.
 * A dot marks what's unread; opening a row marks it read, and the header can
 * mark them all. Each row links to where it happened.
 */
const { t, locale } = useI18n();
const { wLink } = useWorkspaceLink();

// Notifications live on the server, so a local workspace has none.
useServerOnlyPage();
useHead({ title: () => t("inbox.title") });
definePageMeta({ pageCategory: "inbox.title" });

const {
	notifications,
	isLoading,
	error,
	load,
	hasMore,
	loadMore,
	isLoadingMore,
	unreadCount,
	markRead,
	markAllRead,
	isMarkingAllRead,
} = useWorkspaceNotifications({ list: true });

// Read here since the list was loaded, so a row loses its dot at once. A
// failed mark puts the dot back, so opening the row again retries it, unless
// "Mark all as read" has succeeded since and marked it anyway.
const readHere = ref(new Set<string>());
let markAllRuns = 0;
function onOpen(id: string, unread: boolean) {
	if (!unread) return;
	readHere.value = new Set(readHere.value).add(id);
	const runs = markAllRuns;
	markRead(id).catch(() => {
		if (runs !== markAllRuns) return;
		const next = new Set(readHere.value);
		next.delete(id);
		readHere.value = next;
		toast.error(t("inbox.markReadFailed"));
	});
}
async function readAll() {
	try {
		await markAllRead();
		markAllRuns++;
		readHere.value = new Set(notifications.value.map((n) => n.id));
	} catch {
		toast.error(t("inbox.markAllReadFailed"));
	}
}

const timeFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			hour: "2-digit",
			minute: "2-digit",
		}),
);
const dayFormat = computed(
	() =>
		new Intl.DateTimeFormat(locale.value, {
			weekday: "long",
			day: "numeric",
			month: "long",
		}),
);

function dayLabel(date: Date): string {
	const today = new Date();
	const yesterday = new Date();
	yesterday.setDate(today.getDate() - 1);
	if (date.toDateString() === today.toDateString()) return t("inbox.today");
	if (date.toDateString() === yesterday.toDateString())
		return t("inbox.yesterday");
	return dayFormat.value.format(date);
}

// The API carries a typed payload rather than copy, so resolve each one's
// words and destination; one whose payload didn't decode is skipped.
const days = computed(() => {
	const groups = new Map<
		string,
		{
			id: string;
			title: string;
			message: string;
			at: Date;
			unread: boolean;
			to: string | null;
		}[]
	>();
	for (const notification of notifications.value) {
		if (!notification.payload) continue;
		const { titleKey, messageKey, params, to } = notificationContent(
			notification.payload,
		);
		const at = new Date(notification.createdAt);
		const label = dayLabel(at);
		const rows = groups.get(label) ?? [];
		rows.push({
			id: notification.id,
			title: t(titleKey),
			message: t(messageKey, params),
			at,
			unread: !notification.readAt && !readHere.value.has(notification.id),
			to: to ? wLink(to, notification.workspaceHandle) : null,
		});
		groups.set(label, rows);
	}
	return [...groups].map(([label, rows]) => ({ label, rows }));
});

// Older notifications load as the list nears its end, and while it doesn't
// fill the view (a page can decode to few rows, or none). A failed page stops
// that until the reader retries.
const scroller = ref<HTMLElement | null>(null);
const scrollTop = ref(0);
const { height: viewHeight } = useElementSize(scroller);
const advanceError = ref<unknown>(null);
function nearEnd(): boolean {
	const el = scroller.value;
	if (!el) return true;
	return el.scrollHeight - el.scrollTop - el.clientHeight < 240;
}
watchEffect(
	() => {
		void scrollTop.value;
		void viewHeight.value;
		void days.value;
		if (
			notifications.value.length > 0 &&
			hasMore.value &&
			!isLoadingMore.value &&
			!advanceError.value &&
			nearEnd()
		)
			loadMore().catch((err) => {
				advanceError.value = err;
			});
	},
	{ flush: "post" },
);

// Why there's nothing to show: the first page failed, or the pages after it.
const loadError = computed(() => {
	if (!notifications.value.length) return error.value;
	return days.value.length ? null : advanceError.value;
});
function retry() {
	if (advanceError.value) advanceError.value = null;
	else load();
}

const NuxtLink = resolveComponent("NuxtLink");
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <HeaderSocket end>
      <Button
        v-if="unreadCount > 0"
        variant="ghost"
        size="sm"
        class="text-muted-foreground"
        :disabled="isMarkingAllRead"
        @click="readAll"
      >
        <CheckCheck :size="14" />
        {{ t("inbox.markAllRead") }}
      </Button>
    </HeaderSocket>
    <div
      v-if="isLoading && !notifications.length"
      class="flex flex-1 items-center justify-center text-muted-foreground"
    >
      <Loader2 :size="20" class="animate-spin" />
    </div>

    <EmptyState
      v-else-if="loadError"
      class="flex-1"
      :icon="CircleAlert"
      :title="t('inbox.loadFailed')"
      :description="getErrorMessage(loadError, t('common.errors.tryAgain'))"
    >
      <Button variant="outline" size="sm" class="mt-4" @click="retry">
        {{ t("inbox.retry") }}
      </Button>
    </EmptyState>

    <EmptyState
      v-else-if="!days.length && !hasMore"
      class="flex-1"
      :icon="Inbox"
      :title="t('inbox.emptyTitle')"
      :description="t('inbox.emptyDescription')"
    />

    <div
      v-else
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto"
      @scroll="scrollTop = scroller?.scrollTop ?? 0"
    >
      <section v-for="day in days" :key="day.label" :aria-label="day.label">
        <SectionHeader
          :title="day.label"
          class="sticky top-0 z-10 backdrop-blur-sm"
        />
        <ul class="divide-y divide-border/60 border-b border-border/60 text-[13px]">
          <li v-for="row in day.rows" :key="row.id">
            <component
              :is="row.to ? NuxtLink : 'div'"
              :to="row.to ?? undefined"
              class="flex items-start gap-3 px-4 py-2.5"
              :class="row.to && 'hover:bg-muted/50'"
              @click="onOpen(row.id, row.unread)"
            >
              <span
                class="mt-1.5 size-1.5 shrink-0 rounded-full"
                :class="row.unread ? 'bg-signal' : 'bg-transparent'"
                :aria-label="row.unread ? t('inbox.unread') : undefined"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium text-foreground">{{ row.title }}</span>
                <span class="mt-0.5 line-clamp-2 block text-muted-foreground">
                  {{ row.message }}
                </span>
              </span>
              <time
                :datetime="row.at.toISOString()"
                class="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
              >
                {{ timeFormat.format(row.at) }}
              </time>
            </component>
          </li>
        </ul>
      </section>
      <div v-if="isLoadingMore" class="flex justify-center py-4 text-muted-foreground">
        <Loader2 :size="16" class="animate-spin" />
      </div>
      <div
        v-else-if="advanceError"
        class="flex items-center justify-center gap-3 py-4 text-xs text-muted-foreground"
      >
        {{ t("inbox.loadMoreFailed") }}
        <Button variant="outline" size="sm" @click="retry">
          {{ t("inbox.retry") }}
        </Button>
      </div>
    </div>
  </div>
</template>
