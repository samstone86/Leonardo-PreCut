<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ArrowLeftRight, Check, Clock, RotateCcw, Sparkles } from 'lucide-vue-next';
import { useI18n } from '@/i18n';
import { toThumbnailUrl } from '@/services/tauri';
import { formatOffsetSecs, normalizeCameraKey, useProjectStore } from '@/stores/projectStore';
import type { CameraGroupSummary, CameraOffset, Clip } from '@/types/project';

interface DraftOffset {
  negative: boolean;
  hours: number;
  minutes: number;
  seconds: number;
}

const { locale, t, translateBackendText } = useI18n();
const store = useProjectStore();

const dateTimeFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value === 'de' ? 'de-DE' : locale.value, {
      dateStyle: 'short',
      timeStyle: 'medium',
    }),
);

const isPairSyncOpen = ref(false);
const isSaving = ref(false);

const drafts = ref<Record<string, DraftOffset>>({});
const refClipId = ref('');
const targetClipId = ref('');

const summaries = computed<CameraGroupSummary[]>(() => store.cameraSummaries);
const clips = computed<Clip[]>(() => store.project?.clips ?? []);

function secondsToDraft(totalSecs: number): DraftOffset {
  const truncated = Math.trunc(totalSecs);
  const negative = truncated < 0;
  const abs = Math.abs(truncated);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  return { negative, hours, minutes, seconds };
}

function draftToSeconds(draft: DraftOffset | undefined): number {
  if (!draft) {
    return 0;
  }
  const abs = draft.hours * 3600 + draft.minutes * 60 + draft.seconds;
  if (abs === 0) {
    return 0;
  }
  return draft.negative ? -abs : abs;
}

function formatUtcTimestamp(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return iso;
  }
  return dateTimeFormatter.value.format(new Date(ms));
}

function formatTimestampMs(ms: number): string {
  return dateTimeFormatter.value.format(new Date(ms));
}

function formatDateRange(summary: CameraGroupSummary): string {
  const earliest = formatUtcTimestamp(summary.earliestUtc);
  const latest = formatUtcTimestamp(summary.latestUtc);
  if (!earliest && !latest) {
    return t('cameraSync.noTimestamps');
  }
  if (earliest && (!latest || earliest === latest)) {
    return earliest;
  }
  if (!earliest && latest) {
    return latest;
  }
  return `${earliest} – ${latest}`;
}

function syncDraftsFromSummaries(list: CameraGroupSummary[]): void {
  const next: Record<string, DraftOffset> = {};
  for (const item of list) {
    next[item.cameraKey] = secondsToDraft(item.currentOffsetSecs);
  }
  drafts.value = next;
}

watch(
  summaries,
  (list) => {
    syncDraftsFromSummaries(list);
  },
  { immediate: true },
);

const activeOffsetCount = computed(
  () => summaries.value.filter((item) => item.currentOffsetSecs !== 0).length,
);

const pendingSuggestionCount = computed(
  () =>
    summaries.value.filter(
      (item) =>
        item.suggestedOffsetSecs !== null &&
        item.suggestedOffsetSecs !== 0 &&
        draftToSeconds(drafts.value[item.cameraKey]) !== item.suggestedOffsetSecs,
    ).length,
);

const isDirty = computed(() =>
  summaries.value.some(
    (item) => draftToSeconds(drafts.value[item.cameraKey]) !== item.currentOffsetSecs,
  ),
);

function getDraft(cameraKey: string): DraftOffset {
  return drafts.value[cameraKey] ?? secondsToDraft(0);
}

function getDraftOffsetSecs(cameraKey: string): number {
  return draftToSeconds(drafts.value[cameraKey]);
}

function toggleSign(cameraKey: string): void {
  const draft = getDraft(cameraKey);
  drafts.value[cameraKey] = {
    ...draft,
    negative: !draft.negative,
  };
}

function parseClampedInt(raw: string, max: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 0) {
    return 0;
  }
  return Math.min(max, parsed);
}

