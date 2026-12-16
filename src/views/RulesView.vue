<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch, type Component } from 'vue';
import {
  AlertTriangle,
  ArrowRight,
  Captions,
  CheckCircle2,
  Download,
  Monitor,
  Music,
  RotateCcw,
  Save,
  Scissors,
  Shuffle,
  Volume2,
  Wand2,
} from 'lucide-vue-next';
import { useI18n } from '@/i18n';
import { useProjectStore } from '@/stores/projectStore';
import {
  createDefaultCutRules,
  createDefaultTimelineSettings,
  createDefaultWhisperRules,
  VARIETY_PRESET_DEFAULTS,
  type CutRules,
  type JlCutRules,
  type MusicRules,
  type TimelineSettings,
  type VarietyPreset,
  type VarietyRules,
  type WhisperModelSize,
  type WhisperRules,
} from '@/types/project';

type RulesCategoryId = 'cut' | 'audio' | 'variety' | 'music' | 'timeline' | 'whisper';

interface CategoryTab {
  id: RulesCategoryId;
  label: string;
  icon: Component;
}

const { locale, t } = useI18n();

const categoryTabs = computed<ReadonlyArray<CategoryTab>>(() => [
  { id: 'cut', label: t('rules.tabs.cut'), icon: Scissors },
  { id: 'audio', label: t('rules.tabs.audio'), icon: Volume2 },
  { id: 'variety', label: t('rules.tabs.variety'), icon: Shuffle },
  { id: 'music', label: t('rules.tabs.music'), icon: Music },
  { id: 'timeline', label: t('rules.tabs.timeline'), icon: Monitor },
  { id: 'whisper', label: t('rules.tabs.whisper'), icon: Captions },
]);

const KNOWN_RESOLUTIONS = new Set<string>([
  '3840x2160',
  '2688x1512',
  '2560x1440',
  '1920x1080',
  '1080x1920',
  '2160x3840',
]);

const resolutionPresets = computed(() => [
  { value: '3840x2160', label: '3840 × 2160 (4K UHD 16:9)' },
  { value: '2688x1512', label: '2688 × 1512 (2.7K DJI 16:9)' },
  { value: '2560x1440', label: '2560 × 1440 (QHD 16:9)' },
  { value: '1920x1080', label: '1920 × 1080 (Full HD 16:9)' },
  { value: '1080x1920', label: t('rules.timeline.resPortraitFhd') },
  { value: '2160x3840', label: t('rules.timeline.resPortrait4k') },
]);

function formatDecimal(value: number, digits: number): string {
  const formatted = value.toFixed(digits);
  return locale.value === 'de' ? formatted.replace('.', ',') : formatted;
}

const fpsLabels = computed<Record<string, string>>(() => ({
  '24000/1001': locale.value === 'de' ? '23,976 fps' : '23.976 fps',
  '24/1': '24 fps',
  '25/1': '25 fps',
  '30000/1001': locale.value === 'de' ? '29,97 fps' : '29.97 fps',
  '30/1': '30 fps',
  '50/1': '50 fps',
  '60000/1001': locale.value === 'de' ? '59,94 fps' : '59.94 fps',
  '60/1': '60 fps',
}));

const varietyPresetOptions = computed<ReadonlyArray<{ id: VarietyPreset; label: string }>>(() => [
  { id: 'calm', label: t('rules.variety.presetCalm') },
  { id: 'balanced', label: t('rules.variety.presetBalanced') },
  { id: 'dynamic', label: t('rules.variety.presetDynamic') },
]);

const targetDurationPresets = computed<ReadonlyArray<{ mins: number; label: string }>>(() => [
  { mins: 3, label: t('rules.cut.targetDurationPresetLabel', { mins: 3 }) },
  { mins: 5, label: t('rules.cut.targetDurationPresetLabel', { mins: 5 }) },
  { mins: 15, label: t('rules.cut.targetDurationPresetLabel', { mins: 15 }) },
  { mins: 30, label: t('rules.cut.targetDurationPresetLabel', { mins: 30 }) },
]);

const WHISPER_MODEL_LABELS: Record<WhisperModelSize, string> = {
  tiny: 'Tiny',
  base: 'Base',
  small: 'Small',
};

const store = useProjectStore();
const activeCategory = ref<RulesCategoryId>('cut');

type RulesFormState = CutRules & {
  variety: VarietyRules;
  jlCuts: JlCutRules;
  music: MusicRules;
  targetDurationSecs: number | null;
  beatSyncEnabled: boolean;
  beatSyncMaxShiftSecs: number;
  whisper: WhisperRules;
};

const DEFAULT_CUT_RULES = createDefaultCutRules();
const DEFAULT_JL_CUTS: JlCutRules = DEFAULT_CUT_RULES.jlCuts ?? {
  enabled: false,
  defaultJFrames: 10,
  defaultLFrames: 10,
  fadeFrames: 3,
};
const DEFAULT_MUSIC_RULES: MusicRules = DEFAULT_CUT_RULES.music ?? {
  enabled: false,
  fadeInSecs: 1.5,
  fadeOutSecs: 2.0,
  crossfadeSecs: 2.0,
  duckingEnabled: true,
  duckDb: -18.0,
  duckLeadInSecs: 0.3,
  duckHoldOutSecs: 0.5,
  duckRampSecs: 0.3,
  gapBridgeSecs: 1.5,
  nonSpeechClipGainDb: -6.0,
};
const DEFAULT_WHISPER_RULES: WhisperRules =
  DEFAULT_CUT_RULES.whisper ?? createDefaultWhisperRules();

function createInitialRulesForm(): RulesFormState {
  const defaults = createDefaultCutRules();
  return {
    ...defaults,
    variety: { ...(defaults.variety ?? VARIETY_PRESET_DEFAULTS.balanced) },
    jlCuts: { ...(defaults.jlCuts ?? DEFAULT_JL_CUTS) },
    music: { ...(defaults.music ?? DEFAULT_MUSIC_RULES) },
    targetDurationSecs: defaults.targetDurationSecs ?? null,
    beatSyncEnabled: defaults.beatSyncEnabled ?? false,
    beatSyncMaxShiftSecs: defaults.beatSyncMaxShiftSecs ?? 0.5,
    whisper: { ...(defaults.whisper ?? DEFAULT_WHISPER_RULES) },
  };
}

const rulesForm = reactive<RulesFormState>(createInitialRulesForm());
const timelineForm = reactive<TimelineSettings>(createDefaultTimelineSettings());
const unlimitedMaxLength = ref(false);
const maxLengthInput = ref(15);
const targetDurationEnabled = ref(false);
const targetDurationMinsInput = ref(15);
const isCustomResolution = ref(false);

