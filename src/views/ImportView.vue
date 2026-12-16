<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileCode2,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Save,
  Sparkles,
} from 'lucide-vue-next';
import logoUrl from '@/assets/logo.png';
import { useI18n } from '@/i18n';
import { useProjectStore } from '@/stores/projectStore';
import {
  formatIpcError,
  pickFcpxmlFile,
  pickFolder,
  pickFolders,
  pickProjectFile,
} from '@/services/tauri';

const { t } = useI18n();
const store = useProjectStore();

const newProjectName = ref('');
const newProjectDir = ref('');
const openProjectDir = ref('');

const importSources = computed(() => store.project?.importSources ?? []);
const activeClipsCount = computed(
  () => store.project?.clips.filter((clip) => clip.decision !== 'rejected').length ?? 0,
);
const isImportStepReady = computed(
  () =>
    store.hasProject &&
    store.totalClipCount > 0 &&
    store.probedClipCount > 0 &&
    store.pendingAnalysisCount === 0 &&
    !store.isBusy,
);

type PrimaryAction = 'import' | 'probe' | 'analyze' | 'next' | 'none';

const primaryAction = computed<PrimaryAction>(() => {
  if (!store.project) {
    return 'none';
  }
  if (store.project.clips.length === 0) {
    return 'import';
  }
  if (store.unprobedClipCount > 0) {
    return 'probe';
  }
  if (store.probedClipCount > 0 && store.pendingAnalysisCount > 0) {
    return 'analyze';
  }
  return 'next';
});

function getFileName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

