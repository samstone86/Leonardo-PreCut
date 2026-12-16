<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Film,
  Folder,
  FolderOpen,
  Info,
  Monitor,
  Wand2,
} from 'lucide-vue-next';
import { useI18n } from '@/i18n';
import { useProjectStore } from '@/stores/projectStore';
import { formatIpcError, pickFcpxmlSavePath } from '@/services/tauri';
import { createDefaultExportOptions, type ExportOptions, type RationalTime } from '@/types/project';

interface ExportPreviewRow {
  key: string;
  index: number;
  fileName: string;
  sourcePath: string;
  inSecs: number;
  outSecs: number;
  durationSecs: number;
  gainDb: number | null;
  speechProtected: boolean;
  endClickTrimmed: boolean;
  hasJlCut: boolean;
}

const { t } = useI18n();
const store = useProjectStore();

const exportOptions = reactive<ExportOptions>(createDefaultExportOptions());

watch(
  () => store.project?.exportOptions,
  (opts) => {
    const source = opts ?? createDefaultExportOptions();
    const sourceChapterMarkers = source.includeChapterMarkers ?? true;
    const sourceClipStatusMarkers = source.includeClipStatusMarkers ?? false;
    const sourceExportSrtSubtitles = source.exportSrtSubtitles ?? false;
    if (
      exportOptions.includeJlCuts === source.includeJlCuts &&
      exportOptions.includeMusic === source.includeMusic &&
      exportOptions.includeDucking === source.includeDucking &&
      exportOptions.duckingFallbackMode === source.duckingFallbackMode &&
      (exportOptions.includeChapterMarkers ?? true) === sourceChapterMarkers &&
      (exportOptions.includeClipStatusMarkers ?? false) === sourceClipStatusMarkers &&
      (exportOptions.exportSrtSubtitles ?? false) === sourceExportSrtSubtitles
    ) {
      return;
    }
    exportOptions.includeJlCuts = source.includeJlCuts;
    exportOptions.includeMusic = source.includeMusic;
    exportOptions.includeDucking = source.includeDucking;
    exportOptions.duckingFallbackMode = source.duckingFallbackMode;
    exportOptions.includeChapterMarkers = sourceChapterMarkers;
    exportOptions.includeClipStatusMarkers = sourceClipStatusMarkers;
    exportOptions.exportSrtSubtitles = sourceExportSrtSubtitles;
  },
  { immediate: true },
);

function rationalToSecs(rt: RationalTime): number {
  if (rt.den === 0) {
    return 0;
  }
  return rt.num / rt.den;
}

