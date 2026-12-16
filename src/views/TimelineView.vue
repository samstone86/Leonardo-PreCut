<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Clapperboard,
  FastForward,
  Film,
  Lock,
  MousePointer2,
  MoveHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Rewind,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-vue-next';
import TimelineCanvas from '@/components/TimelineCanvas.vue';
import { useI18n } from '@/i18n';
import { computeDuckingCurve, PlaybackEngine, type PlaybackState } from '@/services/playbackEngine';
import { formatIpcError, pickMusicFiles, toThumbnailUrl } from '@/services/tauri';
import { normalizeCameraKey, useProjectStore } from '@/stores/projectStore';
import {
  createAdjustJlCutCommand,
  createInsertClipCommand,
  createRemoveEntryCommand,
  createReorderEntryCommand,
  createReplaceClipCommand,
  createSlipEntryCommand,
  createToggleLockCommand,
  createTrimEntryCommand,
  useTimelineHistoryStore,
} from '@/stores/timelineHistoryStore';
import type { Clip, CutEntry, CutPlan, MusicRules, MusicTrack } from '@/types/project';

type EditMode = 'select' | 'slip';
type InspectorTab = 'music' | 'clip' | 'alternatives';

interface TrimEntryPayload {
  entryIndex: number;
  newInFrames: number;
  newOutFrames: number;
  minBoundFrames: number;
  maxBoundFrames: number;
}

interface SlipEntryPayload {
  entryIndex: number;
  deltaFrames: number;
  minBoundFrames: number;
  maxBoundFrames: number;
}

interface ReorderEntryPayload {
  fromIndex: number;
  toIndex: number;
}

interface AdjustJlCutPayload {
  entryIndex: number;
  jCutFrames: number;
  lCutFrames: number;
}

interface AlternativeCandidate {
  clip: Clip;
  fileName: string;
  cameraLabel: string;
  thumbnailUrl: string;
  scorePercent: number | null;
  hasVarietyBonus: boolean;
  skipReason: string | null;
  rankScore: number;
}

const VARIETY_CAMERA_BONUS = 0.15;
const MIN_MUSIC_GAIN_DB = -24;
const MAX_MUSIC_GAIN_DB = 12;
const MIN_JL_CUT_FRAMES = 0;
const MAX_JL_CUT_FRAMES = 60;

const { t, translateBackendText } = useI18n();
const store = useProjectStore();
const history = useTimelineHistoryStore();

const videoARef = ref<HTMLVideoElement | null>(null);
const videoBRef = ref<HTMLVideoElement | null>(null);
const selectedEntryIndex = ref<number | null>(null);
const editMode = ref<EditMode>('select');
const activeInspectorTab = ref<InspectorTab>('music');

const playbackState = ref<PlaybackState>({
  isPlaying: false,
  currentTimeSecs: 0,
  durationSecs: 0,
  playbackRate: 1,
  activeVideoSlot: 0,
  activeEntryIndex: null,
  clipAudioMuted: false,
  musicMuted: false,
  usingProxy: false,
});

const engine = new PlaybackEngine({
  onStateChange: (nextState) => {
    playbackState.value = nextState;
  },
  onError: (message) => {
    store.setError(message);
  },
});

const cutPlan = computed<CutPlan | null>(() => store.project?.lastCutPlan ?? null);

const clipsById = computed<Record<string, Clip>>(() => {
  const map: Record<string, Clip> = {};
  for (const clip of store.project?.clips ?? []) {
    map[clip.id] = clip;
  }
  return map;
});

const musicTracks = computed<MusicTrack[]>(() => store.project?.musicTracks ?? []);
const musicRules = computed<MusicRules | undefined>(() => store.project?.rules.music);

const duckingCurve = computed(() =>
  computeDuckingCurve(cutPlan.value, clipsById.value, musicRules.value),
);

const fpsNum = computed(() => {
  const tl = cutPlan.value?.timeline;
  return tl && tl.fpsNum > 0 ? tl.fpsNum : 25;
});

const fpsDen = computed(() => {
  const tl = cutPlan.value?.timeline;
  return tl && tl.fpsDen > 0 ? tl.fpsDen : 1;
});

const timelineFps = computed(() => fpsNum.value / fpsDen.value);

const selectedEntry = computed<CutEntry | null>(() => {
  const plan = cutPlan.value;
  const idx = selectedEntryIndex.value;
  if (!plan || idx === null || idx < 0 || idx >= plan.entries.length) {
    return null;
  }
  return plan.entries[idx] ?? null;
});

const isSelectedLocked = computed(() => Boolean(selectedEntry.value?.locked));

const selectedClipName = computed<string | null>(() => {
  const entry = selectedEntry.value;
  if (!entry) {
    return null;
  }
  const clip = clipsById.value[entry.clipId];
  return extractFileName(clip?.sourcePath ?? entry.sourcePath);
});

const selectedJCutFrames = computed<number>(() => selectedEntry.value?.jCutFrames ?? 0);
const selectedLCutFrames = computed<number>(() => selectedEntry.value?.lCutFrames ?? 0);
const selectedSkipOrMoveReason = computed<string | null>(() => {
  const raw = selectedEntry.value?.skipOrMoveReason;
  return raw ? translateBackendText(raw) : null;
});

const musicStatusBadge = computed<{ label: string; badgeClass: string } | null>(() => {
  const rules = musicRules.value;
  if (!rules) {
    return null;
  }
  if (!rules.enabled) {
    return {
      label: t('timeline.inspector.musicDisabled'),
      badgeClass: 'badge-soft badge-warning',
    };
  }
  if (rules.duckingEnabled) {
    const duckAbs = Math.abs(Math.round(rules.duckDb * 10) / 10);
    return {
      label: t('timeline.inspector.duckingActive', { db: duckAbs }),
      badgeClass: 'badge-soft badge-info',
    };
  }
  return {
    label: t('timeline.inspector.duckingOff'),
    badgeClass: 'badge-ghost',
  };
});

const undoTooltip = computed(() =>
  history.lastUndoText
    ? t('timeline.toolbar.undoWithLabel', { label: history.lastUndoText })
    : t('timeline.toolbar.undoTooltip'),
);

const redoTooltip = computed(() =>
  history.lastRedoText
    ? t('timeline.toolbar.redoWithLabel', { label: history.lastRedoText })
    : t('timeline.toolbar.redoTooltip'),
);

