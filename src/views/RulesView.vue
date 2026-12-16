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

const CATEGORY_TABS: ReadonlyArray<CategoryTab> = [
  { id: 'cut', label: 'Schnitt & Cutdown', icon: Scissors },
  { id: 'audio', label: 'Audio & Sprache', icon: Volume2 },
  { id: 'variety', label: 'Abwechslung', icon: Shuffle },
  { id: 'music', label: 'J/L-Cuts, Musik & Beat-Sync', icon: Music },
  { id: 'timeline', label: 'Timeline-Format', icon: Monitor },
  { id: 'whisper', label: 'Whisper (V3)', icon: Captions },
];

const RESOLUTION_PRESETS = [
  { value: '3840x2160', label: '3840 × 2160 (4K UHD 16:9)' },
  { value: '2688x1512', label: '2688 × 1512 (2.7K DJI 16:9)' },
  { value: '2560x1440', label: '2560 × 1440 (QHD 16:9)' },
  { value: '1920x1080', label: '1920 × 1080 (Full HD 16:9)' },
  { value: '1080x1920', label: '1080 × 1920 (Full HD 9:16 Hochformat)' },
  { value: '2160x3840', label: '2160 × 3840 (4K 9:16 Hochformat)' },
] as const;

const KNOWN_RESOLUTIONS = new Set<string>(RESOLUTION_PRESETS.map((preset) => preset.value));

const FPS_LABELS: Record<string, string> = {
  '24000/1001': '23,976 fps',
  '24/1': '24 fps',
  '25/1': '25 fps',
  '30000/1001': '29,97 fps',
  '30/1': '30 fps',
  '50/1': '50 fps',
  '60000/1001': '59,94 fps',
  '60/1': '60 fps',
};

const VARIETY_PRESET_OPTIONS: ReadonlyArray<{ id: VarietyPreset; label: string }> = [
  { id: 'calm', label: 'Ruhig' },
  { id: 'balanced', label: 'Ausgewogen' },
  { id: 'dynamic', label: 'Abwechslungsreich' },
];

const TARGET_DURATION_PRESETS: ReadonlyArray<{ mins: number; label: string }> = [
  { mins: 3, label: '3 Min.' },
  { mins: 5, label: '5 Min.' },
  { mins: 15, label: '15 Min.' },
  { mins: 30, label: '30 Min.' },
];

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
  rulesForm.trimMode === 'cleanEdges' ? 'Anfang & Ende säubern' : 'Bestes Fenster',
);

const targetDurationSummary = computed(() => {
  if (!targetDurationEnabled.value) {
    return 'Aus';
  }
  const mins = Number(targetDurationMinsInput.value);
  if (!Number.isFinite(mins)) {
    return 'Ungültig';
  }
  const formatted = Number.isInteger(mins) ? String(mins) : mins.toFixed(1).replace('.', ',');
  return `${formatted} Min.`;
});

const varietyPresetSummary = computed(() => {
  if (rulesForm.variety.preset === 'calm') {
    return 'Ruhig';
  }
  if (rulesForm.variety.preset === 'dynamic') {
    return 'Dynamisch';
  }
  return 'Ausgewogen';
});

const jlCutsSummary = computed(() => {
  if (!rulesForm.jlCuts.enabled) {
    return 'Aus';
  }
  return `J ${Number(rulesForm.jlCuts.defaultJFrames)} / L ${Number(rulesForm.jlCuts.defaultLFrames)} Fr.`;
});

const musicDuckingSummary = computed(() => {
  if (!rulesForm.music.enabled) {
    return 'Aus';
  }
  if (!rulesForm.music.duckingEnabled) {
    return 'Aktiv · Ducking aus';
  }
  return `Aktiv · Ducking ${Number(rulesForm.music.duckDb).toFixed(0)} dB`;
});

const beatSyncSummary = computed(() => {
  if (!rulesForm.music.enabled || !rulesForm.beatSyncEnabled) {
    return 'Aus';
  }
  const shift = Number(rulesForm.beatSyncMaxShiftSecs).toFixed(2).replace('.', ',');
  return `Aktiv (±${shift} s)`;
});