function updateHours(cameraKey: string, event: Event): void {
  const target = event.target as HTMLInputElement;
  const draft = getDraft(cameraKey);
  drafts.value[cameraKey] = {
    ...draft,
    hours: parseClampedInt(target.value, 99),
  };
}

function updateMinutes(cameraKey: string, event: Event): void {
  const target = event.target as HTMLInputElement;
  const draft = getDraft(cameraKey);
  drafts.value[cameraKey] = {
    ...draft,
    minutes: parseClampedInt(target.value, 59),
  };
}

function updateSeconds(cameraKey: string, event: Event): void {
  const target = event.target as HTMLInputElement;
  const draft = getDraft(cameraKey);
  drafts.value[cameraKey] = {
    ...draft,
    seconds: parseClampedInt(target.value, 59),
  };
}

function setDraftOffsetSecs(cameraKey: string, offsetSecs: number): void {
  drafts.value[cameraKey] = secondsToDraft(offsetSecs);
}

function resetCameraDraft(cameraKey: string): void {
  drafts.value[cameraKey] = secondsToDraft(0);
}

function resetAllDrafts(): void {
  syncDraftsFromSummaries(summaries.value);
}

async function saveOffsets(): Promise<void> {
  if (!isDirty.value || store.isBusy || isSaving.value) {
    return;
  }
  isSaving.value = true;
  try {
    const payload: CameraOffset[] = summaries.value.map((item) => ({
      cameraKey: item.cameraKey,
      offsetSecs: getDraftOffsetSecs(item.cameraKey),
    }));
    await store.updateCameraOffsets(payload);
  } finally {
    isSaving.value = false;
  }
}

// --- Pair Sync ("2 Clips gleichzeitig") ---

const timestampedClips = computed(() =>
  clips.value.filter((clip) => {
    const raw = clip.metadata?.creationTime;
    return typeof raw === 'string' && !Number.isNaN(Date.parse(raw));
  }),
);

function getClipFileName(clip: Clip): string {
  const parts = clip.sourcePath.split(/[/\\]/);
  return parts[parts.length - 1] || clip.sourcePath;
}

function getClipOptionLabel(clip: Clip): string {
  const cam = translateBackendText(normalizeCameraKey(clip.metadata?.cameraModel));
  const time = formatUtcTimestamp(clip.metadata?.creationTime ?? null) ?? t('common.unknown');
  return `[${cam}] ${getClipFileName(clip)} — ${time}`;
}

function getClipThumbUrl(clip: Clip | null): string {
  if (!clip || clip.thumbnails.length === 0) {
    return '';
  }
  return toThumbnailUrl(clip.thumbnails[0] ?? '');
}

const timestampedCameraCount = computed(() => {
  const keys = new Set<string>();
  for (const clip of timestampedClips.value) {
    keys.add(normalizeCameraKey(clip.metadata?.cameraModel));
  }
  return keys.size;
});

const canPairSync = computed(() => timestampedCameraCount.value >= 2);

const refClip = computed<Clip | null>(
  () => timestampedClips.value.find((clip) => clip.id === refClipId.value) ?? null,
);

const refCameraKey = computed<string | null>(() =>
  refClip.value ? normalizeCameraKey(refClip.value.metadata?.cameraModel) : null,
);

const targetClipOptions = computed<Clip[]>(() => {
  if (!refCameraKey.value) {
    return timestampedClips.value;
  }
  return timestampedClips.value.filter(
    (clip) => normalizeCameraKey(clip.metadata?.cameraModel) !== refCameraKey.value,
  );
});

const targetClip = computed<Clip | null>(
  () => targetClipOptions.value.find((clip) => clip.id === targetClipId.value) ?? null,
);

const targetCameraKey = computed<string | null>(() =>
  targetClip.value ? normalizeCameraKey(targetClip.value.metadata?.cameraModel) : null,
);