function syncFromStore(): void {
  const srcRules = store.project?.rules ?? createDefaultCutRules();
  const srcTimeline = store.project?.timeline ?? createDefaultTimelineSettings();

  rulesForm.trimMode = srcRules.trimMode;
  rulesForm.minClipDurationSecs = srcRules.minClipDurationSecs;
  rulesForm.maxClipDurationSecs = srcRules.maxClipDurationSecs;
  rulesForm.minQualityScore = srcRules.minQualityScore;
  rulesForm.sortOrder = srcRules.sortOrder;
  rulesForm.seed = srcRules.seed;
  rulesForm.audioTrim = { ...srcRules.audioTrim };
  rulesForm.audioNormalization = { ...srcRules.audioNormalization };
  rulesForm.variety = { ...(srcRules.variety ?? VARIETY_PRESET_DEFAULTS.balanced) };
  rulesForm.jlCuts = { ...(srcRules.jlCuts ?? DEFAULT_JL_CUTS) };
  rulesForm.music = { ...(srcRules.music ?? DEFAULT_MUSIC_RULES) };

  const srcTargetDurationSecs = srcRules.targetDurationSecs ?? null;
  rulesForm.targetDurationSecs = srcTargetDurationSecs;
  targetDurationEnabled.value =
    srcTargetDurationSecs !== null &&
    Number.isFinite(srcTargetDurationSecs) &&
    srcTargetDurationSecs > 0;
  targetDurationMinsInput.value =
    targetDurationEnabled.value && srcTargetDurationSecs !== null
      ? Math.round((srcTargetDurationSecs / 60) * 100) / 100
      : 15;
  rulesForm.beatSyncEnabled = srcRules.beatSyncEnabled ?? false;
  rulesForm.beatSyncMaxShiftSecs = srcRules.beatSyncMaxShiftSecs ?? 0.5;
  rulesForm.whisper = { ...(srcRules.whisper ?? DEFAULT_WHISPER_RULES) };

  unlimitedMaxLength.value = srcRules.maxClipDurationSecs === null;
  maxLengthInput.value = srcRules.maxClipDurationSecs ?? 15;

  timelineForm.fpsNum = srcTimeline.fpsNum;
  timelineForm.fpsDen = srcTimeline.fpsDen;
  timelineForm.width = srcTimeline.width;
  timelineForm.height = srcTimeline.height;
  timelineForm.fcpxmlVersion = srcTimeline.fcpxmlVersion;
  isCustomResolution.value = !KNOWN_RESOLUTIONS.has(`${srcTimeline.width}x${srcTimeline.height}`);
}

watch(
  () => store.project,
  () => {
    syncFromStore();
  },
  { immediate: true },
);

onMounted(() => {
  if (store.isTauri) {
    void store.refreshWhisperStatus();
  }
});

const resolutionPreset = computed({
  get(): string {
    const key = `${timelineForm.width}x${timelineForm.height}`;
    if (isCustomResolution.value || !KNOWN_RESOLUTIONS.has(key)) {
      return 'custom';
    }
    return key;
  },
  set(value: string): void {
    if (value === 'custom') {
      isCustomResolution.value = true;
      return;
    }
    const [w, h] = value.split('x').map((part) => Number.parseInt(part, 10));
    if (Number.isFinite(w) && Number.isFinite(h) && w && h) {
      isCustomResolution.value = false;
      timelineForm.width = w;
      timelineForm.height = h;
    }
  },
});

const hasResolutionValidationError = computed(() => {
  const w = Number(timelineForm.width);
  const h = Number(timelineForm.height);
  return !Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16 || w > 15360 || h > 15360;
});

const hasOddResolutionWarning = computed(() => {
  if (hasResolutionValidationError.value) {
    return false;
  }
  return Number(timelineForm.width) % 2 !== 0 || Number(timelineForm.height) % 2 !== 0;
});

const fpsPreset = computed({
  get(): string {
    return `${timelineForm.fpsNum}/${timelineForm.fpsDen}`;
  },
  set(value: string): void {
    const [num, den] = value.split('/').map((part) => Number.parseInt(part, 10));
    if (Number.isFinite(num) && Number.isFinite(den) && num && den) {
      timelineForm.fpsNum = num;
      timelineForm.fpsDen = den;
    }
  },
});

const hasLengthValidationError = computed(() => {
  const min = Number(rulesForm.minClipDurationSecs);
  if (!Number.isFinite(min) || min <= 0) {
    return true;
  }
  if (unlimitedMaxLength.value) {
    return false;
  }
  const max = Number(maxLengthInput.value);
  return !Number.isFinite(max) || max <= 0 || max < min;
});

const hasTargetDurationValidationError = computed(() => {
  if (!targetDurationEnabled.value) {
    return false;
  }
  const mins = Number(targetDurationMinsInput.value);
  return !Number.isFinite(mins) || mins < 0.5 || mins > 240;
});

const hasAnyValidationError = computed(
  () =>
    hasLengthValidationError.value ||
    hasTargetDurationValidationError.value ||
    hasResolutionValidationError.value,
);

function hasCategoryError(categoryId: RulesCategoryId): boolean {
  if (categoryId === 'cut') {
    return hasLengthValidationError.value || hasTargetDurationValidationError.value;
  }
  if (categoryId === 'timeline') {
    return hasResolutionValidationError.value;
  }
  return false;
}

function applyVarietyPreset(preset: VarietyPreset): void {
  const next = VARIETY_PRESET_DEFAULTS[preset];
  rulesForm.variety.preset = next.preset;
  rulesForm.variety.similarityWeight = next.similarityWeight;
  rulesForm.variety.motionAlternationWeight = next.motionAlternationWeight;
  rulesForm.variety.maxConsecutiveSameCameraLocation = next.maxConsecutiveSameCameraLocation;
  rulesForm.variety.preferWideOnLocationChange = next.preferWideOnLocationChange;
  rulesForm.variety.burstWindowSecs = next.burstWindowSecs;
}

const trimModeSummary = computed(() =>
  rulesForm.trimMode === 'cleanEdges'
    ? t('rules.cut.trimModeCleanEdges')
    : t('rules.cut.trimModeBestWindow'),
);

const targetDurationSummary = computed(() => {
  if (!targetDurationEnabled.value) {
    return t('common.off');
  }
  const mins = Number(targetDurationMinsInput.value);
  if (!Number.isFinite(mins)) {
    return t('common.invalid');
  }
  const formatted = Number.isInteger(mins) ? String(mins) : formatDecimal(mins, 1);
  return t('rules.cut.targetDurationPresetLabel', { mins: formatted });
});

const varietyPresetSummary = computed(() => {
  if (rulesForm.variety.preset === 'calm') {
    return t('rules.variety.presetCalm');
  }
  if (rulesForm.variety.preset === 'dynamic') {
    return t('rules.variety.presetDynamicShort');
  }
  return t('rules.variety.presetBalanced');
});

const jlCutsSummary = computed(() => {
  if (!rulesForm.jlCuts.enabled) {
    return t('common.off');
  }
  return t('rules.summary.jlCutsValue', {
    j: Number(rulesForm.jlCuts.defaultJFrames),
    l: Number(rulesForm.jlCuts.defaultLFrames),
  });
});

const musicDuckingSummary = computed(() => {
  if (!rulesForm.music.enabled) {
    return t('common.off');
  }
  if (!rulesForm.music.duckingEnabled) {
    return t('rules.summary.musicDuckingOff');
  }
  return t('rules.summary.musicDuckingOn', { db: Number(rulesForm.music.duckDb).toFixed(0) });
});

const beatSyncSummary = computed(() => {
  if (!rulesForm.music.enabled || !rulesForm.beatSyncEnabled) {
    return t('common.off');
  }
  const shift = formatDecimal(Number(rulesForm.beatSyncMaxShiftSecs), 2);
  return t('rules.summary.beatSyncOn', { shift });
});

const whisperSummary = computed(() => {
  if (!rulesForm.whisper.enabled) {
    return t('common.off');
  }
  const modelLabel = WHISPER_MODEL_LABELS[rulesForm.whisper.model] ?? rulesForm.whisper.model;
  const langLabel = rulesForm.whisper.language.toUpperCase();
  return t('rules.summary.whisperOn', { model: modelLabel, lang: langLabel });
});