const alternativeCandidates = computed<AlternativeCandidate[]>(() => {
  const clips = store.project?.clips ?? [];
  const plan = cutPlan.value;
  const currentClipId = selectedEntry.value?.clipId ?? null;

  const adjacentCameras = new Set<string>();
  if (plan && selectedEntryIndex.value !== null) {
    const prevEntry = plan.entries[selectedEntryIndex.value - 1];
    const nextEntry = plan.entries[selectedEntryIndex.value + 1];
    for (const neighbor of [prevEntry, nextEntry]) {
      if (!neighbor) {
        continue;
      }
      const neighborModel = clipsById.value[neighbor.clipId]?.metadata?.cameraModel?.trim();
      if (neighborModel) {
        adjacentCameras.add(normalizeCameraKey(neighborModel));
      }
    }
  }

  const candidates: AlternativeCandidate[] = [];
  for (const clip of clips) {
    if (clip.decision === 'rejected' || clip.id === currentClipId) {
      continue;
    }
    const baseScore = clip.analysis?.overallScore ?? 0;
    const rawCamera = clip.metadata?.cameraModel?.trim() ?? '';
    const cameraKey = normalizeCameraKey(rawCamera);
    const cameraLabel = translateBackendText(cameraKey);
    const hasVarietyBonus =
      adjacentCameras.size > 0 && rawCamera.length > 0 && !adjacentCameras.has(cameraKey);
    const rankScore = baseScore + (hasVarietyBonus ? VARIETY_CAMERA_BONUS : 0);
    const firstThumb = clip.thumbnails[0] ?? '';
    const rawSkipReason = plan?.skippedClipReasons?.[clip.id] ?? null;

    candidates.push({
      clip,
      fileName: extractFileName(clip.sourcePath),
      cameraLabel,
      thumbnailUrl: firstThumb ? toThumbnailUrl(firstThumb) : '',
      scorePercent: clip.analysis ? Math.round(clip.analysis.overallScore * 100) : null,
      hasVarietyBonus,
      skipReason: rawSkipReason ? translateBackendText(rawSkipReason) : null,
      rankScore,
    });
  }

  candidates.sort((a, b) => {
    if (b.rankScore !== a.rankScore) {
      return b.rankScore - a.rankScore;
    }
    return a.fileName.localeCompare(b.fileName);
  });

  return candidates;
});

const uniqueCutPlanClipIds = computed<string[]>(() => {
  const entries = cutPlan.value?.entries ?? [];
  const unique = new Set<string>();
  for (const entry of entries) {
    unique.add(entry.clipId);
  }
  return Array.from(unique);
});

const readyProxyCount = computed(() => {
  let count = 0;
  for (const clipId of uniqueCutPlanClipIds.value) {
    if (store.proxyPathsByClipId[clipId]) {
      count += 1;
    }
  }
  return count;
});

const allProxiesReady = computed(
  () =>
    uniqueCutPlanClipIds.value.length > 0 &&
    readyProxyCount.value >= uniqueCutPlanClipIds.value.length,
);

const activeClipName = computed(() => {
  const plan = cutPlan.value;
  if (!plan || plan.entries.length === 0) {
    return null;
  }
  const idx = playbackState.value.activeEntryIndex ?? selectedEntryIndex.value;
  if (idx === null || idx < 0 || idx >= plan.entries.length) {
    return null;
  }
  const entry = plan.entries[idx];
  if (!entry) {
    return null;
  }
  const clip = clipsById.value[entry.clipId];
  return extractFileName(clip?.sourcePath ?? entry.sourcePath);
});

const showSpeedBadge = computed(
  () => playbackState.value.playbackRate !== 0 && playbackState.value.playbackRate !== 1,
);

const speedBadgeLabel = computed(() => `${playbackState.value.playbackRate}×`);

