<script setup lang="ts">
import type {
	WorkspaceDetectionSummary,
	DetectionStatus,
} from "@nvisy/sdk/datatypes";
import type { DetectionsFilter } from "#console/composables/studio/useDetections";
import {
	History,
	ScanSearch,
	FileJson,
	FileSpreadsheet,
	PanelRightOpen,
} from "@lucide/vue";
import type { RowAction } from "#console/components/pages/RowActions.vue";
import type { VirtualColumn } from "#console/components/ui/virtual-table";
import { DocumentPicker } from "#console/components/shared";
import { DetectionDetailSheet } from "#console/components/pages/detections";
import { Button } from "#console/components/ui/button";
import { personLabel } from "#console/utils/naming";
import { toast } from "vue-sonner";
import {
	FilterOptions,
	VirtualTable,
} from "#console/components/ui/virtual-table";

const { t } = useI18n();
const { relativeTime } = useRelativeTime();
const { wLink } = useWorkspaceLink();
const { resolveAvatarUrl } = useAvatarUrl();
const { openInStudio } = useStudioDocuments();

// A stable base name for an exported report: the source file (sans extension)
// plus the short detection id, so multiple detections of one file don't collide.
// The CSV export is delivered as a zip archive (entities.csv, trail.csv,
// reviews.csv), so its download is named `.zip`, not `.csv`.
function reportFileName(
	detection: WorkspaceDetectionSummary,
	format: "json" | "csv",
): string {
	const base = (
		detection.inputDocumentName || detection.inputDocumentId
	).replace(/\.[^.]+$/, "");
	const ext = format === "csv" ? "zip" : "json";
	return `${base}-report-${detection.id.slice(0, 8)}.${ext}`;
}

async function downloadDetectionReport(
	detection: WorkspaceDetectionSummary,
	format: "json" | "csv",
) {
	try {
		await downloadReport(
			detection.id,
			format,
			reportFileName(detection, format),
		);
	} catch (error) {
		toast.error(t("detections.reportDownloadFailed"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
	}
}

function rowActions(detection: WorkspaceDetectionSummary): RowAction[] {
	return [
		{
			key: "details",
			label: t("detections.seeDetails"),
			icon: PanelRightOpen,
			select: () => openDetails(detection),
		},
		{
			key: "studio",
			label: t("detections.openInStudio"),
			icon: ScanSearch,
			select: () => openInStudio({ id: detection.inputDocumentId }),
		},
		{
			key: "report-json",
			label: t("detections.downloadReportJson"),
			icon: FileJson,
			separatorBefore: true,
			select: () => downloadDetectionReport(detection, "json"),
		},
		{
			key: "report-csv",
			label: t("detections.downloadReportCsv"),
			icon: FileSpreadsheet,
			select: () => downloadDetectionReport(detection, "csv"),
		},
	];
}

useHead({ title: () => t("header.category.detections") });

definePageMeta({
	pageCategory: "header.category.detections",
});

// Filters are applied server-side via listDetections (status, document, policy).
// `?status=` seeds the status filter, so analytics can link straight to e.g.
// the failed detections.
const ALL = "all";
const DETECTION_STATUSES: DetectionStatus[] = [
	"pending",
	"executing",
	"complete",
	"failed",
];
const route = useRoute();
const initialStatus = DETECTION_STATUSES.find((s) => s === route.query.status);
const statusFilter = ref<DetectionStatus | typeof ALL>(initialStatus ?? ALL);
const fileFilter = ref<string | null>(null);

const detectionsFilter = computed<DetectionsFilter>(() => ({
	...(statusFilter.value !== ALL && { status: statusFilter.value }),
	...(fileFilter.value && { documentId: fileFilter.value }),
}));

const { detections, isLoading, error, refresh, downloadReport } =
	useDetections(detectionsFilter);

// The API filters; we only ensure newest-first ordering.
const sortedDetections = computed(() =>
	[...(detections.value ?? [])].sort((a, b) =>
		b.startedAt.localeCompare(a.startedAt),
	),
);

// Detection-detail sheet: opened from a row click or the "See details" action.
// It follows the row as the list refreshes, so a running detection completes in
// place; a row a filter has since dropped keeps showing as last seen.
const detailId = ref<string | null>(null);
const lastDetail = ref<WorkspaceDetectionSummary | null>(null);
const isDetailOpen = ref(false);
const detailDetection = computed(
	() =>
		sortedDetections.value.find((d) => d.id === detailId.value) ??
		lastDetail.value,
);
watch(detailDetection, (detection) => {
	if (detection) lastDetail.value = detection;
});
function openDetails(detection: WorkspaceDetectionSummary) {
	detailId.value = detection.id;
	lastDetail.value = detection;
	isDetailOpen.value = true;
}

const columns = computed<VirtualColumn<WorkspaceDetectionSummary>[]>(() => [
	{
		key: "file",
		header: t("detections.file"),
		cell: (r) => ({
			type: "primary",
			title: r.inputDocumentName || r.inputDocumentId,
			maxWidth: "max-w-sm",
		}),
	},
	{
		key: "triggeredBy",
		header: t("detections.triggeredBy"),
		width: "180px",
		cell: (r) => ({
			type: "avatar",
			name: personLabel(r.triggeredBy),
			src: resolveAvatarUrl(r.triggeredBy.avatarUrl),
		}),
	},
	{
		key: "status",
		header: t("detections.statusHeader"),
		width: "140px",
		cell: (r) => ({
			type: "badge",
			label: t(`detections.detectionStatus.${r.status}`),
			variant: r.status === "failed" ? "destructive" : "secondary",
		}),
	},
	{
		key: "started",
		header: t("detections.started"),
		width: "140px",
		cell: (r) => ({
			type: "text",
			value: relativeTime(r.startedAt),
			muted: true,
		}),
	},
]);
</script>

<template>
  <!-- Edge to edge in the content panel; the table fills and scrolls. -->
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- Bare full-width table, filling the remaining height. -->
    <div class="relative min-h-0 flex-1">
      <VirtualTable
        :rows="sortedDetections"
        :loading="isLoading"
        :active-filter-count="Number(statusFilter !== 'all') + Number(!!fileFilter)"
        @reset-filters="statusFilter = 'all'; fileFilter = null"
        :columns="columns"
        :row-actions="rowActions"
        :menu-label="t('detections.menu')"
        :empty="{ icon: History, title: t('detections.noRunsFound') }"
        :error="error"
        @retry="refresh()"
        @row-click="openDetails"
      >
        <template #empty-action>
          <Button as-child size="sm">
            <NuxtLink :to="wLink('/studio')">{{ t("detections.openStudio") }}</NuxtLink>
          </Button>
        </template>
        <template #toolbar-filters>
          <!-- File filter: a menu row that opens the document picker. -->
          <DocumentPicker v-model="fileFilter" />

          <!-- Status filter -->
          <FilterOptions
            v-model="statusFilter"
            :label="t('detections.status')"
            :options="[
              { value: 'all', label: t('detections.allStatus') },
              ...DETECTION_STATUSES.map((s) => ({ value: s, label: t(`detections.detectionStatus.${s}`) })),
            ]"
          />
        </template>
      </VirtualTable>
    </div>

    <DetectionDetailSheet
      v-model:open="isDetailOpen"
      :detection="detailDetection"
      @open-in-studio="(id: string) => openInStudio({ id })"
      @download-report="(format) => detailDetection && downloadDetectionReport(detailDetection, format)"
    />
  </div>
</template>