const isSelectedWhisperModelInstalled = computed(() =>
  Boolean(store.whisperStatus?.installedModels.includes(rulesForm.whisper.model)),
);

const formatSummary = computed(() => {
  const fpsKey = `${timelineForm.fpsNum}/${timelineForm.fpsDen}`;
  const fpsLabel =
    fpsLabels.value[fpsKey] ??
    `${formatDecimal(Number(timelineForm.fpsNum) / Math.max(1, Number(timelineForm.fpsDen)), 2)} fps`;
  return `${timelineForm.width}×${timelineForm.height} · ${fpsLabel} · FCPXML ${timelineForm.fcpxmlVersion}`;
});

const hasUnsavedChanges = computed(() => {
  const project = store.project;
  if (!project) {
    return false;
  }

  const srcRules = project.rules;
  const srcVariety = srcRules.variety ?? VARIETY_PRESET_DEFAULTS.balanced;
  const srcJlCuts = srcRules.jlCuts ?? DEFAULT_JL_CUTS;
  const srcMusic = srcRules.music ?? DEFAULT_MUSIC_RULES;
  const srcTargetDurationSecs = srcRules.targetDurationSecs ?? null;
  const srcBeatSyncEnabled = srcRules.beatSyncEnabled ?? false;
  const srcBeatSyncMaxShiftSecs = srcRules.beatSyncMaxShiftSecs ?? 0.5;
  const srcWhisper = srcRules.whisper ?? DEFAULT_WHISPER_RULES;
  const srcTimeline = project.timeline;
  const effectiveMaxLength = unlimitedMaxLength.value ? null : Number(maxLengthInput.value);
  const effectiveTargetDurationSecs = targetDurationEnabled.value
    ? Math.round(Number(targetDurationMinsInput.value) * 60 * 100) / 100
    : null;

  return (
    rulesForm.trimMode !== srcRules.trimMode ||
    Number(rulesForm.minClipDurationSecs) !== srcRules.minClipDurationSecs ||
    effectiveMaxLength !== srcRules.maxClipDurationSecs ||
    effectiveTargetDurationSecs !== srcTargetDurationSecs ||
    Number(rulesForm.minQualityScore) !== srcRules.minQualityScore ||
    rulesForm.sortOrder !== srcRules.sortOrder ||
    Number(rulesForm.seed) !== srcRules.seed ||
    rulesForm.audioTrim.enabled !== srcRules.audioTrim.enabled ||
    Number(rulesForm.audioTrim.speechPreRollSecs) !== srcRules.audioTrim.speechPreRollSecs ||
    Number(rulesForm.audioTrim.speechSearchWindowSecs) !==
      srcRules.audioTrim.speechSearchWindowSecs ||
    rulesForm.audioTrim.removeEndClicks !== srcRules.audioTrim.removeEndClicks ||
    rulesForm.audioTrim.protectSpeech !== srcRules.audioTrim.protectSpeech ||
    rulesForm.audioNormalization.enabled !== srcRules.audioNormalization.enabled ||
    Number(rulesForm.audioNormalization.targetRmsDb) !== srcRules.audioNormalization.targetRmsDb ||
    Number(rulesForm.audioNormalization.maxGainDb) !== srcRules.audioNormalization.maxGainDb ||
    rulesForm.variety.preset !== srcVariety.preset ||
    Number(rulesForm.variety.similarityWeight) !== srcVariety.similarityWeight ||
    Number(rulesForm.variety.motionAlternationWeight) !== srcVariety.motionAlternationWeight ||
    Number(rulesForm.variety.maxConsecutiveSameCameraLocation) !==
      srcVariety.maxConsecutiveSameCameraLocation ||
    rulesForm.variety.preferWideOnLocationChange !== srcVariety.preferWideOnLocationChange ||
    Number(rulesForm.variety.burstWindowSecs) !== srcVariety.burstWindowSecs ||
    rulesForm.jlCuts.enabled !== srcJlCuts.enabled ||
    Number(rulesForm.jlCuts.defaultJFrames) !== srcJlCuts.defaultJFrames ||
    Number(rulesForm.jlCuts.defaultLFrames) !== srcJlCuts.defaultLFrames ||
    Number(rulesForm.jlCuts.fadeFrames) !== srcJlCuts.fadeFrames ||
    rulesForm.music.enabled !== srcMusic.enabled ||
    Number(rulesForm.music.fadeInSecs) !== srcMusic.fadeInSecs ||
    Number(rulesForm.music.fadeOutSecs) !== srcMusic.fadeOutSecs ||
    Number(rulesForm.music.crossfadeSecs) !== srcMusic.crossfadeSecs ||
    rulesForm.music.duckingEnabled !== srcMusic.duckingEnabled ||
    Number(rulesForm.music.duckDb) !== srcMusic.duckDb ||
    Number(rulesForm.music.duckLeadInSecs) !== srcMusic.duckLeadInSecs ||
    Number(rulesForm.music.duckHoldOutSecs) !== srcMusic.duckHoldOutSecs ||
    Number(rulesForm.music.duckRampSecs) !== srcMusic.duckRampSecs ||
    Number(rulesForm.music.gapBridgeSecs) !== srcMusic.gapBridgeSecs ||
    Number(rulesForm.music.nonSpeechClipGainDb) !== srcMusic.nonSpeechClipGainDb ||
    rulesForm.beatSyncEnabled !== srcBeatSyncEnabled ||
    Number(rulesForm.beatSyncMaxShiftSecs) !== srcBeatSyncMaxShiftSecs ||
    rulesForm.whisper.enabled !== srcWhisper.enabled ||
    rulesForm.whisper.model !== srcWhisper.model ||
    rulesForm.whisper.language !== srcWhisper.language ||
    rulesForm.whisper.removeFillers !== srcWhisper.removeFillers ||
    rulesForm.whisper.removeLongPauses !== srcWhisper.removeLongPauses ||
    Number(rulesForm.whisper.maxPauseSecs) !== srcWhisper.maxPauseSecs ||
    Number(timelineForm.fpsNum) !== srcTimeline.fpsNum ||
    Number(timelineForm.fpsDen) !== srcTimeline.fpsDen ||
    Number(timelineForm.width) !== srcTimeline.width ||
    Number(timelineForm.height) !== srcTimeline.height ||
    timelineForm.fcpxmlVersion !== srcTimeline.fcpxmlVersion
  );
});

const isRulesStepReady = computed(
  () =>
    store.hasProject &&
    store.hasCutPlan &&
    !hasUnsavedChanges.value &&
    !hasAnyValidationError.value &&
    !store.isBusy,
);