function extractFileName(sourcePath: string): string {
  const parts = sourcePath.split(/[/\\]/).filter((part) => part.length > 0);
  return parts[parts.length - 1] ?? sourcePath;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function formatTimecode(secs: number, fps: number): string {
  const safeSecs = Math.max(0, Number.isFinite(secs) ? secs : 0);
  const roundedFps = Math.max(1, Math.round(fps));
  const totalFrames = Math.round(safeSecs * roundedFps);
  const frames = totalFrames % roundedFps;
  const totalSeconds = Math.floor(totalFrames / roundedFps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}:${pad2(frames)}`;
}

function formatShortDuration(secs: number): string {
  const safeSecs = Math.max(0, Number.isFinite(secs) ? secs : 0);
  const totalSeconds = Math.round(safeSecs);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${pad2(seconds)}`;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatGainDb(gainDb: number): string {
  const safe = Number.isFinite(gainDb) ? Math.round(gainDb * 10) / 10 : 0;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(1)} dB`;
}

const currentTimecode = computed(() =>
  formatTimecode(playbackState.value.currentTimeSecs, timelineFps.value),
);

const totalTimecode = computed(() =>
  formatTimecode(playbackState.value.durationSecs, timelineFps.value),
);

async function handleGenerateProxies(): Promise<void> {
  await store.generateProxies();
}

async function handleAddMusic(): Promise<void> {
  try {
    const paths = await pickMusicFiles();
    if (paths.length > 0) {
      await store.importMusicFiles(paths);
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleMusicTrackGainChange(trackId: string, gainDb: number): Promise<void> {
  if (!Number.isFinite(gainDb)) {
    return;
  }
  const clamped = Math.round(clampNumber(gainDb, MIN_MUSIC_GAIN_DB, MAX_MUSIC_GAIN_DB) * 2) / 2;
  const current = musicTracks.value.find((track) => track.id === trackId);
  if (!current || current.gainDb === clamped) {
    return;
  }
  const nextTracks = musicTracks.value.map((track) =>
    track.id === trackId ? { ...track, gainDb: clamped } : { ...track },
  );
  await store.updateMusicTracks(nextTracks);
}

function onMusicGainInputChange(trackId: string, event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }
  const parsed = Number.parseFloat(target.value);
  if (!Number.isFinite(parsed)) {
    const existing = musicTracks.value.find((track) => track.id === trackId);
    target.value = String(existing?.gainDb ?? 0);
    return;
  }
  const clamped = Math.round(clampNumber(parsed, MIN_MUSIC_GAIN_DB, MAX_MUSIC_GAIN_DB) * 2) / 2;
  target.value = String(clamped);
  void handleMusicTrackGainChange(trackId, clamped);
}

async function handleMoveMusicTrack(index: number, direction: -1 | 1): Promise<void> {
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= musicTracks.value.length) {
    return;
  }
  const nextTracks = musicTracks.value.map((track) => ({ ...track }));
  const current = nextTracks[index];
  const target = nextTracks[targetIndex];
  if (!current || !target) {
    return;
  }
  nextTracks[index] = target;
  nextTracks[targetIndex] = current;
  await store.updateMusicTracks(nextTracks);
}

async function handleRemoveMusicTrack(trackId: string): Promise<void> {
  const nextTracks = musicTracks.value
    .filter((track) => track.id !== trackId)
    .map((track) => ({ ...track }));
  await store.updateMusicTracks(nextTracks);
}

function handleSeek(timeSecs: number): void {
  engine.seek(timeSecs);
}

function handleSelectEntry(index: number | null): void {
  selectedEntryIndex.value = index;
  if (index !== null && activeInspectorTab.value === 'music') {
    activeInspectorTab.value = 'clip';
  }
}

function handleRequestPeaks(targetId: string): void {
  if (!store.isTauri) {
    return;
  }
  void store.loadAudioPeaks(targetId);
}

function handleTrimEntry(payload: TrimEntryPayload): void {
  history.execute(
    createTrimEntryCommand(
      payload.entryIndex,
      payload.newInFrames,
      payload.newOutFrames,
      payload.minBoundFrames,
      payload.maxBoundFrames,
      fpsNum.value,
      fpsDen.value,
    ),
  );
}

function handleSlipEntry(payload: SlipEntryPayload): void {
  history.execute(
    createSlipEntryCommand(
      payload.entryIndex,
      payload.deltaFrames,
      payload.minBoundFrames,
      payload.maxBoundFrames,
      fpsNum.value,
      fpsDen.value,
    ),
  );
}

function handleReorderEntry(payload: ReorderEntryPayload): void {
  history.execute(
    createReorderEntryCommand(payload.fromIndex, payload.toIndex, fpsNum.value, fpsDen.value),
  );
  if (selectedEntryIndex.value === payload.fromIndex) {
    selectedEntryIndex.value = payload.toIndex;
  }
}

function handleAdjustJlCut(payload: AdjustJlCutPayload): void {
  history.execute(
    createAdjustJlCutCommand(payload.entryIndex, payload.jCutFrames, payload.lCutFrames),
  );
}

function commitSelectedJlCut(nextJFrames: number, nextLFrames: number): void {
  const idx = selectedEntryIndex.value;
  if (idx === null || !selectedEntry.value) {
    return;
  }
  const clampedJ = Math.round(clampNumber(nextJFrames, MIN_JL_CUT_FRAMES, MAX_JL_CUT_FRAMES));
  const clampedL = Math.round(clampNumber(nextLFrames, MIN_JL_CUT_FRAMES, MAX_JL_CUT_FRAMES));
  if (clampedJ === selectedJCutFrames.value && clampedL === selectedLCutFrames.value) {
    return;
  }
  handleAdjustJlCut({
    entryIndex: idx,
    jCutFrames: clampedJ,
    lCutFrames: clampedL,
  });
}

function onSelectedJCutChange(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }
  const parsed = Number.parseInt(target.value, 10);
  if (!Number.isFinite(parsed)) {
    target.value = String(selectedJCutFrames.value);
    return;
  }
  const clamped = Math.round(clampNumber(parsed, MIN_JL_CUT_FRAMES, MAX_JL_CUT_FRAMES));
  target.value = String(clamped);
  commitSelectedJlCut(clamped, selectedLCutFrames.value);
}

function onSelectedLCutChange(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }
  const parsed = Number.parseInt(target.value, 10);
  if (!Number.isFinite(parsed)) {
    target.value = String(selectedLCutFrames.value);
    return;
  }
  const clamped = Math.round(clampNumber(parsed, MIN_JL_CUT_FRAMES, MAX_JL_CUT_FRAMES));
  target.value = String(clamped);
  commitSelectedJlCut(selectedJCutFrames.value, clamped);
}

function handleToggleLockSelected(): void {
  if (selectedEntryIndex.value === null) {
    return;
  }
  history.execute(createToggleLockCommand(selectedEntryIndex.value));
}

function handleRemoveSelectedEntry(): void {
  const idx = selectedEntryIndex.value;
  if (idx === null) {
    return;
  }
  history.execute(createRemoveEntryCommand(idx, fpsNum.value, fpsDen.value));
  const nextCount = cutPlan.value?.entries.length ?? 0;
  if (nextCount === 0 || idx >= nextCount) {
    selectedEntryIndex.value = null;
  }
}

function handleReplaceWithCandidate(clip: Clip): void {
  const idx = selectedEntryIndex.value;
  const timeline = cutPlan.value?.timeline ?? store.project?.timeline;
  if (idx === null || !timeline) {
    return;
  }
  history.execute(createReplaceClipCommand(idx, clip, timeline));
}

function handleInsertCandidate(clip: Clip): void {
  const plan = cutPlan.value;
  const timeline = plan?.timeline ?? store.project?.timeline;
  if (!plan || !timeline) {
    return;
  }
  const insertIndex =
    selectedEntryIndex.value !== null ? selectedEntryIndex.value + 1 : plan.entries.length;
  history.execute(createInsertClipCommand(clip, insertIndex, timeline));
  selectedEntryIndex.value = insertIndex;
}

async function handleRecalculateCutPlan(): Promise<void> {
  await store.recalculateCutPlan();
  history.clear();
}

function scoreBadgeClass(scorePercent: number | null): string {
  if (scorePercent === null) {
    return 'badge-ghost';
  }
  if (scorePercent >= 70) {
    return 'badge-success badge-soft';
  }
  if (scorePercent >= 40) {
    return 'badge-warning badge-soft';
  }
  return 'badge-error badge-soft';
}

function toggleClipAudioMute(): void {
  engine.setClipAudioMuted(!playbackState.value.clipAudioMuted);
}

function toggleMusicMute(): void {
  engine.setMusicMuted(!playbackState.value.musicMuted);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (!store.hasProject || !store.hasCutPlan) {
    return;
  }
  if (isEditableTarget(event.target)) {
    return;
  }

  const key = event.key.toLowerCase();

  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    if (key === 'z') {
      event.preventDefault();
      if (event.shiftKey) {
        history.redo();
      } else {
        history.undo();
      }
      return;
    }
    if (key === 'y') {
      event.preventDefault();
      history.redo();
      return;
    }
    return;
  }

  if (event.altKey) {
    return;
  }

  if ((event.key === 'Delete' || event.key === 'Backspace') && selectedEntryIndex.value !== null) {
    event.preventDefault();
    handleRemoveSelectedEntry();
    return;
  }

  if (event.code === 'Space' || event.key === ' ') {
    event.preventDefault();
    engine.togglePlay();
    return;
  }

  if (key === 'j') {
    event.preventDefault();
    engine.shuttle('j');
  } else if (key === 'k') {
    event.preventDefault();
    engine.shuttle('k');
  } else if (key === 'l') {
    event.preventDefault();
    engine.shuttle('l');
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    engine.stepToPrevCut();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    engine.stepToNextCut();
  }
}

watch(
  [videoARef, videoBRef],
  ([videoA, videoB]) => {
    if (videoA && videoB) {
      engine.attachVideoElements(videoA, videoB);
    } else {
      engine.detachVideoElements();
    }
  },
  { immediate: true, flush: 'post' },
);

watch(
  [cutPlan, clipsById, musicTracks, musicRules, () => store.proxyPathsByClipId],
  ([plan, clips, tracks, rules]) => {
    engine.setTimelineData(plan, clips, tracks, rules, (clipId) =>
      store.getProxyPathForClip(clipId),
    );
    if (!plan || plan.entries.length === 0) {
      selectedEntryIndex.value = null;
    } else if (
      selectedEntryIndex.value !== null &&
      selectedEntryIndex.value >= plan.entries.length
    ) {
      selectedEntryIndex.value = null;
    }
  },
  { immediate: true },
);

watch(
  () => store.project?.id ?? null,
  () => {
    history.clear();
  },
);

onMounted(() => {
  history.registerPlanPersister((plan) => {
    void store.saveCutPlan(plan);
  });
  window.addEventListener('keydown', handleWindowKeydown);
});

onUnmounted(() => {
  history.registerPlanPersister(null);
  window.removeEventListener('keydown', handleWindowKeydown);
  engine.dispose();
});
</script>

<template>
  <div class="flex h-full flex-col gap-3 overflow-hidden p-4">
    <!-- Leerzustand: Kein Projekt -->
    <div v-if="!store.hasProject" class="flex h-full items-center justify-center p-6">
      <section class="glass-panel max-w-md rounded-box p-8 text-center">
        <div
          class="mx-auto mb-4 flex size-12 items-center justify-center rounded-box bg-primary/15 text-primary"
        >
          <Film class="size-6" :stroke-width="1.75" />
        </div>
        <h2 class="text-lg font-semibold text-base-content">
          {{ t('timeline.emptyNoProjectTitle') }}
        </h2>
        <p class="mt-2 text-sm text-base-content/70">
          {{ t('timeline.emptyNoProjectDesc') }}
        </p>
        <div class="mt-5 flex justify-center">
          <button
            type="button"
            class="btn btn-sm btn-studio-primary glow-primary gap-1.5"
            @click="store.setActiveTab('import')"
          >
            {{ t('timeline.goToImport') }}
            <ArrowRight class="size-4" :stroke-width="1.75" />
          </button>
        </div>
      </section>
    </div>

    <!-- Leerzustand: Kein Schnittplan -->
    <div v-else-if="!store.hasCutPlan" class="flex h-full items-center justify-center p-6">
      <section class="glass-panel max-w-md rounded-box p-8 text-center">
        <div
          class="mx-auto mb-4 flex size-12 items-center justify-center rounded-box bg-accent/15 text-accent"
        >
          <SlidersHorizontal class="size-6" :stroke-width="1.75" />
        </div>
        <h2 class="text-lg font-semibold text-base-content">
          {{ t('timeline.emptyNoCutPlanTitle') }}
        </h2>
        <p class="mt-2 text-sm text-base-content/70">
          {{ t('timeline.emptyNoCutPlanDesc') }}
        </p>
        <div class="mt-5 flex justify-center">
          <button
            type="button"
            class="btn btn-sm btn-studio-primary glow-primary gap-1.5"
            @click="store.setActiveTab('rules')"
          >
            {{ t('timeline.goToRules') }}
            <ArrowRight class="size-4" :stroke-width="1.75" />
          </button>
        </div>
      </section>
    </div>

    <!-- Aktive NLE Split-Studio Ansicht -->
    <template v-else>
      <!-- Top Row: Monitor Deck + Studio Inspector -->
      <div class="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <!-- Left Monitor Deck -->
        <section class="glass-panel flex min-w-0 flex-1 flex-col gap-2.5 rounded-box p-3">
          <!-- Dual-<video> Preview Stage -->
          <div
            class="relative min-h-0 flex-1 overflow-hidden rounded-box border border-base-content/10 bg-base-100"
          >
            <video
              ref="videoARef"
              playsinline
              preload="auto"
              class="absolute inset-0 h-full w-full object-contain transition-opacity duration-75"
              :class="
                playbackState.activeVideoSlot === 0
                  ? 'z-10 opacity-100'
                  : 'pointer-events-none z-0 opacity-0'
              "
            />
            <video
              ref="videoBRef"
              playsinline
              preload="auto"
              class="absolute inset-0 h-full w-full object-contain transition-opacity duration-75"
              :class="
                playbackState.activeVideoSlot === 1
                  ? 'z-10 opacity-100'
                  : 'pointer-events-none z-0 opacity-0'
              "
            />

            <!-- Top-Right Glass Clip / Proxy Pill -->
            <div
              class="glass-panel-strong pointer-events-none absolute top-2.5 right-2.5 z-20 flex max-w-[80%] items-center gap-1.5 rounded-full px-2.5 py-1"
            >
              <span
                v-if="activeClipName"
                class="max-w-56 truncate text-xs font-medium text-base-content"
              >
                {{ activeClipName }}
              </span>
              <span
                class="badge badge-xs"
                :class="playbackState.usingProxy ? 'badge-primary' : 'badge-ghost'"
              >
                {{ playbackState.usingProxy ? t('timeline.proxy') : t('timeline.original') }}
              </span>
            </div>
          </div>

          <!-- Compact Bottom Transport Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1">
              <button
                type="button"
                class="btn btn-sm btn-square btn-ghost"
                :title="t('timeline.transport.prevCutTitle')"
                :aria-label="t('timeline.transport.prevCutAria')"
                @click="engine.stepToPrevCut()"
              >
                <SkipBack class="size-4" :stroke-width="1.75" />
              </button>
              <button
                type="button"
                class="btn btn-sm btn-square btn-ghost"
                :title="t('timeline.transport.rewindTitle')"
                :aria-label="t('timeline.transport.rewindAria')"
                @click="engine.shuttle('j')"
              >
                <Rewind class="size-4" :stroke-width="1.75" />
              </button>
              <button
                type="button"
                class="btn btn-sm btn-studio-primary glow-primary gap-1.5 px-3"
                :title="t('timeline.transport.playPauseTitle')"
                :aria-label="
                  playbackState.isPlaying
                    ? t('timeline.transport.pause')
                    : t('timeline.transport.playAria')
                "
                @click="engine.togglePlay()"
              >
                <Pause v-if="playbackState.isPlaying" class="size-4" :stroke-width="1.75" />
                <Play v-else class="size-4" :stroke-width="1.75" />
                <span class="hidden sm:inline">
                  {{
                    playbackState.isPlaying
                      ? t('timeline.transport.pause')
                      : t('timeline.transport.play')
                  }}
                </span>
              </button>
              <button
                type="button"
                class="btn btn-sm btn-square btn-ghost"
                :title="t('timeline.transport.stopTitle')"
                :aria-label="t('timeline.transport.stopAria')"
                @click="engine.shuttle('k')"
              >
                <Square class="size-3.5" :stroke-width="1.75" />
              </button>
              <button
                type="button"
                class="btn btn-sm btn-square btn-ghost"
                :title="t('timeline.transport.fastForwardTitle')"
                :aria-label="t('timeline.transport.fastForwardAria')"
                @click="engine.shuttle('l')"
              >
                <FastForward class="size-4" :stroke-width="1.75" />
              </button>
              <button
                type="button"
                class="btn btn-sm btn-square btn-ghost"
                :title="t('timeline.transport.nextCutTitle')"
                :aria-label="t('timeline.transport.nextCutAria')"
                @click="engine.stepToNextCut()"
              >
                <SkipForward class="size-4" :stroke-width="1.75" />
              </button>

              <span
                v-if="showSpeedBadge"
                class="badge badge-accent badge-sm ml-1 font-mono tabular-nums"
              >
                {{ speedBadgeLabel }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <div
                class="rounded-field border border-base-content/10 bg-base-100/60 px-2.5 py-1 font-mono text-xs tabular-nums"
              >
                <span class="font-semibold text-base-content">{{ currentTimecode }}</span>
                <span class="mx-1 text-base-content/50">/</span>
                <span class="text-base-content/70">{{ totalTimecode }}</span>
              </div>

              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="btn btn-sm gap-1.5"
                  :class="playbackState.clipAudioMuted ? 'btn-warning btn-outline' : 'btn-ghost'"
                  :aria-pressed="playbackState.clipAudioMuted"
                  :title="t('timeline.transport.muteClipTitle')"
                  @click="toggleClipAudioMute"
                >
                  <VolumeX
                    v-if="playbackState.clipAudioMuted"
                    class="size-4"
                    :stroke-width="1.75"
                  />
                  <Volume2 v-else class="size-4" :stroke-width="1.75" />
                  <span class="hidden text-xs xl:inline">{{
                    t('timeline.transport.clipAudio')
                  }}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-sm gap-1.5"
                  :class="playbackState.musicMuted ? 'btn-warning btn-outline' : 'btn-ghost'"
                  :aria-pressed="playbackState.musicMuted"
                  :title="t('timeline.transport.muteMusicTitle')"
                  @click="toggleMusicMute"
                >
                  <VolumeX v-if="playbackState.musicMuted" class="size-4" :stroke-width="1.75" />
                  <Music v-else class="size-4" :stroke-width="1.75" />
                  <span class="hidden text-xs xl:inline">{{ t('timeline.transport.music') }}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Right Studio Inspector -->
        <aside
          class="glass-panel-strong studio-scroll flex w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-box p-3 lg:w-80 xl:w-96"
          :aria-label="t('timeline.inspector.ariaLabel')"
        >
          <!-- Compact Top Action Bar -->
          <div class="flex flex-col gap-2 border-b border-base-content/10 pb-3">
            <div class="flex items-center justify-between gap-2">
              <span
                class="badge badge-sm tabular-nums"
                :class="allProxiesReady ? 'badge-soft badge-success' : 'badge-soft badge-info'"
              >
                {{
                  t('timeline.inspector.proxiesCount', {
                    ready: readyProxyCount,
                    total: uniqueCutPlanClipIds.length,
                  })
                }}
              </span>

              <button
                type="button"
                class="btn btn-sm btn-studio-primary glow-primary gap-1.5"
                :disabled="store.isBusy"
                @click="store.setActiveTab('export')"
              >
                {{ t('timeline.inspector.nextToExport') }}
                <ArrowRight class="size-3.5" :stroke-width="1.75" />
              </button>
            </div>

            <div class="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                class="btn btn-sm btn-ghost gap-1.5 border border-base-content/10"
                :disabled="store.isBusy"
                @click="handleGenerateProxies"
              >
                <Clapperboard class="size-3.5 text-primary" :stroke-width="1.75" />
                <span class="truncate">{{ t('timeline.inspector.previewProxies') }}</span>
              </button>
              <button
                type="button"
                class="btn btn-sm btn-ghost gap-1.5 border border-base-content/10"
                :disabled="store.isBusy"
                @click="handleAddMusic"
              >
                <Music class="size-3.5 text-accent" :stroke-width="1.75" />
                <span>{{ t('timeline.inspector.addMusicShort') }}</span>
              </button>
            </div>
          </div>

          <!-- Inspector Tabs -->
          <div role="tablist" class="tabs tabs-box tabs-sm grid grid-cols-3 bg-base-100/60">
            <button
              type="button"
              role="tab"
              class="tab gap-1.5"
              :class="{ 'tab-active': activeInspectorTab === 'music' }"
              :aria-selected="activeInspectorTab === 'music'"
              @click="activeInspectorTab = 'music'"
            >
              <span>{{ t('timeline.inspector.tabMusic') }}</span>
              <span class="badge badge-xs badge-ghost font-mono tabular-nums">
                {{ musicTracks.length }}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              class="tab gap-1.5"
              :class="{ 'tab-active': activeInspectorTab === 'clip' }"
              :aria-selected="activeInspectorTab === 'clip'"
              @click="activeInspectorTab = 'clip'"
            >
              <span>{{ t('timeline.inspector.tabClip') }}</span>
              <span
                v-if="selectedEntry !== null"
                class="badge badge-xs badge-primary font-mono tabular-nums"
              >
                1
              </span>
            </button>
            <button
              type="button"
              role="tab"
              class="tab gap-1.5"
              :class="{ 'tab-active': activeInspectorTab === 'alternatives' }"
              :aria-selected="activeInspectorTab === 'alternatives'"
              @click="activeInspectorTab = 'alternatives'"
            >
              <span class="truncate">{{ t('timeline.inspector.tabAlternatives') }}</span>
              <span class="badge badge-xs badge-ghost font-mono tabular-nums">
                {{ alternativeCandidates.length }}
              </span>
            </button>
          </div>

          <!-- Tab Content: Musik -->
          <div v-if="activeInspectorTab === 'music'" class="flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span
                v-if="musicStatusBadge"
                class="badge badge-sm tabular-nums"
                :class="musicStatusBadge.badgeClass"
              >
                {{ musicStatusBadge.label }}
              </span>
              <button
                type="button"
                class="btn btn-xs btn-ghost text-primary"
                @click="store.setActiveTab('rules')"
              >
                {{ t('timeline.inspector.rulesLink') }}
              </button>
            </div>

            <div
              v-if="musicTracks.length === 0"
              class="rounded-box border border-dashed border-base-content/15 bg-base-100/40 p-5 text-center"
            >
              <Music class="mx-auto mb-2 size-5 text-base-content/40" :stroke-width="1.75" />
              <p class="text-xs text-base-content/70">
                {{ t('timeline.inspector.noMusicTracks') }}
              </p>
              <button
                type="button"
                class="btn btn-xs btn-ghost mt-3 gap-1 border border-base-content/10"
                :disabled="store.isBusy"
                @click="handleAddMusic"
              >
                <Plus class="size-3.5" :stroke-width="1.75" />
                {{ t('timeline.inspector.addMusic') }}
              </button>
            </div>

            <ul
              v-else
              class="flex flex-col gap-2"
              :aria-label="t('timeline.inspector.musicTracksAria')"
            >
              <li
                v-for="(track, index) in musicTracks"
                :key="track.id"
                class="flex flex-col gap-2 rounded-field border border-base-content/10 bg-base-100/60 p-2.5"
              >
                <div class="flex min-w-0 items-center justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-1.5">
                    <span class="font-mono text-xs text-base-content/60 tabular-nums">
                      {{ index + 1 }}.
                    </span>
                    <span
                      class="truncate text-xs font-medium text-base-content"
                      :title="track.sourcePath"
                    >
                      {{ extractFileName(track.sourcePath) }}
                    </span>
                  </div>
                  <span class="shrink-0 font-mono text-xs text-base-content/60 tabular-nums">
                    {{ formatShortDuration(track.durationSecs) }}
                  </span>
                </div>

                <div class="flex items-center justify-between gap-2">
                  <label class="flex items-center gap-1.5 text-xs text-base-content/75">
                    <span class="w-14 font-mono text-xs text-accent tabular-nums">
                      {{ formatGainDb(track.gainDb) }}
                    </span>
                    <input
                      type="number"
                      :min="MIN_MUSIC_GAIN_DB"
                      :max="MAX_MUSIC_GAIN_DB"
                      step="0.5"
                      class="input input-xs w-16 text-right font-mono tabular-nums"
                      :value="track.gainDb"
                      :disabled="store.isBusy"
                      :aria-label="
                        t('timeline.inspector.gainAria', {
                          fileName: extractFileName(track.sourcePath),
                        })
                      "
                      @change="onMusicGainInputChange(track.id, $event)"
                    />
                  </label>

                  <div class="flex items-center gap-1">
                    <div class="join">
                      <button
                        type="button"
                        class="btn btn-xs btn-square btn-ghost join-item border border-base-content/10"
                        :disabled="index === 0 || store.isBusy"
                        :title="t('timeline.inspector.moveUpTitle')"
                        :aria-label="
                          t('timeline.inspector.moveUpAria', {
                            fileName: extractFileName(track.sourcePath),
                          })
                        "
                        @click="handleMoveMusicTrack(index, -1)"
                      >
                        <ArrowUp class="size-3.5" :stroke-width="1.75" />
                      </button>
                      <button
                        type="button"
                        class="btn btn-xs btn-square btn-ghost join-item border border-base-content/10"
                        :disabled="index === musicTracks.length - 1 || store.isBusy"
                        :title="t('timeline.inspector.moveDownTitle')"
                        :aria-label="
                          t('timeline.inspector.moveDownAria', {
                            fileName: extractFileName(track.sourcePath),
                          })
                        "
                        @click="handleMoveMusicTrack(index, 1)"
                      >
                        <ArrowDown class="size-3.5" :stroke-width="1.75" />
                      </button>
                    </div>

                    <button
                      type="button"
                      class="btn btn-xs btn-square btn-ghost text-error"
                      :disabled="store.isBusy"
                      :title="t('timeline.inspector.removeTrackTitle')"
                      :aria-label="
                        t('timeline.inspector.removeTrackAria', {
                          fileName: extractFileName(track.sourcePath),
                        })
                      "
                      @click="handleRemoveMusicTrack(track.id)"
                    >
                      <Trash2 class="size-3.5" :stroke-width="1.75" />
                    </button>
                  </div>
                </div>
              </li>
            </ul>
          </div>

          <!-- Tab Content: Clip -->
          <div v-else-if="activeInspectorTab === 'clip'" class="flex flex-col gap-3">
            <template v-if="selectedEntry !== null">
              <div
                class="flex flex-col gap-2 rounded-field border border-base-content/10 bg-base-100/60 p-3"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p
                      class="truncate text-sm font-semibold text-base-content"
                      :title="selectedEntry.sourcePath"
                    >
                      {{ selectedClipName }}
                    </p>
                    <p class="font-mono text-xs text-base-content/60 tabular-nums">
                      {{
                        t('timeline.inspector.clipNumber', { index: (selectedEntryIndex ?? 0) + 1 })
                      }}
                    </p>
                  </div>
                  <span
                    v-if="isSelectedLocked"
                    class="badge badge-soft badge-accent badge-sm shrink-0 gap-1"
                  >
                    <Lock class="size-3" :stroke-width="1.75" />
                    {{ t('timeline.inspector.locked') }}
                  </span>
                </div>

                <div v-if="selectedSkipOrMoveReason" class="pt-0.5">
                  <span
                    class="badge badge-soft badge-info badge-sm max-w-full"
                    :title="selectedSkipOrMoveReason"
                  >
                    <span class="truncate">{{ selectedSkipOrMoveReason }}</span>
                  </span>
                </div>
              </div>

              <!-- J/L-Cut Frame Inputs -->
              <div
                class="flex flex-col gap-2.5 rounded-field border border-base-content/10 bg-base-100/60 p-3"
                role="group"
                :aria-label="t('timeline.inspector.jlCutGroupAria')"
              >
                <span class="text-xs font-semibold text-base-content/80">
                  {{ t('timeline.inspector.jlCutHeading') }}
                </span>
                <div class="grid grid-cols-2 gap-2.5">
                  <label class="flex flex-col gap-1 text-xs text-base-content/70">
                    <span>{{ t('timeline.inspector.jCutFrames') }}</span>
                    <input
                      type="number"
                      :min="MIN_JL_CUT_FRAMES"
                      :max="MAX_JL_CUT_FRAMES"
                      step="1"
                      class="input input-sm w-full text-right font-mono tabular-nums"
                      :value="selectedJCutFrames"
                      :disabled="store.isBusy"
                      :aria-label="t('timeline.inspector.jCutFramesAria')"
                      @change="onSelectedJCutChange"
                    />
                  </label>
                  <label class="flex flex-col gap-1 text-xs text-base-content/70">
                    <span>{{ t('timeline.inspector.lCutFrames') }}</span>
                    <input
                      type="number"
                      :min="MIN_JL_CUT_FRAMES"
                      :max="MAX_JL_CUT_FRAMES"
                      step="1"
                      class="input input-sm w-full text-right font-mono tabular-nums"
                      :value="selectedLCutFrames"
                      :disabled="store.isBusy"
                      :aria-label="t('timeline.inspector.lCutFramesAria')"
                      @change="onSelectedLCutChange"
                    />
                  </label>
                </div>
              </div>

              <!-- Clip Actions -->
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="btn btn-sm gap-1.5"
                  :class="
                    isSelectedLocked
                      ? 'btn-accent glow-accent'
                      : 'btn-ghost border border-base-content/15'
                  "
                  :disabled="store.isBusy"
                  @click="handleToggleLockSelected"
                >
                  <Unlock v-if="isSelectedLocked" class="size-4" :stroke-width="1.75" />
                  <Lock v-else class="size-4" :stroke-width="1.75" />
                  {{
                    isSelectedLocked ? t('timeline.inspector.unlock') : t('timeline.inspector.lock')
                  }}
                </button>
                <button
                  type="button"
                  class="btn btn-sm btn-outline btn-error gap-1.5"
                  :disabled="store.isBusy"
                  :title="t('timeline.inspector.removeClipTitle')"
                  @click="handleRemoveSelectedEntry"
                >
                  <Trash2 class="size-4" :stroke-width="1.75" />
                  {{ t('timeline.inspector.remove') }}
                </button>
              </div>
            </template>

            <div
              v-else
              class="rounded-box border border-dashed border-base-content/15 bg-base-100/40 p-6 text-center"
            >
              <MousePointer2
                class="mx-auto mb-2 size-5 text-base-content/40"
                :stroke-width="1.75"
              />
              <p class="text-xs text-base-content/70">
                {{ t('timeline.inspector.selectClipPrompt') }}
              </p>
            </div>
          </div>

          <!-- Tab Content: Alternativen -->
          <div v-else class="flex flex-col gap-2.5">
            <div v-if="selectedSkipOrMoveReason" class="flex items-center">
              <span
                class="badge badge-soft badge-info badge-sm max-w-full"
                :title="selectedSkipOrMoveReason"
              >
                <span class="truncate">{{ selectedSkipOrMoveReason }}</span>
              </span>
            </div>

            <div
              v-if="alternativeCandidates.length === 0"
              class="rounded-box border border-dashed border-base-content/15 bg-base-100/40 p-6 text-center text-xs text-base-content/70"
            >
              {{ t('timeline.inspector.noAlternatives') }}
            </div>

            <div v-else class="flex flex-col gap-2">
              <div
                v-for="candidate in alternativeCandidates"
                :key="candidate.clip.id"
                class="flex flex-col gap-2 rounded-field border border-base-content/10 bg-base-100/60 p-2"
              >
                <div class="flex items-center gap-2">
                  <div class="h-10 w-16 shrink-0 overflow-hidden rounded-field bg-base-300">
                    <img
                      v-if="candidate.thumbnailUrl"
                      :src="candidate.thumbnailUrl"
                      :alt="candidate.fileName"
                      class="h-full w-full object-cover"
                    />
                  </div>

                  <div class="min-w-0 flex-1">
                    <p
                      class="truncate text-xs font-medium text-base-content"
                      :title="candidate.clip.sourcePath"
                    >
                      {{ candidate.fileName }}
                    </p>
                    <div class="mt-1 flex flex-wrap items-center gap-1">
                      <span
                        v-if="candidate.cameraLabel"
                        class="truncate text-[11px] text-base-content/70"
                      >
                        {{ candidate.cameraLabel }}
                      </span>
                      <span
                        class="badge badge-xs font-mono tabular-nums"
                        :class="scoreBadgeClass(candidate.scorePercent)"
                      >
                        {{
                          candidate.scorePercent !== null
                            ? t('review.card.scoreLabel', { score: candidate.scorePercent })
                            : '–'
                        }}
                      </span>
                      <span
                        v-if="candidate.hasVarietyBonus"
                        class="badge badge-xs badge-soft badge-accent"
                        :title="t('timeline.inspector.varietyTooltip')"
                      >
                        {{ t('timeline.inspector.varietyBadge') }}
                      </span>
                      <span
                        v-if="candidate.skipReason"
                        class="badge badge-soft badge-warning badge-xs max-w-full"
                        :title="candidate.skipReason"
                      >
                        <span class="truncate">{{ candidate.skipReason }}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    class="btn btn-xs btn-primary gap-1"
                    :disabled="selectedEntryIndex === null || store.isBusy"
                    @click="handleReplaceWithCandidate(candidate.clip)"
                  >
                    <RefreshCw class="size-3" :stroke-width="1.75" />
                    {{ t('timeline.inspector.swap') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost gap-1 border border-base-content/15"
                    :disabled="store.isBusy"
                    @click="handleInsertCandidate(candidate.clip)"
                  >
                    <Plus class="size-3" :stroke-width="1.75" />
                    {{ t('timeline.inspector.insert') }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- Bottom Timeline Deck -->
      <section class="glass-panel-strong flex shrink-0 flex-col gap-2 rounded-box p-2.5">
        <!-- Edit-Toolbar -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <!-- Left Global Controls -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Undo / Redo -->
            <div class="join">
              <button
                type="button"
                class="btn btn-sm btn-ghost join-item gap-1.5 border border-base-content/10"
                :disabled="!history.canUndo || store.isBusy"
                :title="undoTooltip"
                :aria-label="t('timeline.toolbar.undo')"
                @click="history.undo()"
              >
                <Undo2 class="size-4" :stroke-width="1.75" />
                <span class="hidden md:inline">{{ t('timeline.toolbar.undo') }}</span>
              </button>
              <button
                type="button"
                class="btn btn-sm btn-ghost join-item gap-1.5 border border-base-content/10"
                :disabled="!history.canRedo || store.isBusy"
                :title="redoTooltip"
                :aria-label="t('timeline.toolbar.redo')"
                @click="history.redo()"
              >
                <Redo2 class="size-4" :stroke-width="1.75" />
                <span class="hidden md:inline">{{ t('timeline.toolbar.redo') }}</span>
              </button>
            </div>

            <!-- Edit-Modus -->
            <div class="join" role="group" :aria-label="t('timeline.toolbar.editModeAria')">
              <button
                type="button"
                class="btn btn-sm join-item gap-1.5"
                :class="
                  editMode === 'select' ? 'btn-primary' : 'btn-ghost border border-base-content/10'
                "
                :aria-pressed="editMode === 'select'"
                @click="editMode = 'select'"
              >
                <MousePointer2 class="size-3.5" :stroke-width="1.75" />
                {{ t('timeline.toolbar.modeSelect') }}
              </button>
              <button
                type="button"
                class="btn btn-sm join-item gap-1.5"
                :class="
                  editMode === 'slip' ? 'btn-primary' : 'btn-ghost border border-base-content/10'
                "
                :aria-pressed="editMode === 'slip'"
                @click="editMode = 'slip'"
              >
                <MoveHorizontal class="size-3.5" :stroke-width="1.75" />
                {{ t('timeline.toolbar.modeSlip') }}
              </button>
            </div>

            <button
              type="button"
              class="btn btn-sm btn-secondary gap-1.5"
              :disabled="store.isBusy"
              :title="t('timeline.toolbar.recalculateTitle')"
              @click="handleRecalculateCutPlan"
            >
              <Sparkles class="size-3.5" :stroke-width="1.75" />
              {{ t('timeline.toolbar.recalculate') }}
            </button>

            <span class="hidden text-xs text-base-content/60 sm:inline">
              {{ t('timeline.toolbar.snapHint') }}
            </span>
          </div>

          <!-- Right Quick Selected-Clip Actions -->
          <div class="flex flex-wrap items-center gap-1.5">
            <template v-if="selectedEntry !== null">
              <span
                v-if="selectedClipName"
                class="hidden max-w-44 truncate text-xs font-medium text-base-content/80 xl:inline"
                :title="selectedEntry.sourcePath"
              >
                {{ selectedClipName }}
              </span>
              <button
                type="button"
                class="btn btn-sm gap-1.5"
                :class="
                  isSelectedLocked
                    ? 'btn-accent glow-accent'
                    : 'btn-ghost border border-base-content/10'
                "
                :disabled="store.isBusy"
                :title="
                  isSelectedLocked
                    ? t('timeline.inspector.unlockClipTitle')
                    : t('timeline.inspector.lockClipTitle')
                "
                @click="handleToggleLockSelected"
              >
                <Unlock v-if="isSelectedLocked" class="size-3.5" :stroke-width="1.75" />
                <Lock v-else class="size-3.5" :stroke-width="1.75" />
                <span class="hidden sm:inline">
                  {{
                    isSelectedLocked ? t('timeline.inspector.unlock') : t('timeline.inspector.lock')
                  }}
                </span>
              </button>
              <button
                type="button"
                class="btn btn-sm btn-outline btn-error gap-1.5"
                :disabled="store.isBusy"
                :title="t('timeline.inspector.removeClipTitle')"
                @click="handleRemoveSelectedEntry"
              >
                <Trash2 class="size-3.5" :stroke-width="1.75" />
                <span class="hidden sm:inline">{{ t('timeline.inspector.remove') }}</span>
              </button>
            </template>

            <span v-else class="text-xs text-base-content/60">
              {{ t('timeline.inspector.selectClipPrompt') }}
            </span>
          </div>
        </div>

        <!-- Full-Width TimelineCanvas -->
        <TimelineCanvas
          :cut-plan="cutPlan"
          :clips-by-id="clipsById"
          :music-tracks="musicTracks"
          :music-rules="musicRules"
          :audio-peaks-by-id="store.audioPeaksById"
          :current-time-secs="playbackState.currentTimeSecs"
          :selected-entry-index="selectedEntryIndex"
          :ducking-curve="duckingCurve"
          :edit-mode="editMode"
          :fps-num="fpsNum"
          :fps-den="fpsDen"
          @seek="handleSeek"
          @select-entry="handleSelectEntry"
          @request-peaks="handleRequestPeaks"
          @trim-entry="handleTrimEntry"
          @slip-entry="handleSlipEntry"
          @reorder-entry="handleReorderEntry"
          @adjust-jl-cut="handleAdjustJlCut"
        />
      </section>
    </template>
  </div>
</template>
