<script setup lang="ts">
import { X, Check, Loader2, CloudUpload } from "@lucide/vue";
import { toast } from "vue-sonner";
import { Button } from "#console/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#console/components/ui/dialog";
import {
	ACCEPTED_ACCEPT_ATTR,
	formatFileSize,
	getFileIcon,
	isAcceptedFileName,
} from "#console/utils/file";

// The effective per-file upload cap, published by the server on the workspace
// (the smaller of the workspace's own cap and the server-wide hard limit). It's
// optional: an absent value means no client-side pre-check — the server's 413
// on upload is then the only limit. See `validate`.
const { currentWorkspace } = useWorkspaces();
const maxUploadBytes = computed(
	() => currentWorkspace.value?.settings.maxUploadBytes,
);

type UploadStatus = "pending" | "uploading" | "success" | "error";

interface UploadingFile {
	id: string;
	file: File;
	status: UploadStatus;
	error?: string;
}

interface Props {
	open: boolean;
	uploadFn: (files: File[]) => Promise<unknown>;
	/**
	 * Files to seed the review list with when the dialog opens — e.g. files
	 * dropped onto the page. They go through the same validation as browsed
	 * files, so every upload flows through this one dialog.
	 */
	initialFiles?: File[];
}

interface Emits {
	(e: "update:open", value: boolean): void;
	(e: "uploaded"): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const { t } = useI18n();

const uploadingFiles = ref<UploadingFile[]>([]);
const isDragging = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const hasFiles = computed(() => uploadingFiles.value.length > 0);
const isUploading = computed(() =>
	uploadingFiles.value.some((f) => f.status === "uploading"),
);
const allComplete = computed(
	() =>
		uploadingFiles.value.length > 0 &&
		uploadingFiles.value.every(
			(f) => f.status === "success" || f.status === "error",
		),
);

// Files eligible to upload (valid + not yet sent). Drives the submit button.
const pendingFiles = computed(() =>
	uploadingFiles.value.filter((f) => f.status === "pending"),
);
const totalPendingSize = computed(() =>
	pendingFiles.value.reduce((sum, f) => sum + f.file.size, 0),
);

/** Validate a file up front; returns an error message, or null if valid. */
function validate(file: File): string | null {
	if (!isAcceptedFileName(file.name)) {
		return t("documents.dialogs.upload.errors.unsupported");
	}
	const max = maxUploadBytes.value;
	if (max !== undefined && file.size > max) {
		return t("documents.dialogs.upload.errors.tooLarge", {
			max: formatFileSize(max),
		});
	}
	return null;
}

function handleDragOver(e: DragEvent) {
	e.preventDefault();
	isDragging.value = true;
}

function handleDragLeave() {
	isDragging.value = false;
}

function handleDrop(e: DragEvent) {
	e.preventDefault();
	isDragging.value = false;
	if (e.dataTransfer?.files) addFiles(Array.from(e.dataTransfer.files));
}

function handleFileSelect(e: Event) {
	const input = e.target as HTMLInputElement;
	if (input.files) addFiles(Array.from(input.files));
	input.value = "";
}

function addFiles(files: File[]) {
	const added: UploadingFile[] = files.map((file) => {
		const error = validate(file);
		return {
			id: crypto.randomUUID(),
			file,
			status: error ? "error" : "pending",
			error: error ?? undefined,
		};
	});
	uploadingFiles.value.push(...added);
}

// Seed the review list from files handed in when the dialog opens (a page drop),
// so they get the same validation and per-file feedback as browsed files. On
// close, clear the list — the parent can flip `open` to false directly (after a
// successful upload) without routing through `handleClose`, so reset here too or
// the finished rows would linger into the next open.
watch(
	() => props.open,
	(open) => {
		if (!open) {
			uploadingFiles.value = [];
			return;
		}
		if (props.initialFiles?.length) addFiles(props.initialFiles);
	},
);

function removeFile(id: string) {
	uploadingFiles.value = uploadingFiles.value.filter((f) => f.id !== id);
}

async function startUpload() {
	const pending = pendingFiles.value;
	if (pending.length === 0) return;

	for (const file of pending) file.status = "uploading";

	try {
		await props.uploadFn(pending.map((f) => f.file));
		for (const file of pending) file.status = "success";
		emit("uploaded");
	} catch (error) {
		// The server's 413 is the authoritative size limit — the soft pre-check
		// can be stale (or absent). Surface it as a clear "too large" rather than
		// the raw message.
		const message = isPayloadTooLarge(error)
			? t("documents.dialogs.upload.errors.serverTooLarge")
			: error instanceof Error
				? error.message
				: t("documents.dialogs.upload.errors.failed");
		for (const file of pending) {
			file.status = "error";
			file.error = message;
		}
	}
}

function handleClose() {
	if (isUploading.value) return;
	uploadingFiles.value = [];
	emit("update:open", false);
}

// On desktop the file bridge opens a native Finder panel; on the web it stays
// unset and we fall back to the hidden <input>'s picker. Either way the chosen
// files flow through the same validation via addFiles.
const { bridge } = useFileBridge();

async function handleBrowseClick() {
	const openFiles = bridge.value.openFiles;
	if (!openFiles) {
		fileInputRef.value?.click();
		return;
	}
	try {
		const files = await openFiles(ACCEPTED_ACCEPT_ATTR);
		if (files?.length) addFiles(files);
	} catch (error) {
		// A native picker that fails to read a chosen file (e.g. it vanished
		// between pick and read) shouldn't silently no-op the button.
		toast.error(t("documents.dialogs.upload.errors.openFailed"), {
			description: error instanceof Error ? error.message : undefined,
		});
	}
}
</script>

<template>
  <Dialog :open="open" @update:open="handleClose">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{{ t("documents.dialogs.upload.title") }}</DialogTitle>
        <DialogDescription>
          {{
            maxUploadBytes !== undefined
              ? t("documents.dialogs.upload.subtitle", {
                  max: formatFileSize(maxUploadBytes),
                })
              : t("documents.dialogs.upload.subtitleNoLimit")
          }}
        </DialogDescription>
      </DialogHeader>