async function browseNewProjectDir(): Promise<void> {
  store.clearError();
  store.clearStatus();
  try {
    const selected = await pickFolder(t('welcome.pickNewProjectDirTitle'));
    if (selected) {
      newProjectDir.value = selected;
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleCreateProject(): Promise<void> {
  store.clearStatus();
  const ok = await store.createProject(newProjectName.value, newProjectDir.value);
  if (ok) {
    newProjectName.value = '';
    newProjectDir.value = '';
  }
}

const previewProjectFileName = computed(() => {
  const slug = newProjectName.value
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  return slug ? `project-${slug}.json` : t('welcome.projectFilePreviewPlaceholder');
});

async function browseOpenProjectFile(): Promise<void> {
  store.clearError();
  store.clearStatus();
  try {
    const selected = await pickProjectFile();
    if (selected) {
      openProjectDir.value = selected;
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleOpenProject(): Promise<void> {
  store.clearStatus();
  await store.openProject(openProjectDir.value);
}

async function handleImportFcpxml(): Promise<void> {
  store.clearError();
  store.clearStatus();
  try {
    const selected = await pickFcpxmlFile();
    if (selected) {
      await store.importFcpxml(selected);
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleImportFolders(): Promise<void> {
  store.clearError();
  store.clearStatus();
  try {
    const selected = await pickFolders(t('import.pickImportFoldersTitle'));
    if (selected.length > 0) {
      await store.importFolders(selected);
    }
  } catch (err) {
    store.setError(formatIpcError(err));
  }
}

async function handleProbeMissingClips(): Promise<void> {
  store.clearStatus();
  await store.probeMissingClips();
}

async function handleAnalyzeClips(): Promise<void> {
  store.clearStatus();
  await store.analyzeClips();
}
</script>

<template>
  <!-- Welcome Studio Mode (kein Projekt geöffnet) -->
  <div
    v-if="!store.project"
    class="mx-auto flex min-h-full max-w-4xl flex-col justify-center gap-8 px-6 py-10"
  >
    <div v-if="!store.isTauri" role="alert" class="alert alert-info alert-soft sm:alert-horizontal">
      <span>
        {{ t('common.browserPreviewBanner') }}
      </span>
    </div>

    <!-- Hero Header -->
    <header class="flex flex-col items-center gap-4 text-center">
      <img
        :src="logoUrl"
        :alt="t('common.appName')"
        class="h-16 w-16 rounded-2xl object-cover glow-primary"
      />
      <div class="space-y-1.5">
        <h1 class="text-3xl font-bold tracking-tight text-base-content">
          {{ t('common.appName') }}
        </h1>
        <p class="text-sm text-base-content/75">
          {{ t('welcome.subtitle') }}
        </p>
      </div>
    </header>

    <!-- Zwei balancierte Projekt-Karten -->
    <section class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <!-- Neues Projekt anlegen -->
      <div class="card glass-panel">
        <div class="card-body">
          <h2 class="card-title text-lg">
            <FolderPlus class="h-5 w-5 text-primary shrink-0" :stroke-width="1.75" />
            <span>{{ t('welcome.createProjectTitle') }}</span>
          </h2>
          <p class="grow-0 text-sm text-base-content/75">
            {{ t('welcome.createProjectDesc', { fileName: previewProjectFileName }) }}
          </p>

          <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleCreateProject">
            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">{{ t('welcome.projectNameLabel') }}</legend>
              <input
                v-model="newProjectName"
                type="text"
                class="input w-full"
                :placeholder="t('welcome.projectNamePlaceholder')"
                :disabled="store.isBusy"
                required
              />
            </fieldset>

            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">{{ t('welcome.projectDirLabel') }}</legend>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model="newProjectDir"
                  type="text"
                  class="input w-full"
                  :placeholder="t('welcome.projectDirPlaceholder')"
                  :disabled="store.isBusy"
                  required
                />
                <button
                  type="button"
                  class="btn btn-outline shrink-0"
                  :disabled="store.isBusy"
                  @click="browseNewProjectDir"
                >
                  {{ t('welcome.chooseFolder') }}
                </button>
              </div>
              <p class="text-xs text-base-content/70">{{ t('welcome.projectDirHint') }}</p>
            </fieldset>

            <div class="card-actions mt-auto justify-end pt-3">
              <button
                type="submit"
                class="btn btn-studio-primary glow-primary"
                :disabled="store.isBusy"
              >
                <FolderPlus class="h-4 w-4" :stroke-width="1.75" />
                <span>{{ t('welcome.createProjectAction') }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Bestehendes Projekt öffnen -->
      <div class="card glass-panel">
        <div class="card-body">
          <h2 class="card-title text-lg">
            <FolderOpen class="h-5 w-5 text-secondary shrink-0" :stroke-width="1.75" />
            <span>{{ t('welcome.openProjectTitle') }}</span>
          </h2>
          <p class="grow-0 text-sm text-base-content/75">
            {{ t('welcome.openProjectDesc') }}
          </p>

          <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleOpenProject">
            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">{{ t('welcome.openProjectPathLabel') }}</legend>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model="openProjectDir"
                  type="text"
                  class="input w-full"
                  :placeholder="t('welcome.openProjectPathPlaceholder')"
                  :disabled="store.isBusy"
                  required
                />
                <button
                  type="button"
                  class="btn btn-outline shrink-0"
                  :disabled="store.isBusy"
                  @click="browseOpenProjectFile"
                >
                  {{ t('welcome.chooseFile') }}
                </button>
              </div>
              <p class="text-xs text-base-content/70">
                {{ t('welcome.openProjectHint') }}
              </p>
            </fieldset>

            <div class="card-actions mt-auto justify-end pt-3">
              <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                <FolderOpen class="h-4 w-4" :stroke-width="1.75" />
                <span>{{ t('welcome.openProjectAction') }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  </div>

  <!-- Active Project Mode -->
  <div v-else class="space-y-5 p-6">
    <div v-if="!store.isTauri" role="alert" class="alert alert-info alert-soft sm:alert-horizontal">
      <span>
        {{ t('common.browserPreviewBanner') }}
      </span>
    </div>

    <!-- Active Project Hero -->
    <section class="card glass-panel-strong">
      <div class="card-body space-y-4">
        <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div class="min-w-0 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="card-title text-xl tracking-tight">{{ store.project.name }}</h2>
              <span class="badge badge-soft badge-sm">
                {{ t('import.schemaVersion', { version: store.project.schemaVersion }) }}
              </span>
            </div>
            <p class="min-w-0 break-all font-mono text-xs text-base-content/75">
              {{ store.project.projectDir }}
            </p>
            <div class="flex flex-wrap items-center gap-2 pt-0.5">
              <span class="badge badge-soft badge-primary">
                {{
                  t('import.clipsSummary', {
                    total: store.project.clips.length,
                    active: activeClipsCount,
                  })
                }}
              </span>
              <span
                v-if="store.probedClipCount > 0"
                class="badge badge-soft"
                :class="store.pendingAnalysisCount === 0 ? 'badge-success' : 'badge-info'"
              >
                {{
                  t('import.analyzedSummary', {
                    analyzed: store.analyzedClipCount,
                    probed: store.probedClipCount,
                  })
                }}
              </span>
              <span class="badge badge-soft">
                {{ t('import.sourcesSummary', { count: importSources.length }) }}
              </span>
            </div>
          </div>

          <!-- Aktionen: ein einzelner Primary CTA + Save -->
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              class="btn btn-sm btn-outline"
              :disabled="store.isBusy"
              @click="store.saveProject()"
            >
              <Save class="h-4 w-4" :stroke-width="1.75" />
              <span>{{ t('import.saveProject') }}</span>
            </button>

            <button
              v-if="primaryAction !== 'analyze' && store.probedClipCount > 0"
              type="button"
              class="btn btn-sm btn-outline"
              :disabled="store.isBusy"
              @click="handleAnalyzeClips"
            >
              <Sparkles class="h-4 w-4" :stroke-width="1.75" />
              <span>{{ t('import.analyzeClips') }}</span>
            </button>

            <button
              v-if="primaryAction === 'import'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.isBusy"
              @click="handleImportFolders"
            >
              <FolderInput class="h-4 w-4" :stroke-width="1.75" />
              <span>{{ t('import.importFolders') }}</span>
            </button>

            <button
              v-else-if="primaryAction === 'probe'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.isBusy"
              @click="handleProbeMissingClips"
            >
              <Download class="h-4 w-4" :stroke-width="1.75" />
              <span>{{ t('import.loadMetadata', { count: store.unprobedClipCount }) }}</span>
            </button>

            <button
              v-else-if="primaryAction === 'analyze'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.probedClipCount === 0 || store.isBusy"
              @click="handleAnalyzeClips"
            >
              <Sparkles class="h-4 w-4" :stroke-width="1.75" />
              <span>{{ t('import.analyzeClips') }}</span>
            </button>

            <button
              v-else-if="primaryAction === 'next'"
              type="button"
              class="btn btn-sm btn-studio-primary"
              :class="{ 'glow-primary': isImportStepReady }"
              @click="store.setActiveTab('review')"
            >
              <span>{{ t('import.nextToReview') }}</span>
              <ArrowRight class="h-4 w-4" :stroke-width="1.75" />
            </button>
          </div>
        </div>

        <!-- Importierte Quellen -->
        <div v-if="importSources.length > 0" class="space-y-2">
          <h3 class="text-xs font-semibold uppercase tracking-wide text-base-content/75">
            {{ t('import.importedSources') }}
          </h3>
          <ul class="list rounded-box border border-base-content/10 bg-base-100/50">
            <li
              v-for="(source, idx) in importSources"
              :key="`${source.type}-${source.path}-${idx}`"
              class="list-row items-center py-2.5"
            >
              <div>
                <span
                  class="badge badge-soft badge-sm"
                  :class="source.type === 'fcpxml' ? 'badge-primary' : 'badge-info'"
                >
                  {{
                    source.type === 'fcpxml'
                      ? t('import.sourceTypeFcpxml')
                      : t('import.sourceTypeFolder')
                  }}
                </span>
              </div>
              <div class="min-w-0 break-all font-mono text-xs text-base-content/80">
                {{ source.path }}
              </div>
            </li>
          </ul>
        </div>
        <p v-else class="text-xs text-base-content/75">
          {{ t('import.noSourcesYet') }}
        </p>

        <!-- Fehlende Metadaten & Vorschaubilder nachladen -->
        <div
          v-if="store.unprobedClipCount > 0"
          role="alert"
          class="alert alert-info alert-soft sm:alert-horizontal"
        >
          <span>
            {{
              store.unprobedClipCount === 1
                ? t('import.missingMetadataSingle', { count: store.unprobedClipCount })
                : t('import.missingMetadataPlural', { count: store.unprobedClipCount })
            }}
          </span>
          <button
            type="button"
            class="btn btn-sm btn-secondary shrink-0"
            :disabled="store.isBusy"
            @click="handleProbeMissingClips"
          >
            <Download class="h-4 w-4" :stroke-width="1.75" />
            <span>{{ t('import.loadMetadataAndThumbs', { count: store.unprobedClipCount }) }}</span>
          </button>
        </div>

        <!-- Einklappbare Warnung bei übersprungenen/defekten Dateien -->
        <details
          v-if="store.probeErrorClips.length > 0"
          class="collapse collapse-arrow border border-warning/40 bg-warning/10"
        >
          <summary class="collapse-title flex items-center gap-2 text-sm font-medium text-warning">
            <AlertTriangle class="h-4 w-4 shrink-0" :stroke-width="1.75" />
            <span>
              {{
                store.probeErrorClips.length === 1
                  ? t('import.probeErrorSingle', { count: store.probeErrorClips.length })
                  : t('import.probeErrorPlural', { count: store.probeErrorClips.length })
              }}
            </span>
          </summary>
          <div class="collapse-content">
            <ul class="list rounded-box border border-base-content/10 bg-base-100/60">
              <li
                v-for="clip in store.probeErrorClips"
                :key="clip.id"
                class="list-row flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="min-w-0">
                  <div class="truncate text-sm font-medium" :title="clip.sourcePath">
                    {{ getFileName(clip.sourcePath) }}
                  </div>
                  <div class="truncate font-mono text-xs text-base-content/75">
                    {{ clip.sourcePath }}
                  </div>
                </div>
                <div class="text-xs text-warning sm:max-w-md sm:text-right">
                  {{ clip.probeError }}
                </div>
              </li>
            </ul>
          </div>
        </details>
      </div>
    </section>

    <!-- 2-Spalten Medien-Import -->
    <section class="space-y-3">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-base-content/75">
        {{ t('import.addMediaHeading') }}
      </h2>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div class="card glass-panel">
          <div class="card-body">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title text-base">
                <FolderInput class="h-5 w-5 text-primary shrink-0" :stroke-width="1.75" />
                <span>{{ t('import.folderImportTitle') }}</span>
              </h3>
              <span class="badge badge-sm badge-soft badge-success">{{ t('common.ready') }}</span>
            </div>
            <p class="grow-0 text-sm text-base-content/75">
              {{ t('import.folderImportDesc') }}
            </p>
            <div class="card-actions mt-auto items-center justify-between pt-2">
              <span class="text-xs text-base-content/70">
                {{ t('import.folderImportHint') }}
              </span>
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                :disabled="store.isBusy"
                @click="handleImportFolders"
              >
                <FolderInput class="h-4 w-4" :stroke-width="1.75" />
                <span>{{ t('import.importFolders') }}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="card glass-panel">
          <div class="card-body">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title text-base">
                <FileCode2 class="h-5 w-5 text-secondary shrink-0" :stroke-width="1.75" />
                <span>{{ t('import.fcpxmlImportTitle') }}</span>
              </h3>
              <span class="badge badge-sm badge-soft badge-success">{{ t('common.ready') }}</span>
            </div>
            <p class="grow-0 text-sm text-base-content/75">
              {{ t('import.fcpxmlImportDesc') }}
            </p>
            <div class="card-actions mt-auto items-center justify-between pt-2">
              <span class="text-xs text-base-content/70">
                {{ t('import.fcpxmlImportHint') }}
              </span>
              <button
                type="button"
                class="btn btn-sm btn-outline"
                :disabled="store.isBusy"
                @click="handleImportFcpxml"
              >
                <FileCode2 class="h-4 w-4" :stroke-width="1.75" />
                <span>{{ t('import.fcpxmlImportAction') }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Projekt wechseln / neu anlegen -->
    <details class="collapse collapse-arrow glass-panel">
      <summary class="collapse-title text-sm font-medium">
        {{ t('import.switchOrCreateProject') }}
      </summary>
      <div class="collapse-content">
        <div class="grid grid-cols-1 gap-5 pt-2 lg:grid-cols-2">
          <!-- Neues Projekt erstellen -->
          <div class="card border border-base-content/10 bg-base-100/40">
            <div class="card-body">
              <h3 class="card-title text-base">
                <FolderPlus class="h-4 w-4 text-primary shrink-0" :stroke-width="1.75" />
                <span>{{ t('welcome.createProjectTitle') }}</span>
              </h3>
              <p class="grow-0 text-sm text-base-content/75">
                {{ t('welcome.createProjectDesc', { fileName: previewProjectFileName }) }}
              </p>

              <form
                class="mt-2 flex flex-1 flex-col space-y-3"
                @submit.prevent="handleCreateProject"
              >
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('welcome.projectNameLabel') }}</legend>
                  <input
                    v-model="newProjectName"
                    type="text"
                    class="input w-full"
                    :placeholder="t('welcome.projectNamePlaceholder')"
                    :disabled="store.isBusy"
                    required
                  />
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('welcome.projectDirLabel') }}</legend>
                  <div class="flex flex-col gap-2 sm:flex-row">
                    <input
                      v-model="newProjectDir"
                      type="text"
                      class="input w-full"
                      :placeholder="t('welcome.projectDirPlaceholder')"
                      :disabled="store.isBusy"
                      required
                    />
                    <button
                      type="button"
                      class="btn btn-outline shrink-0"
                      :disabled="store.isBusy"
                      @click="browseNewProjectDir"
                    >
                      {{ t('welcome.chooseFolder') }}
                    </button>
                  </div>
                  <p class="text-xs text-base-content/70">{{ t('welcome.projectDirHint') }}</p>
                </fieldset>

                <div class="card-actions mt-auto justify-end pt-2">
                  <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                    <FolderPlus class="h-4 w-4" :stroke-width="1.75" />
                    <span>{{ t('welcome.createProjectAction') }}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          <!-- Bestehendes Projekt öffnen -->
          <div class="card border border-base-content/10 bg-base-100/40">
            <div class="card-body">
              <h3 class="card-title text-base">
                <FolderOpen class="h-4 w-4 text-secondary shrink-0" :stroke-width="1.75" />
                <span>{{ t('welcome.openProjectTitle') }}</span>
              </h3>
              <p class="grow-0 text-sm text-base-content/75">
                {{ t('welcome.openProjectDesc') }}
              </p>

              <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleOpenProject">
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">{{ t('welcome.openProjectPathLabel') }}</legend>
                  <div class="flex flex-col gap-2 sm:flex-row">
                    <input
                      v-model="openProjectDir"
                      type="text"
                      class="input w-full"
                      :placeholder="t('welcome.openProjectPathPlaceholder')"
                      :disabled="store.isBusy"
                      required
                    />
                    <button
                      type="button"
                      class="btn btn-outline shrink-0"
                      :disabled="store.isBusy"
                      @click="browseOpenProjectFile"
                    >
                      {{ t('welcome.chooseFile') }}
                    </button>
                  </div>
                  <p class="text-xs text-base-content/70">
                    {{ t('welcome.openProjectHint') }}
                  </p>
                </fieldset>

                <div class="card-actions mt-auto justify-end pt-2">
                  <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                    <FolderOpen class="h-4 w-4" :stroke-width="1.75" />
                    <span>{{ t('welcome.openProjectAction') }}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </details>
  </div>
</template>
