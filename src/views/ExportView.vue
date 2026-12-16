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
          <div class="text-xs font-medium text-base-content/60">Projekt</div>
          <div
            class="mt-0.5 truncate text-lg font-semibold text-base-content"
            :title="store.project?.name ?? ''"
          >
            {{ store.project ? store.project.name : 'Kein Projekt' }}
          </div>
          <div
            class="mt-0.5 truncate text-xs text-base-content/65"
            :title="store.project?.projectDir ?? ''"
          >
            {{ store.project ? store.project.projectDir : 'Noch nicht geöffnet' }}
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
          <div class="text-xs font-medium text-base-content/60">Timeline-Format</div>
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
          <div class="text-xs font-medium text-base-content/60">Export-Umfang</div>
          <div class="mt-0.5 text-lg font-semibold text-base-content tabular-nums">
            {{ exportRows.length }} Clips
          </div>
          <div class="mt-0.5 text-xs text-base-content/65 tabular-nums">
            Gesamtdauer {{ formatTimecode(totalDurationSecs) }} ·
            {{
              hasCutPlan
                ? 'Schnittplan'
                : exportRows.length > 0
                  ? 'Aktive Clips'
                  : 'Keine Clips vorhanden'
            }}<template v-if="hasCutPlan && excludedClipCount > 0">
              · {{ excludedClipCount }} ausgeschlossen
            </template>
          </div>
        </div>
      </div>
    </section>

    <!-- Hinweis bei leerem Schnittplan -->
    <div v-if="isEmptyCutPlan" role="alert" class="alert alert-info alert-soft sm:alert-horizontal">
      <Info class="size-5 shrink-0" :stroke-width="1.75" />
      <span>
        Der berechnete Schnittplan enthält keine Clips – alle Clips wurden durch die aktuellen
        Schnittregeln ausgeschlossen oder sind zu kurz. Passen Sie im Schritt „3. Schnittregeln“ die
        Schwellenwerte an oder markieren Sie gewünschte Clips im Schritt „2. Sichten“.
      </span>
      <div class="flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          class="btn btn-sm gap-1.5"
          :disabled="store.isBusy"
          @click="store.setActiveTab('rules')"
        >
          Zu 3. Schnittregeln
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
        <div class="font-semibold">FCPXML erfolgreich exportiert</div>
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
          Im Ordner anzeigen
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
              Export-Optionen (DaVinci Resolve 21)
            </h2>
            <p class="mt-1 text-xs leading-relaxed text-base-content/70">
              Steuert, welche V2-Audio-Elemente (J/L-Cuts, Musikspur und Ducking) in die
              <code>.fcpxml</code>-Datei geschrieben werden. Änderungen werden sofort im Projekt
              gespeichert.
            </p>
          </div>

          <div class="space-y-2.5">
            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm font-medium">J/L-Cuts exportieren</span>
              <input
                v-model="exportOptions.includeJlCuts"
                type="checkbox"
                class="toggle toggle-primary"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm font-medium">Musikspur exportieren</span>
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
                Automatisches Ducking exportieren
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
                Kapitel-Marker exportieren (Tages-/Ortswechsel)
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
              <span class="text-sm">Clip-Status-Marker exportieren (Favorit, Sprache, 9:16)</span>
              <input
                v-model="exportOptions.includeClipStatusMarkers"
                type="checkbox"
                class="toggle toggle-accent"
                :disabled="!store.hasProject || store.isBusy"
                @change="handleExportOptionsChange"
              />
            </label>

            <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
              <span class="text-sm">SRT-Untertitel exportieren (.srt neben FCPXML)</span>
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
              Ducking-Modus (Resolve-Kompatibilität)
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
              <option value="keyframes">Keyframes (nativ – &lt;keyframeAnimation&gt;)</option>
              <option value="segmented">Segmente + Marker (Resolve-Fallback)</option>
              <option value="markersOnly">Nur Marker (manuelles Ducking in Resolve)</option>
            </select>
            <p class="mt-1.5 text-xs leading-relaxed text-base-content/70">
              Falls DaVinci Resolve 21 Free native FCPXML-Lautstärke-Keyframes
              (<code>&lt;keyframeAnimation&gt;</code>) nicht übernimmt, wählen Sie
              <strong>Segmente + Marker</strong> (teilt die Musikspur in abgesenkte Clips mit
              statischem Pegel und setzt Timeline-Marker) oder <strong>Nur Marker</strong>, um die
              Sprachstellen als Marker für manuelles Ducking in Fairlight zu markieren.
            </p>
          </fieldset>
        </section>

        <!-- Action Buttons -->
        <section class="glass-panel-strong space-y-3 rounded-box p-4">
          <p class="text-xs leading-relaxed text-base-content/70">
            Exportiert eine bildgenaue <code>.fcpxml</code>-Timeline inklusive O-Ton-Pegelanpassung
            (<code>&lt;adjust-volume&gt;</code>) ohne Neukodierung der Originaldateien.
          </p>
          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="btn btn-studio-primary glow-primary w-full gap-2"
              :disabled="!canExport"
              @click="handleExportFcpxml"
            >
              <Download class="size-4" :stroke-width="1.75" />
              FCPXML exportieren
            </button>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                class="btn btn-sm btn-secondary gap-1.5"
                :disabled="!canGenerateCutPlan"
                @click="handleGenerateCutPlan"
              >
                <Wand2 class="size-4" :stroke-width="1.75" />
                {{ usingCutPlan ? 'Schnittplan neu berechnen' : 'Schnittplan berechnen' }}
              </button>
              <button
                type="button"
                class="btn btn-sm btn-ghost gap-1.5 border border-base-content/10"
                :disabled="!canReveal"
                @click="handleRevealExport"
              >
                <FolderOpen class="size-4" :stroke-width="1.75" />
                Im Ordner anzeigen
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- Right Column: Schnittplan-Vorschau -->
      <section class="glass-panel space-y-4 rounded-box p-5 xl:col-span-7">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-semibold text-base-content">Schnittplan-Vorschau</h2>
            <p class="text-xs text-base-content/65">
              Übernommene Clips mit In/Out-Punkten, Dauer und Pegel-Hinweisen
            </p>
          </div>

          <div
            v-if="usingCutPlan || transcribedClipCount > 0"
            class="flex flex-wrap items-center gap-1.5"
          >
            <template v-if="usingCutPlan">
              <span class="badge badge-soft badge-info badge-sm tabular-nums">
                Sprachschutz: {{ speechProtectedCount }}
              </span>
              <span class="badge badge-soft badge-warning badge-sm tabular-nums">
                Klick entfernt: {{ endClickTrimmedCount }}
              </span>
              <span class="badge badge-soft badge-neutral badge-sm tabular-nums">
                Pegel angepasst: {{ normalizedClipCount }}
              </span>
              <span class="badge badge-soft badge-primary badge-sm tabular-nums">
                J/L-Cuts: {{ jlCutCount }}
              </span>
              <span class="badge badge-soft badge-secondary badge-sm tabular-nums">
                Musiktracks: {{ musicTrackCount }}
              </span>
            </template>
            <span
              v-if="transcribedClipCount > 0"
              class="badge badge-soft badge-accent badge-sm tabular-nums"
            >
              Transkripte: {{ transcribedClipCount }}
            </span>
          </div>
        </div>

        <div
          v-if="store.hasProject && !hasCutPlan && exportRows.length > 0"
          role="alert"
          class="alert alert-info alert-soft text-xs"
        >
          <Info class="size-4 shrink-0" :stroke-width="1.75" />
          <span>
            Die Vorschau listet aktuell alle aktiven Clips ohne automatisches Trimmen oder
            Pegel-Normalisierung. Über „Schnittplan berechnen“ oder „FCPXML exportieren“ werden Ihre
            konfigurierten Schnittregeln angewendet.
          </span>
        </div>

        <div
          v-if="exportRows.length > 0"
          class="studio-scroll max-h-[60vh] overflow-auto rounded-box border border-base-content/10 bg-base-100/60"
        >
          <table class="table table-zebra table-sm table-pin-rows">
            <thead>
              <tr>
                <th>#</th>
                <th>Quelldatei</th>
                <th class="text-right">In</th>
                <th class="text-right">Out</th>
                <th class="text-right">Länge</th>
                <th class="text-right">Pegel</th>
                <th>Hinweise</th>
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
                      Sprachschutz
                    </span>
                    <span
                      v-if="row.endClickTrimmed"
                      class="badge badge-soft badge-warning badge-xs"
                    >
                      Klick entfernt
                    </span>
                    <span v-if="row.hasJlCut" class="badge badge-soft badge-primary badge-xs">
                      J/L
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
          <h3 class="text-base font-semibold">Noch keine exportierbaren Clips vorhanden</h3>
          <p class="max-w-md text-sm text-base-content/70">
            Importieren Sie zuerst Medienordner oder eine DaVinci-Resolve-Timeline (FCPXML) im
            Schritt „1. Projekt &amp; Import“ oder berechnen Sie einen Schnittplan. Danach
            erscheinen hier alle übernommenen Clips mit In/Out-Punkten, Dauer und Pegel-Hinweisen.
          </p>
          <div class="pt-1">
            <button
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary gap-1.5"
              :disabled="store.isBusy"
              @click="store.setActiveTab('import')"
            >
              Zu 1. Projekt &amp; Import
              <ArrowRight class="size-4" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
