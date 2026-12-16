<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  AlertTriangle,
  Captions,
  Check,
  Eye,
  EyeOff,
  Sparkles,
  Star,
  Volume2,
  X,
} from 'lucide-vue-next';
import { useI18n } from '@/i18n';
import { toThumbnailUrl } from '@/services/tauri';
import type { Clip, ClipDecision, RejectionReason, TranscriptSegment } from '@/types/project';

const { locale, t, translateBackendText } = useI18n();

const props = defineProps<{
  clip: Clip;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  decide: [clipId: string, decision: ClipDecision];
  'toggle-segment': [clipId: string, segmentId: number, excluded: boolean];
}>();

interface RejectionReasonKeyPair {
  labelKey: string;
  tooltipKey: string;
}

const REJECTION_REASON_KEYS: Record<RejectionReason, RejectionReasonKeyPair> = {
  tooShort: {
    labelKey: 'review.rejection.tooShortLabel',
    tooltipKey: 'review.rejection.tooShortTooltip',
  },
  tooBlurry: {
    labelKey: 'review.rejection.tooBlurryLabel',
    tooltipKey: 'review.rejection.tooBlurryTooltip',
  },
  tooShaky: {
    labelKey: 'review.rejection.tooShakyLabel',
    tooltipKey: 'review.rejection.tooShakyTooltip',
  },
  underexposed: {
    labelKey: 'review.rejection.underexposedLabel',
    tooltipKey: 'review.rejection.underexposedTooltip',
  },
  overexposed: {
    labelKey: 'review.rejection.overexposedLabel',
    tooltipKey: 'review.rejection.overexposedTooltip',
  },
  mostlyBlack: {
    labelKey: 'review.rejection.mostlyBlackLabel',
    tooltipKey: 'review.rejection.mostlyBlackTooltip',
  },
  mostlyFrozen: {
    labelKey: 'review.rejection.mostlyFrozenLabel',
    tooltipKey: 'review.rejection.mostlyFrozenTooltip',
  },
  lowOverallQuality: {
    labelKey: 'review.rejection.lowOverallQualityLabel',
    tooltipKey: 'review.rejection.lowOverallQualityTooltip',
  },
  probeFailed: {
    labelKey: 'review.rejection.probeFailedLabel',
    tooltipKey: 'review.rejection.probeFailedTooltip',
  },
};

const dateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value === 'de' ? 'de-DE' : locale.value, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
);

const activeThumbIndex = ref(0);
const showTranscript = ref(false);

const transcriptSegments = computed(() => props.clip.transcript?.segments ?? []);
const hasTranscript = computed(() => transcriptSegments.value.length > 0);

const thumbUrls = computed(() =>
  props.clip.thumbnails.map((path) => toThumbnailUrl(path)).filter((url) => url.length > 0),
);

watch(
  () => props.clip.thumbnails.length,
  () => {
    activeThumbIndex.value = 0;
  },
);

const currentThumbUrl = computed(() => {
  const urls = thumbUrls.value;
  if (urls.length === 0) {
    return '';
  }
  const safeIndex = Math.min(activeThumbIndex.value, urls.length - 1);
  return urls[safeIndex] ?? '';
});

const fileName = computed(() => {
  const parts = props.clip.sourcePath.split(/[/\\]/);
  return parts[parts.length - 1] || props.clip.sourcePath;
});

const durationLabel = computed(() => {
  let secs: number | null = null;
  if (props.clip.metadata && Number.isFinite(props.clip.metadata.durationSecs)) {
    secs = props.clip.metadata.durationSecs;
  } else if (props.clip.sourceBounds) {
    const span = props.clip.sourceBounds.endSecs - props.clip.sourceBounds.startSecs;
    if (Number.isFinite(span) && span >= 0) {
      secs = span;
    }
  }
  if (secs === null) {
    return null;
  }
  const totalSeconds = Math.max(0, Math.round(secs));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
});

const resolutionFpsLabel = computed(() => {
  const meta = props.clip.metadata;
  if (!meta) {
    return null;
  }
  const longEdge = Math.max(meta.width, meta.height);
  let resLabel: string;
  if (longEdge >= 3840) {
    resLabel = '4K';
  } else if (longEdge >= 2560) {
    resLabel = '2.7K';
  } else if (longEdge >= 1920) {
    resLabel = '1080p';
  } else if (longEdge >= 1280) {
    resLabel = '720p';
  } else if (meta.width > 0 && meta.height > 0) {
    resLabel = `${meta.width}x${meta.height}`;
  } else {
    resLabel = t('common.unknown');
  }

  if (meta.fpsDen > 0 && meta.fpsNum > 0) {
    const fps = Math.round((meta.fpsNum / meta.fpsDen) * 100) / 100;
    return `${resLabel} · ${fps} fps`;
  }
  return resLabel;
});