async function saveSettings(): Promise<boolean> {
  const rulesPayload: CutRules = {
    trimMode: rulesForm.trimMode,
    minClipDurationSecs: Number(rulesForm.minClipDurationSecs),
    maxClipDurationSecs: unlimitedMaxLength.value ? null : Number(maxLengthInput.value),
    minQualityScore: Number(rulesForm.minQualityScore),
    sortOrder: rulesForm.sortOrder,
    audioTrim: {
      enabled: rulesForm.audioTrim.enabled,
      speechPreRollSecs: Number(rulesForm.audioTrim.speechPreRollSecs),
      speechSearchWindowSecs: Number(rulesForm.audioTrim.speechSearchWindowSecs),
      removeEndClicks: rulesForm.audioTrim.removeEndClicks,
      protectSpeech: rulesForm.audioTrim.protectSpeech,
    },
    audioNormalization: {
      enabled: rulesForm.audioNormalization.enabled,
      targetRmsDb: Number(rulesForm.audioNormalization.targetRmsDb),
      maxGainDb: Number(rulesForm.audioNormalization.maxGainDb),
    },
    seed: Number(rulesForm.seed),
    variety: {
      preset: rulesForm.variety.preset,
      similarityWeight: Number(rulesForm.variety.similarityWeight),
      motionAlternationWeight: Number(rulesForm.variety.motionAlternationWeight),
      maxConsecutiveSameCameraLocation: Number(rulesForm.variety.maxConsecutiveSameCameraLocation),
      preferWideOnLocationChange: rulesForm.variety.preferWideOnLocationChange,
      burstWindowSecs: Number(rulesForm.variety.burstWindowSecs),
    },
    jlCuts: {
      enabled: rulesForm.jlCuts.enabled,
      defaultJFrames: Number(rulesForm.jlCuts.defaultJFrames),
      defaultLFrames: Number(rulesForm.jlCuts.defaultLFrames),
      fadeFrames: Number(rulesForm.jlCuts.fadeFrames),
    },
    music: {
      enabled: rulesForm.music.enabled,
      fadeInSecs: Number(rulesForm.music.fadeInSecs),
      fadeOutSecs: Number(rulesForm.music.fadeOutSecs),
      crossfadeSecs: Number(rulesForm.music.crossfadeSecs),
      duckingEnabled: rulesForm.music.duckingEnabled,
      duckDb: Number(rulesForm.music.duckDb),
      duckLeadInSecs: Number(rulesForm.music.duckLeadInSecs),
      duckHoldOutSecs: Number(rulesForm.music.duckHoldOutSecs),
      duckRampSecs: Number(rulesForm.music.duckRampSecs),
      gapBridgeSecs: Number(rulesForm.music.gapBridgeSecs),
      nonSpeechClipGainDb: Number(rulesForm.music.nonSpeechClipGainDb),
    },
    targetDurationSecs: targetDurationEnabled.value
      ? Math.round(Number(targetDurationMinsInput.value) * 60 * 100) / 100
      : null,
    beatSyncEnabled: rulesForm.beatSyncEnabled,
    beatSyncMaxShiftSecs: Number(rulesForm.beatSyncMaxShiftSecs),
    whisper: {
      enabled: rulesForm.whisper.enabled,
      model: rulesForm.whisper.model,
      language: rulesForm.whisper.language,
      removeFillers: rulesForm.whisper.removeFillers,
      removeLongPauses: rulesForm.whisper.removeLongPauses,
      maxPauseSecs: Number(rulesForm.whisper.maxPauseSecs),
    },
  };

  const timelinePayload: TimelineSettings = {
    fpsNum: Number(timelineForm.fpsNum),
    fpsDen: Number(timelineForm.fpsDen),
    width: Number(timelineForm.width),
    height: Number(timelineForm.height),
    fcpxmlVersion: timelineForm.fcpxmlVersion,
  };

  const rulesOk = await store.updateRules(rulesPayload);
  if (!rulesOk) {
    return false;
  }

  return store.updateTimeline(timelinePayload);
}

async function handleSave(): Promise<void> {
  if (hasAnyValidationError.value) {
    return;
  }
  store.clearStatus();
  const saved = await saveSettings();
  if (saved) {
    store.setStatus(t('rules.savedStatus'));
  }
}

async function handleGenerateCutPlan(): Promise<void> {
  if (hasAnyValidationError.value) {
    return;
  }
  store.clearStatus();
  const saved = await saveSettings();
  if (!saved) {
    return;
  }

  await store.generateCutPlan();
}

async function handleDownloadWhisperModel(): Promise<void> {
  await store.downloadWhisperModel(rulesForm.whisper.model);
}
</script>

