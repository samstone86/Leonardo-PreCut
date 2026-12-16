<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, type Component } from 'vue';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Film,
  FolderInput,
  Globe,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Share,
  SlidersHorizontal,
  X,
} from 'lucide-vue-next';
import { useI18n } from './i18n';
import { useProjectStore } from '@/stores/projectStore';
import type { AppTab } from '@/types/project';
import ImportView from '@/views/ImportView.vue';
import ReviewView from '@/views/ReviewView.vue';
import RulesView from '@/views/RulesView.vue';
import TimelineView from '@/views/TimelineView.vue';
import ExportView from '@/views/ExportView.vue';
import logoUrl from '@/assets/logo.png';

const { t, locale, availableLocales, setLocale, translateBackendText } = useI18n();
const store = useProjectStore();
const licenseModalRef = ref<HTMLDialogElement | null>(null);
const sidecarWarningDismissed = ref<boolean>(false);
const sidebarCollapsed = ref<boolean>(false);

interface NavStep {
  id: AppTab;
  label: string;
  icon: Component;
}

const steps = computed<NavStep[]>(() => [
  { id: 'import', label: t('nav.import'), icon: FolderInput },
  { id: 'review', label: t('nav.review'), icon: LayoutGrid },
  { id: 'rules', label: t('nav.rules'), icon: SlidersHorizontal },
  { id: 'timeline', label: t('nav.timeline'), icon: Film },
  { id: 'export', label: t('nav.export'), icon: Share },
]);

const stepCompleted = computed<Record<AppTab, boolean>>(() => {
  const importReady =
    store.hasProject &&
    store.totalClipCount > 0 &&
    store.probedClipCount > 0 &&
    store.pendingAnalysisCount === 0;
  const reviewReady = importReady && store.activeClipCount > 0;
  const rulesReady = store.hasProject && store.hasCutPlan;
  return {
    import: importReady,
    review: reviewReady,
    rules: rulesReady,
    timeline: rulesReady,
    export: false,
  };
});

const showSidecarWarning = computed<boolean>(
  () =>
    store.appInfoLoaded &&
    store.isTauri &&
    !store.appInfo.sidecarAvailable &&
    !sidecarWarningDismissed.value,
);

const hasTopNotifications = computed<boolean>(
  () =>
    showSidecarWarning.value ||
    Boolean(store.errorMessage) ||
    Boolean(store.statusMessage) ||
    store.isBusy,
);

const timelineEntryCount = computed<number>(() => store.project?.lastCutPlan?.entries.length ?? 0);

const JOB_TYPE_LABEL_KEYS: Record<string, string> = {
  probing: 'common.jobs.probing',
  analysis: 'common.jobs.analysis',
  proxies: 'common.jobs.proxies',
  whisper: 'common.jobs.whisper',
  'whisper-model': 'common.jobs.whisperModel',
};

const progressLabel = computed<string>(() => {
  const jobType = store.progress?.jobType;
  if (jobType && jobType in JOB_TYPE_LABEL_KEYS) {
    return t(JOB_TYPE_LABEL_KEYS[jobType]);
  }
  if (store.busyLabel) {
    return translateBackendText(store.busyLabel);
  }
  if (jobType) {
    return translateBackendText(jobType);
  }
  return t('common.processing');
});

const progressPercent = computed<number>(() => {
  const p = store.progress;
  if (!p || p.total <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((p.done / p.total) * 100));
});

function handleLocaleChange(event: Event): void {
  const target = event.target as HTMLSelectElement | null;
  if (target?.value) {
    setLocale(target.value);
  }
}

function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value;
}

function openLicenseModal(): void {
  licenseModalRef.value?.showModal();
}

onMounted(() => {
  void store.init();
});

onUnmounted(() => {
  store.dispose();
});
</script>