const isPortrait = computed(() => props.clip.metadata?.orientation === 'portrait');
const isHdr = computed(() => props.clip.metadata?.isHdr === true);
const hasSpeech = computed(
  () => props.clip.analysis?.windows.some((window) => window.speechActivity) ?? false,
);
const hasEndClick = computed(
  () => props.clip.analysis?.windows.some((window) => window.endClickDetected) ?? false,
);

const scoreInfo = computed(() => {
  if (!props.clip.analysis) {
    return null;
  }
  const pct = Math.round(props.clip.analysis.overallScore * 100);
  let colorClass = 'badge-error';
  if (pct >= 70) {
    colorClass = 'badge-success';
  } else if (pct >= 40) {
    colorClass = 'badge-warning';
  }
  return {
    label: t('review.card.scoreLabel', { score: pct }),
    tooltip: t('review.card.scoreTooltip', { score: pct }),
    colorClass,
  };
});

const formattedCreationTime = computed(() => {
  const raw = props.clip.metadata?.creationTime;
  if (!raw) {
    return null;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }
  return dateFormatter.value.format(parsed);
});

const metadataLine = computed(() => {
  const parts: string[] = [];
  if (formattedCreationTime.value) {
    parts.push(formattedCreationTime.value);
  }
  if (props.clip.metadata?.cameraModel) {
    parts.push(translateBackendText(props.clip.metadata.cameraModel));
  }
  return parts.join(' · ');
});

const rejectionBadges = computed(() =>
  props.clip.rejectionReasons.map((reason) => {
    const keys = REJECTION_REASON_KEYS[reason];
    return {
      reason,
      label: keys ? t(keys.labelKey) : translateBackendText(reason),
      tooltip: keys ? t(keys.tooltipKey) : translateBackendText(reason),
    };
  }),
);

const cardStateClass = computed(() => {
  if (props.clip.decision === 'favorite') {
    return 'border-warning/50';
  }
  if (props.clip.decision === 'rejected') {
    return 'border-error/40';
  }
  return '';
});

function handleThumbnailMouseMove(event: MouseEvent): void {
  const count = thumbUrls.value.length;
  if (count <= 1) {
    return;
  }
  const target = event.currentTarget as HTMLElement | null;
  if (!target) {
    return;
  }
  const rect = target.getBoundingClientRect();
  if (rect.width <= 0) {
    return;
  }
  const ratio = Math.min(0.9999, Math.max(0, (event.clientX - rect.left) / rect.width));
  activeThumbIndex.value = Math.floor(ratio * count);
}

function handleThumbnailMouseLeave(): void {
  activeThumbIndex.value = 0;
}

function decide(decision: ClipDecision): void {
  emit('decide', props.clip.id, decision);
}