const whisperSummary = computed(() => {
  if (!rulesForm.whisper.enabled) {
    return 'Aus';
  }
  const modelLabel = WHISPER_MODEL_LABELS[rulesForm.whisper.model] ?? rulesForm.whisper.model;
  const langLabel = rulesForm.whisper.language.toUpperCase();
  return `Aktiv (${modelLabel} · ${langLabel})`;
});

const isSelectedWhisperModelInstalled = computed(() =>
  Boolean(store.whisperStatus?.installedModels.includes(rulesForm.whisper.model)),
);

const formatSummary = computed(() => {
  const fpsKey = `${timelineForm.fpsNum}/${timelineForm.fpsDen}`;
  const fpsLabel =
    FPS_LABELS[fpsKey] ??
    `${(Number(timelineForm.fpsNum) / Math.max(1, Number(timelineForm.fpsDen)))
      .toFixed(2)
      .replace('.', ',')} fps`;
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
    store.setStatus('Schnittregeln und Timeline-Einstellungen wurden gespeichert.');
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
          Schnittregeln &amp; Format
        </h1>
        <p class="text-sm text-base-content/70">
          Trimm-Modus, Audio-Schutz, Abwechslung, Musik-Sync und Timeline-Export zentral
          konfigurieren.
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
        Kein Projekt geöffnet. Sie können die Standardwerte einsehen; zum Speichern legen oder
        öffnen Sie bitte zuerst im Schritt „1. Projekt &amp; Import“ ein Projekt.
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
          aria-label="Schnittregel-Kategorien"
        >
          <button
            v-for="tab in CATEGORY_TABS"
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
              aria-label="Validierungswarnung"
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
              <h2 class="text-lg font-semibold">Schnitt- &amp; Qualitätsregeln</h2>
            </div>

            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">Trimm-Modus</legend>
              <select v-model="rulesForm.trimMode" class="select w-full" :disabled="store.isBusy">
                <option value="cleanEdges">Anfang &amp; Ende säubern</option>
                <option value="bestWindow">Bestes Fenster</option>
              </select>
              <p class="text-xs leading-relaxed text-base-content/70">
                „Anfang &amp; Ende säubern“ behält den gesamten guten Clip; „Bestes Fenster“ wählt
                den stärksten zusammenhängenden Ausschnitt.
              </p>
            </fieldset>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">Min. Cliplänge (Sek.)</legend>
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
                <legend class="fieldset-legend">Max. Cliplänge (Sek.)</legend>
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
                  <span>Unbegrenzt</span>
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
                Die maximale Cliplänge darf nicht kleiner als die minimale Cliplänge sein.
              </span>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">
                  Min. Qualitäts-Score ({{ Number(rulesForm.minQualityScore).toFixed(2) }})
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
                  Wertebereich 0,00 bis 1,00 (Standard: 0,35).
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">Sortierung in der Timeline</legend>
                <select
                  v-model="rulesForm.sortOrder"
                  class="select w-full"
                  :disabled="store.isBusy"
                >
                  <option value="chronological">Aufnahmezeit (chronologisch)</option>
                  <option value="timelineOrder">Timeline-Reihenfolge (Resolve-Import)</option>
                  <option value="score">Qualitäts-Score (absteigend)</option>
                </select>
              </fieldset>
            </div>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">Ziel-Gesamtlänge (Cutdown-Modus)</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">Ziel-Gesamtlänge aktivieren (Cutdown)</span>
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
                  <div class="join" role="group" aria-label="Ziel-Dauer Presets">
                    <button
                      v-for="preset in TARGET_DURATION_PRESETS"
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
                    <legend class="fieldset-legend">Ziel-Dauer (Min.)</legend>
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
                    Bitte geben Sie eine gültige Ziel-Dauer zwischen 0,5 und 240 Minuten ein.
                  </span>
                </div>

                <p class="text-xs leading-relaxed text-base-content/70">
                  Dünnt den Schnittplan hybrid und proportional pro Tag/Ort auf die gewünschte
                  Ziel-Dauer aus. Favoriten und gesperrte Clips bleiben geschützt; erkannte Sprache
                  wird niemals abgeschnitten.
                </p>
              </div>
            </fieldset>
          </template>

          <!-- 2. Audio & Sprache -->
          <template v-else-if="activeCategory === 'audio'">
            <div class="flex items-center gap-2.5">
              <Volume2 class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">Audio-Trimmen &amp; O-Ton-Normalisierung</h2>
            </div>

            <fieldset class="fieldset min-w-0 space-y-2">
              <legend class="fieldset-legend">Audio-bewusstes Trimmen</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">Audio-Analyse beim Trimmen berücksichtigen</span>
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
                  <span class="text-sm">Sprache schützen (nicht in Kommentare schneiden)</span>
                  <input
                    v-model="rulesForm.audioTrim.protectSpeech"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                  />
                </label>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">End-Klicks entfernen (Kamera-Stopp-Geräusch)</span>
                  <input
                    v-model="rulesForm.audioTrim.removeEndClicks"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                  />
                </label>

                <div class="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">Sprach-Vorlauf (Sek.)</legend>
                    <input
                      v-model.number="rulesForm.audioTrim.speechPreRollSecs"
                      type="number"
                      min="0"
                      max="5"
                      step="0.25"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                    />
                    <p class="text-xs text-base-content/70">Standard: 1,0 s vor Sprache.</p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">Suchfenster am Clip-Anfang (Sek.)</legend>
                    <input
                      v-model.number="rulesForm.audioTrim.speechSearchWindowSecs"
                      type="number"
                      min="1"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.audioTrim.enabled"
                    />
                    <p class="text-xs text-base-content/70">Standard: erste 6,0 s.</p>
                  </fieldset>
                </div>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">O-Ton-Normalisierung</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4">
                <span class="text-sm">O-Ton-Pegel zwischen Clips angleichen</span>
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
                  <legend class="fieldset-legend">Zielpegel (dBFS)</legend>
                  <input
                    v-model.number="rulesForm.audioNormalization.targetRmsDb"
                    type="number"
                    min="-36"
                    max="-6"
                    step="1"
                    class="input w-full"
                    :disabled="store.isBusy || !rulesForm.audioNormalization.enabled"
                  />
                  <p class="text-xs text-base-content/70">Empfohlen: -18 dB.</p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Max. Verstärkung / Gain (dB)</legend>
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
                    Begrenzt Grundrauschen (Standard: 15 dB).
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
                <h2 class="text-lg font-semibold">Abwechslungsregeln (V2)</h2>
              </div>
              <div class="join" role="group" aria-label="Abwechslungs-Preset">
                <button
                  v-for="option in VARIETY_PRESET_OPTIONS"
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
                  <span>Visuelle Ähnlichkeit vermeiden</span>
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
                  Vermeidet direkt aufeinanderfolgende Clips mit sehr ähnlichem Bildinhalt.
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend flex w-full items-center justify-between gap-2">
                  <span>Ruhe / Bewegung wechseln</span>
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
                  Wechselt gezielt zwischen ruhigen Aufnahmen und dynamischen Bewegungen ab.
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">
                  Max. Clips gleicher Kamera &amp; Ort in Folge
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
                  Begrenzt Serien aus derselben Kamera am selben Aufnahmeort (Standard: 2).
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">Serien-Ausdünnung (Sek.)</legend>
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
                  Dünnt schnell hintereinander aufgenommene Serien-Clips innerhalb dieses
                  Zeitfensters auf die stärksten Aufnahmen aus (0 = aus).
                </p>
              </fieldset>
            </div>

            <label class="flex cursor-pointer items-center justify-between gap-4 pt-1">
              <span class="text-sm">Drohne / Weitwinkel bei Ortswechsel bevorzugen</span>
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
              <h2 class="text-lg font-semibold">J/L-Cuts, Musik &amp; Beat-Sync</h2>
            </div>

            <!-- J/L-Cuts & Audio-Fades -->
            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">J/L-Cuts &amp; Audio-Fades</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">J/L-Cuts automatisch setzen</span>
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
                  <legend class="fieldset-legend">Standard J-Cut (Frames)</legend>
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
                    Ton des nächsten Clips läuft vor dem Bildschnitt an (0–60 Frames).
                  </p>
                </fieldset>

                <fieldset
                  class="fieldset min-w-0"
                  :class="{ 'opacity-55 transition-opacity': !rulesForm.jlCuts.enabled }"
                >
                  <legend class="fieldset-legend">Standard L-Cut (Frames)</legend>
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
                    Ton des vorherigen Clips läuft über den Bildschnitt weiter (0–60 Frames).
                  </p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Anti-Klick-Fade (Frames)</legend>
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
                    Kurze Audio-Blende an jedem Schnitt gegen Knackgeräusche (0–15 Frames).
                  </p>
                </fieldset>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <!-- Musikspur & Automatisches Ducking -->
            <fieldset class="fieldset min-w-0 space-y-4">
              <legend class="fieldset-legend">Musikspur &amp; Automatisches Ducking</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm">Musikspur aktivieren</span>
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
                    <legend class="fieldset-legend">Einblenden (Sek.)</legend>
                    <input
                      v-model.number="rulesForm.music.fadeInSecs"
                      type="number"
                      min="0"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">Standard: 1,5 s.</p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">Ausblenden (Sek.)</legend>
                    <input
                      v-model.number="rulesForm.music.fadeOutSecs"
                      type="number"
                      min="0"
                      max="15"
                      step="0.5"
                      class="input w-full"
                      :disabled="store.isBusy || !rulesForm.music.enabled"
                    />
                    <p class="text-xs leading-relaxed text-base-content/70">Standard: 2,0 s.</p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">Crossfade zwischen Tracks (Sek.)</legend>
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
                      Überblendung aufeinanderfolgender Musiktitel.
                    </p>
                  </fieldset>

                  <fieldset class="fieldset min-w-0">
                    <legend class="fieldset-legend">Clip-Ton ohne Sprache (dB)</legend>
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
                      Pegel für Clips ohne Sprache bei aktiver Musik (-60 bis 0 dB).
                    </p>
                  </fieldset>
                </div>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">Automatisches Ducking bei Sprache</span>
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
                    <span>Ducking-Absenkung (dB)</span>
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
                    Senkt die Musik bei erkannter Sprache ab (-36 bis 0 dB, Standard: -18 dB).
                  </p>
                </fieldset>

                <details class="collapse collapse-arrow border border-base-300 bg-base-100/70">
                  <summary class="collapse-title py-2.5 text-sm font-medium">
                    Erweiterte Ducking-Feineinstellung (Vorlauf, Nachlauf, Rampe, Lücken)
                  </summary>
                  <div class="collapse-content pt-1">
                    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">Vorlauf / Lead-In (Sek.)</legend>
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
                          Beginnt Absenkung vor Sprachbeginn.
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">Nachlauf / Hold-Out (Sek.)</legend>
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
                          Hält Musik nach Sprachende kurz leise.
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">Rampenlänge (Sek.)</legend>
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
                          Übergangszeit beim Ab- und Aufblenden.
                        </p>
                      </fieldset>

                      <fieldset class="fieldset min-w-0">
                        <legend class="fieldset-legend">Lücken überbrücken (Sek.)</legend>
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
                          Kurze Sprechpausen bleiben geduckt ohne Pumpen.
                        </p>
                      </fieldset>
                    </div>
                  </div>
                </details>
              </div>

              <div class="divider my-0"></div>

              <div :class="{ 'opacity-55 transition-opacity': !rulesForm.music.enabled }">
                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">Schnitte automatisch auf Musik-Beats ausrichten</span>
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
                  <legend class="fieldset-legend">Max. Beat-Versatz (Sek.)</legend>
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
                    Richtet Schnittgrenzen innerhalb von ±{{
                      Number(rulesForm.beatSyncMaxShiftSecs).toFixed(2).replace('.', ',')
                    }}
                    s am nächstgelegenen Musik-Beat aus, ohne erkannte Sprache abzuschneiden.
                  </p>
                </fieldset>
              </div>
            </fieldset>
          </template>

          <!-- 5. Timeline-Format -->
          <template v-else-if="activeCategory === 'timeline'">
            <div class="flex items-center gap-2.5">
              <Monitor class="h-5 w-5 text-primary" :stroke-width="1.75" />
              <h2 class="text-lg font-semibold">Timeline- &amp; FCPXML-Einstellungen</h2>
            </div>

            <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">Timeline-FPS</legend>
                <select v-model="fpsPreset" class="select w-full" :disabled="store.isBusy">
                  <option value="24000/1001">23,976 fps</option>
                  <option value="24/1">24 fps</option>
                  <option value="25/1">25 fps (PAL / EU)</option>
                  <option value="30000/1001">29,97 fps</option>
                  <option value="30/1">30 fps</option>
                  <option value="50/1">50 fps</option>
                  <option value="60000/1001">59,94 fps</option>
                  <option value="60/1">60 fps</option>
                </select>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">Auflösung</legend>
                <select v-model="resolutionPreset" class="select w-full" :disabled="store.isBusy">
                  <option
                    v-for="preset in RESOLUTION_PRESETS"
                    :key="preset.value"
                    :value="preset.value"
                  >
                    {{ preset.label }}
                  </option>
                  <option value="custom">Benutzerdefiniert…</option>
                </select>

                <div v-if="isCustomResolution" class="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label for="custom-width" class="mb-1 block text-xs text-base-content/70">
                      Breite (px)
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
                      Höhe (px)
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
                  Für optimale Codec-Kompatibilität werden gerade Pixelwerte empfohlen.
                </p>
              </fieldset>

              <fieldset class="fieldset min-w-0">
                <legend class="fieldset-legend">FCPXML-Version</legend>
                <select
                  v-model="timelineForm.fcpxmlVersion"
                  class="select w-full"
                  :disabled="store.isBusy"
                >
                  <option value="1.9">FCPXML 1.9 (DaVinci Resolve 21)</option>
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
                Bitte geben Sie gültige ganzzahlige Pixelwerte zwischen 16 und 15360 für Breite und
                Höhe ein.
              </span>
            </div>
          </template>

          <!-- 6. Whisper (V3) -->
          <template v-else-if="activeCategory === 'whisper'">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2.5">
                <Captions class="h-5 w-5 text-primary" :stroke-width="1.75" />
                <h2 class="text-lg font-semibold">Lokales Whisper (V3)</h2>
              </div>
              <span
                v-if="store.whisperStatus?.binaryAvailable"
                class="badge badge-success badge-soft gap-1.5"
              >
                <CheckCircle2 class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                whisper-cli bereit
              </span>
              <span v-else class="badge badge-warning badge-soft gap-1.5">
                <AlertTriangle class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                whisper-cli nicht erkannt — bitte im Sidecar-Ordner oder PATH installieren
              </span>
            </div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">Lokale Spracherkennung (whisper.cpp)</legend>

              <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                <span class="text-sm font-medium">Lokale Whisper-Transkription aktivieren</span>
                <input
                  v-model="rulesForm.whisper.enabled"
                  type="checkbox"
                  class="toggle toggle-primary"
                  :disabled="store.isBusy"
                />
              </label>

              <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Whisper-Sprachmodell</legend>
                  <div class="flex flex-wrap items-center gap-2">
                    <select
                      v-model="rulesForm.whisper.model"
                      class="select min-w-0 flex-1"
                      :disabled="store.isBusy"
                    >
                      <option value="tiny">Tiny (~75 MB · sehr schnell)</option>
                      <option value="base">Base (~142 MB · empfohlen)</option>
                      <option value="small">Small (~466 MB · hohe Genauigkeit)</option>
                    </select>
                    <span
                      v-if="isSelectedWhisperModelInstalled"
                      class="badge badge-success badge-soft shrink-0 gap-1"
                    >
                      <CheckCircle2 class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                      Installiert
                    </span>
                    <button
                      v-else
                      type="button"
                      class="btn btn-sm btn-outline shrink-0 gap-1.5"
                      :disabled="store.isBusy || !store.isTauri"
                      @click="handleDownloadWhisperModel"
                    >
                      <Download class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
                      Modell herunterladen
                    </button>
                  </div>
                  <p class="text-xs leading-relaxed text-base-content/70">
                    Lokale GGML-Modelle werden einmalig heruntergeladen und vollständig offline
                    ausgeführt.
                  </p>
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Sprache</legend>
                  <select
                    v-model="rulesForm.whisper.language"
                    class="select w-full"
                    :disabled="store.isBusy"
                  >
                    <option value="auto">Automatisch erkennen</option>
                    <option value="de">Deutsch</option>
                    <option value="en">Englisch</option>
                  </select>
                  <p class="text-xs leading-relaxed text-base-content/70">
                    Eine feste Sprache erhöht Erkennungsgenauigkeit und Geschwindigkeit bei
                    einsprachigen Projekten.
                  </p>
                </fieldset>
              </div>
            </fieldset>

            <div class="divider my-0"></div>

            <fieldset class="fieldset min-w-0 space-y-3">
              <legend class="fieldset-legend">Füllwörter &amp; Sprechpausen</legend>

              <div
                class="space-y-3"
                :class="{ 'opacity-55 transition-opacity': !rulesForm.whisper.enabled }"
              >
                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">Füllwörter („ähm“, „öhm“) erkennen</span>
                  <input
                    v-model="rulesForm.whisper.removeFillers"
                    type="checkbox"
                    class="toggle toggle-accent"
                    :disabled="store.isBusy || !rulesForm.whisper.enabled"
                  />
                </label>

                <label class="flex cursor-pointer items-center justify-between gap-4 py-1">
                  <span class="text-sm">Lange Sprechpausen entfernen</span>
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
                  <legend class="fieldset-legend">Max. Pause (Sek.)</legend>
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
                    Pausen über diesem Schwellenwert (0,3–5,0 s, Standard: 1,2 s) werden als kürzbar
                    markiert.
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
              Live-Zusammenfassung &amp; Aktionen
            </h2>
          </div>

          <!-- Live Key/Value Summary -->
          <dl class="divide-y divide-base-content/10 text-sm tabular-nums">
            <div class="flex items-center justify-between gap-3 py-2 first:pt-0">
              <dt class="text-base-content/65">Trimm-Modus</dt>
              <dd class="text-right font-medium text-base-content">{{ trimModeSummary }}</dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">Ziel-Gesamtlänge</dt>
              <dd
                class="text-right font-medium"
                :class="targetDurationEnabled ? 'text-primary' : 'text-base-content/60'"
              >
                {{ targetDurationSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">Abwechslungs-Preset</dt>
              <dd class="text-right font-medium text-base-content">{{ varietyPresetSummary }}</dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">J/L-Cuts</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.jlCuts.enabled ? 'text-base-content' : 'text-base-content/60'"
              >
                {{ jlCutsSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">Musik &amp; Ducking</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.music.enabled ? 'text-base-content' : 'text-base-content/60'"
              >
                {{ musicDuckingSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2">
              <dt class="text-base-content/65">Beat-Sync</dt>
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
              <dt class="text-base-content/65">Whisper</dt>
              <dd
                class="text-right font-medium"
                :class="rulesForm.whisper.enabled ? 'text-primary' : 'text-base-content/60'"
              >
                {{ whisperSummary }}
              </dd>
            </div>

            <div class="flex items-center justify-between gap-3 py-2 last:pb-0">
              <dt class="text-base-content/65">Format</dt>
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
              <span>Max. Cliplänge darf nicht kleiner als Min. Cliplänge sein.</span>
            </div>
            <div
              v-if="hasTargetDurationValidationError"
              role="alert"
              class="alert alert-warning alert-soft py-2.5 text-xs"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>Ziel-Dauer muss zwischen 0,5 und 240 Minuten liegen.</span>
            </div>
            <div
              v-if="hasResolutionValidationError"
              role="alert"
              class="alert alert-warning alert-soft py-2.5 text-xs"
            >
              <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
              <span>Auflösung muss ganzzahlig zwischen 16 und 15360 px liegen.</span>
            </div>
          </div>

          <!-- Unsaved Changes Status & Reset -->
          <div
            v-if="store.hasProject && hasUnsavedChanges"
            class="flex flex-wrap items-center justify-between gap-2 rounded-box border border-warning/25 bg-warning/10 px-3 py-2"
          >
            <span class="badge badge-soft badge-warning badge-sm">Ungespeicherte Änderungen</span>
            <button
              type="button"
              class="btn btn-ghost btn-xs gap-1.5 text-base-content/80"
              :disabled="store.isBusy"
              @click="syncFromStore"
            >
              <RotateCcw class="h-3.5 w-3.5" :stroke-width="1.75" />
              <span>Zurücksetzen</span>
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
              <span>Regeln &amp; Timeline speichern</span>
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
              <span>Schnittplan berechnen</span>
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
              <span>Weiter zu Timeline &amp; Musik</span>
              <ArrowRight class="h-4 w-4 shrink-0" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  </form>
</template>
