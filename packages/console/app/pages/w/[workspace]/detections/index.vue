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
const { openDocument } = useStudioDocuments();

// Detection-detail sheet: opened from a row click or the "See details" action.
const detailDetection = ref<WorkspaceDetectionSummary | null>(null);
const isDetailOpen = ref(false);
function openDetails(detection: WorkspaceDetectionSummary) {
	detailDetection.value = detection;
	isDetailOpen.value = true;
}

// Open a detection's source document in the studio for review. `openDocument`
// fetches the file into a tab; surface a failure rather than let it reject
// unhandled.
function openInStudio(fileId: string) {
	openDocument(fileId).catch((error) => {
		toast.error(t("detections.openInStudioFailed"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
	});
	navigateTo(wLink("/studio"));
}

// A stable base name for an exported audit: the source file (sans extension)
// plus the short detection id, so multiple detections of one file don't collide.
// The CSV export is delivered as a zip archive (entities.csv, provenance.csv,
// reviews.csv), so its download is named `.zip`, not `.csv`.
function auditFileName(
	detection: (typeof sortedDetections.value)[number],
	format: "json" | "csv",
): string {
	const base = (
		detection.inputDocumentName || detection.inputDocumentId
	).replace(/\.[^.]+$/, "");
	const ext = format === "csv" ? "zip" : "json";
	return `${base}-audit-${detection.id.slice(0, 8)}.${ext}`;
}

async function downloadDetectionAudit(
	detection: (typeof sortedDetections.value)[number],
	format: "json" | "csv",
) {
	try {
		await downloadAudit(detection.id, format, auditFileName(detection, format));
	} catch (error) {
		toast.error(t("detections.auditDownloadFailed"), {
			description: getErrorMessage(error, t("common.errors.tryAgain")),
		});
	}
}

function rowActions(
	detection: (typeof sortedDetections.value)[number],
): RowAction[] {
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
			select: () => openInStudio(detection.inputDocumentId),
		},
		{
			key: "audit-json",
			label: t("detections.downloadAuditJson"),
			icon: FileJson,
			separatorBefore: true,
			select: () => downloadDetectionAudit(detection, "json"),
		},
		{
			key: "audit-csv",
			label: t("detections.downloadAuditCsv"),
			icon: FileSpreadsheet,
			select: () => downloadDetectionAudit(detection, "csv"),
		},
	];
}

useHead({ title: "Detections" });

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

const { detections, isLoading, downloadAudit } =
	useDetections(detectionsFilter);

// The API filters; we only ensure newest-first ordering.
const sortedDetections = computed(() =>
	[...(detections.value ?? [])].sort((a, b) =>
		b.startedAt.localeCompare(a.startedAt),
	),
);

const columns = computed<
	VirtualColumn<(typeof sortedDetections.value)[number]>[]
>(() => [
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
    <div class="flex min-h-0 w-full flex-1 flex-col">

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
          :empty="{
            icon: History,
            title: t('detections.noRunsFound'),
            description: t('detections.noRunsDescription'),
          }"
          @row-click="openDetails"
        >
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
    </div>

    <DetectionDetailSheet
      v-model:open="isDetailOpen"
      :detection="detailDetection"
      @open-in-studio="openInStudio"
      @download-audit="(_id, format) => detailDetection && downloadDetectionAudit(detailDetection, format)"
    />
  </div>
</template>
