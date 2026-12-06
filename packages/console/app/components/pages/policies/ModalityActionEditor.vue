<script setup lang="ts">
import type {
	EditableAction,
	EditableOperator,
	Modality,
	TextRedactionKind,
	TabularRedactionKind,
	TabularDropKind,
	ImageRedactionKind,
	AudioRedactionKind,
	HashAlgorithm,
} from "#console/utils/policies";
import {
	DEFAULT_TEXT_TEMPLATE,
	MODALITIES,
	TABULAR_DROP_KINDS,
	isTabularDropKind,
} from "#console/utils/policies";
import { ChevronRight, X } from "@lucide/vue";
import { Input } from "#console/components/ui/input";
import { Button } from "#console/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "#console/components/ui/select";

const { t } = useI18n();

// The action being edited (a rule action or the policy fallback). Mutated in
// place — both are plain reactive `EditableAction` objects.
const props = defineProps<{
	action: EditableAction;
	/** A rule's action, which must do something: its last operator stays. */
	required?: boolean;
}>();

// Whether an operator can be removed: not the last one of a required action.
const canRemove = computed(
	() =>
		!props.required || Object.keys(props.action.modalities ?? {}).length > 1,
);

// The text vocabulary (shared by tabular cells), split so the picker leads with
// the everyday operators and tucks the rest behind "More". Kinds carrying no
// params render no fields; the ones with params reveal only what they need.
const COMMON_TEXT_KINDS: TextRedactionKind[] = [
	"replace",
	"mask",
	"remove",
	"keep",
];
const ADVANCED_TEXT_KINDS: TextRedactionKind[] = [
	"truncate",
	"hash",
	"hmac_hash",
	"pseudonymize",
	"fake",
	"encrypt",
	"generalize_date",
	"clamp",
];
const IMAGE_KINDS: ImageRedactionKind[] = ["blur", "pixelate", "cover", "keep"];
const AUDIO_KINDS: AudioRedactionKind[] = ["cover", "beep", "remove", "keep"];
const HASH_ALGORITHMS: HashAlgorithm[] = ["sha256", "sha512"];

// Kinds that carry no editable params, so the operator select stretches to fill
// the row with no param field beside it.
const PARAMLESS_TEXT_KINDS = new Set<TextRedactionKind>([
	"remove",
	"keep",
	"pseudonymize",
	"encrypt",
	"fake",
	"generalize_date",
	"clamp",
]);

function defaultOperator(modality: Modality): EditableOperator {
	// New operators default to removal (a cover for images).
	switch (modality) {
		case "image":
			return { imageKind: "cover" };
		case "audio":
			return { audioKind: "remove" };
		case "tabular":
			return { tabularKind: "remove" };
		default:
			return { textKind: "remove" };
	}
}

// The text/tabular kind of an operator, whichever modality owns it. Tabular can
// additionally be a drop kind (row / column), so it widens to the tabular union.
function textyKind(op: EditableOperator, m: Modality): TabularRedactionKind {
	return (m === "tabular" ? op.tabularKind : op.textKind) ?? "replace";
}
function setTextyKind(
	op: EditableOperator,
	m: Modality,
	kind: TabularRedactionKind,
) {
	if (m === "tabular") op.tabularKind = kind;
	// The text modality never carries a drop kind; the picker can't emit one.
	else op.textKind = kind as TextRedactionKind;
}

// The row/column-dropping kinds, offered only for the tabular modality.
const DROP_KINDS: readonly TabularDropKind[] = TABULAR_DROP_KINDS;

// Whether the current operator drops a whole row / column (no params, no
// cell operator). Only tabular can reach this state.
function isDrop(op: EditableOperator, m: Modality): boolean {
	return m === "tabular" && isTabularDropKind(op.tabularKind);
}

// Whether a text/tabular select has expanded the full advanced operator list.
// Collapsed by default; the common operators plus the current one (if advanced)
// stay visible, with the rest behind "More operators".
const showAdvanced = reactive<Partial<Record<Modality, boolean>>>({});

