<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  ArrowRight,
  Captions,
  Clock,
  Download,
  Film,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-vue-next';
import CameraSyncPanel from '@/components/CameraSyncPanel.vue';
import ClipCard from '@/components/ClipCard.vue';
import { formatOffsetSecs, useProjectStore } from '@/stores/projectStore';
import { createInsertClipCommand, useTimelineHistoryStore } from '@/stores/timelineHistoryStore';
import type { Clip, ClipDecision, SortOrder } from '@/types/project';

type ClipFilter = 'all' | 'keep' | 'rejected' | 'favorite' | 'portrait';

const store = useProjectStore();
const history = useTimelineHistoryStore();

const selectedFilter = ref<ClipFilter>('all');
const selectedSort = ref<SortOrder>('chronological');
const searchQuery = ref('');
const updatingClipId = ref<string | null>(null);
const showSyncDrawer = ref(false);

const clips = computed(() => store.project?.clips ?? []);
const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase());
const hasActiveFilters = computed(
  () => selectedFilter.value !== 'all' || normalizedSearch.value.length > 0,
);
const activeCameraOffsetCount = computed(
  () => store.cameraSummaries.filter((item) => item.currentOffsetSecs !== 0).length,
);
const transcribedClipCount = computed(
  () => clips.value.filter((clip) => Boolean(clip.transcript)).length,
);

function resetFilters(): void {
  selectedFilter.value = 'all';
  searchQuery.value = '';
}

const counts = computed(() => {
  const list = clips.value;
  return {
    all: list.length,
    keep: list.filter((c) => c.decision === 'keep' || c.decision === 'favorite').length,
    rejected: list.filter((c) => c.decision === 'rejected').length,
    favorite: list.filter((c) => c.decision === 'favorite').length,
    portrait: list.filter((c) => c.metadata?.orientation === 'portrait').length,
  };
});

const filterOptions: Array<{ id: ClipFilter; label: string }> = [
  { id: 'all', label: 'Alle' },
  { id: 'keep', label: 'Gut' },
  { id: 'rejected', label: 'Aussortiert' },
  { id: 'favorite', label: 'Favoriten' },
  { id: 'portrait', label: 'Hochformat' },
];

const dateTimeFormatter = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function getChronologicalTimestamp(clip: Clip): number {
  const effectiveMs = store.getEffectiveClipTimestampMs(clip);
  if (effectiveMs !== null) {
    return effectiveMs;
  }
  return clip.modifiedUnixSecs * 1000;
}

interface ClipSyncInfo {
  effectiveLabel: string;
  offsetLabel: string;
  tooltip: string;
}

interface ClipPlanReason {
  kind: 'skipped' | 'moved';
  text: string;
}

const cutPlanReasonByClipId = computed<Record<string, ClipPlanReason>>(() => {
  const plan = store.project?.lastCutPlan;
  if (!plan) {
    return {};
  }
  const map: Record<string, ClipPlanReason> = {};
  if (plan.skippedClipReasons) {
    for (const [clipId, reason] of Object.entries(plan.skippedClipReasons)) {
      if (reason) {
        map[clipId] = { kind: 'skipped', text: reason };
      }
    }
  }
  for (const entry of plan.entries) {
    if (entry.skipOrMoveReason) {
      map[entry.clipId] = { kind: 'moved', text: entry.skipOrMoveReason };
    } else {
      delete map[entry.clipId];
    }
  }
  return map;
});

function getClipSyncInfo(clip: Clip): ClipSyncInfo | null {
  const offsetSecs = store.getCameraOffsetSecs(clip.metadata?.cameraModel);
  if (offsetSecs === 0) {
    return null;
  }
  const effectiveMs = store.getEffectiveClipTimestampMs(clip);
  const raw = clip.metadata?.creationTime;
  if (effectiveMs === null || !raw) {
    return null;
  }
  const rawMs = Date.parse(raw);
  const originalLabel = Number.isNaN(rawMs) ? raw : dateTimeFormatter.format(new Date(rawMs));
  const effectiveLabel = dateTimeFormatter.format(new Date(effectiveMs));
  const offsetLabel = formatOffsetSecs(offsetSecs);
  return {
    effectiveLabel,
    offsetLabel,
    tooltip: `Originalzeit: ${originalLabel} (Versatz ${offsetLabel})`,
  };
}

onMounted(() => {
  if (store.hasProject) {
    void store.refreshCameraSummaries();
  }
});