watch(
  [timestampedClips, refClipId],
  () => {
    if (refClipId.value && !timestampedClips.value.some((clip) => clip.id === refClipId.value)) {
      refClipId.value = '';
    }
    if (
      targetClipId.value &&
      !targetClipOptions.value.some((clip) => clip.id === targetClipId.value)
    ) {
      targetClipId.value = '';
    }
  },
  { immediate: true },
);

interface ClipTimestampInfo {
  rawMs: number;
  effectiveMs: number;
  offsetSecs: number;
}

function getClipTimestampInfo(clip: Clip | null): ClipTimestampInfo | null {
  const raw = clip?.metadata?.creationTime;
  if (!clip || !raw) {
    return null;
  }
  const rawMs = Date.parse(raw);
  if (Number.isNaN(rawMs)) {
    return null;
  }
  const cameraKey = normalizeCameraKey(clip.metadata?.cameraModel);
  const offsetSecs = getDraftOffsetSecs(cameraKey);
  return {
    rawMs,
    effectiveMs: rawMs + offsetSecs * 1000,
    offsetSecs,
  };
}

const refClipTimestamps = computed<ClipTimestampInfo | null>(() =>
  getClipTimestampInfo(refClip.value),
);

const targetClipTimestamps = computed<ClipTimestampInfo | null>(() =>
  getClipTimestampInfo(targetClip.value),
);

const calculatedPairOffsetSecs = computed<number | null>(() => {
  if (!refClipTimestamps.value || !targetClipTimestamps.value) {
    return null;
  }
  return Math.round(
    (refClipTimestamps.value.effectiveMs - targetClipTimestamps.value.rawMs) / 1000,
  );
});

function applyPairSyncOffset(): void {
  if (targetCameraKey.value === null || calculatedPairOffsetSecs.value === null) {
    return;
  }
  setDraftOffsetSecs(targetCameraKey.value, calculatedPairOffsetSecs.value);
}
</script>

