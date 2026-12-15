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
import { useProjectStore } from '@/stores/projectStore';
import {
  formatIpcError,
  pickFcpxmlFile,
  pickFolder,
  pickFolders,
  pickProjectFile,
} from '@/services/tauri';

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
    const selected = await pickFolder('Ordner für neues Projekt wählen');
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
  return slug ? `project-${slug}.json` : 'project-<Projektname>.json';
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
    const selected = await pickFolders('Medienordner zum Importieren wählen');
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
        Browser-Vorschaumodus aktiv: Projektordner-Dialoge und lokale Speicherung stehen in der
        Desktop-App (Tauri) zur Verfügung.
      </span>
    </div>

    <!-- Hero Header -->
    <header class="flex flex-col items-center gap-4 text-center">
      <img
        :src="logoUrl"
        alt="Leonardo PreCut"
        class="h-16 w-16 rounded-2xl object-cover glow-primary"
      />
      <div class="space-y-1.5">
        <h1 class="text-3xl font-bold tracking-tight text-base-content">Leonardo PreCut</h1>
        <p class="text-sm text-base-content/75">
          Automatischer Reisevideo-Rohschnitt · 100 % lokal · DaVinci Resolve 21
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
            <span>Neues Projekt anlegen</span>
          </h2>
          <p class="grow-0 text-sm text-base-content/75">
            Legt <code>{{ previewProjectFileName }}</code> sowie den lokalen Cache-Ordner
            <code>.cutcache/</code> im gewählten Verzeichnis an. Quelldateien werden niemals
            verändert.
          </p>

          <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleCreateProject">
            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">Projektname</legend>
              <input
                v-model="newProjectName"
                type="text"
                class="input w-full"
                placeholder="z. B. Norwegen-Reise 2026"
                :disabled="store.isBusy"
                required
              />
            </fieldset>

            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">Projektordner</legend>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model="newProjectDir"
                  type="text"
                  class="input w-full"
                  placeholder="Pfad zum Projektordner"
                  :disabled="store.isBusy"
                  required
                />
                <button
                  type="button"
                  class="btn btn-outline shrink-0"
                  :disabled="store.isBusy"
                  @click="browseNewProjectDir"
                >
                  Ordner wählen…
                </button>
              </div>
              <p class="text-xs text-base-content/70">Wird bei Bedarf automatisch angelegt.</p>
            </fieldset>

            <div class="card-actions mt-auto justify-end pt-3">
              <button
                type="submit"
                class="btn btn-studio-primary glow-primary"
                :disabled="store.isBusy"
              >
                <FolderPlus class="h-4 w-4" :stroke-width="1.75" />
                <span>Projekt erstellen</span>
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
            <span>Bestehendes Projekt öffnen</span>
          </h2>
          <p class="grow-0 text-sm text-base-content/75">
            Öffnet ein vorhandenes Leonardo-PreCut-Projekt über seine
            <code>project-*.json</code>-Datei (oder über einen Projektordner mit gespeicherter
            Projektdatei).
          </p>

          <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleOpenProject">
            <fieldset class="fieldset min-w-0">
              <legend class="fieldset-legend">Projektdatei oder Projektordner</legend>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  v-model="openProjectDir"
                  type="text"
                  class="input w-full"
                  placeholder="Pfad zur project-*.json oder zum Projektordner"
                  :disabled="store.isBusy"
                  required
                />
                <button
                  type="button"
                  class="btn btn-outline shrink-0"
                  :disabled="store.isBusy"
                  @click="browseOpenProjectFile"
                >
                  Datei wählen…
                </button>
              </div>
              <p class="text-xs text-base-content/70">
                Unterstützt <code>project-&lt;Projektname&gt;.json</code> sowie ältere
                <code>project.json</code>-Dateien.
              </p>
            </fieldset>

            <div class="card-actions mt-auto justify-end pt-3">
              <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                <FolderOpen class="h-4 w-4" :stroke-width="1.75" />
                <span>Projekt öffnen</span>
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
        Browser-Vorschaumodus aktiv: Projektordner-Dialoge und lokale Speicherung stehen in der
        Desktop-App (Tauri) zur Verfügung.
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
                Schema v{{ store.project.schemaVersion }}
              </span>
            </div>
            <p class="min-w-0 break-all font-mono text-xs text-base-content/75">
              {{ store.project.projectDir }}
            </p>
            <div class="flex flex-wrap items-center gap-2 pt-0.5">
              <span class="badge badge-soft badge-primary">
                {{ store.project.clips.length }} Clips ({{ activeClipsCount }} aktiv)
              </span>
              <span
                v-if="store.probedClipCount > 0"
                class="badge badge-soft"
                :class="store.pendingAnalysisCount === 0 ? 'badge-success' : 'badge-info'"
              >
                {{ store.analyzedClipCount }} / {{ store.probedClipCount }} analysiert
              </span>
              <span class="badge badge-soft">{{ importSources.length }} Quellen</span>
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
              <span>Projekt speichern</span>
            </button>

            <button
              v-if="primaryAction !== 'analyze' && store.probedClipCount > 0"
              type="button"
              class="btn btn-sm btn-outline"
              :disabled="store.isBusy"
              @click="handleAnalyzeClips"
            >
              <Sparkles class="h-4 w-4" :stroke-width="1.75" />
              <span>Clips analysieren</span>
            </button>

            <button
              v-if="primaryAction === 'import'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.isBusy"
              @click="handleImportFolders"
            >
              <FolderInput class="h-4 w-4" :stroke-width="1.75" />
              <span>Ordner importieren…</span>
            </button>

            <button
              v-else-if="primaryAction === 'probe'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.isBusy"
              @click="handleProbeMissingClips"
            >
              <Download class="h-4 w-4" :stroke-width="1.75" />
              <span>Metadaten laden ({{ store.unprobedClipCount }})</span>
            </button>

            <button
              v-else-if="primaryAction === 'analyze'"
              type="button"
              class="btn btn-sm btn-studio-primary glow-primary"
              :disabled="store.probedClipCount === 0 || store.isBusy"
              @click="handleAnalyzeClips"
            >
              <Sparkles class="h-4 w-4" :stroke-width="1.75" />
              <span>Clips analysieren</span>
            </button>

            <button
              v-else-if="primaryAction === 'next'"
              type="button"
              class="btn btn-sm btn-studio-primary"
              :class="{ 'glow-primary': isImportStepReady }"
              @click="store.setActiveTab('review')"
            >
              <span>Weiter zu 2. Sichten</span>
              <ArrowRight class="h-4 w-4" :stroke-width="1.75" />
            </button>
          </div>
        </div>

        <!-- Importierte Quellen -->
        <div v-if="importSources.length > 0" class="space-y-2">
          <h3 class="text-xs font-semibold uppercase tracking-wide text-base-content/75">
            Importierte Quellen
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
                  {{ source.type === 'fcpxml' ? 'FCPXML' : 'Ordner' }}
                </span>
              </div>
              <div class="min-w-0 break-all font-mono text-xs text-base-content/80">
                {{ source.path }}
              </div>
            </li>
          </ul>
        </div>
        <p v-else class="text-xs text-base-content/75">
          Noch keine Medienordner oder FCPXML-Timelines importiert.
        </p>

        <!-- Fehlende Metadaten & Vorschaubilder nachladen -->
        <div
          v-if="store.unprobedClipCount > 0"
          role="alert"
          class="alert alert-info alert-soft sm:alert-horizontal"
        >
          <span>
            Für {{ store.unprobedClipCount }}
            {{ store.unprobedClipCount === 1 ? 'Clip fehlen' : 'Clips fehlen' }} noch
            FFprobe-Metadaten oder Vorschaubilder.
          </span>
          <button
            type="button"
            class="btn btn-sm btn-secondary shrink-0"
            :disabled="store.isBusy"
            @click="handleProbeMissingClips"
          >
            <Download class="h-4 w-4" :stroke-width="1.75" />
            <span>Metadaten &amp; Vorschaubilder laden ({{ store.unprobedClipCount }} Clips)</span>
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
              {{ store.probeErrorClips.length }}
              {{
                store.probeErrorClips.length === 1
                  ? 'Datei konnte nicht verarbeitet werden'
                  : 'Dateien konnten nicht verarbeitet werden'
              }}
              (übersprungen / defekt)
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
        Medien hinzufügen
      </h2>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div class="card glass-panel">
          <div class="card-body">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title text-base">
                <FolderInput class="h-5 w-5 text-primary shrink-0" :stroke-width="1.75" />
                <span>Ordner-Import (Rohmaterial)</span>
              </h3>
              <span class="badge badge-sm badge-soft badge-success">Bereit</span>
            </div>
            <p class="grow-0 text-sm text-base-content/75">
              Rekursiver Scan von Kamera-, Drohnen-, Smartphone- und Actioncam-Ordnern inkl.
              FFprobe-Metadaten (Auflösung, FPS, Hochformat, Aufnahmezeit, O-Ton) und
              Vorschaubildern.
            </p>
            <div class="card-actions mt-auto items-center justify-between pt-2">
              <span class="text-xs text-base-content/70">
                Mehrfachauswahl möglich (rekursiver Scan)
              </span>
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                :disabled="store.isBusy"
                @click="handleImportFolders"
              >
                <FolderInput class="h-4 w-4" :stroke-width="1.75" />
                <span>Ordner importieren…</span>
              </button>
            </div>
          </div>
        </div>

        <div class="card glass-panel">
          <div class="card-body">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title text-base">
                <FileCode2 class="h-5 w-5 text-secondary shrink-0" :stroke-width="1.75" />
                <span>Resolve-Timeline laden (FCPXML)</span>
              </h3>
              <span class="badge badge-sm badge-soft badge-success">Bereit</span>
            </div>
            <p class="grow-0 text-sm text-base-content/75">
              Übernimmt eine vorsortierte Timeline aus DaVinci Resolve 21 Free inklusive
              Clip-Reihenfolge, gesetzter In/Out-Bereiche sowie Timeline-FPS und Auflösung.
            </p>
            <div class="card-actions mt-auto items-center justify-between pt-2">
              <span class="text-xs text-base-content/70">
                Unterstützt DaVinci Resolve FCPXML 1.9 / 1.10
              </span>
              <button
                type="button"
                class="btn btn-sm btn-outline"
                :disabled="store.isBusy"
                @click="handleImportFcpxml"
              >
                <FileCode2 class="h-4 w-4" :stroke-width="1.75" />
                <span>FCPXML importieren…</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Projekt wechseln / neu anlegen -->
    <details class="collapse collapse-arrow glass-panel">
      <summary class="collapse-title text-sm font-medium">
        Projekt wechseln oder neues Projekt anlegen
      </summary>
      <div class="collapse-content">
        <div class="grid grid-cols-1 gap-5 pt-2 lg:grid-cols-2">
          <!-- Neues Projekt erstellen -->
          <div class="card border border-base-content/10 bg-base-100/40">
            <div class="card-body">
              <h3 class="card-title text-base">
                <FolderPlus class="h-4 w-4 text-primary shrink-0" :stroke-width="1.75" />
                <span>Neues Projekt anlegen</span>
              </h3>
              <p class="grow-0 text-sm text-base-content/75">
                Legt <code>{{ previewProjectFileName }}</code> sowie den lokalen Cache-Ordner
                <code>.cutcache/</code> im gewählten Verzeichnis an. Quelldateien werden niemals
                verändert.
              </p>

              <form
                class="mt-2 flex flex-1 flex-col space-y-3"
                @submit.prevent="handleCreateProject"
              >
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Projektname</legend>
                  <input
                    v-model="newProjectName"
                    type="text"
                    class="input w-full"
                    placeholder="z. B. Norwegen-Reise 2026"
                    :disabled="store.isBusy"
                    required
                  />
                </fieldset>

                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Projektordner</legend>
                  <div class="flex flex-col gap-2 sm:flex-row">
                    <input
                      v-model="newProjectDir"
                      type="text"
                      class="input w-full"
                      placeholder="Pfad zum Projektordner"
                      :disabled="store.isBusy"
                      required
                    />
                    <button
                      type="button"
                      class="btn btn-outline shrink-0"
                      :disabled="store.isBusy"
                      @click="browseNewProjectDir"
                    >
                      Ordner wählen…
                    </button>
                  </div>
                  <p class="text-xs text-base-content/70">Wird bei Bedarf automatisch angelegt.</p>
                </fieldset>

                <div class="card-actions mt-auto justify-end pt-2">
                  <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                    <FolderPlus class="h-4 w-4" :stroke-width="1.75" />
                    <span>Projekt erstellen</span>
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
                <span>Bestehendes Projekt öffnen</span>
              </h3>
              <p class="grow-0 text-sm text-base-content/75">
                Öffnet ein vorhandenes Leonardo-PreCut-Projekt über seine
                <code>project-*.json</code>-Datei (oder über einen Projektordner mit gespeicherter
                Projektdatei).
              </p>

              <form class="mt-2 flex flex-1 flex-col space-y-3" @submit.prevent="handleOpenProject">
                <fieldset class="fieldset min-w-0">
                  <legend class="fieldset-legend">Projektdatei oder Projektordner</legend>
                  <div class="flex flex-col gap-2 sm:flex-row">
                    <input
                      v-model="openProjectDir"
                      type="text"
                      class="input w-full"
                      placeholder="Pfad zur project-*.json oder zum Projektordner"
                      :disabled="store.isBusy"
                      required
                    />
                    <button
                      type="button"
                      class="btn btn-outline shrink-0"
                      :disabled="store.isBusy"
                      @click="browseOpenProjectFile"
                    >
                      Datei wählen…
                    </button>
                  </div>
                  <p class="text-xs text-base-content/70">
                    Unterstützt <code>project-&lt;Projektname&gt;.json</code> sowie ältere
                    <code>project.json</code>-Dateien.
                  </p>
                </fieldset>

                <div class="card-actions mt-auto justify-end pt-2">
                  <button type="submit" class="btn btn-secondary" :disabled="store.isBusy">
                    <FolderOpen class="h-4 w-4" :stroke-width="1.75" />
                    <span>Projekt öffnen</span>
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