function formatTimestamp(secs: number): string {
  const safeSecs = Number.isFinite(secs) ? Math.max(0, Math.floor(secs)) : 0;
  const minutes = Math.floor(safeSecs / 60);
  const seconds = safeSecs % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function hasFillerWord(segment: TranscriptSegment): boolean {
  return segment.words.some((word) => word.isFiller);
}

function toggleSegment(segment: TranscriptSegment): void {
  emit('toggle-segment', props.clip.id, segment.id, !segment.excluded);
}
</script>

<template>
  <article
    class="card glass-panel overflow-hidden transition-all duration-200 hover:border-primary/40"
    :class="cardStateClass"
  >
    <!-- Hover-Scrubbing Thumbnail -->
    <figure
      class="relative aspect-video w-full select-none overflow-hidden bg-base-300/80"
      :class="{ 'opacity-65': clip.decision === 'rejected' }"
      @mousemove="handleThumbnailMouseMove"
      @mouseleave="handleThumbnailMouseLeave"
    >
      <img
        v-if="currentThumbUrl"
        :src="currentThumbUrl"
        :alt="t('review.card.previewAlt', { fileName })"
        class="h-full w-full"
        :class="isPortrait ? 'bg-neutral object-contain' : 'object-cover'"
        loading="lazy"
        draggable="false"
      />
      <div
        v-else
        class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-base-content/75"
      >
        <AlertTriangle v-if="clip.probeError" class="h-5 w-5 text-warning" :stroke-width="1.75" />
        <span class="font-medium">
          {{
            clip.probeError
              ? t('review.card.previewUnavailable')
              : clip.thumbnails.length > 0
                ? t('review.card.previewDesktopOnly')
                : t('review.card.noPreviewLoaded')
          }}
        </span>
      </div>

      <!-- Status-Badge (Favorit / Aussortiert) -->
      <div class="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1">
        <span
          v-if="clip.decision === 'favorite'"
          class="badge badge-warning badge-xs gap-1 font-medium shadow-sm"
        >
          <Star class="h-3 w-3" :stroke-width="1.75" />
          <span>{{ t('review.card.favorite') }}</span>
        </span>
        <span
          v-else-if="clip.decision === 'rejected'"
          class="badge badge-error badge-xs gap-1 font-medium shadow-sm"
        >
          <X class="h-3 w-3" :stroke-width="1.75" />
          <span>{{ t('review.card.rejected') }}</span>
        </span>
      </div>

      <!-- Score-Badge -->
      <div v-if="scoreInfo" class="absolute top-2 right-2">
        <span
          class="badge badge-xs gap-1 font-medium shadow-sm"
          :class="scoreInfo.colorClass"
          :title="scoreInfo.tooltip"
        >
          <Sparkles class="h-3 w-3" :stroke-width="1.75" />
          <span>{{ scoreInfo.label }}</span>
        </span>
      </div>

      <!-- Dauer-Badge -->
      <div
        v-if="durationLabel"
        class="pointer-events-none absolute right-2"
        :class="thumbUrls.length > 1 ? 'bottom-3.5' : 'bottom-2'"
      >
        <span class="badge badge-neutral badge-xs font-mono shadow-sm">{{ durationLabel }}</span>
      </div>

      <!-- Scrub-Indikatorleiste -->
      <div
        v-if="thumbUrls.length > 1"
        class="pointer-events-none absolute inset-x-0 bottom-0 flex gap-1 bg-gradient-to-t from-base-300/90 to-transparent px-2 pt-3 pb-1.5"
        aria-hidden="true"
      >
        <span
          v-for="(_, idx) in thumbUrls"
          :key="idx"
          class="h-1 flex-1 rounded-full transition-colors"
          :class="idx === activeThumbIndex ? 'bg-primary' : 'bg-base-content/35'"
        ></span>
      </div>
    </figure>

    <!-- Karteninhalt -->
    <div class="card-body gap-2.5 p-3.5">
      <!-- Dateiname & Metadatenzeile -->
      <div class="min-w-0 space-y-0.5">
        <h3 class="truncate text-sm font-semibold text-base-content" :title="clip.sourcePath">
          {{ fileName }}
        </h3>
        <p v-if="metadataLine" class="truncate text-xs text-base-content/75" :title="metadataLine">
          {{ metadataLine }}
        </p>
        <p v-else class="text-xs text-base-content/75">{{ t('review.card.noCaptureMetadata') }}</p>
      </div>

      <!-- Technische Badges -->
      <div class="flex flex-wrap items-center gap-1.5">
        <span v-if="resolutionFpsLabel" class="badge badge-soft badge-xs">
          {{ resolutionFpsLabel }}
        </span>
        <span
          v-if="isHdr"
          class="badge badge-soft badge-accent badge-xs"
          :title="t('review.card.hdrTooltip')"
        >
          HDR
        </span>
        <span
          v-if="isPortrait"
          class="badge badge-soft badge-warning badge-xs"
          :title="t('review.card.portraitTooltip')"
        >
          {{ t('review.card.portraitBadge') }}
        </span>
        <span
          v-if="hasSpeech"
          class="badge badge-soft badge-info badge-xs gap-1"
          :title="t('review.card.speechTooltip')"
        >
          <Volume2 class="h-3 w-3 shrink-0" :stroke-width="1.75" />
          <span>{{ t('review.card.speechBadge') }}</span>
        </span>
        <span
          v-if="hasEndClick"
          class="badge badge-soft badge-warning badge-xs gap-1"
          :title="t('review.card.endClickTooltip')"
        >
          <AlertTriangle class="h-3 w-3 shrink-0" :stroke-width="1.75" />
          <span>{{ t('review.card.endClickBadge') }}</span>
        </span>
      </div>

      <!-- Ablehnungsgründe & Probe-Fehler -->
      <div
        v-if="rejectionBadges.length > 0 || clip.probeError"
        class="flex flex-wrap items-center gap-1.5"
      >
        <span
          v-for="(badge, idx) in rejectionBadges"
          :key="`${badge.reason}-${idx}`"
          class="badge badge-soft badge-error badge-xs gap-1"
          :title="badge.tooltip"
        >
          <AlertTriangle class="h-3 w-3 shrink-0" :stroke-width="1.75" />
          <span>{{ badge.label }}</span>
        </span>
        <span
          v-if="clip.probeError"
          class="badge badge-outline badge-error badge-xs max-w-full gap-1 truncate"
          :title="translateBackendText(clip.probeError)"
        >
          <AlertTriangle class="h-3 w-3 shrink-0" :stroke-width="1.75" />
          <span class="truncate">{{ translateBackendText(clip.probeError) }}</span>
        </span>
      </div>

      <!-- Transkript-Editor -->
      <div v-if="hasTranscript" class="space-y-1.5">
        <button
          type="button"
          class="btn btn-xs gap-1.5"
          :class="showTranscript ? 'btn-primary btn-soft' : 'btn-ghost'"
          :aria-expanded="showTranscript"
          @click="showTranscript = !showTranscript"
        >
          <Captions class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
          <span>{{ t('review.card.transcriptCount', { count: transcriptSegments.length }) }}</span>
        </button>

        <div
          v-if="showTranscript"
          class="studio-scroll max-h-40 space-y-1.5 overflow-y-auto rounded-field border border-base-content/10 bg-base-100/60 p-2"
        >
          <div
            v-for="seg in transcriptSegments"
            :key="seg.id"
            class="flex items-start gap-2 text-xs leading-snug"
          >
            <span class="shrink-0 pt-0.5 font-mono text-[11px] text-base-content/60 tabular-nums">
              {{ formatTimestamp(seg.startSecs) }}
            </span>
            <div class="min-w-0 flex-1">
              <span
                class="break-words"
                :class="seg.excluded ? 'text-base-content/45 line-through' : 'text-base-content/90'"
              >
                {{ seg.text }}
              </span>
              <span
                v-if="hasFillerWord(seg)"
                class="badge badge-warning badge-soft badge-xs ml-1.5 align-middle"
              >
                {{ t('review.card.fillerWord') }}
              </span>
            </div>
            <button
              type="button"
              class="btn btn-xs btn-ghost btn-square shrink-0"
              :disabled="disabled"
              :title="
                seg.excluded ? t('review.card.includeSegment') : t('review.card.excludeSegment')
              "
              :aria-label="
                seg.excluded ? t('review.card.includeSegment') : t('review.card.excludeSegment')
              "
              @click="toggleSegment(seg)"
            >
              <Eye
                v-if="seg.excluded"
                class="h-3.5 w-3.5 text-base-content/70"
                :stroke-width="1.75"
              />
              <EyeOff v-else class="h-3.5 w-3.5 text-base-content/70" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </div>

      <!-- Aktionen -->
      <div class="card-actions mt-auto justify-end gap-1.5 pt-1">
        <button
          type="button"
          class="btn btn-xs gap-1"
          :class="clip.decision === 'favorite' ? 'btn-warning' : 'btn-soft'"
          :disabled="disabled || clip.decision === 'favorite'"
          @click="decide('favorite')"
        >
          <Star class="h-3.5 w-3.5" :stroke-width="1.75" />
          <span>{{ t('review.card.favorite') }}</span>
        </button>
        <button
          type="button"
          class="btn btn-xs gap-1"
          :class="clip.decision === 'keep' ? 'btn-success' : 'btn-soft'"
          :disabled="disabled || clip.decision === 'keep'"
          @click="decide('keep')"
        >
          <Check class="h-3.5 w-3.5" :stroke-width="1.75" />
          <span>{{
            clip.decision === 'rejected' ? t('review.card.restore') : t('review.card.keep')
          }}</span>
        </button>
        <button
          type="button"
          class="btn btn-xs gap-1"
          :class="clip.decision === 'rejected' ? 'btn-error' : 'btn-soft'"
          :disabled="disabled || clip.decision === 'rejected'"
          @click="decide('rejected')"
        >
          <X class="h-3.5 w-3.5" :stroke-width="1.75" />
          <span>{{ t('review.card.reject') }}</span>
        </button>
      </div>
    </div>
  </article>
</template>