function extractFileName(filePath: string): string {
  const parts = filePath.split(/[/\\]/).filter((part) => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : filePath;
}

function formatTimecode(totalSecs: number): string {
  if (!Number.isFinite(totalSecs) || totalSecs < 0) {
    return '00:00.0';
  }
  const hours = Math.floor(totalSecs / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const seconds = totalSecs % 60;
  const secStr = seconds.toFixed(1).padStart(4, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secStr}`;
  }
  return `${String(minutes).padStart(2, '0')}:${secStr}`;
}

function formatGainDb(gainDb: number | null): string {
  if (gainDb === null) {
    return '–';
  }
  const sign = gainDb >= 0 ? '+' : '';
  return `${sign}${gainDb.toFixed(1)} dB`;
}

function buildDefaultExportFileName(projectName: string): string {
  const sanitized = projectName
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '-');
  const base = sanitized.length > 0 ? sanitized : 'timeline';
  return `${base}.fcpxml`;
}

const fpsLabel = computed(() => {
  const tl = store.project?.timeline;
  if (!tl || tl.fpsDen === 0) {
    return '25 fps';
  }
  const value = tl.fpsNum / tl.fpsDen;
  return Number.isInteger(value) ? `${value} fps` : `${value.toFixed(2)} fps`;
});

const resolutionLabel = computed(() => {
  const tl = store.project?.timeline;
  if (!tl) {
    return '3840 × 2160';
  }
  return `${tl.width} × ${tl.height}`;
});

const hasCutPlan = computed(
  () => store.project?.lastCutPlan !== null && store.project?.lastCutPlan !== undefined,
);
const usingCutPlan = computed(() => (store.project?.lastCutPlan?.entries.length ?? 0) > 0);
const isEmptyCutPlan = computed(() => hasCutPlan.value && !usingCutPlan.value);
const excludedClipCount = computed(() => store.project?.lastCutPlan?.excludedClipIds.length ?? 0);

const exportRows = computed<ExportPreviewRow[]>(() => {
  const project = store.project;
  if (!project) {
    return [];
  }

  if (project.lastCutPlan !== null) {
    return project.lastCutPlan.entries.map((entry, idx) => {
      const inSecs = rationalToSecs(entry.inPoint);
      const durationSecs = rationalToSecs(entry.duration);
      return {
        key: `${entry.clipId}-${idx}`,
        index: idx + 1,
        fileName: extractFileName(entry.sourcePath),
        sourcePath: entry.sourcePath,
        inSecs,
        outSecs: inSecs + durationSecs,
        durationSecs,
        gainDb: entry.gainDb,
        speechProtected: entry.speechProtected,
        endClickTrimmed: entry.endClickTrimmed,
        hasJlCut: (entry.jCutFrames ?? 0) > 0 || (entry.lCutFrames ?? 0) > 0,
      };
    });
  }

  const activeClips = project.clips
    .filter((clip) => clip.decision !== 'rejected')
    .slice()
    .sort((a, b) => {
      const aIdx = a.timelineIndex ?? Number.MAX_SAFE_INTEGER;
      const bIdx = b.timelineIndex ?? Number.MAX_SAFE_INTEGER;
      return aIdx - bIdx;
    });

  return activeClips.map((clip, idx) => {
    const inSecs = clip.sourceBounds?.startSecs ?? 0;
    const outSecs = clip.sourceBounds?.endSecs ?? clip.metadata?.durationSecs ?? inSecs;
    const durationSecs = Math.max(0, outSecs - inSecs);
    return {
      key: `${clip.id}-${idx}`,
      index: idx + 1,
      fileName: extractFileName(clip.sourcePath),
      sourcePath: clip.sourcePath,
      inSecs,
      outSecs,
      durationSecs,
      gainDb: null,
      speechProtected: false,
      endClickTrimmed: false,
      hasJlCut: false,
    };
  });
});

const totalDurationSecs = computed(() => {
  if (store.project?.lastCutPlan) {
    return rationalToSecs(store.project.lastCutPlan.totalDuration);
  }
  return exportRows.value.reduce((sum, row) => sum + row.durationSecs, 0);
});

const speechProtectedCount = computed(
  () => exportRows.value.filter((row) => row.speechProtected).length,
);
const endClickTrimmedCount = computed(
  () => exportRows.value.filter((row) => row.endClickTrimmed).length,
);
const normalizedClipCount = computed(
  () => exportRows.value.filter((row) => row.gainDb !== null).length,
);
const jlCutCount = computed(() => exportRows.value.filter((row) => row.hasJlCut).length);
const musicTrackCount = computed(() => store.project?.musicTracks.length ?? 0);
const transcribedClipCount = computed(
  () => store.project?.clips.filter((clip) => clip.transcript != null).length ?? 0,
);

const canGenerateCutPlan = computed(() => store.hasProject && !store.isBusy);
const canExport = computed(() => store.hasProject && exportRows.value.length > 0 && !store.isBusy);
const canReveal = computed(() => store.lastExportPath !== null && !store.isBusy);

function hasUnsyncedExportOptions(): boolean {
  const saved = store.project?.exportOptions;
  if (!saved) {
    return true;
  }
  return (
    saved.includeJlCuts !== exportOptions.includeJlCuts ||
    saved.includeMusic !== exportOptions.includeMusic ||
    saved.includeDucking !== exportOptions.includeDucking ||
    saved.duckingFallbackMode !== exportOptions.duckingFallbackMode ||
    (saved.includeChapterMarkers ?? true) !== (exportOptions.includeChapterMarkers ?? true) ||
    (saved.includeClipStatusMarkers ?? false) !==
      (exportOptions.includeClipStatusMarkers ?? false) ||
    (saved.exportSrtSubtitles ?? false) !== (exportOptions.exportSrtSubtitles ?? false)
  );
}

async function handleExportOptionsChange(): Promise<void> {
  if (!store.project) {
    return;
  }
  await store.updateExportOptions({
    includeJlCuts: exportOptions.includeJlCuts,
    includeMusic: exportOptions.includeMusic,
    includeDucking: exportOptions.includeDucking,
    duckingFallbackMode: exportOptions.duckingFallbackMode,
    includeChapterMarkers: exportOptions.includeChapterMarkers ?? true,
    includeClipStatusMarkers: exportOptions.includeClipStatusMarkers ?? false,
    exportSrtSubtitles: exportOptions.exportSrtSubtitles ?? false,
  });
}

async function handleGenerateCutPlan(): Promise<void> {
  if (!store.project) {
    return;
  }
  await store.generateCutPlan();
}

async function handleExportFcpxml(): Promise<void> {
  if (!store.project) {
    return;
  }
  store.clearError();
  try {
    if (hasUnsyncedExportOptions()) {
      const saved = await store.updateExportOptions({
        includeJlCuts: exportOptions.includeJlCuts,
        includeMusic: exportOptions.includeMusic,
        includeDucking: exportOptions.includeDucking,
        duckingFallbackMode: exportOptions.duckingFallbackMode,
        includeChapterMarkers: exportOptions.includeChapterMarkers ?? true,
        includeClipStatusMarkers: exportOptions.includeClipStatusMarkers ?? false,
        exportSrtSubtitles: exportOptions.exportSrtSubtitles ?? false,
      });
      if (!saved) {
        return;
      }
    }
    const defaultName = buildDefaultExportFileName(store.project.name);
    const targetPath = await pickFcpxmlSavePath(defaultName);
    if (targetPath) {
      await store.exportFcpxml(targetPath);
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleRevealExport(): Promise<void> {
  if (!store.lastExportPath) {
    return;
  }
  await store.revealInFolder(store.lastExportPath);
}
</script>

<template>
  <div class="space-y-5 p-6">
    <!-- Top Row: 3 Glass Stat Cards -->
    <section class="grid grid-cols-1 gap-4 md:grid-cols-3">
      <!-- Projekt -->
      <div class="glass-panel flex min-w-0 items-start gap-3.5 rounded-box p-4">
        <div
          class="flex size-10 shrink-0 items-center justify-center rounded-field bg-primary/15 text-primary"
        >
          <Folder class="size-5" :stroke-width="1.75" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium text-base-content/60">{{ t('export.cardProject') }}</div>
          <div
            class="mt-0.5 truncate text-lg font-semibold text-base-content"
            :title="store.project?.name ?? ''"
          >
            {{ store.project ? store.project.name : t('export.noProject') }}
          </div>
          <div
            class="mt-0.5 truncate text-xs text-base-content/65"
            :title="store.project?.projectDir ?? ''"
          >
            {{ store.project ? store.project.projectDir : t('export.notOpenedYet') }}
          </div>
        </div>
      </div>

      <!-- Timeline-Format -->
      <div class="glass-panel flex min-w-0 items-start gap-3.5 rounded-box p-4">
        <div
          class="flex size-10 shrink-0 items-center justify-center rounded-field bg-secondary/15 text-secondary"
        >
          <Monitor class="size-5" :stroke-width="1.75" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium text-base-content/60">
            {{ t('export.cardTimelineFormat') }}
          </div>
          <div class="mt-0.5 text-lg font-semibold text-base-content tabular-nums">
            {{ resolutionLabel }}
          </div>
          <div class="mt-0.5 text-xs text-base-content/65 tabular-nums">
            {{ fpsLabel }} · FCPXML {{ store.project?.timeline.fcpxmlVersion ?? '1.9' }}
          </div>
        </div>
      </div>

      <!-- Export-Umfang -->
      <div class="glass-panel flex min-w-0 items-start gap-3.5 rounded-box p-4">
        <div
          class="flex size-10 shrink-0 items-center justify-center rounded-field bg-accent/15 text-accent"
        >
          <Film class="size-5" :stroke-width="1.75" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium text-base-content/60">{{ t('export.cardScope') }}</div>
          <div class="mt-0.5 text-lg font-semibold text-base-content tabular-nums">
            {{ t('export.clipsCount', { count: exportRows.length }) }}
          </div>
          <div class="mt-0.5 text-xs text-base-content/65 tabular-nums">
            {{ t('export.totalDuration', { duration: formatTimecode(totalDurationSecs) }) }} ·
            {{
              hasCutPlan
                ? t('export.sourceCutPlan')
                : exportRows.length > 0
                  ? t('export.sourceActiveClips')
                  : t('export.sourceNoClips')
            }}<template v-if="hasCutPlan && excludedClipCount > 0">
              · {{ t('export.excludedCount', { count: excludedClipCount }) }}
            </template>
          </div>
        </div>
      </div>
    </section>

    <!-- Hinweis bei leerem Schnittplan -->
    <div v-if="isEmptyCutPlan" role="alert" class="alert alert-info alert-soft sm:alert-horizontal">
      <Info class="size-5 shrink-0" :stroke-width="1.75" />
      <span>{{ t('export.emptyCutPlanAlert') }}</span>
      <div class="flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          class="btn btn-sm gap-1.5"
          :disabled="store.isBusy"
          @click="store.setActiveTab('rules')"
        >
          {{ t('export.goToRules') }}
          <ArrowRight class="size-3.5" :stroke-width="1.75" />
        </button>
      </div>
    </div>

    <!-- Erfolgs-Banner nach FCPXML-Export -->
    <div
      v-if="store.lastExportPath"
      role="alert"
      class="alert alert-success alert-soft sm:alert-horizontal"
    >
      <CheckCircle2 class="size-5 shrink-0" :stroke-width="1.75" />
      <div class="min-w-0">
        <div class="font-semibold">{{ t('export.exportSuccessTitle') }}</div>
        <div class="break-all font-mono text-xs opacity-80">{{ store.lastExportPath }}</div>
      </div>
      <div class="flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          class="btn btn-sm gap-1.5"
          :disabled="!canReveal"
          @click="handleRevealExport"
        >
          <FolderOpen class="size-4" :stroke-width="1.75" />
          {{ t('export.revealInFolder') }}
        </button>
      </div>
    </div>

    <!-- Main 2-Column Split -->
    <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
      <!-- Left Column: Export-Optionen + Actions -->
      <div class="space-y-4 xl:col-span-5">
        <section class="glass-panel-strong space-y-4 rounded-box p-5">
          <div>
            <h2 class="text-base font-semibold text-base-content">
              {{ t('export.optionsHeading') }}
            </h2>
            <p class="mt-1 text-xs leading-relaxed text-base-content/70">
              {{ t('export.optionsDesc') }}
            </p>
          </div>

          <div class="space-y-2.5">
            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm font-medium">{{ t('export.includeJlCuts') }}</span>
              <input
                v-model="exportOptions.includeJlCuts"
                type="checkbox"
                class="toggle toggle-primary"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm font-medium">{{ t('export.includeMusic') }}</span>
              <input
                v-model="exportOptions.includeMusic"
                type="checkbox"
                class="toggle toggle-primary"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span
                class="text-sm"
                :class="{ 'text-base-content/60': !exportOptions.includeMusic }"
              >
                {{ t('export.includeDucking') }}
              </span>
              <input
                v-model="exportOptions.includeDucking"
                type="checkbox"
                class="toggle toggle-accent"
                :disabled="!store.hasProject || store.isBusy || !exportOptions.includeMusic"
                @change="handleExportOptionsChange"
              />
            </label>

            <div class="divider my-1"></div>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm font-medium">
                {{ t('export.includeChapterMarkers') }}
              </span>
              <input
                v-model="exportOptions.includeChapterMarkers"
                type="checkbox"
                class="toggle toggle-primary"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm">{{ t('export.includeClipStatusMarkers') }}</span>
              <input
                v-model="exportOptions.includeClipStatusMarkers"
                type="checkbox"
                class="toggle toggle-accent"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm">{{ t('export.exportSrtSubtitles') }}</span>
              <input
                v-model="exportOptions.exportSrtSubtitles"
                type="checkbox"
                class="toggle toggle-accent"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>
          </div>

          <fieldset class="fieldset min-w-0 border-t border-base-content/10 pt-3">
            <legend class="fieldset-legend text-xs font-semibold">
              {{ t('export.duckingModeLegend') }}
            </legend>
            <select
              v-model="exportOptions.duckingFallbackMode"
              class="select select-bordered select-sm w-full"
              :disabled="
                !store.hasProject ||
                store.isBusy ||
                !exportOptions.includeMusic ||
                !exportOptions.includeDucking
              "
              @change="handleExportOptionsChange"
            >
              <option value="keyframes">{{ t('export.duckingKeyframes') }}</option>
              <option value="segmented">{{ t('export.duckingSegmented') }}</option>
              <option value="markersOnly">{{ t('export.duckingMarkersOnly') }}</option>
            </select>
            <p class="mt-1.5 text-xs leading-relaxed text-base-content/70">
              {{ t('export.duckingModeHint') }}
            </p>
          </fieldset>
        </section>

        <!-- Action Buttons -->
        <section class="glass-panel-strong space-y-3 rounded-box p-4">
          <p class="text-xs leading-relaxed text-base-content/70">
            {{ t('export.actionHint') }}
          </p>
          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="btn btn-studio-primary glow-primary w-full gap-2"
              :disabled="!canExport"
              @click="handleExportFcpxml"
            >
              <Download class="size-4" :stroke-width="1.75" />
              {{ t('export.exportFcpxml') }}
            </button>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                class="btn btn-sm btn-secondary gap-1.5"
                :disabled="!canGenerateCutPlan"
                @click="handleGenerateCutPlan"
              >
                <Wand2 class="size-4" :stroke-width="1.75" />
                {{ usingCutPlan ? t('export.recalculateCutPlan') : t('export.generateCutPlan') }}
              </button>
              <button
                type="button"
                class="btn btn-sm btn-ghost gap-1.5 border border-base-content/10"
                :disabled="!canReveal"
                @click="handleRevealExport"
              >
                <FolderOpen class="size-4" :stroke-width="1.75" />
                {{ t('export.revealInFolder') }}
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- Right Column: Schnittplan-Vorschau -->
      <section class="glass-panel space-y-4 rounded-box p-5 xl:col-span-7">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-semibold text-base-content">
              {{ t('export.previewHeading') }}
            </h2>
            <p class="text-xs text-base-content/65">
              {{ t('export.previewSubtitle') }}
            </p>
          </div>

          <div
            v-if="usingCutPlan || transcribedClipCount > 0"
            class="flex flex-wrap items-center gap-1.5"
          >
            <template v-if="usingCutPlan">
              <span class="badge badge-soft badge-info badge-sm tabular-nums">
                {{ t('export.badgeSpeechProtected', { count: speechProtectedCount }) }}
              </span>
              <span class="badge badge-soft badge-warning badge-sm tabular-nums">
                {{ t('export.badgeEndClickTrimmed', { count: endClickTrimmedCount }) }}
              </span>
              <span class="badge badge-soft badge-neutral badge-sm tabular-nums">
                {{ t('export.badgeNormalized', { count: normalizedClipCount }) }}
              </span>
              <span class="badge badge-soft badge-primary badge-sm tabular-nums">
                {{ t('export.badgeJlCuts', { count: jlCutCount }) }}
              </span>
              <span class="badge badge-soft badge-secondary badge-sm tabular-nums">
                {{ t('export.badgeMusicTracks', { count: musicTrackCount }) }}
              </span>
            </template>
            <span
              v-if="transcribedClipCount > 0"
              class="badge badge-soft badge-accent badge-sm tabular-nums"
            >
              {{ t('export.badgeTranscripts', { count: transcribedClipCount }) }}
            </span>
          </div>
        </div>

        <div
          v-if="store.hasProject && !hasCutPlan && exportRows.length > 0"
          role="alert"
          class="alert alert-info alert-soft text-xs"
        >
          <Info class="size-4 shrink-0" :stroke-width="1.75" />
          <span>{{ t('export.previewFallbackAlert') }}</span>
        </div>

        <div
          v-if="exportRows.length > 0"
          class="studio-scroll max-h-[60vh] overflow-auto rounded-box border border-base-content/10 bg-base-100/60"
        >
          <table class="table table-zebra table-sm table-pin-rows">
            <thead>
              <tr>
                <th>{{ t('export.table.index') }}</th>
                <th>{{ t('export.table.sourceFile') }}</th>
                <th class="text-right">{{ t('export.table.inPoint') }}</th>
                <th class="text-right">{{ t('export.table.outPoint') }}</th>
                <th class="text-right">{{ t('export.table.duration') }}</th>
                <th class="text-right">{{ t('export.table.gain') }}</th>
                <th>{{ t('export.table.notes') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in exportRows" :key="row.key">
                <th class="font-mono text-xs text-base-content/70 tabular-nums">{{ row.index }}</th>
                <td>
                  <div class="font-medium">{{ row.fileName }}</div>
                  <div
                    class="max-w-md truncate text-xs text-base-content/65"
                    :title="row.sourcePath"
                  >
                    {{ row.sourcePath }}
                  </div>
                </td>
                <td class="text-right font-mono text-xs tabular-nums">
                  {{ formatTimecode(row.inSecs) }}
                </td>
                <td class="text-right font-mono text-xs tabular-nums">
                  {{ formatTimecode(row.outSecs) }}
                </td>
                <td class="text-right font-mono text-xs tabular-nums">
                  {{ formatTimecode(row.durationSecs) }}
                </td>
                <td class="text-right font-mono text-xs tabular-nums">
                  {{ formatGainDb(row.gainDb) }}
                </td>
                <td>
                  <div class="flex flex-wrap gap-1">
                    <span v-if="row.speechProtected" class="badge badge-soft badge-info badge-xs">
                      {{ t('export.table.noteSpeechProtected') }}
                    </span>
                    <span
                      v-if="row.endClickTrimmed"
                      class="badge badge-soft badge-warning badge-xs"
                    >
                      {{ t('export.table.noteEndClickTrimmed') }}
                    </span>
                    <span v-if="row.hasJlCut" class="badge badge-soft badge-primary badge-xs">
                      {{ t('export.table.noteJlCut') }}
                    </span>
                    <span
                      v-if="!row.speechProtected && !row.endClickTrimmed && !row.hasJlCut"
                      class="text-xs text-base-content/60"
                    >
                      –
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-else
          class="flex flex-col items-center gap-3 rounded-box border border-dashed border-base-content/15 bg-base-100/40 px-6 py-12 text-center"
        >
          <div
            class="flex size-12 items-center justify-center rounded-box bg-base-200/80 text-base-content/50"
          >
            <Film class="size-6" :stroke-width="1.75" />
          </div>
          <h3 class="text-base font-semibold">{{ t('export.emptyTitle') }}</h3>
          <p class="max-w-md text-sm text-base-content/70">
            {{ t('export.emptyDesc') }}
          </p>
          <div class="pt-1">
            <button
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary gap-1.5"
              :disabled="store.isBusy"
              @click="store.setActiveTab('import')"
            >
              {{ t('export.goToImport') }}
              <ArrowRight class="size-4" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