      <!-- min-w-0: this is a grid child of DialogContent, whose default
           min-width:auto would otherwise let a long unbroken filename below blow
           the dialog past its max-width instead of truncating. -->
      <div class="min-w-0 space-y-4">
        <!-- Drop zone -->
        <button
          type="button"
          @dragover="handleDragOver"
          @dragleave="handleDragLeave"
          @drop="handleDrop"
          @click="handleBrowseClick"
          :class="[
            'flex w-full flex-col items-center rounded-lg border border-dashed px-6 py-7 text-center transition-colors',
            isDragging
              ? 'border-foreground/30 bg-muted'
              : 'border-border/60 bg-muted/40 hover:bg-muted/70',
          ]"
        >
          <input
            ref="fileInputRef"
            type="file"
            multiple
            data-testid="upload-input"
            :accept="ACCEPTED_ACCEPT_ATTR"
            class="hidden"
            @change="handleFileSelect"
          />
          <CloudUpload
            :size="20"
            :stroke-width="1.5"
            class="mb-2 text-muted-foreground"
            aria-hidden="true"
          />
          <p class="text-[13px] font-medium text-foreground">
            {{
              isDragging
                ? t("documents.dialogs.upload.dropHint")
                : t("documents.dialogs.upload.description")
            }}
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ t("documents.dialogs.upload.browseHint") }}
          </p>
        </button>

        <!-- File list -->
        <div v-if="hasFiles" class="space-y-1.5">
          <div class="flex items-center justify-between px-0.5">
            <p class="text-xs font-medium text-muted-foreground">
              {{
                t(
                  "documents.dialogs.upload.selected",
                  { count: uploadingFiles.length },
                  uploadingFiles.length,
                )
              }}
            </p>
            <p
              v-if="pendingFiles.length"
              class="text-xs tabular-nums text-muted-foreground"
            >
              {{ formatFileSize(totalPendingSize) }}
            </p>
          </div>

          <!-- One list, a row per file: its name, then its size or why it
               was rejected, then its state. -->
          <div
            class="max-h-56 divide-y divide-border/60 overflow-y-auto rounded-md border border-border/60"
          >
            <div
              v-for="item in uploadingFiles"
              :key="item.id"
              class="flex h-9 min-w-0 items-center gap-2.5 px-2.5 text-[13px]"
            >
              <component
                :is="getFileIcon(item.file.name)"
                :size="14"
                class="shrink-0 text-muted-foreground"
              />
              <span class="min-w-0 flex-1 truncate text-foreground">
                {{ item.file.name }}
              </span>
              <span
                class="max-w-[45%] shrink-0 truncate text-xs tabular-nums"
                :class="
                  item.status === 'error'
                    ? 'text-destructive'
                    : 'text-muted-foreground'
                "
                :title="item.status === 'error' ? item.error : undefined"
              >
                {{ item.status === "error" ? item.error : formatFileSize(item.file.size) }}
              </span>
              <div class="flex shrink-0 items-center">
                <!-- In-flight / settled states show a status glyph; pending and
                     rejected rows stay removable. -->
                <Loader2
                  v-if="item.status === 'uploading'"
                  :size="14"
                  class="animate-spin text-muted-foreground"
                />
                <Check
                  v-else-if="item.status === 'success'"
                  :size="14"
                  class="text-foreground"
                />
                <Button
                  v-else
                  variant="ghost"
                  size="icon"
                  class="size-6 text-muted-foreground hover:text-foreground"
                  :aria-label="t('documents.dialogs.upload.remove')"
                  @click="removeFile(item.id)"
                >
                  <X :size="14" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button
          variant="ghost"
          size="sm"
          :disabled="isUploading"
          @click="handleClose"
        >
          {{
            allComplete
              ? t("documents.dialogs.upload.done")
              : t("documents.dialogs.upload.cancel")
          }}
        </Button>
        <Button
          v-if="!allComplete"
          data-testid="upload-submit"
          @click="startUpload"
          size="sm"
          :disabled="!pendingFiles.length || isUploading"
        >
          <Loader2 v-if="isUploading" :size="14" class="animate-spin" />
          {{
            isUploading
              ? t("documents.dialogs.upload.uploading")
              : t(
                  "documents.dialogs.upload.uploadCount",
                  { count: pendingFiles.length },
                  pendingFiles.length,
                )
          }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