// The operators shown above "More operators": the common four, plus the current
// selection when it's an advanced kind (so the choice is always visible without
// expanding the whole list).
function leadKinds(m: Modality): TextRedactionKind[] {
	const current = textyKind(props.action.modalities![m]!, m);
	return !isTabularDropKind(current) && ADVANCED_TEXT_KINDS.includes(current)
		? [...COMMON_TEXT_KINDS, current]
		: COMMON_TEXT_KINDS;
}
// The advanced operators still hidden under "More" (excludes any pinned above).
function moreKinds(m: Modality): TextRedactionKind[] {
	const current = textyKind(props.action.modalities![m]!, m);
	return ADVANCED_TEXT_KINDS.filter((k) => k !== current);
}

function addModality(modality: Modality) {
	if (!props.action.modalities) props.action.modalities = {};
	props.action.modalities[modality] = defaultOperator(modality);
}
function removeModality(modality: Modality) {
	if (props.action.modalities) delete props.action.modalities[modality];
}
</script>

<template>
  <!-- A row per kind of content: what happens to a match in it, or "left as
       is" with the way to set something. The caller frames the rows. -->
  <div class="divide-y divide-border/60 text-[13px]">
    <div
      v-for="m in MODALITIES"
      :key="m"
      class="flex min-h-11 items-center gap-2 py-1.5 pr-1.5 pl-3"
    >
      <span class="w-16 shrink-0 text-muted-foreground">
        {{ t(`policies.editor.modality.${m}`) }}
      </span>

      <!-- Operator select + its params, inline, then remove -->
      <div v-if="action.modalities?.[m]" class="flex min-w-0 flex-1 items-center gap-2">
          <!-- Text / Tabular share the text vocabulary -->
          <Select
            v-if="m === 'text' || m === 'tabular'"
            :model-value="textyKind(action.modalities![m]!, m)"
            @update:model-value="
              setTextyKind(action.modalities![m]!, m, $event as TabularRedactionKind)
            "
            @update:open="(open: boolean) => { if (!open) showAdvanced[m] = false; }"
          >
            <SelectTrigger
              class="shrink-0"
              :class="
                isDrop(action.modalities![m]!, m) ||
                PARAMLESS_TEXT_KINDS.has(
                  textyKind(action.modalities![m]!, m) as TextRedactionKind,
                )
                  ? 'flex-1'
                  : 'w-40'
              "
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="k in leadKinds(m)" :key="k" :value="k">
                {{ t(`policies.editor.textKind.${k}`) }}
              </SelectItem>
              <SelectSeparator />
              <template v-if="showAdvanced[m]">
                <SelectItem v-for="k in moreKinds(m)" :key="k" :value="k">
                  {{ t(`policies.editor.textKind.${k}`) }}
                </SelectItem>
              </template>
              <button
                v-else
                type="button"
                class="flex w-full cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1.5 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground"
                @click.stop.prevent="showAdvanced[m] = true"
              >
                {{ t("policies.editor.moreOperators") }}
                <ChevronRight :size="14" />
              </button>
              <!-- Tabular-only: drop the whole matched row or column. -->
              <template v-if="m === 'tabular'">
                <SelectSeparator />
                <SelectItem v-for="k in DROP_KINDS" :key="k" :value="k">
                  {{ t(`policies.editor.tabularKind.${k}`) }}
                </SelectItem>
              </template>
            </SelectContent>
          </Select>

          <Select
            v-else-if="m === 'image'"
            v-model="action.modalities![m]!.imageKind"
          >
            <SelectTrigger
              class="shrink-0"
              :class="
                action.modalities![m]!.imageKind === 'blur' ||
                action.modalities![m]!.imageKind === 'pixelate'
                  ? 'w-40'
                  : 'flex-1'
              "
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="k in IMAGE_KINDS" :key="k" :value="k">
                {{ t(`policies.editor.imageKind.${k}`) }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select
            v-else-if="m === 'audio'"
            v-model="action.modalities![m]!.audioKind"
          >
            <SelectTrigger
              class="shrink-0"
              :class="action.modalities![m]!.audioKind === 'beep' ? 'w-40' : 'flex-1'"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="k in AUDIO_KINDS" :key="k" :value="k">
                {{ t(`policies.editor.audioKind.${k}`) }}
              </SelectItem>
            </SelectContent>
          </Select>

          <!-- Text / tabular params, inline -->
          <template v-if="m === 'text' || m === 'tabular'">
            <!-- replace: template -->
            <Input
              v-if="textyKind(action.modalities![m]!, m) === 'replace'"
              v-model="action.modalities![m]!.template"
              class="flex-1 font-mono"
              :placeholder="DEFAULT_TEXT_TEMPLATE"
            />

            <!-- mask: char + keep start/end -->
            <template
              v-else-if="textyKind(action.modalities![m]!, m) === 'mask'"
            >
              <Input
                v-model="action.modalities![m]!.maskChar"
                class="w-14 text-center font-mono"
                maxlength="1"
                placeholder="*"
              />
              <Input
                v-model.number="action.modalities![m]!.keepPrefix"
                type="number"
                min="0"
                class="flex-1"
                :placeholder="t('policies.editor.param.keepPrefix')"
              />
              <Input
                v-model.number="action.modalities![m]!.keepSuffix"
                type="number"
                min="0"
                class="flex-1"
                :placeholder="t('policies.editor.param.keepSuffix')"
              />
            </template>

            <!-- truncate: keep start/end -->
            <template
              v-else-if="textyKind(action.modalities![m]!, m) === 'truncate'"
            >
              <Input
                v-model.number="action.modalities![m]!.keepPrefix"
                type="number"
                min="0"
                class="flex-1"
                :placeholder="t('policies.editor.param.keepPrefix')"
              />
              <Input
                v-model.number="action.modalities![m]!.keepSuffix"
                type="number"
                min="0"
                class="flex-1"
                :placeholder="t('policies.editor.param.keepSuffix')"
              />
            </template>

            <!-- hash / hmac_hash: algorithm (+ salt for hash) -->
            <template
              v-else-if="
                textyKind(action.modalities![m]!, m) === 'hash' ||
                textyKind(action.modalities![m]!, m) === 'hmac_hash'
              "
            >
              <Select v-model="action.modalities![m]!.algorithm">
                <SelectTrigger
                  
                  :class="
                    textyKind(action.modalities![m]!, m) === 'hash'
                      ? 'w-32'
                      : 'flex-1'
                  "
                >
                  <SelectValue
                    :placeholder="t('policies.editor.param.sha256')"
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="a in HASH_ALGORITHMS" :key="a" :value="a">
                    {{ t(`policies.editor.param.${a}`) }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <Input
                v-if="textyKind(action.modalities![m]!, m) === 'hash'"
                v-model="action.modalities![m]!.salt"
                class="flex-1 font-mono"
                :placeholder="t('policies.editor.param.saltPlaceholder')"
              />
            </template>
          </template>

          <!-- Image params, inline -->
          <template v-else-if="m === 'image'">
            <Input
              v-if="action.modalities![m]!.imageKind === 'blur'"
              v-model.number="action.modalities![m]!.sigma"
              type="number"
              min="1"
              class="flex-1"
              :placeholder="t('policies.editor.sigma')"
            />
            <Input
              v-else-if="action.modalities![m]!.imageKind === 'pixelate'"
              v-model.number="action.modalities![m]!.blockSize"
              type="number"
              min="2"
              class="flex-1"
              :placeholder="t('policies.editor.blockSize')"
            />
          </template>

          <!-- Audio params, inline -->
          <template v-else-if="m === 'audio'">
            <Input
              v-if="action.modalities![m]!.audioKind === 'beep'"
              v-model.number="action.modalities![m]!.hz"
              type="number"
              min="1"
              class="flex-1"
              :placeholder="t('policies.editor.hz')"
            />
          </template>

          <Button
            v-if="canRemove"
            variant="ghost"
            size="icon"
            class="shrink-0 text-muted-foreground hover:text-destructive"
            :aria-label="t('policies.editor.removeModality')"
            @click="removeModality(m)"
          >
            <X :size="14" />
          </Button>
      </div>
      <template v-else>
        <span class="flex-1 text-muted-foreground">
          {{ t("policies.editor.leftAsIs") }}
        </span>
        <Button
          variant="ghost"
          size="sm"
          class="text-muted-foreground"
          @click="addModality(m)"
        >
          {{ t("policies.editor.setAction") }}
        </Button>
      </template>
    </div>
  </div>
</template>