<template>
  <section class="space-y-4" :aria-label="t('cameraSync.ariaLabel')">
    <!-- Status-Badges -->
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="badge badge-sm badge-soft">
        {{
          summaries.length === 1
            ? t('cameraSync.cameraCountSingle', { count: summaries.length })
            : t('cameraSync.cameraCountPlural', { count: summaries.length })
        }}
      </span>
      <span v-if="activeOffsetCount > 0" class="badge badge-sm badge-primary badge-soft">
        {{
          activeOffsetCount === 1
            ? t('cameraSync.activeOffsetSingle', { count: activeOffsetCount })
            : t('cameraSync.activeOffsetPlural', { count: activeOffsetCount })
        }}
      </span>
      <span v-if="pendingSuggestionCount > 0" class="badge badge-sm badge-warning badge-soft gap-1">
        <Sparkles class="h-3 w-3" :stroke-width="1.75" />
        <span>{{ t('cameraSync.suggestionAvailable') }}</span>
      </span>
      <span v-if="isDirty" class="badge badge-sm badge-warning">{{ t('cameraSync.unsaved') }}</span>
    </div>

    <p class="text-xs leading-relaxed text-base-content/75">
      {{ t('cameraSync.description') }}
    </p>

    <!-- Kameraliste (kompakt für den Glass-Drawer) -->
    <div v-if="summaries.length > 0" class="space-y-3">
      <div
        v-for="summary in summaries"
        :key="summary.cameraKey"
        class="space-y-2.5 rounded-box border border-base-content/10 bg-base-100/40 p-3"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h3 class="truncate text-sm font-semibold text-base-content">
              {{ translateBackendText(summary.cameraKey) }}
            </h3>
            <p class="flex items-center gap-1 text-xs text-base-content/75">
              <Clock class="h-3 w-3 shrink-0 text-base-content/60" :stroke-width="1.75" />
              <span class="truncate">{{ formatDateRange(summary) }}</span>
            </p>
          </div>
          <span class="badge badge-xs badge-soft shrink-0 font-mono tabular-nums">
            {{
              summary.clipCount === 1
                ? t('cameraSync.clipCountSingle', { count: summary.clipCount })
                : t('cameraSync.clipCountPlural', { count: summary.clipCount })
            }}
          </span>
        </div>

        <!-- Zeitversatz-Eingabe (+/- HH:MM:SS) -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="join items-center">
            <button
              type="button"
              class="btn btn-xs join-item w-8 font-mono"
              :class="getDraft(summary.cameraKey).negative ? 'btn-warning' : 'btn-soft'"
              :aria-label="
                t('cameraSync.toggleSignAria', {
                  camera: translateBackendText(summary.cameraKey),
                })
              "
              :disabled="store.isBusy || isSaving"
              @click="toggleSign(summary.cameraKey)"
            >
              {{ getDraft(summary.cameraKey).negative ? '-' : '+' }}
            </button>
            <input
              type="number"
              min="0"
              max="99"
              step="1"
              class="input input-xs join-item w-14 text-center font-mono tabular-nums"
              :value="getDraft(summary.cameraKey).hours"
              :aria-label="
                t('cameraSync.hoursAria', {
                  camera: translateBackendText(summary.cameraKey),
                })
              "
              :disabled="store.isBusy || isSaving"
              @input="updateHours(summary.cameraKey, $event)"
            />
            <span class="px-0.5 font-mono text-xs text-base-content/60">:</span>
            <input
              type="number"
              min="0"
              max="59"
              step="1"
              class="input input-xs join-item w-14 text-center font-mono tabular-nums"
              :value="getDraft(summary.cameraKey).minutes"
              :aria-label="
                t('cameraSync.minutesAria', {
                  camera: translateBackendText(summary.cameraKey),
                })
              "
              :disabled="store.isBusy || isSaving"
              @input="updateMinutes(summary.cameraKey, $event)"
            />
            <span class="px-0.5 font-mono text-xs text-base-content/60">:</span>
            <input
              type="number"
              min="0"
              max="59"
              step="1"
              class="input input-xs join-item w-14 text-center font-mono tabular-nums"
              :value="getDraft(summary.cameraKey).seconds"
              :aria-label="
                t('cameraSync.secondsAria', {
                  camera: translateBackendText(summary.cameraKey),
                })
              "
              :disabled="store.isBusy || isSaving"
              @click.stop
              @input="updateSeconds(summary.cameraKey, $event)"
            />
          </div>

          <button
            v-if="getDraftOffsetSecs(summary.cameraKey) !== 0"
            type="button"
            class="btn btn-xs btn-ghost gap-1"
            :title="t('cameraSync.resetOffsetTitle')"
            :disabled="store.isBusy || isSaving"
            @click="resetCameraDraft(summary.cameraKey)"
          >
            <RotateCcw class="h-3.5 w-3.5" :stroke-width="1.75" />
            <span>0</span>
          </button>
        </div>

        <!-- Vollstunden-Vorschlag -->
        <div
          v-if="summary.suggestedOffsetSecs !== null && summary.suggestedOffsetSecs !== 0"
          class="flex flex-wrap items-center justify-between gap-2 border-t border-base-content/10 pt-2"
        >
          <span class="badge badge-xs badge-warning badge-soft gap-1 font-mono">
            <Sparkles class="h-3 w-3" :stroke-width="1.75" />
            <span>{{
              t('cameraSync.suggestionLabel', {
                offset: formatOffsetSecs(summary.suggestedOffsetSecs),
              })
            }}</span>
          </span>
          <button
            v-if="getDraftOffsetSecs(summary.cameraKey) !== summary.suggestedOffsetSecs"
            type="button"
            class="btn btn-xs btn-secondary"
            :disabled="store.isBusy || isSaving"
            @click="setDraftOffsetSecs(summary.cameraKey, summary.suggestedOffsetSecs)"
          >
            {{ t('cameraSync.apply') }}
          </button>
          <span v-else class="badge badge-xs badge-success badge-soft gap-1">
            <Check class="h-3 w-3" :stroke-width="1.75" />
            <span>{{ t('cameraSync.applied') }}</span>
          </span>
        </div>
      </div>
    </div>

    <p v-else class="text-xs leading-relaxed text-base-content/75">
      {{ t('cameraSync.noCameraGroups') }}
    </p>

    <!-- "2 Clips gleichzeitig"-Abgleich (Pair Sync) -->
    <div
      v-if="canPairSync"
      class="space-y-3 rounded-box border border-base-content/10 bg-base-100/40 p-3"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1 space-y-0.5">
          <h3 class="flex items-center gap-1.5 text-sm font-semibold">
            <ArrowLeftRight class="h-4 w-4 text-secondary shrink-0" :stroke-width="1.75" />
            <span>{{ t('cameraSync.pairSyncTitle') }}</span>
          </h3>
          <p class="text-xs leading-relaxed text-base-content/75">
            {{ t('cameraSync.pairSyncDesc') }}
          </p>
        </div>
        <button
          type="button"
          class="btn btn-xs btn-outline shrink-0"
          :aria-expanded="isPairSyncOpen"
          @click="isPairSyncOpen = !isPairSyncOpen"
        >
          {{ isPairSyncOpen ? t('cameraSync.hide') : t('cameraSync.compare') }}
        </button>
      </div>

      <div v-if="isPairSyncOpen" class="space-y-3 border-t border-base-content/10 pt-3">
        <div class="grid grid-cols-1 gap-3">
          <!-- Referenz-Clip (Kamera A) -->
          <fieldset class="fieldset min-w-0 gap-2">
            <legend class="fieldset-legend text-xs">{{ t('cameraSync.refClipLegend') }}</legend>
            <select
              v-model="refClipId"
              class="select select-sm w-full"
              :aria-label="t('cameraSync.refClipAria')"
            >
              <option value="">{{ t('cameraSync.refClipPlaceholder') }}</option>
              <option v-for="clip in timestampedClips" :key="clip.id" :value="clip.id">
                {{ getClipOptionLabel(clip) }}
              </option>
            </select>

            <div
              v-if="refClip && refClipTimestamps"
              class="space-y-2 rounded-box border border-base-content/10 bg-base-200/60 p-2.5"
            >
              <div class="aspect-video w-full overflow-hidden rounded-field bg-base-300">
                <img
                  v-if="getClipThumbUrl(refClip)"
                  :src="getClipThumbUrl(refClip)"
                  :alt="t('review.card.previewAlt', { fileName: getClipFileName(refClip) })"
                  class="h-full w-full object-cover"
                />
                <div
                  v-else
                  class="flex h-full w-full items-center justify-center text-xs text-base-content/50"
                >
                  {{ t('cameraSync.noPreviewAvailable') }}
                </div>
              </div>
              <div class="min-w-0 space-y-1 text-xs">
                <p class="truncate font-semibold">
                  {{ refCameraKey ? translateBackendText(refCameraKey) : '' }}
                </p>
                <p class="text-base-content/75">
                  {{
                    t('cameraSync.originalTime', {
                      time: formatTimestampMs(refClipTimestamps.rawMs),
                    })
                  }}
                </p>
                <p class="flex flex-wrap items-center gap-1.5">
                  <span>{{
                    t('cameraSync.correctedTime', {
                      time: formatTimestampMs(refClipTimestamps.effectiveMs),
                    })
                  }}</span>
                  <span
                    v-if="refClipTimestamps.offsetSecs !== 0"
                    class="badge badge-xs badge-primary badge-soft font-mono"
                  >
                    {{ formatOffsetSecs(refClipTimestamps.offsetSecs) }}
                  </span>
                </p>
              </div>
            </div>
          </fieldset>

          <!-- Ziel-Clip (Kamera B) -->
          <fieldset class="fieldset min-w-0 gap-2">
            <legend class="fieldset-legend text-xs">{{ t('cameraSync.targetClipLegend') }}</legend>
            <select
              v-model="targetClipId"
              class="select select-sm w-full"
              :aria-label="t('cameraSync.targetClipAria')"
            >
              <option value="">{{ t('cameraSync.targetClipPlaceholder') }}</option>
              <option v-for="clip in targetClipOptions" :key="clip.id" :value="clip.id">
                {{ getClipOptionLabel(clip) }}
              </option>
            </select>

            <div
              v-if="targetClip && targetClipTimestamps"
              class="space-y-2 rounded-box border border-base-content/10 bg-base-200/60 p-2.5"
            >
              <div class="aspect-video w-full overflow-hidden rounded-field bg-base-300">
                <img
                  v-if="getClipThumbUrl(targetClip)"
                  :src="getClipThumbUrl(targetClip)"
                  :alt="t('review.card.previewAlt', { fileName: getClipFileName(targetClip) })"
                  class="h-full w-full object-cover"
                />
                <div
                  v-else
                  class="flex h-full w-full items-center justify-center text-xs text-base-content/50"
                >
                  {{ t('cameraSync.noPreviewAvailable') }}
                </div>
              </div>
              <div class="min-w-0 space-y-1 text-xs">
                <p class="truncate font-semibold">
                  {{ targetCameraKey ? translateBackendText(targetCameraKey) : '' }}
                </p>
                <p class="text-base-content/75">
                  {{
                    t('cameraSync.originalTime', {
                      time: formatTimestampMs(targetClipTimestamps.rawMs),
                    })
                  }}
                </p>
                <p class="flex flex-wrap items-center gap-1.5">
                  <span>{{
                    t('cameraSync.correctedTime', {
                      time: formatTimestampMs(targetClipTimestamps.effectiveMs),
                    })
                  }}</span>
                  <span
                    v-if="targetClipTimestamps.offsetSecs !== 0"
                    class="badge badge-xs badge-primary badge-soft font-mono"
                  >
                    {{ formatOffsetSecs(targetClipTimestamps.offsetSecs) }}
                  </span>
                </p>
              </div>
            </div>
          </fieldset>
        </div>

        <!-- Live-Berechnung & Übernehmen -->
        <div
          v-if="calculatedPairOffsetSecs !== null && targetCameraKey"
          class="space-y-2 rounded-box border border-primary/25 bg-base-200/70 p-2.5"
        >
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            <span class="text-base-content/75">{{ t('cameraSync.calculatedOffsetFor') }}</span>
            <span class="font-semibold">{{ translateBackendText(targetCameraKey) }}:</span>
            <span class="badge badge-sm badge-info badge-soft font-mono">
              {{ formatOffsetSecs(calculatedPairOffsetSecs) }}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-secondary w-full"
            :disabled="store.isBusy || isSaving"
            @click="applyPairSyncOffset"
          >
            <Check class="h-3.5 w-3.5" :stroke-width="1.75" />
            <span>{{
              t('cameraSync.applyOffsetForCamera', {
                camera: translateBackendText(targetCameraKey),
              })
            }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Fußzeile mit Aktionen -->
    <div
      v-if="summaries.length > 0"
      class="flex flex-wrap items-center justify-end gap-2 border-t border-base-content/10 pt-3"
    >
      <button
        type="button"
        class="btn btn-sm btn-ghost gap-1.5"
        :disabled="!isDirty || store.isBusy || isSaving"
        @click="resetAllDrafts"
      >
        <RotateCcw class="h-4 w-4" :stroke-width="1.75" />
        <span>{{ t('common.reset') }}</span>
      </button>
      <button
        type="button"
        class="btn btn-sm btn-studio-primary gap-1.5"
        :class="{ 'glow-primary': isDirty }"
        :disabled="!isDirty || store.isBusy || isSaving"
        @click="saveOffsets"
      >
        <Check class="h-4 w-4" :stroke-width="1.75" />
        <span>{{ isSaving ? t('common.saving') : t('cameraSync.saveOffsets') }}</span>
      </button>
    </div>
  </section>
</template>