<template>
  <div data-theme="leonardo-dark" class="studio-bg flex h-screen overflow-hidden text-base-content">
    <!-- Welcome Studio Shell (kein Projekt geöffnet, ohne Sidebar) -->
    <div
      v-if="!store.hasProject"
      class="studio-scroll relative flex h-full min-w-0 flex-1 flex-col overflow-y-auto"
    >
      <!-- Minimaler Floating-Status-Chip oben rechts -->
      <div class="pointer-events-none sticky top-0 z-20 flex justify-end px-4 pt-4">
        <div
          class="glass-panel-strong pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5 text-xs"
        >
          <span v-if="!store.isTauri" class="badge badge-soft badge-warning badge-xs">
            {{ t('common.browserMode') }}
          </span>
          <span
            class="inline-flex items-center gap-1.5"
            :class="store.appInfo.sidecarAvailable ? 'text-success' : 'text-warning'"
            :title="
              store.appInfo.sidecarAvailable
                ? t('common.ffmpegReady')
                : t('common.ffmpegNotDetected')
            "
          >
            <CheckCircle2
              v-if="store.appInfo.sidecarAvailable"
              class="h-3.5 w-3.5 shrink-0"
              :stroke-width="1.75"
            />
            <AlertTriangle v-else class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
            <span class="hidden sm:inline">
              {{
                store.appInfo.sidecarAvailable
                  ? t('common.ffmpegReady')
                  : t('common.ffmpegNotDetected')
              }}
            </span>
          </span>
          <span class="h-3 w-px bg-base-content/15" aria-hidden="true" />
          <button
            type="button"
            class="inline-flex items-center gap-1 text-base-content/75 transition-colors hover:text-base-content"
            :title="t('common.licenseTitle')"
            @click="openLicenseModal"
          >
            <Scale class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
            <span>{{ t('common.license') }}</span>
          </button>
          <span class="h-3 w-px bg-base-content/15" aria-hidden="true" />
          <label class="inline-flex items-center gap-1.5 text-base-content/75">
            <Globe class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" aria-hidden="true" />
            <select
              class="select select-xs lang-select h-6 min-h-0 rounded-md border-0 bg-transparent px-1.5 text-xs font-medium text-base-content/90 shadow-none"
              :value="locale"
              :aria-label="t('common.language')"
              @change="handleLocaleChange"
            >
              <option v-for="loc in availableLocales" :key="loc.code" :value="loc.code">
                {{ loc.name }}
              </option>
            </select>
          </label>
        </div>
      </div>

      <!-- Benachrichtigungen & Fortschritt im Welcome-Modus -->
      <div v-if="hasTopNotifications" class="mx-auto w-full max-w-4xl space-y-2 px-4 pt-3">
        <div
          v-if="showSidecarWarning"
          role="alert"
          class="glass-panel-strong flex flex-wrap items-center justify-between gap-3 rounded-xl border-warning/35 px-3.5 py-2.5 text-sm"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            <AlertTriangle class="h-4 w-4 shrink-0 text-warning" :stroke-width="1.75" />
            <span class="text-base-content/90">
              {{ t('common.sidecarWarningShort') }}
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <button type="button" class="btn btn-xs btn-outline" @click="openLicenseModal">
              {{ t('common.notes') }}
            </button>
            <button
              type="button"
              class="btn btn-xs btn-ghost btn-square"
              :aria-label="t('common.closeWarning')"
              @click="sidecarWarningDismissed = true"
            >
              <X class="h-3.5 w-3.5" :stroke-width="1.75" />
            </button>
          </div>
        </div>

        <div
          v-if="store.errorMessage"
          role="alert"
          class="glass-panel-strong flex items-center justify-between gap-3 rounded-xl border-error/40 px-3.5 py-2.5 text-sm"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            <AlertCircle class="h-4 w-4 shrink-0 text-error" :stroke-width="1.75" />
            <span class="text-base-content/95">{{ translateBackendText(store.errorMessage) }}</span>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-ghost btn-square shrink-0"
            :aria-label="t('common.closeError')"
            @click="store.clearError()"
          >
            <X class="h-3.5 w-3.5" :stroke-width="1.75" />
          </button>
        </div>

        <div
          v-if="store.statusMessage"
          role="alert"
          class="glass-panel-strong flex items-center justify-between gap-3 rounded-xl border-success/40 px-3.5 py-2.5 text-sm"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2.5">
            <CheckCircle2 class="h-4 w-4 shrink-0 text-success" :stroke-width="1.75" />
            <span class="text-base-content/95">
              {{ translateBackendText(store.statusMessage) }}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-xs btn-ghost btn-square shrink-0"
            :aria-label="t('common.closeStatus')"
            @click="store.clearStatus()"
          >
            <X class="h-3.5 w-3.5" :stroke-width="1.75" />
          </button>
        </div>

        <div
          v-if="store.isBusy"
          class="glass-panel-strong flex flex-col gap-2.5 rounded-xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          aria-live="polite"
        >
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="truncate font-medium text-base-content">{{ progressLabel }}</span>
              <span
                v-if="store.progress && store.progress.total > 0"
                class="shrink-0 text-base-content/70"
              >
                {{
                  t('common.progressCount', {
                    done: store.progress.done,
                    total: store.progress.total,
                    percent: progressPercent,
                  })
                }}
              </span>
            </div>
            <progress
              class="progress progress-primary h-1.5 w-full"
              :value="store.progress && store.progress.total > 0 ? store.progress.done : undefined"
              :max="store.progress && store.progress.total > 0 ? store.progress.total : 100"
            ></progress>
            <p v-if="store.progress?.currentFile" class="truncate text-xs text-base-content/65">
              {{ translateBackendText(store.progress.currentFile) }}
            </p>
          </div>
          <button
            v-if="store.progress !== null"
            type="button"
            class="btn btn-xs btn-outline shrink-0"
            :disabled="store.isCancelling"
            @click="store.cancelJob()"
          >
            {{ store.isCancelling ? t('common.cancelling') : t('common.cancel') }}
          </button>
        </div>
      </div>

      <main class="flex flex-1 flex-col">
        <ImportView />
      </main>
    </div>

    <!-- Pro-Studio Desktop Shell (Projekt geöffnet) -->
    <template v-else>
      <!-- Einklappbare Studio-Sidebar links -->
      <aside
        class="glass-panel-strong flex shrink-0 flex-col border-r border-base-content/10 transition-[width] duration-200"
        :class="sidebarCollapsed ? 'w-[72px]' : 'w-60'"
        :aria-label="t('nav.studioNavigation')"
      >
        <!-- Sidebar-Kopf: Logo, Brand, Collapse-Toggle, Projekt-Pill -->
        <div class="border-b border-base-content/10 p-3">
          <div
            class="flex items-center gap-2.5"
            :class="sidebarCollapsed ? 'flex-col justify-center' : 'justify-between'"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <img
                :src="logoUrl"
                :alt="t('common.appName')"
                class="glow-primary h-9 w-9 shrink-0 rounded-xl object-cover shadow-md"
              />
              <span
                v-if="!sidebarCollapsed"
                class="truncate text-sm font-semibold tracking-tight text-base-content"
              >
                {{ t('common.appName') }}
              </span>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-xs btn-square shrink-0 text-base-content/70 hover:text-base-content"
              :title="sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')"
              :aria-label="sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')"
              :aria-expanded="!sidebarCollapsed"
              @click="toggleSidebar"
            >
              <PanelLeftOpen v-if="sidebarCollapsed" class="h-4 w-4" :stroke-width="1.75" />
              <PanelLeftClose v-else class="h-4 w-4" :stroke-width="1.75" />
            </button>
          </div>

          <div
            v-if="!sidebarCollapsed && store.project"
            class="mt-3 flex items-center gap-2 rounded-lg border border-base-content/10 bg-base-100/50 px-2.5 py-1.5"
            :title="store.project.name"
          >
            <span class="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
            <span class="truncate text-xs font-medium text-base-content/85">
              {{ store.project.name }}
            </span>
          </div>
        </div>

        <!-- 5 vertikale Workflow-Schritte -->
        <nav
          class="studio-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5"
          :aria-label="t('nav.workflow')"
        >
          <button
            v-for="step in steps"
            :key="step.id"
            type="button"
            class="relative flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-all"
            :class="[
              sidebarCollapsed ? 'justify-center px-2' : 'justify-between',
              store.activeTab === step.id
                ? 'glass-panel glow-accent border-accent/50 font-semibold text-accent'
                : 'border-transparent text-base-content/75 hover:border-base-content/10 hover:bg-base-300/35 hover:text-base-content',
            ]"
            :aria-current="store.activeTab === step.id ? 'step' : undefined"
            :title="sidebarCollapsed ? step.label : undefined"
            @click="store.setActiveTab(step.id)"
          >
            <span
              v-if="store.activeTab === step.id"
              class="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent"
              aria-hidden="true"
            />
            <span class="flex min-w-0 items-center gap-2.5">
              <component
                :is="step.icon"
                class="h-4.5 w-4.5 shrink-0"
                :class="
                  store.activeTab === step.id
                    ? 'text-accent'
                    : stepCompleted[step.id]
                      ? 'text-primary'
                      : 'text-base-content/70'
                "
                :stroke-width="1.75"
              />
              <span v-if="!sidebarCollapsed" class="truncate">{{ step.label }}</span>
            </span>

            <span v-if="!sidebarCollapsed" class="flex shrink-0 items-center gap-1.5">
              <span
                v-if="step.id === 'review' && store.totalClipCount > 0"
                class="badge badge-xs badge-soft"
              >
                {{ store.totalClipCount }}
              </span>
              <span
                v-else-if="step.id === 'timeline' && store.hasCutPlan"
                class="badge badge-xs badge-soft badge-primary"
              >
                {{ timelineEntryCount }}
              </span>
              <CheckCircle2
                v-if="stepCompleted[step.id] && store.activeTab !== step.id"
                class="h-3.5 w-3.5 shrink-0 text-primary"
                :stroke-width="1.75"
              />
            </span>
          </button>
        </nav>

        <!-- Sidebar-Footer: FFmpeg-Status, Sprache, Lizenz, Version -->
        <div class="space-y-2 border-t border-base-content/10 p-2.5 text-xs">
          <div
            v-if="!store.isTauri && !sidebarCollapsed"
            class="badge badge-soft badge-warning badge-xs w-full justify-center py-2"
          >
            {{ t('common.browserMode') }}
          </div>

          <div
            class="flex items-center gap-2 rounded-lg border border-base-content/10 bg-base-100/45 px-2.5 py-1.5"
            :class="sidebarCollapsed ? 'justify-center px-1.5' : ''"
            :title="
              store.appInfo.sidecarAvailable
                ? t('common.ffmpegReady')
                : t('common.ffmpegNotDetected')
            "
          >
            <CheckCircle2
              v-if="store.appInfo.sidecarAvailable"
              class="h-3.5 w-3.5 shrink-0 text-success"
              :stroke-width="1.75"
            />
            <AlertTriangle v-else class="h-3.5 w-3.5 shrink-0 text-warning" :stroke-width="1.75" />
            <span
              v-if="!sidebarCollapsed"
              class="truncate"
              :class="store.appInfo.sidecarAvailable ? 'text-base-content/85' : 'text-warning'"
            >
              {{
                store.appInfo.sidecarAvailable ? t('common.ffmpegReady') : t('common.ffmpegMissing')
              }}
            </span>
          </div>

          <div
            class="flex items-center gap-1.5 rounded-lg border border-base-content/10 bg-base-100/45 px-2 py-1 focus-within:border-primary/50"
            :class="sidebarCollapsed ? 'flex-col justify-center gap-1 px-1 py-1.5' : ''"
            :title="t('common.language')"
          >
            <Globe
              class="h-3.5 w-3.5 shrink-0 text-base-content/70"
              :stroke-width="1.75"
              aria-hidden="true"
            />
            <select
              class="select select-xs lang-select h-6 min-h-0 w-full rounded-md border-0 bg-transparent text-xs text-base-content/90 shadow-none"
              :class="sidebarCollapsed ? 'px-0.5 text-[10px]' : 'flex-1 px-1'"
              :value="locale"
              :aria-label="t('common.language')"
              @change="handleLocaleChange"
            >
              <option v-for="loc in availableLocales" :key="loc.code" :value="loc.code">
                {{ sidebarCollapsed ? loc.code.toUpperCase() : loc.name }}
              </option>
            </select>
          </div>

          <div
            class="flex items-center gap-1.5"
            :class="sidebarCollapsed ? 'flex-col' : 'justify-between px-1'"
          >
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-base-content/70 transition-colors hover:bg-base-300/40 hover:text-base-content"
              :title="t('common.licenseTitle')"
              @click="openLicenseModal"
            >
              <Scale class="h-3.5 w-3.5 shrink-0" :stroke-width="1.75" />
              <span v-if="!sidebarCollapsed">{{ t('common.lgplLicense') }}</span>
            </button>
            <span
              class="text-[11px] text-base-content/55"
              :title="t('common.version', { version: store.appInfo.version })"
            >
              v{{ store.appInfo.version }}
            </span>
          </div>
        </div>
      </aside>

      <!-- Rechter Haupt-Workspace -->
      <div class="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <!-- Kompakter Floating-Benachrichtigungs- & Fortschrittsstreifen -->
        <div
          v-if="hasTopNotifications"
          class="shrink-0 space-y-2 border-b border-base-content/10 px-4 py-2.5"
        >
          <div
            v-if="showSidecarWarning"
            role="alert"
            class="glass-panel-strong flex flex-wrap items-center justify-between gap-3 rounded-xl border-warning/35 px-3.5 py-2 text-sm"
          >
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <AlertTriangle class="h-4 w-4 shrink-0 text-warning" :stroke-width="1.75" />
              <span class="text-base-content/90">
                {{ t('common.sidecarWarningFull') }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <button type="button" class="btn btn-xs btn-outline" @click="openLicenseModal">
                {{ t('common.ffmpegNotes') }}
              </button>
              <button
                type="button"
                class="btn btn-xs btn-ghost btn-square"
                :aria-label="t('common.closeWarning')"
                @click="sidecarWarningDismissed = true"
              >
                <X class="h-3.5 w-3.5" :stroke-width="1.75" />
              </button>
            </div>
          </div>

          <div
            v-if="store.errorMessage"
            role="alert"
            class="glass-panel-strong flex items-center justify-between gap-3 rounded-xl border-error/40 px-3.5 py-2 text-sm"
          >
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <AlertCircle class="h-4 w-4 shrink-0 text-error" :stroke-width="1.75" />
              <span class="text-base-content/95">
                {{ translateBackendText(store.errorMessage) }}
              </span>
            </div>
            <button
              type="button"
              class="btn btn-xs btn-ghost btn-square shrink-0"
              :aria-label="t('common.closeError')"
              @click="store.clearError()"
            >
              <X class="h-3.5 w-3.5" :stroke-width="1.75" />
            </button>
          </div>

          <div
            v-if="store.statusMessage"
            role="alert"
            class="glass-panel-strong flex items-center justify-between gap-3 rounded-xl border-success/40 px-3.5 py-2 text-sm"
          >
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <CheckCircle2 class="h-4 w-4 shrink-0 text-success" :stroke-width="1.75" />
              <span class="text-base-content/95">
                {{ translateBackendText(store.statusMessage) }}
              </span>
            </div>
            <button
              type="button"
              class="btn btn-xs btn-ghost btn-square shrink-0"
              :aria-label="t('common.closeStatus')"
              @click="store.clearStatus()"
            >
              <X class="h-3.5 w-3.5" :stroke-width="1.75" />
            </button>
          </div>

          <div
            v-if="store.isBusy"
            class="glass-panel-strong flex flex-col gap-2.5 rounded-xl px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            aria-live="polite"
          >
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="truncate font-medium text-base-content">{{ progressLabel }}</span>
                <span
                  v-if="store.progress && store.progress.total > 0"
                  class="shrink-0 text-base-content/70"
                >
                  {{
                    t('common.progressCount', {
                      done: store.progress.done,
                      total: store.progress.total,
                      percent: progressPercent,
                    })
                  }}
                </span>
              </div>
              <progress
                class="progress progress-primary h-1.5 w-full"
                :value="
                  store.progress && store.progress.total > 0 ? store.progress.done : undefined
                "
                :max="store.progress && store.progress.total > 0 ? store.progress.total : 100"
              ></progress>
              <p v-if="store.progress?.currentFile" class="truncate text-xs text-base-content/65">
                {{ translateBackendText(store.progress.currentFile) }}
              </p>
            </div>
            <button
              v-if="store.progress !== null"
              type="button"
              class="btn btn-xs btn-outline shrink-0"
              :disabled="store.isCancelling"
              @click="store.cancelJob()"
            >
              {{ store.isCancelling ? t('common.cancelling') : t('common.cancel') }}
            </button>
          </div>
        </div>

        <!-- View-Host: 100vh NLE-Workspace für Timeline, scrollbarer Studio-Host für übrige Ansichten -->
        <main
          v-if="store.activeTab === 'timeline'"
          class="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <TimelineView />
        </main>
        <main v-else class="studio-scroll min-h-0 flex-1 overflow-y-auto">
          <div class="mx-auto w-full max-w-6xl px-5 py-6">
            <ImportView v-if="store.activeTab === 'import'" />
            <ReviewView v-else-if="store.activeTab === 'review'" />
            <RulesView v-else-if="store.activeTab === 'rules'" />
            <ExportView v-else />
          </div>
        </main>
      </div>
    </template>

    <!-- FFmpeg LGPL Lizenz-Modal -->
    <dialog id="ffmpeg_license_modal" ref="licenseModalRef" class="modal">
      <div class="modal-box glass-panel-strong">
        <div class="flex items-center gap-2.5">
          <Scale class="h-5 w-5 shrink-0 text-primary" :stroke-width="1.75" />
          <h3 class="text-lg font-bold">{{ t('common.licenseTitle') }}</h3>
        </div>
        <p class="py-4 text-sm leading-relaxed text-base-content/80">
          {{ translateBackendText(store.appInfo.ffmpegLicenseNotice) }}
        </p>
        <div class="modal-action">
          <form method="dialog">
            <button type="submit" class="btn btn-sm">{{ t('common.close') }}</button>
          </form>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop">
        <button type="submit">{{ t('common.close') }}</button>
      </form>
    </dialog>
  </div>
</template>
