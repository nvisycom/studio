<script setup lang="ts">
import type { Audit, WorkspaceDetectionSummary } from "@nvisy/sdk/datatypes";
import {
	ArrowUpRight,
	Check,
	Copy,
	FileJson,
	FileSpreadsheet,
} from "@lucide/vue";
import { Button } from "#console/components/ui/button";
import { EntityAvatar } from "#console/components/avatar";
import { SidePanel } from "#console/components/shared";
import { formatDateTime, formatDuration } from "#console/utils/date";
import { personLabel } from "#console/utils/naming";

const { t } = useI18n();

const props = defineProps<{ detection: WorkspaceDetectionSummary | null }>();
const open = defineModel<boolean>("open", { required: true });

const emit = defineEmits<{
	"open-in-studio": [fileId: string];
	"download-audit": [detectionId: string, format: "json" | "csv"];
}>();

const { getAnalysis } = useDetections();
const { resolveAvatarUrl } = useAvatarUrl();

/** Title falls back to the file id when the display name was pruned. */
const inputFileLabel = computed(() =>
	props.detection
		? props.detection.inputDocumentName || props.detection.inputDocumentId
		: "",
);

const triggeredByAvatar = computed(() =>
	resolveAvatarUrl(props.detection?.triggeredBy.avatarUrl),
);

/** Analysis is only available once the detection is complete. */
const hasDetection = computed(() => props.detection?.status === "complete");

const audit = ref<Audit | null>(null);
const auditLoading = ref(false);
const auditFailed = ref(false);

// Count entities of whatever modality the audit is (text/tabular or image), so an
// image detection shows its real box count, not 0.
const { count } = useStudioEntities(audit);

/** Fetch the analysis once the sheet opens for a complete detection. */
watch(
	[open, () => props.detection],
	async ([isOpen, detection]) => {
		audit.value = null;
		auditFailed.value = false;
		auditLoading.value = false;
		if (!isOpen || detection?.status !== "complete") return;

		// A response for a detection the sheet has since moved off is dropped.
		let stale = false;
		onWatcherCleanup(() => {
			stale = true;
		});
		auditLoading.value = true;
		try {
			const result = await getAnalysis(detection.id);
			if (!stale) audit.value = result;
		} catch {
			if (!stale) auditFailed.value = true;
		} finally {
			if (!stale) auditLoading.value = false;
		}
	},
	{ immediate: true },
);

const statusDot = computed(() => {
	switch (props.detection?.status) {
		case "complete":
			return "bg-emerald-500";
		case "failed":
			return "bg-destructive";
		default:
			return "bg-amber-500";
	}
});

/** The findings line: the count once the analysis is in. */
const findingsLabel = computed(() => {
	if (auditLoading.value) return t("detections.detail.detectionLoading");
	if (auditFailed.value) return t("detections.detail.detectionUnavailable");
	return t("detections.detail.detections", { count: count.value });
});

const { copied, copy } = useCopyToClipboard();

function copyDetectionId() {
	if (props.detection) copy(props.detection.id);
}

function openInStudio() {
	if (props.detection) emit("open-in-studio", props.detection.inputDocumentId);
}

function downloadAudit(format: "json" | "csv") {
	// The audit only exists once the detection is complete.
	if (props.detection && hasDetection.value)
		emit("download-audit", props.detection.id, format);
}
</script>

<template>
  <SidePanel v-model:open="open" :title="inputFileLabel">
    <!-- The detection's id under the document's name, to copy. -->
    <template v-if="detection" #description>
      <span class="flex min-w-0 items-center gap-1">
        <span class="truncate font-mono text-xs">{{ detection.id }}</span>
        <Button
          variant="ghost"
          size="icon"
          class="size-6 shrink-0"
          :aria-label="t('detections.detail.copy')"
          @click="copyDetectionId"
        >
          <Check v-if="copied" :size="13" class="text-emerald-500" />
          <Copy v-else :size="13" />
        </Button>
      </span>
    </template>

    <div v-if="detection" class="text-[13px]">
      <p
        v-if="detection.error"
        class="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive"
      >
        {{ detection.error }}
      </p>

      <!-- Properties: a label column and its value, no boxes. -->
      <dl
        class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 [&>dd]:flex [&>dd]:h-8 [&>dd]:min-w-0 [&>dd]:items-center [&>dd]:gap-2 [&>dt]:flex [&>dt]:h-8 [&>dt]:items-center [&>dt]:text-muted-foreground"
      >
        <dt>{{ t("detections.detail.status") }}</dt>
        <dd>
          <span class="size-2 shrink-0 rounded-full" :class="statusDot" aria-hidden="true" />
          {{ t(`detections.detectionStatus.${detection.status}`) }}
        </dd>
        <template v-if="hasDetection">
          <dt>{{ t("detections.detail.findings") }}</dt>
          <dd :class="(auditLoading || auditFailed) && 'text-muted-foreground'">
            {{ findingsLabel }}
          </dd>
        </template>
        <dt>{{ t("detections.triggeredBy") }}</dt>
        <dd>
          <EntityAvatar
            size="sm"
            :name="personLabel(detection.triggeredBy)"
            :src="triggeredByAvatar"
          />
          <span class="truncate">{{ personLabel(detection.triggeredBy) }}</span>
        </dd>
        <dt>{{ t("detections.detail.started") }}</dt>
        <dd>{{ formatDateTime(detection.startedAt) }}</dd>
        <dt>{{ t("detections.detail.completed") }}</dt>
        <dd :class="!detection.completedAt && 'text-muted-foreground'">
          {{
            detection.completedAt
              ? formatDateTime(detection.completedAt)
              : t("detections.detail.none")
          }}
        </dd>
        <dt>{{ t("detections.detail.duration") }}</dt>
        <dd :class="!detection.completedAt && 'text-muted-foreground'">
          {{
            detection.completedAt
              ? formatDuration(detection.startedAt, detection.completedAt)
              : t("detections.detail.running")
          }}
        </dd>
      </dl>
    </div>


    <!-- Downloads on the left (only once there's an audit), Studio on the right. -->
    <template v-if="detection" #footer>
      <template v-if="hasDetection">
        <Button variant="ghost" size="sm" @click="downloadAudit('json')">
          <FileJson :size="14" />
          {{ t("detections.detail.downloadJson") }}
        </Button>
        <Button variant="ghost" size="sm" @click="downloadAudit('csv')">
          <FileSpreadsheet :size="14" />
          {{ t("detections.detail.downloadCsv") }}
        </Button>
      </template>
      <Button size="sm" class="ml-auto" @click="openInStudio">
        {{ t("detections.openInStudio") }}
        <ArrowUpRight :size="14" />
      </Button>
    </template>
  </SidePanel>
</template>