const displayedClips = computed(() => {
  const query = normalizedSearch.value;
  const filtered = clips.value.filter((clip) => {
    let matchesFilter = true;
    switch (selectedFilter.value) {
      case 'keep':
        matchesFilter = clip.decision === 'keep' || clip.decision === 'favorite';
        break;
      case 'rejected':
        matchesFilter = clip.decision === 'rejected';
        break;
      case 'favorite':
        matchesFilter = clip.decision === 'favorite';
        break;
      case 'portrait':
        matchesFilter = clip.metadata?.orientation === 'portrait';
        break;
      case 'all':
      default:
        matchesFilter = true;
        break;
    }

    if (!matchesFilter) {
      return false;
    }

    if (query.length > 0) {
      const matchesPath = clip.sourcePath.toLowerCase().includes(query);
      const matchesCamera = (clip.metadata?.cameraModel ?? '').toLowerCase().includes(query);
      const matchesTranscript =
        clip.transcript?.segments.some((seg) => seg.text.toLowerCase().includes(query)) ?? false;
      return matchesPath || matchesCamera || matchesTranscript;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (selectedSort.value === 'timelineOrder') {
      const aIdx = a.timelineIndex;
      const bIdx = b.timelineIndex;
      if (aIdx !== null && bIdx !== null && aIdx !== bIdx) {
        return aIdx - bIdx;
      }
      if (aIdx !== null && bIdx === null) {
        return -1;
      }
      if (aIdx === null && bIdx !== null) {
        return 1;
      }
    } else if (selectedSort.value === 'score') {
      const aScore = a.analysis?.overallScore ?? null;
      const bScore = b.analysis?.overallScore ?? null;
      if (aScore !== null && bScore !== null && aScore !== bScore) {
        return bScore - aScore;
      }
      if (aScore !== null && bScore === null) {
        return -1;
      }
      if (aScore === null && bScore !== null) {
        return 1;
      }
    }

    const timeDiff = getChronologicalTimestamp(a) - getChronologicalTimestamp(b);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return a.sourcePath.localeCompare(b.sourcePath);
  });
});

const isReviewStepReady = computed(() => store.activeClipCount > 0 && !store.isBusy);

async function handleClipDecision(clipId: string, decision: ClipDecision): Promise<void> {
  updatingClipId.value = clipId;
  try {
    await store.setClipDecision(clipId, decision);
  } finally {
    updatingClipId.value = null;
  }
}

function handleToggleTranscriptSegment(clipId: string, segmentId: number, excluded: boolean): void {
  void store.toggleTranscriptSegment(clipId, segmentId, excluded);
}

function extractFileName(sourcePath: string): string {
  const parts = sourcePath.split(/[/\\]/).filter((part) => part.length > 0);
  return parts[parts.length - 1] ?? sourcePath;
}

function handleAddToTimeline(clip: Clip): void {
  const plan = store.project?.lastCutPlan;
  if (!plan) {
    return;
  }
  const timeline = plan.timeline ?? store.project?.timeline;
  if (!timeline) {
    return;
  }
  history.execute(createInsertClipCommand(clip, plan.entries.length, timeline));
  if (store.project?.lastCutPlan) {
    void store.saveCutPlan(store.project.lastCutPlan);
  }
  const fileName = extractFileName(clip.sourcePath);
  store.setStatus(`"${fileName}" zur Timeline hinzugefügt.`);
}
</script>

<template>
  <div class="flex h-full flex-col gap-4 p-5">
    <!-- Top Studio Toolbar -->
    <section class="glass-panel-strong shrink-0 rounded-box px-4 py-3">
      <div class="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <!-- Filter Pill Group + Zähler -->
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Clip-Filter">
          <button
            v-for="option in filterOptions"
            :key="option.id"
            type="button"
            class="btn btn-sm rounded-full"
            :class="selectedFilter === option.id ? 'btn-primary' : 'btn-ghost'"
            @click="selectedFilter = option.id"
          >
            <span>{{ option.label }}</span>
            <span class="badge badge-xs badge-soft">{{ counts[option.id] }}</span>
          </button>

          <span
            v-if="clips.length > 0"
            class="ml-1 hidden text-xs text-base-content/75 sm:inline-block"
          >
            {{ displayedClips.length }} / {{ clips.length }}
          </span>
        </div>

        <!-- Suche, Sortierung & Studio-Aktionen -->
        <div class="flex flex-wrap items-center gap-2">
          <label class="input input-sm flex w-full items-center gap-2 sm:w-64">
            <Search class="h-4 w-4 shrink-0 text-base-content/60" :stroke-width="1.75" />
            <input
              v-model="searchQuery"
              type="search"
              class="grow"
              placeholder="Dateiname, Kamera oder Transkript suchen…"
              aria-label="Dateiname, Kamera oder Transkript suchen"
            />
          </label>

          <button
            v-if="hasActiveFilters"
            type="button"
            class="btn btn-sm btn-ghost"
            title="Filter zurücksetzen"
            @click="resetFilters"
          >
            <RotateCcw class="h-3.5 w-3.5" :stroke-width="1.75" />
            <span>Zurücksetzen</span>
          </button>

          <select
            id="review-sort"
            v-model="selectedSort"
            class="select select-sm w-full sm:w-52"
            aria-label="Sortierung"
          >
            <option value="chronological">Aufnahmezeit (chronologisch)</option>
            <option value="timelineOrder">Timeline-Reihenfolge</option>
            <option value="score">Score</option>
          </select>

          <button
            v-if="store.hasProject && store.probedClipCount > 0"
            type="button"
            class="btn btn-sm"
            :class="store.pendingAnalysisCount > 0 ? 'btn-secondary' : 'btn-outline'"
            :disabled="store.isBusy"
            @click="store.analyzeClips()"
          >
            <Sparkles class="h-4 w-4" :stroke-width="1.75" />
            <span>Clips analysieren</span>
            <span class="badge badge-xs badge-soft">
              {{ store.analyzedClipCount }} / {{ store.probedClipCount }}
            </span>
          </button>

          <button
            v-if="store.hasProject && store.probedClipCount > 0"
            type="button"
            class="btn btn-sm btn-outline"
            :disabled="store.isBusy"
            @click="store.transcribeClips()"
          >
            <Captions class="h-4 w-4" :stroke-width="1.75" />
            <span>Transkribieren</span>
            <span class="badge badge-xs badge-soft">
              {{ transcribedClipCount }} / {{ store.probedClipCount }}
            </span>
          </button>

          <button
            v-if="store.probedClipCount > 0"
            type="button"
            class="btn btn-sm"
            :class="showSyncDrawer ? 'btn-accent' : 'btn-outline'"
            :aria-expanded="showSyncDrawer"
            @click="showSyncDrawer = !showSyncDrawer"
          >
            <Clock class="h-4 w-4" :stroke-width="1.75" />
            <span>Kamera-Sync</span>
            <span
              v-if="activeCameraOffsetCount > 0"
              class="badge badge-xs badge-primary badge-soft font-mono"
            >
              {{ activeCameraOffsetCount }}
            </span>
          </button>

          <button
            v-if="clips.length > 0"
            type="button"
            class="btn btn-sm"
            :class="isReviewStepReady ? 'btn-studio-primary glow-primary' : 'btn-primary'"
            @click="store.setActiveTab('rules')"
          >
            <span>Weiter zu Regeln</span>
            <ArrowRight class="h-4 w-4" :stroke-width="1.75" />
          </button>
        </div>
      </div>
    </section>

    <!-- Hinweis bei Score-Sortierung ohne Analyse -->
    <div
      v-if="clips.length > 0 && selectedSort === 'score' && store.analyzedClipCount === 0"
      role="alert"
      class="alert alert-info alert-soft shrink-0 py-2 text-sm sm:alert-horizontal"
    >
      <span>
        Noch keine Clips analysiert – Score-Sortierung verwendet aktuell die Aufnahmezeit.
      </span>
    </div>

    <!-- Hinweis auf noch nicht geprobte Clips -->
    <div
      v-if="store.hasProject && store.unprobedClipCount > 0"
      role="alert"
      class="alert alert-info alert-soft shrink-0 py-2.5 sm:alert-horizontal"
    >
      <span>
        {{ store.unprobedClipCount }}
        {{ store.unprobedClipCount === 1 ? 'Clip hat' : 'Clips haben' }} noch keine Metadaten oder
        Vorschaubilder.
      </span>
      <button
        type="button"
        class="btn btn-primary btn-sm shrink-0"
        :disabled="store.isBusy"
        @click="store.probeMissingClips()"
      >
        <Download class="h-4 w-4" :stroke-width="1.75" />
        <span>Metadaten &amp; Vorschaubilder laden ({{ store.unprobedClipCount }} Clips)</span>
      </button>
    </div>

    <!-- Main Split Area: Clip Grid + Collapsible Right Sync Drawer -->
    <div class="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      <!-- Clip Grid Container with CSS Container Query -->
      <div class="studio-scroll min-w-0 flex-1 overflow-y-auto pr-1 [container-type:inline-size]">
        <!-- Clip-Karten-Grid -->
        <section
          v-if="displayedClips.length > 0"
          class="grid grid-cols-[repeat(auto-fill,minmax(265px,1fr))] gap-4"
          aria-label="Clip-Übersicht"
        >
          <div v-for="clip in displayedClips" :key="clip.id" class="flex min-w-0 flex-col gap-1.5">
            <ClipCard
              class="flex-1"
              :clip="clip"
              :disabled="store.isBusy || updatingClipId === clip.id"
              @decide="handleClipDecision"
              @toggle-segment="handleToggleTranscriptSegment"
            />
            <div v-if="cutPlanReasonByClipId[clip.id]" class="flex items-center">
              <span
                class="badge badge-soft badge-xs max-w-full"
                :class="
                  cutPlanReasonByClipId[clip.id]?.kind === 'skipped'
                    ? 'badge-warning'
                    : 'badge-info'
                "
                :title="cutPlanReasonByClipId[clip.id]?.text"
              >
                <span class="truncate">{{ cutPlanReasonByClipId[clip.id]?.text }}</span>
              </span>
            </div>
            <div
              v-if="getClipSyncInfo(clip)"
              class="flex items-center justify-between gap-2 rounded-field border border-primary/30 bg-base-200/70 px-3 py-1.5 text-xs"
              :title="getClipSyncInfo(clip)?.tooltip"
            >
              <span class="flex min-w-0 items-center gap-1.5 text-base-content/80">
                <Clock class="h-3.5 w-3.5 shrink-0 text-primary" :stroke-width="1.75" />
                <span class="truncate"
                  >Korrigiert: {{ getClipSyncInfo(clip)?.effectiveLabel }}</span
                >
              </span>
              <span class="badge badge-xs badge-primary badge-soft shrink-0 font-mono">
                ({{ getClipSyncInfo(clip)?.offsetLabel }})
              </span>
            </div>
            <div v-if="store.hasCutPlan && clip.decision !== 'rejected'" class="flex justify-end">
              <button
                type="button"
                class="btn btn-xs btn-outline btn-secondary"
                :disabled="store.isBusy"
                @click="handleAddToTimeline(clip)"
              >
                <Plus class="h-3.5 w-3.5" :stroke-width="1.75" />
                <span>In Timeline</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Filter-Leerzustand -->
        <section v-else-if="clips.length > 0" class="card glass-panel">
          <div class="card-body items-center py-14 text-center">
            <Search class="h-8 w-8 text-base-content/50" :stroke-width="1.75" />
            <h2 class="card-title text-base">Keine Clips für die aktuelle Auswahl</h2>
            <p class="max-w-md text-sm text-base-content/75">
              Für den gewählten Filter oder Suchbegriff wurden keine passenden Clips gefunden.
            </p>
            <div class="card-actions pt-2">
              <button type="button" class="btn btn-sm btn-outline" @click="resetFilters">
                <RotateCcw class="h-4 w-4" :stroke-width="1.75" />
                <span>Filter zurücksetzen</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Projekt-/Import-Leerzustand -->
        <section v-else class="card glass-panel">
          <div class="card-body items-center py-16 text-center">
            <Film class="h-9 w-9 text-base-content/50" :stroke-width="1.75" />
            <h2 class="card-title">
              {{ store.hasProject ? 'Noch keine Clips zum Sichten' : 'Kein Projekt geöffnet' }}
            </h2>
            <p class="max-w-lg text-sm text-base-content/75">
              <template v-if="store.hasProject">
                Importieren Sie im Schritt „1. Projekt &amp; Import“ Medienordner oder eine
                DaVinci-Resolve-FCPXML-Timeline, um hier die Clip-Karten mit Hover-Vorschau,
                Hochformat-Hinweis und Schnell-Aktionen zu sichten.
              </template>
              <template v-else>
                Legen Sie im Schritt „1. Projekt &amp; Import“ zuerst ein Projekt an oder öffnen Sie
                ein bestehendes Projekt.
              </template>
            </p>
            <div class="card-actions pt-2">
              <button
                type="button"
                class="btn btn-sm btn-studio-primary glow-primary"
                @click="store.setActiveTab('import')"
              >
                <span>Zu Projekt &amp; Import</span>
                <ArrowRight class="h-4 w-4" :stroke-width="1.75" />
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- Collapsible Right Sync Drawer -->
      <aside
        v-if="showSyncDrawer && store.probedClipCount > 0"
        class="glass-panel-strong studio-scroll w-full shrink-0 overflow-y-auto rounded-box p-4 lg:w-[420px]"
        aria-label="Kamera-Sync"
      >
        <div
          class="mb-4 flex items-center justify-between gap-2 border-b border-base-content/10 pb-3"
        >
          <div class="flex items-center gap-2">
            <Clock class="h-4 w-4 text-primary shrink-0" :stroke-width="1.75" />
            <h2 class="text-sm font-semibold tracking-tight">Kamera-Sync</h2>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-ghost btn-square"
            aria-label="Kamera-Sync schließen"
            @click="showSyncDrawer = false"
          >
            <X class="h-4 w-4" :stroke-width="1.75" />
          </button>
        </div>

        <CameraSyncPanel />
      </aside>
    </div>
  </div>
</template>