<template>
  <form class="space-y-5 p-6" @submit.prevent="handleSave">
    <!-- Top Header -->
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="space-y-1">
        <h1 class="text-2xl font-semibold tracking-tight text-base-content">
          {{ t('rules.title') }}
        </h1>
        <p class="text-sm text-base-content/70">
          {{ t('rules.subtitle') }}
        </p>
      </div>
    </header>

    <div
      v-if="!store.hasProject"
      role="alert"
      class="alert alert-warning alert-soft sm:alert-horizontal"
    >
      <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
      <span>
        {{ t('rules.noProjectWarning') }}
      </span>
    </div>

    <!-- 2-Column Glass Studio Workspace -->
    <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
      <!-- Left Column: Category Tabs + Focused Panel -->
      <div class="space-y-4 xl:col-span-8">
        <!-- Glass Category Tab Bar -->
        <div
          class="glass-panel flex flex-wrap gap-1.5 rounded-box p-1.5"
          role="tablist"
          :aria-label="t('rules.categoryTabsAria')"
        >
          <button
            v-for="tab in categoryTabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeCategory === tab.id"
            :aria-controls="`rules-panel-${tab.id}`"
            class="btn btn-sm gap-2 transition-all"
            :class="
              activeCategory === tab.id
                ? 'border border-primary/40 bg-primary/15 text-primary glow-primary'
                : 'btn-ghost text-base-content/75'
            "
            @click="activeCategory = tab.id"
          >
            <component :is="tab.icon" class="h-4 w-4 shrink-0" :stroke-width="1.75" />
            <span>{{ tab.label }}</span>
            <span
              v-if="hasCategoryError(tab.id)"
              class="h-2 w-2 rounded-full bg-warning"
              :aria-label="t('rules.validationWarningAria')"
            ></span>
          </button>
        </div>

        <!-- Focused Category Panel -->
        <section
          :id="`rules-panel-${activeCategory}`"
          role="tabpanel"
          class="glass-panel space-y-5 rounded-box p-6"
        >
          <!-- 1. Schnitt & Cutdown -->
          <template v-if="activeCategory === 'cut'">
            <div class="flex items-center gap-2.5">
              <Scissors class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">{{ t('rules.cut.heading') }}</h2>
            </div>

            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">{{ t('rules.cut.trimModeLegend') }}</legend>
              <select v-model="rulesForm.trimMode" class="select w-full" :disabled="store.isBusy">
                <option value="cleanEdges">{{ t('rules.cut.trimModeCleanEdges') }}</option>
                <option value="bestWindow">{{ t('rules.cut.trimModeBestWindow') }}</option>
              </select>
              <p class="text-xs leading-relaxed text-base-content/70">
                {{ t('rules.cut.trimModeHint') }}
              </p>
            </fieldset>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.cut.minClipLength') }}</legend>
                <input
                  v-model.number="rulesForm.minClipDurationSecs"
                  type="number"
                  min="0.5"
                  max="60"
                  step="0.5"
                  class="input w-full"
                  :disabled="store.isBusy"
                />
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.cut.maxClipLength') }}</legend>
                <input
                  v-model.number="maxLengthInput"
                  type="number"
                  min="1"
                  max="600"
                  step="1"
                  class="input w-full"
                  :disabled="store.isBusy || unlimitedMaxLength"
                />
                <label class="flex cursor-pointer items-center gap-2 pt-1 text-sm">
                  <input
                    v-model="unlimitedMaxLength"
                    type="checkbox"
                    class="toggle toggle-sm toggle-primary"
                    :disabled="store.isBusy"
                  />
                  <span>{{ t('rules.cut.unlimited') }}</span>
                </label>
              </fieldset>
            </div>

            <div
              v-if="hasLengthValidationError"
              role="alert"
              class="alert alert-warning alert-soft"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>
                {{ t('rules.cut.lengthValidationError') }}
              </span>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">
                  {{
                    t('rules.cut.minQualityScore', {
                      score: formatDecimal(Number(rulesForm.minQualityScore), 2),
                    })
                  }}
                </legend>
                <input
                  v-model.number="rulesForm.minQualityScore"
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  class="input w-full"
                  :disabled="store.isBusy"
                />
                <p class="text-xs text-base-content/70">
                  {{ t('rules.cut.minQualityScoreHint') }}
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.cut.sortOrderLegend') }}</legend>
                <select
                  v-model="rulesForm.sortOrder"
                  class="select w-full"
                  :disabled="store.isBusy"
                >
                  <option value="chronological">{{ t('rules.cut.sortChronological') }}</option>
                  <option value="timelineOrder">{{ t('rules.cut.sortTimelineOrder') }}</option>
                  <option value="score">{{ t('rules.cut.sortScore') }}</option>
                </select>
              </fieldset>
            </div>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">{{ t('rules.cut.targetDurationLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">{{ t('rules.cut.targetDurationToggle') }}</span>
                <input
                  v-model="targetDurationEnabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div
                class="space-y-3"
                :class="{ 'opacity-55 transition-opacity': !targetDurationEnabled }"
              >
                <div class="flex flex-wrap items-end justify-between gap-3">
                  <div
                    class="join"
                    role="group"
                    :aria-label="t('rules.cut.targetDurationPresetsAria')"
                  >
                    <button
                      v-for="preset in targetDurationPresets"
                      :key="preset.mins"
                      type="button"
                      class="btn btn-sm join-item"
                      :class="
                        targetDurationEnabled && Number(targetDurationMinsInput) === preset.mins
                          ? 'btn-primary'
                          : 'btn-ghost border border-base-300'
                      "
                      :aria-pressed="
                        targetDurationEnabled && Number(targetDurationMinsInput) === preset.mins
                      "
                      :disabled="store.isBusy || !targetDurationEnabled"
                      @click="targetDurationMinsInput = preset.mins"
                    >
                      {{ preset.label }}
                    </button>
                  </div>

                  <fieldset class="fieldset min-w-0 flex-1 sm:max-w-44">
                    <legend class="fieldset-legend">
                      {{ t('rules.cut.targetDurationInputLegend') }}
                    </legend>
                    <input
                      v-model.number="targetDurationMinsInput"
                      type="number"
                      min="0.5"
                      max="240"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !targetDurationEnabled"
                    />
                  </fieldset>
                </div>

                <div
                  v-if="hasTargetDurationValidationError"
                  role="alert"
                  class="alert alert-warning alert-soft"
                >
                  <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
                  <span>
                    {{ t('rules.cut.targetDurationValidationError') }}
                  </span>
                </div>

                <p class="text-xs leading-relaxed text-base-content/70">
                  {{ t('rules.cut.targetDurationHint') }}
                </p>
              </div>
            </fieldset>
          </template>

          <!-- 2. Audio & Sprache -->
          <template v-else-if="activeCategory === 'audio'">
            <div class="flex items-center gap-2.5">
              <Volume2 class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">{{ t('rules.audio.heading') }}</h2>
            </div>

            <fieldset class="fieldset min-w-0 space-y-2">
              <legend class="fieldset-legend">{{ t('rules.audio.audioTrimLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">{{ t('rules.audio.audioTrimToggle') }}</span>
                <input
                  v-model="rulesForm.audioTrim.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div
                class="space-y-2"
                :class="{ 'opacity-55 transition-opacity': !rulesForm.audioTrim.enabled }"
              >
                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.audio.protectSpeech') }}</span>
                  <input
                    v-model="rulesForm.audioTrim.protectSpeech"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                  />
                </label>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.audio.removeEndClicks') }}</span>
                  <input
                    v-model="rulesForm.audioTrim.removeEndClicks"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                  />
                </label>

                <div class="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">{{ t('rules.audio.speechPreRoll') }}</legend>
                    <input
                      v-model.number="rulesForm.audioTrim.speechPreRollSecs"
                      type="number"
                      min="0"
                      max="5"
                      step="0.25"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                    />
                    <p class="text-xs text-base-content/70">
                      {{ t('rules.audio.speechPreRollHint') }}
                    </p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">
                      {{ t('rules.audio.speechSearchWindow') }}
                    </legend>
                    <input
                      v-model.number="rulesForm.audioTrim.speechSearchWindowSecs"
                      type="number"
                      min="1"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                    />
                    <p class="text-xs text-base-content/70">
                      {{ t('rules.audio.speechSearchWindowHint') }}
                    </p>
                  </fieldset>
                </div>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">{{ t('rules.audio.normalizationLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4">
                <span class="text-sm">{{ t('rules.audio.normalizationToggle') }}</span>
                <input
                  v-model="rulesForm.audioNormalization.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div
                class="grid grid-cols-1 gap-4 sm:grid-cols-2"
                :class="{
                  'opacity-55 transition-opacity': !rulesForm.audioNormalization.enabled,
                }"
              >
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('rules.audio.targetRms') }}</legend>
                  <input
                    v-model.number="rulesForm.audioNormalization.targetRmsDb"
                    type="number"
                    min="-36"
                    max="-6"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy || !rulesForm.audioNormalization.enabled"
                  />
                  <p class="text-xs text-base-content/70">{{ t('rules.audio.targetRmsHint') }}</p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('rules.audio.maxGain') }}</legend>
                  <input
                    v-model.number="rulesForm.audioNormalization.maxGainDb"
                    type="number"
                    min="0"
                    max="24"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy || !rulesForm.audioNormalization.enabled"
                  />
                  <p class="text-xs text-base-content/70">
                    {{ t('rules.audio.maxGainHint') }}
                  </p>
                </fieldset>
              </div>
            </fieldset>
          </template>

          <!-- 3. Abwechslung -->
          <template v-else-if="activeCategory === 'variety'">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <Shuffle class="h-5 w-5 text-primary" :stroke-width="1.75" />
                <h2 class="text-lg font-semibold">{{ t('rules.variety.heading') }}</h2>
              </div>
              <div class="join" role="group" :aria-label="t('rules.variety.presetGroupAria')">
                <button
                  v-for="option in varietyPresetOptions"
                  :key="option.id"
                  type="button"
                  class="btn btn-sm join-item"
                  :class="
                    rulesForm.variety.preset === option.id
                      ? 'btn-primary'
                      : 'btn-ghost border border-base-300'
                  "
                  :aria-pressed="rulesForm.variety.preset === option.id"
                  :disabled="store.isBusy"
                  @click="applyVarietyPreset(option.id)"
                >
                  {{ option.label }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend flex w-full items-center justify-between gap-2">
                  <span>{{ t('rules.variety.similarityWeight') }}</span>
                  <span class="font-mono text-xs text-primary tabular-nums">
                    {{ Math.round(Number(rulesForm.variety.similarityWeight) * 100) }} %
                  </span>
                </legend>
                <input
                  v-model.number="rulesForm.variety.similarityWeight"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  class="range range-primary range-sm w-full"
                  :disabled="store.isBusy"
                />
                <p class="text-xs leading-relaxed text-base-content/70">
                  {{ t('rules.variety.similarityWeightHint') }}
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend flex w-full items-center justify-between gap-2">
                  <span>{{ t('rules.variety.motionAlternationWeight') }}</span>
                  <span class="font-mono text-xs text-accent tabular-nums">
                    {{ Math.round(Number(rulesForm.variety.motionAlternationWeight) * 100) }} %
                  </span>
                </legend>
                <input
                  v-model.number="rulesForm.variety.motionAlternationWeight"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  class="range range-accent range-sm w-full"
                  :disabled="store.isBusy"
                />
                <p class="text-xs leading-relaxed text-base-content/70">
                  {{ t('rules.variety.motionAlternationWeightHint') }}
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">
                  {{ t('rules.variety.maxConsecutiveSameCamera') }}
                </legend>
                <input
                  v-model.number="rulesForm.variety.maxConsecutiveSameCameraLocation"
                  type="number"
                  min="1"
                  max="10"
                  step="1"
                  class="input w-full"
                  :disabled="store.isBusy"
                />
                <p class="text-xs leading-relaxed text-base-content/70">
                  {{ t('rules.variety.maxConsecutiveSameCameraHint') }}
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.variety.burstWindow') }}</legend>
                <input
                  v-model.number="rulesForm.variety.burstWindowSecs"
                  type="number"
                  min="0"
                  max="60"
                  step="1"
                  class="input w-full"
                  :disabled="store.isBusy"
                />
                <p class="text-xs leading-relaxed text-base-content/70">
                  {{ t('rules.variety.burstWindowHint') }}
                </p>
              </fieldset>
            </div>

            <label class="flex cursor-pointer items-center justify-between gap-4 pt-1">
              <span class="text-sm">{{ t('rules.variety.preferWideOnLocationChange') }}</span>
              <input
                v-model="rulesForm.variety.preferWideOnLocationChange"
                type="checkbox"
                class="toggle toggle-primary"
                :disabled="store.isBusy"
              />
            </label>
          </template>

          <!-- 4. J/L-Cuts, Musik & Beat-Sync -->
          <template v-else-if="activeCategory === 'music'">
            <div class="flex items-center gap-2.5">
              <Music class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">{{ t('rules.music.heading') }}</h2>
            </div>

            <!-- J/L-Cuts & Audio-Fades -->
            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">{{ t('rules.music.jlCutsLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">{{ t('rules.music.jlCutsToggle') }}</span>
                <input
                  v-model="rulesForm.jlCuts.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <fieldset
                  class="fieldset min-w-0"
                  :class="{ 'opacity-55 transition-opacity': !rulesForm.jlCuts.enabled }"
                >
                  <legend class="fieldset-legend">{{ t('rules.music.defaultJFrames') }}</legend>
                  <input
                    v-model.number="rulesForm.jlCuts.defaultJFrames"
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy || !rulesForm.jlCuts.enabled"
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.music.defaultJFramesHint') }}
                  </p>
                </fieldset>

                <fieldset
                  class="fieldset min-w-0"
                  :class="{ 'opacity-55 transition-opacity': !rulesForm.jlCuts.enabled }"
                >
                  <legend class="fieldset-legend">{{ t('rules.music.defaultLFrames') }}</legend>
                  <input
                    v-model.number="rulesForm.jlCuts.defaultLFrames"
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy || !rulesForm.jlCuts.enabled"
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.music.defaultLFramesHint') }}
                  </p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('rules.music.fadeFrames') }}</legend>
                  <input
                    v-model.number="rulesForm.jlCuts.fadeFrames"
                    type="number"
                    min="0"
                    max="15"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy"
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.music.fadeFramesHint') }}
                  </p>
                </fieldset>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <!-- Musikspur & Automatisches Ducking -->
            <fieldset class="fieldset min-w-0 space-y-4">
              <legend class="fieldset-legend">{{ t('rules.music.musicDuckingLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">{{ t('rules.music.musicToggle') }}</span>
                <input
                  v-model="rulesForm.music.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div
                class="space-y-4"
                :class="{ 'opacity-55 transition-opacity': !rulesForm.music.enabled }"
              >
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">{{ t('rules.music.fadeIn') }}</legend>
                    <input
                      v-model.number="rulesForm.music.fadeInSecs"
                      type="number"
                      min="0"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">
                      {{ t('rules.music.fadeInHint') }}
                    </p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">{{ t('rules.music.fadeOut') }}</legend>
                    <input
                      v-model.number="rulesForm.music.fadeOutSecs"
                      type="number"
                      min="0"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">
                      {{ t('rules.music.fadeOutHint') }}
                    </p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">{{ t('rules.music.crossfade') }}</legend>
                    <input
                      v-model.number="rulesForm.music.crossfadeSecs"
                      type="number"
                      min="0"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">
                      {{ t('rules.music.crossfadeHint') }}
                    </p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">
                      {{ t('rules.music.nonSpeechClipGain') }}
                    </legend>
                    <input
                      v-model.number="rulesForm.music.nonSpeechClipGainDb"
                      type="number"
                      min="-60"
                      max="0"
                      step="1"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">
                      {{ t('rules.music.nonSpeechClipGainHint') }}
                    </p>
                  </fieldset>
                </div>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.music.duckingToggle') }}</span>
                  <input
                    v-model="rulesForm.music.duckingEnabled"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.music.enabled"
                  />
                </label>
              </div>

              <div
                class="space-y-4"
                :class="{
                  'opacity-55 transition-opacity':
                    !rulesForm.music.enabled || !rulesForm.music.duckingEnabled,
                }"
              >
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend flex w-full items-center justify-between gap-2">
                    <span>{{ t('rules.music.duckDb') }}</span>
                    <span class="font-mono text-xs text-primary tabular-nums">
                      {{ Number(rulesForm.music.duckDb).toFixed(0) }} dB
                    </span>
                  </legend>
                  <input
                    v-model.number="rulesForm.music.duckDb"
                    type="range"
                    min="-36"
                    max="0"
                    step="1"
                    class="range range-primary range-sm w-full"
                    :disabled="
                      store.isBusy || !rulesForm.music.enabled || !rulesForm.music.duckingEnabled
                    "
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.music.duckDbHint') }}
                  </p>
                </fieldset>

                <details class="collapse collapse-arrow border border-base-300 bg-base-100/70">
                  <summary class="collapse-title py-2.5 text-sm font-medium">
                    {{ t('rules.music.advancedDuckingTitle') }}
                  </summary>
                  <div class="collapse-content pt-1">
                    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">{{ t('rules.music.duckLeadIn') }}</legend>
                        <input
                          v-model.number="rulesForm.music.duckLeadInSecs"
                          type="number"
                          min="0"
                          max="3"
                          step="0.05"
                          class="input w-full"
                          :disabled="
                            store.isBusy ||
                            !rulesForm.music.enabled ||
                            !rulesForm.music.duckingEnabled
                          "
                        />
                        <p class="text-xs leading-relaxed text-base-content/70">
                          {{ t('rules.music.duckLeadInHint') }}
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">{{ t('rules.music.duckHoldOut') }}</legend>
                        <input
                          v-model.number="rulesForm.music.duckHoldOutSecs"
                          type="number"
                          min="0"
                          max="5"
                          step="0.1"
                          class="input w-full"
                          :disabled="
                            store.isBusy ||
                            !rulesForm.music.enabled ||
                            !rulesForm.music.duckingEnabled
                          "
                        />
                        <p class="text-xs leading-relaxed text-base-content/70">
                          {{ t('rules.music.duckHoldOutHint') }}
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">{{ t('rules.music.duckRamp') }}</legend>
                        <input
                          v-model.number="rulesForm.music.duckRampSecs"
                          type="number"
                          min="0.05"
                          max="3"
                          step="0.05"
                          class="input w-full"
                          :disabled="
                            store.isBusy ||
                            !rulesForm.music.enabled ||
                            !rulesForm.music.duckingEnabled
                          "
                        />
                        <p class="text-xs leading-relaxed text-base-content/70">
                          {{ t('rules.music.duckRampHint') }}
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">{{ t('rules.music.gapBridge') }}</legend>
                        <input
                          v-model.number="rulesForm.music.gapBridgeSecs"
                          type="number"
                          min="0"
                          max="10"
                          step="0.25"
                          class="input w-full"
                          :disabled="
                            store.isBusy ||
                            !rulesForm.music.enabled ||
                            !rulesForm.music.duckingEnabled
                          "
                        />
                        <p class="text-xs leading-relaxed text-base-content/70">
                          {{ t('rules.music.gapBridgeHint') }}
                        </p>
                      </fieldset>
                    </div>
                  </div>
                </details>
              </div>

              <div class="divider my-0"></div>

              <div :class="{ 'opacity-55 transition-opacity': !rulesForm.music.enabled }">
                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.music.beatSyncToggle') }}</span>
                  <input
                    v-model="rulesForm.beatSyncEnabled"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.music.enabled"
                  />
                </label>
              </div>

              <div
                :class="{
                  'opacity-55 transition-opacity':
                    !rulesForm.music.enabled || !rulesForm.beatSyncEnabled,
                }"
              >
                <fieldset class="fieldset min-w-0 sm:max-w-xs">
                  <legend class="fieldset-legend">{{ t('rules.music.beatSyncMaxShift') }}</legend>
                  <input
                    v-model.number="rulesForm.beatSyncMaxShiftSecs"
                    type="number"
                    min="0.05"
                    max="1.5"
                    step="0.05"
                    class="input w-full"
                    :disabled="
                      store.isBusy || !rulesForm.music.enabled || !rulesForm.beatSyncEnabled
                    "
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{
                      t('rules.music.beatSyncMaxShiftHint', {
                        shift: formatDecimal(Number(rulesForm.beatSyncMaxShiftSecs), 2),
                      })
                    }}
                  </p>
                </fieldset>
              </div>
            </fieldset>
          </template>

          <!-- 5. Timeline-Format -->
          <template v-else-if="activeCategory === 'timeline'">
            <div class="flex items-center gap-2.5">
              <Monitor class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">{{ t('rules.timeline.heading') }}</h2>
            </div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.timeline.fpsLegend') }}</legend>
                <select v-model="fpsPreset" class="select w-full" :disabled="store.isBusy">
                  <option value="24000/1001">{{ fpsLabels['24000/1001'] }}</option>
                  <option value="24/1">{{ fpsLabels['24/1'] }}</option>
                  <option value="25/1">{{ t('rules.timeline.fps25Pal') }}</option>
                  <option value="30000/1001">{{ fpsLabels['30000/1001'] }}</option>
                  <option value="30/1">{{ fpsLabels['30/1'] }}</option>
                  <option value="50/1">{{ fpsLabels['50/1'] }}</option>
                  <option value="60000/1001">{{ fpsLabels['60000/1001'] }}</option>
                  <option value="60/1">{{ fpsLabels['60/1'] }}</option>
                </select>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">{{ t('rules.timeline.resolutionLegend') }}</legend>
                <select v-model="resolutionPreset" class="select w-full" :disabled="store.isBusy">
                  <option
                    v-for="preset in resolutionPresets"
                    :key="preset.value"
                    :value="preset.value"
                  >
                    {{ preset.label }}
                  </option>
                  <option value="custom">{{ t('rules.timeline.resCustom') }}</option>
                </select>

                <div v-if="isCustomResolution" class="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label for="custom-width" class="mb-1 block text-xs text-base-content/70">
                      {{ t('rules.timeline.customWidth') }}
                    </label>
                    <input
                      id="custom-width"
                      v-model.number="timelineForm.width"
                      type="number"
                      min="16"
                      max="15360"
                      step="2"
                      class="input input-sm w-full"
                      :disabled="store.isBusy"
                    />
                  </div>
                  <div>
                    <label for="custom-height" class="mb-1 block text-xs text-base-content/70">
                      {{ t('rules.timeline.customHeight') }}
                    </label>
                    <input
                      id="custom-height"
                      v-model.number="timelineForm.height"
                      type="number"
                      min="16"
                      max="15360"
                      step="2"
                      class="input input-sm w-full"
                      :disabled="store.isBusy"
                    />
                  </div>
                </div>

                <p v-if="hasOddResolutionWarning" class="mt-1 text-xs text-warning">
                  {{ t('rules.timeline.oddResolutionWarning') }}
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">
                  {{ t('rules.timeline.fcpxmlVersionLegend') }}
                </legend>
                <select
                  v-model="timelineForm.fcpxmlVersion"
                  class="select w-full"
                  :disabled="store.isBusy"
                >
                  <option value="1.9">{{ t('rules.timeline.fcpxml19') }}</option>
                  <option value="1.10">FCPXML 1.10</option>
                  <option value="1.11">FCPXML 1.11</option>
                </select>
              </fieldset>
            </div>

            <div
              v-if="hasResolutionValidationError"
              role="alert"
              class="alert alert-warning alert-soft"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>
                {{ t('rules.timeline.resolutionValidationError') }}
              </span>
            </div>
          </template>

          <!-- 6. Whisper (V3) -->
          <template v-else-if="activeCategory === 'whisper'">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <Captions class="h-5 w-5 text-primary" :stroke-width="1.75" />
                <h2 class="text-lg font-semibold">{{ t('rules.whisper.heading') }}</h2>
              </div>
              <span
                v-if="store.whisperStatus?.binaryAvailable"
                class="badge badge-success badge-soft gap-1.5"
              >
                <CheckCircle2 class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                {{ t('rules.whisper.binaryReady') }}
              </span>
              <span v-else class="badge badge-warning badge-soft gap-1.5">
                <AlertTriangle class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                {{ t('rules.whisper.binaryMissing') }}
              </span>
            </div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">{{ t('rules.whisper.localSpeechLegend') }}</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm font-medium">{{ t('rules.whisper.enableToggle') }}</span>
                <input
                  v-model="rulesForm.whisper.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('rules.whisper.modelLegend') }}</legend>
                  <div class="flex flex-wrap items-center gap-2">
                    <select
                      v-model="rulesForm.whisper.model"
                      class="select min-w-0 flex-1"
                      :disabled="store.isBusy"
                    >
                      <option value="tiny">{{ t('rules.whisper.modelTiny') }}</option>
                      <option value="base">{{ t('rules.whisper.modelBase') }}</option>
                      <option value="small">{{ t('rules.whisper.modelSmall') }}</option>
                    </select>
                    <span
                      v-if="isSelectedWhisperModelInstalled"
                      class="badge badge-success badge-soft shrink-0 gap-1"
                    >
                      <CheckCircle2 class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                      {{ t('rules.whisper.installed') }}
                    </span>
                    <button
                      v-else
                      type="button"
                      class="btn btn-sm btn-outline shrink-0 gap-1.5"
                      :disabled="store.isBusy || !store.isTauri"
                      @click="handleDownloadWhisperModel"
                    >
                      <Download class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                      {{ t('rules.whisper.downloadModel') }}
                    </button>
                  </div>
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.whisper.modelHint') }}
                  </p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('rules.whisper.languageLegend') }}</legend>
                  <select
                    v-model="rulesForm.whisper.language"
                    class="select w-full"
                    :disabled="store.isBusy"
                  >
                    <option value="auto">{{ t('rules.whisper.langAuto') }}</option>
                    <option value="de">{{ t('rules.whisper.langDe') }}</option>
                    <option value="en">{{ t('rules.whisper.langEn') }}</option>
                  </select>
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.whisper.languageHint') }}
                  </p>
                </fieldset>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">
                {{ t('rules.whisper.fillersAndPausesLegend') }}
              </legend>

              <div
                class="space-y-3"
                :class="{ 'opacity-55 transition-opacity': !rulesForm.whisper.enabled }"
              >
                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.whisper.removeFillers') }}</span>
                  <input
                    v-model="rulesForm.whisper.removeFillers"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.whisper.enabled"
                  />
                </label>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">{{ t('rules.whisper.removeLongPauses') }}</span>
                  <input
                    v-model="rulesForm.whisper.removeLongPauses"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.whisper.enabled"
                  />
                </label>

                <fieldset
                  class="fieldset min-w-0 sm:max-w-xs"
                  :class="{
                    'opacity-55 transition-opacity':
                      !rulesForm.whisper.enabled || !rulesForm.whisper.removeLongPauses,
                  }"
                >
                  <legend class="fieldset-legend">{{ t('rules.whisper.maxPauseLegend') }}</legend>
                  <input
                    v-model.number="rulesForm.whisper.maxPauseSecs"
                    type="number"
                    min="0.3"
                    max="5.0"
                    step="0.1"
                    class="input w-full"
                    :disabled="
                      store.isBusy ||
                      !rulesForm.whisper.enabled ||
                      !rulesForm.whisper.removeLongPauses
                    "
                  />
                  <p class="text-xs leading-relaxed text-base-content/70">
                    {{ t('rules.whisper.maxPauseHint') }}
                  </p>
                </fieldset>
              </div>
            </fieldset>
          </template>
        </section>
      </div>

      <!-- Right Column: Sticky Live Summary & Actions -->
      <aside class="xl:sticky xl:top-6 xl:col-span-4">
        <div class="glass-panel-strong space-y-4 rounded-box p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold tracking-tight text-base-content">
              {{ t('rules.summary.title') }}
            </h2>
          </div>

          <!-- Live Key/Value Summary -->
          <dl class="divide-y divide-base-content/10 text-sm tabular-nums">
            <div class="flex items-center justify-between gap-3 py-2 first:pt-0">
              <dt class="text-base-content/65">{{ t('rules.summary.trimMode') }}</dt>
              <dd class="text-right font-medium text-base-content">{{ trimModeSummary }}</dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.targetDuration') }}</dt>
              <dd
                class="text-right font-medium"
                :class="targetDurationEnabled ? 'text-primary' : 'text-base-content/60'"
              >
                {{ targetDurationSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.varietyPreset') }}</dt>
              <dd class="text-right font-medium text-base-content">{{ varietyPresetSummary }}</dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.jlCuts') }}</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.jlCuts.enabled ? 'text-base-content' : 'text-base-content/60'"
              >
                {{ jlCutsSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.musicDucking') }}</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.music.enabled ? 'text-base-content' : 'text-base-content/60'"
              >
                {{ musicDuckingSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.beatSync') }}</dt>
              <dd
                class="text-right font-medium"
                :class="
                  rulesForm.music.enabled && rulesForm.beatSyncEnabled
                    ? 'text-accent'
                    : 'text-base-content/60'
                "
              >
                {{ beatSyncSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">{{ t('rules.summary.whisper') }}</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.whisper.enabled ? 'text-primary' : 'text-base-content/60'"
              >
                {{ whisperSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2 last:pb-0">
              <dt class="text-base-content/65">{{ t('rules.summary.format') }}</dt>
              <dd class="text-right font-mono text-xs font-medium text-base-content">
                {{ formatSummary }}
              </dd>
            </div>
          </dl>

          <!-- Validation Warnings -->
          <div v-if="hasAnyValidationError" class="space-y-2">
            <div
              v-if="hasLengthValidationError"
              role="alert"
              class="alert alert-warning alert-soft py-2.5 text-xs"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>{{ t('rules.cut.lengthValidationErrorShort') }}</span>
            </div>
            <div
              v-if="hasTargetDurationValidationError"
              role="alert"
              class="alert alert-warning alert-soft py-2.5 text-xs"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>{{ t('rules.cut.targetDurationValidationErrorShort') }}</span>
            </div>
            <div
              v-if="hasResolutionValidationError"
              role="alert"
              class="alert alert-warning alert-soft py-2.5 text-xs"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>{{ t('rules.timeline.resolutionValidationErrorShort') }}</span>
            </div>
          </div>

          <!-- Unsaved Changes Status & Reset -->
          <div
            v-if="store.hasProject && hasUnsavedChanges"
            class="flex flex-wrap items-center justify-between gap-2 rounded-box border border-warning/25 bg-warning/10 px-3 py-2"
          >
            <span class="badge badge-soft badge-warning badge-sm">{{
              t('rules.summary.unsavedChanges')
            }}</span>
            <button
              type="button"
              class="btn btn-ghost btn-xs gap-1.5 text-base-content/80"
              :disabled="store.isBusy"
              @click="syncFromStore"
            >
              <RotateCcw class="h-3.5 w-3.5" :stroke-width="1.75" />
              <span>{{ t('common.reset') }}</span>
            </button>
          </div>

          <div class="divider my-0"></div>

          <!-- Vertical Action Stack (Exactly ONE Primary CTA) -->
          <div class="flex flex-col gap-2.5">
            <button
              type="submit"
              class="btn w-full justify-center gap-2"
              :class="hasUnsavedChanges ? 'btn-studio-primary glow-primary' : 'btn-outline'"
              :disabled="!store.hasProject || store.isBusy || hasAnyValidationError"
            >
              <Save class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>{{ t('rules.summary.saveAction') }}</span>
            </button>

            <button
              type="button"
              class="btn w-full justify-center gap-2"
              :class="
                !hasUnsavedChanges && !isRulesStepReady
                  ? 'btn-studio-primary glow-primary'
                  : 'btn-outline'
              "
              :disabled="!store.hasProject || store.isBusy || hasAnyValidationError"
              @click="handleGenerateCutPlan"
            >
              <Wand2 class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>{{ t('rules.summary.generateCutPlan') }}</span>
            </button>

            <button
              v-if="
                (!hasUnsavedChanges && isRulesStepReady) || (store.hasProject && store.hasCutPlan)
              "
              type="button"
              class="btn w-full justify-center gap-2"
              :class="
                !hasUnsavedChanges && isRulesStepReady
                  ? 'btn-studio-primary glow-primary'
                  : 'btn-outline'
              "
              :disabled="store.isBusy"
              @click="store.setActiveTab('timeline')"
            >
              <span>{{ t('rules.summary.nextToTimeline') }}</span>
              <ArrowRight class="h-4 w-4 shrink-0" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  </form>
</template>
