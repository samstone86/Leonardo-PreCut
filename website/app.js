/* global window, document, localStorage, navigator, IntersectionObserver, requestAnimationFrame, cancelAnimationFrame, performance, console */
'use strict';

(() => {
  const STORAGE_KEY = 'leonardo-lang';
  const STEP_DURATION_MS = 5000;
  const TOTAL_STEPS = 5;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  /**
   * Static DE / EN translation dictionary.
   * Keys are synchronized with `[data-i18n]` attributes in `website/index.html`.
   */
  const I18N = {
    de: {
      pageTitle: 'Leonardo PreCut — Automatischer Reisevideo-Rohschnitt für DaVinci Resolve',
      'skip.main': 'Zum Hauptinhalt springen',
      'nav.howItWorks': 'Workflow',
      'nav.features': 'Features',
      'nav.resolve': 'DaVinci Resolve',
      'nav.download': 'Download',
      'nav.github': 'GitHub',
      'nav.downloadCta': 'Download',
      'hero.eyebrow': 'Open Source · Windows & macOS · 100 % Offline',
      'hero.titleLine1': 'Vom Urlaubs-Chaos zum',
      'hero.titleAccent': 'DaVinci-Resolve-Rohschnitt in Minuten.',
      'hero.lead':
        'Leonardo PreCut analysiert Drohnen-, Actioncam- und Smartphone-Clips komplett lokal auf deinem Rechner, transkribiert Sprache offline per whisper.cpp inkl. Füllwort-Entfernung, korrigiert Kamera-Zeitversätze, setzt J/L-Cuts sowie Musik-Ducking und übergibt eine saubere FCPXML-1.9-Timeline samt SRT-Untertiteln an DaVinci Resolve 21 Free.',
      'hero.ctaDownload': 'Download für Windows & macOS',
      'hero.ctaGithub': 'Auf GitHub ansehen',
      'hero.trust1': '100 % Lokal & Offline',
      'hero.trust2': 'DaVinci Resolve 21 Free',
      'hero.trust3': 'MIT + LGPL-FFmpeg',
      'hero.trust4': 'Kein Abo',
      'hero.trust5': 'Whisper.cpp Offline-KI',
      'demo.eyebrow': 'Live Workflow Studio Preview',
      'demo.title': '5 Schritte vom Rohmaterial zur fertigen Resolve-Timeline',
      'demo.subtitle':
        'Klicke dich durch den interaktiven Ablauf oder beobachte, wie Leonardo PreCut deine Clips automatisch prüft, synchronisiert und schneidet.',
      'demo.windowTitle': 'Leonardo PreCut — Alpen-Reise 2026',
      'demo.windowBadge': 'FCPXML 1.9 · SRT · 4K',
      'demo.sidebarSub': 'Studio Workspace',
      'demo.projectName': 'Alpen-Reise 2026',
      'demo.projectMeta': '48 Clips · 4K 25fps',
      'demo.ffmpegReady': 'FFmpeg bereit',
      'demo.sidebarLang': 'Deutsch',
      'demo.play': 'Abspielen',
      'demo.pause': 'Pause',
      'demo.playAria': 'Automatischen Ablauf abspielen',
      'demo.pauseAria': 'Automatischen Ablauf pausieren',
      'demo.tab0': 'Import',
      'demo.tab1': 'Sichten & Sync',
      'demo.tab2': 'Schnittregeln',
      'demo.tab3': 'Timeline & Musik',
      'demo.tab4': 'Export',
      'demo.initialCaption':
        '1. Import: Projekt anlegen und Rohmaterial von Drohne, Actioncam, Smartphone oder einer Resolve-FCPXML direkt lokal einlesen.',
      'demo.step0.caption':
        '1. Import: Rohmaterial von Drohne, Smartphone, Actioncam und Kamera landet im lokalen Medienpool — oder direkt aus einer bestehenden Resolve-Timeline.',
      'demo.step1.caption':
        '2. Sichten & Sync: Lokale Bild-, Ton- und Whisper-Analyse bewertet jeden Clip, streicht Füllwörter („ähm“) und korrigiert Kamera-Zeitversätze (z. B. Drohne +2h).',
      'demo.step2.caption':
        '3. Schnittregeln: Ziel-Länge, Abwechslungs-Presets, J/L-Cuts, Musik-Ducking, Beat-Sync und Whisper-Füllwort-Trimming zentral konfigurieren.',
      'demo.step3.caption':
        '4. Timeline & Musik: Echtes NLE-Studio mit Dual-Video-Monitor (J/K/L), Inspector und 60-FPS-Spuren für V1 Video, A1 J/L-Dialog und A2 Musik-Ducking.',
      'demo.step4.caption':
        '5. Export: Framegenaue FCPXML 1.9 inkl. J/L-Cuts, Ducking-Fallbacks, Kapitel-Markern und synchroner .srt-Untertiteldatei für DaVinci Resolve 21 — 0 s Neukodierung.',
      'features.eyebrow': 'Studio-Funktionen',
      'features.title': 'Gebaut für echte Multi-Kamera-Reiseprojekte',
      'features.subtitle':
        'Jede Funktion spart Stunden bei der Vorsortierung und bereitet eine saubere, nicht-destruktive Schnittbasis für dein finales Grading vor.',
      'features.f1.tag': 'UTC-Sync',
      'features.f1.title': 'Multi-Kamera-Zeitversatz',
      'features.f1.desc':
        'Erkennt falsch eingestellte Kamerauhren (z. B. Drohne in UTC, GoPro oder Handy mit Sommerzeit-Versatz) und rückt alle Clips wieder exakt in chronologische Reihenfolge.',
      'features.f2.tag': 'Lokal & Schnell',
      'features.f2.title': 'Lokale Bild- & Tonanalyse',
      'features.f2.desc':
        'Bewertet Schärfe, Verwacklung, Sprachanteile und störende End-Klicks direkt über lokales FFmpeg — unscharfe oder verwackelte Takes werden automatisch markiert.',
      'features.f3.tag': 'Cutdown',
      'features.f3.title': 'Abwechslungsregeln & Ziel-Länge',
      'features.f3.desc':
        'Verhindert monotone Clip-Serien durch GPS-Clustering und Thumbnail-Ähnlichkeit. Im Cutdown-Modus wählt PreCut automatisch die stärksten Szenen für deine Ziel-Länge.',
      'features.f4.tag': 'Audio-Mix',
      'features.f4.title': 'J/L-Cuts, Musik-Ducking & Beat-Sync',
      'features.f4.desc':
        'Sanfte Audio-Überhänge bei Übergängen, automatische Musik-Absenkung mit Rampen unter Sprache, Anti-Klick-Fades und optionales Einrasten der Schnitte auf erkannte Beats.',
      'features.f5.tag': '60 FPS UI',
      'features.f5.title': '100vh Canvas-Timeline & Dual-Video-Vorschau',
      'features.f5.desc':
        'Flüssiges Arbeiten selbst mit 300+ Clips dank Canvas-Rendering, Hardware-Proxys, J/K/L-Shuttle, präzisem Trimmen und vollständigem Undo/Redo.',
      'features.f6.tag': 'FCPXML 1.9',
      'features.f6.title': 'Framegenauer FCPXML-1.9- & SRT-Export',
      'features.f6.desc':
        'Exportiert eine normgerechte FCPXML-1.9-Timeline direkt für DaVinci Resolve 21 Free — inklusive Kapitel-Markern, J/L-Cuts, Ducking-Fallbacks und synchronisierter .srt-Untertitelspur.',
      'features.v3.tag': 'Neu in V3 · whisper.cpp',
      'features.v3.title': 'Lokale Whisper-KI, Text-Schnitt & Untertitel',
      'features.v3.desc':
        'Vollständig offline auf deinem Rechner mit On-Demand-GGML-Modellen (tiny, base, small) — ohne Cloud-Upload, ohne API-Schlüssel und ohne laufende Kosten.',
      'features.v3.p1.title': 'Füllwörter & Pausen entfernen (DE/EN)',
      'features.v3.p1.desc':
        'Erkennt „äh“, „ähm“, „quasi“, „um“, „uh“ sowie lange Sprechpausen und trimmt sie automatisch am Clip-Anfang und -Ende weg.',
      'features.v3.p2.title': 'Volltext-Suche & Satz-Culling',
      'features.v3.p2.desc':
        'Durchsuche alle Clips nach gesprochenen Begriffen und schließe versprochene Sätze per Klick direkt in der Sichten-Ansicht aus.',
      'features.v3.p3.title': 'Timeline-synchroner .srt-Export',
      'features.v3.p3.desc':
        'Erzeugt auf Wunsch direkt eine fertige .srt-Untertiteldatei passend zum geschnittenen FCPXML-Timing für DaVinci Resolve 21.',
      'resolve.eyebrow': 'Nahtlose Übergabe · DaVinci Resolve 21 Free',
      'resolve.title': 'Direkt weiterarbeiten — ohne Neukodierung, ohne Qualitätsverlust',
      'resolve.lead':
        'Leonardo PreCut ersetzt dein Schnittprogramm nicht, sondern nimmt dir die zeitraubende Fleißarbeit ab. Ein Import in DaVinci Resolve und deine komplette Rohschnitt-Timeline steht bereit für Feinschnitt, Color Grading und Export.',
      'resolve.p1.title': 'Originaldateien bleiben unangetastet',
      'resolve.p1.desc':
        'Die FCPXML-Datei verweist direkt auf deine originalen 4K/10-Bit-Kameradateien — kein doppelter Speicherbedarf, kein Transcoding-Verlust.',
      'resolve.p2.title': 'Sichere Ducking-Fallbacks für Resolve',
      'resolve.p2.desc':
        'Wähle zwischen Volume-Keyframes, geteilten Musik-Segmenten + Markern oder reinen Ducking-Markern — maximal kompatibel mit jedem Resolve-Setup.',
      'resolve.p3.title': '100 % Offline ohne Cloud-Upload',
      'resolve.p3.desc':
        'Keine Kontopflicht, keine Telemetrie, keine hochgeladenen Familien- oder Reisevideos. Alles bleibt auf deiner Festplatte.',
      'resolve.specTitle': 'Export-Profil',
      'resolve.specBadge': 'Resolve 21 Ready',
      'resolve.spec1.label': 'Austauschformat',
      'resolve.spec1.value': 'FCPXML 1.9 (framegenau)',
      'resolve.spec2.label': 'Spur-Layout',
      'resolve.spec2.value': 'V1 Video · A1 Dialog · A2 Musik · ST1 SRT',
      'resolve.spec3.label': 'Ducking-Modi',
      'resolve.spec3.value': 'Keyframes / Segmente + Marker / Nur Marker',
      'resolve.spec4.label': 'Lokale Engines',
      'resolve.spec4.value': 'LGPL-FFmpeg + whisper.cpp (offline)',
      'resolve.spec5.label': 'Untertitel',
      'resolve.spec5.value': 'Synchronisierte .srt-Datei (Whisper)',
      'resolve.specNote': 'Kompatibel mit DaVinci Resolve 21 Free & Studio auf Windows und macOS.',
      'download.eyebrow': 'Kostenlos & Open Source',
      'download.title': 'Hol dir Leonardo PreCut für deinen Rechner',
      'download.subtitle':
        'Fertige Installer für Windows und macOS direkt aus den GitHub Releases — inklusive vorbereiteter LGPL-FFmpeg-Sidecars.',
      'download.win.label': 'Windows x64',
      'download.win.sub': 'Installer (MSI / NSIS)',
      'download.macArm.label': 'macOS Apple Silicon',
      'download.macArm.sub': 'Universal / M1–M4 (DMG)',
      'download.macIntel.label': 'macOS Intel',
      'download.macIntel.sub': 'x86_64 (DMG)',
      'download.githubCta': 'Quellcode & Star auf GitHub',
      'download.note': 'MIT-Lizenz · Gebaut mit Tauri 2, Rust, Vue 3, LGPL-FFmpeg & whisper.cpp.',
      'footer.tagline': 'Lokaler Reisevideo-Rohschnitt für DaVinci Resolve 21.',
      'footer.license':
        'Open Source unter MIT-Lizenz · Medienverarbeitung via LGPL-FFmpeg & whisper.cpp.',
      'footer.repo': 'GitHub Repository',
      'footer.releases': 'Releases',
      'footer.issues': 'Issues & Feedback',
      // Simulator stage UI strings (5 real app views)
      'sim.import.header': 'Projekt aktiv · Alpen-Reise 2026',
      'sim.import.sub': 'project-Alpen-Reise-2026.json · .cutcache/ bereit',
      'sim.import.stat1': '48 Clips',
      'sim.import.stat2': '4 Kameras',
      'sim.import.stat3': '100 % analysiert',
      'sim.import.folderTitle': 'Ordner-Import (Rohmaterial)',
      'sim.import.folderBadge': 'Rekursiv · FFprobe',
      'sim.import.folderDesc':
        'Liest Kamera-, Drohnen-, Smartphone- und Actioncam-Ordner lokal ein — Originaldateien bleiben unangetastet.',
      'sim.import.progressText': '48 / 48 Clips indiziert & 5 Thumbnails gecacht',
      'sim.import.resolveTitle': 'Resolve-Timeline laden (FCPXML)',
      'sim.import.resolveBadge': 'Optional',
      'sim.import.resolveDesc':
        'Übernimmt eine vorsortierte Timeline aus DaVinci Resolve 21 inkl. Clip-Reihenfolge, In/Out-Bereichen und FPS.',
      'sim.import.resolveBtn': 'FCPXML importieren…',
      'sim.import.nextCta': 'Weiter zu 2. Sichten & Sync →',
      'sim.review.search': 'Suche im Transkript: „Gipfel“',
      'sim.review.fAll': 'Alle 48',
      'sim.review.fFav': 'Favoriten 12',
      'sim.review.fSpeech': 'Sprache 9',
      'sim.review.fRejected': 'Aussortiert 6',
      'sim.review.syncBadge': 'Kamera-Sync: DJI Mini 4 +02:00:00',
      'sim.review.syncBefore': 'DJI Mini 4 (−02:00 UTC) → +2h synchronisiert',
      'sim.analyze.s1Status': 'Scharf · Stabil',
      'sim.analyze.s2Status': 'Gut belichtet',
      'sim.analyze.s3Status': 'Verwackelt / Aussortiert',
      'sim.analyze.s4Status': 'Favorit + Sprache',
      'sim.analyze.whisperPrefix': '„Wir stehen hier am Gipfel,',
      'sim.analyze.whisperFiller': 'ähm',
      'sim.analyze.whisperSuffix': 'und der Ausblick ist unglaublich.“',
      'sim.analyze.whisperBadge': 'whisper.cpp · Füllwort entfernt',
      'sim.rules.tab1': 'Schnitt & Abwechslung',
      'sim.rules.tab2': 'J/L & Musik',
      'sim.rules.tab3': 'Whisper KI',
      'sim.rules.preset1': 'Ruhig',
      'sim.rules.preset2': 'Ausgewogen',
      'sim.rules.preset3': 'Dynamisch',
      'sim.rules.s1Label': 'Ziel-Länge (Cutdown)',
      'sim.rules.s1Val': '03:30 min',
      'sim.rules.s2Label': 'Min. Schärfe-Score',
      'sim.rules.s2Val': '65 %',
      'sim.rules.s3Label': 'J/L-Cut Überhang',
      'sim.rules.s3Val': '10 Frames',
      'sim.rules.t1': 'Abwechslungsregeln (GPS & Ähnlichkeit)',
      'sim.rules.t2': 'Beat-Sync Einrasten (120 BPM)',
      'sim.rules.t3': 'Whisper Füllwörter & Pausen kürzen',
      'sim.rules.sumTitle': 'Live-Vorschau Schnittplan',
      'sim.rules.sumBadge': 'Bereit',
      'sim.rules.k1Label': 'Ausgewählte Clips',
      'sim.rules.k1Val': '32 / 48',
      'sim.rules.k2Label': 'Ziel-Laufzeit',
      'sim.rules.k2Val': '03:28 min',
      'sim.rules.k3Label': 'J/L-Audio-Cuts',
      'sim.rules.k3Val': '14 Schnitte',
      'sim.rules.k4Label': 'Musik-Ducking',
      'sim.rules.k4Val': '−18 dB · SRT',
      'sim.rules.calcCta': 'Schnittplan berechnen',
      'sim.rules.nextCta': '4. Timeline & Musik →',
      'sim.timeline.proxyBadge': 'PROXY 960p · SDR',
      'sim.timeline.clipLabel': 'Sony_A7IV_201.MP4',
      'sim.timeline.inspTab1': 'Musik',
      'sim.timeline.inspTab2': 'Clip',
      'sim.timeline.inspTab3': 'Alternativen',
      'sim.timeline.inspTrack': 'Musikspur',
      'sim.timeline.inspTrackVal': 'Alpine_Horizon.mp3',
      'sim.timeline.inspBpm': 'Tempo / Beats',
      'sim.timeline.inspBpmVal': '120 BPM · Einrasten',
      'sim.timeline.inspDuck': 'Sprach-Ducking',
      'sim.timeline.inspDuckVal': '−18 dB (weiche Rampe)',
      'sim.timeline.inspJl': 'Aktiver J/L-Versatz',
      'sim.timeline.inspJlVal': 'J: 10f · L: 12f',
      'sim.timeline.trackV1': 'V1 Video',
      'sim.timeline.trackA1': 'A1 O-Ton',
      'sim.timeline.trackA2': 'A2 Musik',
      'sim.timeline.jlBadge': 'J/L-Cut',
      'sim.timeline.speech': 'Sprache (O-Ton)',
      'sim.export.leftTitle': 'Export-Optionen · DaVinci Resolve 21',
      'sim.export.opt1': 'J/L-Cuts auf separater Audio-Lane',
      'sim.export.opt2': 'Musikspur & −18 dB Ducking',
      'sim.export.opt3': 'Kapitel- & Clip-Status-Marker',
      'sim.export.opt4': 'Synchronisierte SRT-Untertitel (.srt)',
      'sim.export.fallbackLabel': 'Ducking-Modus',
      'sim.export.fallbackVal': 'Segmente + Marker',
      'sim.export.filePath': 'D:/Reisen/Alpen-2026/Alpen-Reise-2026.fcpxml',
      'sim.export.rightTitle': 'Resolve-21-Timeline-Vorschau',
      'sim.export.badge': '0 s Neukodierung',
      'sim.export.v1': 'V1',
      'sim.export.a1': 'A1 Dialog',
      'sim.export.a2': 'A2 Musik',
      'sim.export.st1': 'ST1 SRT',
      'sim.export.markerChapter': 'Kapitel 01',
      'sim.export.markerDuck': 'Ducking −18 dB',
      'sim.export.footerNote': 'Originaldateien direkt verknüpft · FCPXML 1.9 + .srt',
      'sim.export.exportCta': 'FCPXML 1.9 + SRT exportieren',
    },
    en: {
      pageTitle: 'Leonardo PreCut — Automatic Travel Video Rough Cut for DaVinci Resolve',
      'skip.main': 'Skip to main content',
      'nav.howItWorks': 'Workflow',
      'nav.features': 'Features',
      'nav.resolve': 'DaVinci Resolve',
      'nav.download': 'Download',
      'nav.github': 'GitHub',
      'nav.downloadCta': 'Download',
      'hero.eyebrow': 'Open Source · Windows & macOS · 100% Offline',
      'hero.titleLine1': 'From holiday footage chaos to a',
      'hero.titleAccent': 'DaVinci Resolve rough cut in minutes.',
      'hero.lead':
        'Leonardo PreCut analyzes drone, action cam, and smartphone clips 100% locally on your machine, transcribes speech offline with whisper.cpp including filler-word removal, fixes camera clock offsets, builds J/L-cuts with music ducking, and hands off a clean FCPXML 1.9 timeline plus SRT subtitles to DaVinci Resolve 21 Free.',
      'hero.ctaDownload': 'Download for Windows & macOS',
      'hero.ctaGithub': 'View on GitHub',
      'hero.trust1': '100% Local & Offline',
      'hero.trust2': 'DaVinci Resolve 21 Free',
      'hero.trust3': 'MIT + LGPL-FFmpeg',
      'hero.trust4': 'No Subscription',
      'hero.trust5': 'Whisper.cpp Offline AI',
      'demo.eyebrow': 'Live Workflow Studio Preview',
      'demo.title': '5 steps from raw footage to a ready Resolve timeline',
      'demo.subtitle':
        'Click through the interactive workflow or watch how Leonardo PreCut scores, syncs, and assembles your clips automatically.',
      'demo.windowTitle': 'Leonardo PreCut — Alpine Trip 2026',
      'demo.windowBadge': 'FCPXML 1.9 · SRT · 4K',
      'demo.sidebarSub': 'Studio Workspace',
      'demo.projectName': 'Alpine Trip 2026',
      'demo.projectMeta': '48 Clips · 4K 25fps',
      'demo.ffmpegReady': 'FFmpeg ready',
      'demo.sidebarLang': 'English',
      'demo.play': 'Play',
      'demo.pause': 'Pause',
      'demo.playAria': 'Play automatic workflow preview',
      'demo.pauseAria': 'Pause automatic workflow preview',
      'demo.tab0': 'Import',
      'demo.tab1': 'Review & Sync',
      'demo.tab2': 'Cut Rules',
      'demo.tab3': 'Timeline & Music',
      'demo.tab4': 'Export',
      'demo.initialCaption':
        '1. Import: Create a project and ingest footage from drone, action cam, smartphone, or an existing Resolve FCPXML locally.',
      'demo.step0.caption':
        '1. Import: Footage from drone, phone, action cam, and mirrorless camera drops into your local media pool — or straight from a Resolve timeline.',
      'demo.step1.caption':
        '2. Review & Sync: Local visual, audio, and Whisper analysis scores every clip, trims filler words ("um"), and fixes camera clock offsets (e.g. Drone +2h).',
      'demo.step2.caption':
        '3. Cut Rules: Configure target length, variety presets, J/L-cuts, music ducking, beat sync, and Whisper filler-word trimming in one place.',
      'demo.step3.caption':
        '4. Timeline & Music: True NLE workspace with dual-video monitor (J/K/L), inspector, and 60 FPS tracks for V1 video, A1 J/L dialogue, and A2 music ducking.',
      'demo.step4.caption':
        '5. Export: Frame-accurate FCPXML 1.9 with J/L-cuts, ducking fallbacks, chapter markers, and synced .srt subtitles for DaVinci Resolve 21 — 0s re-encoding.',
      'features.eyebrow': 'Studio Capabilities',
      'features.title': 'Built for real multi-camera travel projects',
      'features.subtitle':
        'Every feature saves hours of tedious culling and prepares a clean, non-destructive edit foundation for your final grade.',
      'features.f1.tag': 'UTC Sync',
      'features.f1.title': 'Multi-Camera Time Offset',
      'features.f1.desc':
        'Detects mismatched camera clocks (e.g. drone in UTC, GoPro or phone off by daylight saving time) and aligns every clip back into exact chronological order.',
      'features.f2.tag': 'Local & Fast',
      'features.f2.title': 'Local Visual & Audio Analysis',
      'features.f2.desc':
        'Scores sharpness, camera shake, speech segments, and trailing clicks directly via local FFmpeg — blurry or shaky takes are flagged automatically.',
      'features.f3.tag': 'Cutdown',
      'features.f3.title': 'Variety Rules & Target Length',
      'features.f3.desc':
        'Prevents repetitive bursts using GPS clustering and thumbnail similarity. In Cutdown mode, PreCut automatically picks the strongest scenes for your target runtime.',
      'features.f4.tag': 'Audio Mix',
      'features.f4.title': 'J/L-Cuts, Music Ducking & Beat Sync',
      'features.f4.desc':
        'Smooth audio overhangs across edits, automatic music ducking ramps under speech, anti-click fades, and optional cut snapping to detected beats.',
      'features.f5.tag': '60 FPS UI',
      'features.f5.title': '100vh Canvas Timeline & Dual-Video Preview',
      'features.f5.desc':
        'Fluid editing even with 300+ clips thanks to canvas rendering, hardware proxies, J/K/L shuttle controls, frame trimming, and full Undo/Redo.',
      'features.f6.tag': 'FCPXML 1.9',
      'features.f6.title': 'Frame-Accurate FCPXML 1.9 & SRT Export',
      'features.f6.desc':
        'Exports a spec-compliant FCPXML 1.9 timeline straight into DaVinci Resolve 21 Free — complete with chapter markers, J/L-cuts, ducking fallbacks, and synced .srt subtitles.',
      'features.v3.tag': 'New in V3 · whisper.cpp',
      'features.v3.title': 'Local Whisper AI, Text Editing & Subtitles',
      'features.v3.desc':
        'Runs 100% offline on your machine with on-demand GGML models (tiny, base, small) — zero cloud uploads, no API keys, and no recurring fees.',
      'features.v3.p1.title': 'Filler-Word & Pause Removal (DE/EN)',
      'features.v3.p1.desc':
        'Detects "um", "uh", "like", "äh", "ähm", and long speaking pauses, automatically trimming them from clip starts and ends.',
      'features.v3.p2.title': 'Full-Text Search & Sentence Culling',
      'features.v3.p2.desc':
        'Search across all clips by spoken words and exclude stumbled sentences with one click directly in the Review view.',
      'features.v3.p3.title': 'Timeline-Synced .srt Export',
      'features.v3.p3.desc':
        'Optionally writes a companion .srt subtitle track matched to your exact cut FCPXML timing for DaVinci Resolve 21.',
      'resolve.eyebrow': 'Seamless Handoff · DaVinci Resolve 21 Free',
      'resolve.title': 'Keep editing right away — zero re-encoding, zero quality loss',
      'resolve.lead':
        'Leonardo PreCut does not replace your NLE — it eliminates the tedious prep work. One import in DaVinci Resolve and your full rough-cut timeline is ready for fine cutting, color grading, and delivery.',
      'resolve.p1.title': 'Original camera files stay untouched',
      'resolve.p1.desc':
        'The FCPXML file links directly to your original 4K/10-bit camera files — no duplicated disk space, no generational transcoding loss.',
      'resolve.p2.title': 'Reliable ducking fallbacks for Resolve',
      'resolve.p2.desc':
        'Choose between volume keyframes, split music segments + markers, or marker-only ducking — maximum compatibility with any Resolve setup.',
      'resolve.p3.title': '100% Offline with zero cloud uploads',
      'resolve.p3.desc':
        'No account required, no telemetry, no uploading personal travel or family videos. Everything stays on your local drive.',
      'resolve.specTitle': 'Export Profile',
      'resolve.specBadge': 'Resolve 21 Ready',
      'resolve.spec1.label': 'Interchange Format',
      'resolve.spec1.value': 'FCPXML 1.9 (frame-accurate)',
      'resolve.spec2.label': 'Track Layout',
      'resolve.spec2.value': 'V1 Video · A1 Dialogue · A2 Music · ST1 SRT',
      'resolve.spec3.label': 'Ducking Modes',
      'resolve.spec3.value': 'Keyframes / Segments + Markers / Markers Only',
      'resolve.spec4.label': 'Local Engines',
      'resolve.spec4.value': 'LGPL-FFmpeg + whisper.cpp (offline)',
      'resolve.spec5.label': 'Subtitles',
      'resolve.spec5.value': 'Synced .srt Subtitle File (Whisper)',
      'resolve.specNote': 'Compatible with DaVinci Resolve 21 Free & Studio on Windows and macOS.',
      'download.eyebrow': 'Free & Open Source',
      'download.title': 'Get Leonardo PreCut for your machine',
      'download.subtitle':
        'Ready-to-run installers for Windows and macOS straight from GitHub Releases — including bundled LGPL-FFmpeg sidecars.',
      'download.win.label': 'Windows x64',
      'download.win.sub': 'Installer (MSI / NSIS)',
      'download.macArm.label': 'macOS Apple Silicon',
      'download.macArm.sub': 'Universal / M1–M4 (DMG)',
      'download.macIntel.label': 'macOS Intel',
      'download.macIntel.sub': 'x86_64 (DMG)',
      'download.githubCta': 'Source Code & Star on GitHub',
      'download.note': 'MIT License · Built with Tauri 2, Rust, Vue 3, LGPL-FFmpeg & whisper.cpp.',
      'footer.tagline': 'Local travel video rough cut for DaVinci Resolve 21.',
      'footer.license':
        'Open Source under MIT License · Media processing via LGPL-FFmpeg & whisper.cpp.',
      'footer.repo': 'GitHub Repository',
      'footer.releases': 'Releases',
      'footer.issues': 'Issues & Feedback',
      // Simulator stage UI strings (5 real app views)
      'sim.import.header': 'Active Project · Alpine Trip 2026',
      'sim.import.sub': 'project-Alpine-Trip-2026.json · .cutcache/ ready',
      'sim.import.stat1': '48 Clips',
      'sim.import.stat2': '4 Cameras',
      'sim.import.stat3': '100% analyzed',
      'sim.import.folderTitle': 'Folder Import (Raw Footage)',
      'sim.import.folderBadge': 'Recursive · FFprobe',
      'sim.import.folderDesc':
        'Scans camera, drone, smartphone, and action cam folders locally — original files remain untouched.',
      'sim.import.progressText': '48 / 48 clips indexed & 5 thumbnails cached',
      'sim.import.resolveTitle': 'Load Resolve Timeline (FCPXML)',
      'sim.import.resolveBadge': 'Optional',
      'sim.import.resolveDesc':
        'Imports a pre-sorted timeline from DaVinci Resolve 21 including clip order, in/out ranges, and FPS.',
      'sim.import.resolveBtn': 'Import FCPXML…',
      'sim.import.nextCta': 'Continue to 2. Review & Sync →',
      'sim.review.search': 'Search transcript: “ridge”',
      'sim.review.fAll': 'All 48',
      'sim.review.fFav': 'Favorites 12',
      'sim.review.fSpeech': 'Speech 9',
      'sim.review.fRejected': 'Culled 6',
      'sim.review.syncBadge': 'Camera Sync: DJI Mini 4 +02:00:00',
      'sim.review.syncBefore': 'DJI Mini 4 (−02:00 UTC) → +2h synced',
      'sim.analyze.s1Status': 'Sharp · Stable',
      'sim.analyze.s2Status': 'Well Exposed',
      'sim.analyze.s3Status': 'Shaky / Culled',
      'sim.analyze.s4Status': 'Favorite + Speech',
      'sim.analyze.whisperPrefix': '“We are standing at the ridge,',
      'sim.analyze.whisperFiller': 'um',
      'sim.analyze.whisperSuffix': 'and the view is unbelievable.”',
      'sim.analyze.whisperBadge': 'whisper.cpp · Filler removed',
      'sim.rules.tab1': 'Cuts & Variety',
      'sim.rules.tab2': 'J/L & Music',
      'sim.rules.tab3': 'Whisper AI',
      'sim.rules.preset1': 'Calm',
      'sim.rules.preset2': 'Balanced',
      'sim.rules.preset3': 'Dynamic',
      'sim.rules.s1Label': 'Target Runtime (Cutdown)',
      'sim.rules.s1Val': '03:30 min',
      'sim.rules.s2Label': 'Min. Sharpness Score',
      'sim.rules.s2Val': '65%',
      'sim.rules.s3Label': 'J/L-Cut Overhang',
      'sim.rules.s3Val': '10 Frames',
      'sim.rules.t1': 'Variety Rules (GPS & Similarity)',
      'sim.rules.t2': 'Beat-Sync Snapping (120 BPM)',
      'sim.rules.t3': 'Whisper Filler-Word & Pause Trim',
      'sim.rules.sumTitle': 'Cut Plan Live Summary',
      'sim.rules.sumBadge': 'Ready',
      'sim.rules.k1Label': 'Selected Clips',
      'sim.rules.k1Val': '32 / 48',
      'sim.rules.k2Label': 'Target Runtime',
      'sim.rules.k2Val': '03:28 min',
      'sim.rules.k3Label': 'J/L Audio Cuts',
      'sim.rules.k3Val': '14 Cuts',
      'sim.rules.k4Label': 'Music Ducking',
      'sim.rules.k4Val': '−18 dB · SRT',
      'sim.rules.calcCta': 'Calculate Cut Plan',
      'sim.rules.nextCta': '4. Timeline & Music →',
      'sim.timeline.proxyBadge': 'PROXY 960p · SDR',
      'sim.timeline.clipLabel': 'Sony_A7IV_201.MP4',
      'sim.timeline.inspTab1': 'Music',
      'sim.timeline.inspTab2': 'Clip',
      'sim.timeline.inspTab3': 'Alternatives',
      'sim.timeline.inspTrack': 'Music Track',
      'sim.timeline.inspTrackVal': 'Alpine_Horizon.mp3',
      'sim.timeline.inspBpm': 'Tempo / Beats',
      'sim.timeline.inspBpmVal': '120 BPM · Snapping',
      'sim.timeline.inspDuck': 'Speech Ducking',
      'sim.timeline.inspDuckVal': '−18 dB (smooth ramp)',
      'sim.timeline.inspJl': 'Active J/L Offset',
      'sim.timeline.inspJlVal': 'J: 10f · L: 12f',
      'sim.timeline.trackV1': 'V1 Video',
      'sim.timeline.trackA1': 'A1 Dialogue',
      'sim.timeline.trackA2': 'A2 Music',
      'sim.timeline.jlBadge': 'J/L-Cut',
      'sim.timeline.speech': 'Speech (Dialogue)',
      'sim.export.leftTitle': 'Export Options · DaVinci Resolve 21',
      'sim.export.opt1': 'J/L-Cuts on Separate Audio Lane',
      'sim.export.opt2': 'Music Track & −18 dB Ducking',
      'sim.export.opt3': 'Chapter & Clip-Status Markers',
      'sim.export.opt4': 'Synced SRT Subtitles (.srt)',
      'sim.export.fallbackLabel': 'Ducking Mode',
      'sim.export.fallbackVal': 'Segments + Markers',
      'sim.export.filePath': 'D:/Trips/Alpine-2026/Alpine-Trip-2026.fcpxml',
      'sim.export.rightTitle': 'Resolve 21 Timeline Preview',
      'sim.export.badge': '0s Re-encode',
      'sim.export.v1': 'V1',
      'sim.export.a1': 'A1 Dialogue',
      'sim.export.a2': 'A2 Music',
      'sim.export.st1': 'ST1 SRT',
      'sim.export.markerChapter': 'Chapter 01',
      'sim.export.markerDuck': 'Ducking −18 dB',
      'sim.export.footerNote': 'Original media linked directly · FCPXML 1.9 + .srt',
      'sim.export.exportCta': 'Export FCPXML 1.9 + SRT',
    },
  };

  /**
   * Application state.
   */
  const state = {
    lang: 'de',
    step: 0,
    isPlaying: false,
    userPaused: false,
    isVisible: true,
    reducedMotion: false,
    rafId: 0,
    stepStartTime: 0,
    elapsedMs: 0,
  };

  /**
   * Cached DOM references.
   */
  const dom = {
    langDe: null,
    langEn: null,
    demoRoot: null,
    stepButtons: [],
    playToggle: null,
    progressBar: null,
    stage: null,
    caption: null,
  };

  /**
   * Look up a localized string by key.
   * @param {string} key
   * @returns {string}
   */
  function t(key) {
    const dict = I18N[state.lang] || I18N.de;
    if (Object.prototype.hasOwnProperty.call(dict, key)) {
      return dict[key];
    }
    if (Object.prototype.hasOwnProperty.call(I18N.de, key)) {
      return I18N.de[key];
    }
    return key;
  }

  /**
   * Helper to create an HTML element safely without innerHTML.
   * @param {string} tag
   * @param {string} [className]
   * @param {string} [text]
   * @returns {HTMLElement}
   */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (typeof text === 'string') {
      node.textContent = text;
    }
    return node;
  }

  /**
   * Helper to create an SVG element safely.
   * @param {string} tag
   * @param {Record<string, string>} [attrs]
   * @returns {SVGElement}
   */
  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        node.setAttribute(k, v);
      });
    }
    return node;
  }

  /**
   * Detect initial language from localStorage or navigator.language.
   * @returns {'de' | 'en'}
   */
  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'de' || saved === 'en') {
        return saved;
      }
    } catch (err) {
      console.warn('Unable to read language preference from localStorage:', err);
    }
    const navLang = (navigator.language || '').toLowerCase();
    return navLang.startsWith('de') ? 'de' : 'en';
  }

  /**
   * Persist chosen language to localStorage.
   * @param {'de' | 'en'} lang
   */
  function saveLang(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) {
      console.warn('Unable to persist language preference to localStorage:', err);
    }
  }

  /**
   * Apply the active language across document metadata, `[data-i18n]` nodes,
   * language toggle buttons, and the active workflow simulator step.
   * @param {'de' | 'en'} lang
   * @param {boolean} [persist]
   */
  function setLanguage(lang, persist = false) {
    state.lang = lang === 'en' ? 'en' : 'de';
    if (persist) {
      saveLang(state.lang);
    }

    document.documentElement.lang = state.lang;
    document.title = t('pageTitle');

    const dict = I18N[state.lang];
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
        node.textContent = dict[key];
      }
    });

    document.querySelectorAll('[data-i18n-aria]').forEach((node) => {
      const key = node.getAttribute('data-i18n-aria');
      if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
        node.setAttribute('aria-label', dict[key]);
      }
    });

    if (dom.langDe && dom.langEn) {
      const isDe = state.lang === 'de';
      dom.langDe.classList.toggle('is-active', isDe);
      dom.langDe.classList.toggle('active', isDe);
      dom.langDe.setAttribute('aria-pressed', String(isDe));

      dom.langEn.classList.toggle('is-active', !isDe);
      dom.langEn.classList.toggle('active', !isDe);
      dom.langEn.setAttribute('aria-pressed', String(!isDe));
    }

    updatePlayButtonUI();
    renderStage(state.step);
  }

  /**
   * Build a crisp, 0 KB stylized SVG travel scene for clip thumbnails & NLE monitor.
   * @param {'drone' | 'lake' | 'action' | 'interview'} sceneType
   * @returns {SVGElement}
   */
  function buildTravelSceneSvg(sceneType) {
    const svg = svgEl('svg', {
      class: 'sim-scene-svg',
      viewBox: '0 0 240 120',
      preserveAspectRatio: 'xMidYMid slice',
      'aria-hidden': 'true',
    });

    if (sceneType === 'drone') {
      svg.append(
        svgEl('rect', { width: '240', height: '120', fill: '#0b2234' }),
        svgEl('circle', { cx: '180', cy: '30', r: '18', fill: 'rgba(242, 178, 56, 0.22)' }),
        svgEl('circle', { cx: '180', cy: '30', r: '9', fill: '#f2b238' }),
        svgEl('polygon', {
          points: '0,92 52,42 108,82 162,28 240,94 240,120 0,120',
          fill: '#12384c',
        }),
        svgEl('polygon', {
          points: '142,48 162,28 182,48 168,45 162,52 154,45',
          fill: 'rgba(224, 242, 254, 0.72)',
        }),
        svgEl('polygon', {
          points: '0,104 72,62 138,98 202,68 240,104 240,120 0,120',
          fill: '#0c2738',
        }),
        svgEl('path', {
          d: 'M 0 108 Q 70 96 140 108 T 240 104',
          fill: 'none',
          stroke: 'rgba(28, 196, 191, 0.55)',
          'stroke-width': '2',
        }),
      );
      return svg;
    }

    if (sceneType === 'lake') {
      svg.append(
        svgEl('rect', { width: '240', height: '120', fill: '#112545' }),
        svgEl('circle', { cx: '120', cy: '52', r: '22', fill: 'rgba(56, 189, 248, 0.2)' }),
        svgEl('circle', { cx: '120', cy: '52', r: '11', fill: '#38bdf8' }),
        svgEl('polygon', {
          points: '0,70 46,38 96,66 154,34 214,66 240,54 240,72 0,72',
          fill: '#17345a',
        }),
        svgEl('rect', { x: '0', y: '72', width: '240', height: '48', fill: '#0b1d36' }),
        svgEl('line', {
          x1: '86',
          y1: '84',
          x2: '154',
          y2: '84',
          stroke: 'rgba(56, 189, 248, 0.5)',
          'stroke-width': '2',
        }),
        svgEl('line', {
          x1: '98',
          y1: '94',
          x2: '142',
          y2: '94',
          stroke: 'rgba(28, 196, 191, 0.45)',
          'stroke-width': '2',
        }),
        svgEl('line', {
          x1: '108',
          y1: '104',
          x2: '132',
          y2: '104',
          stroke: 'rgba(56, 189, 248, 0.35)',
          'stroke-width': '2',
        }),
      );
      return svg;
    }

    if (sceneType === 'action') {
      svg.append(
        svgEl('rect', { width: '240', height: '120', fill: '#221728' }),
        svgEl('polygon', { points: '0,88 68,46 140,74 240,36 240,120 0,120', fill: '#2e1f33' }),
        svgEl('path', {
          d: 'M 20 116 Q 92 78 136 86 T 232 54',
          fill: 'none',
          stroke: 'rgba(248, 113, 113, 0.65)',
          'stroke-width': '4',
          'stroke-linecap': 'round',
        }),
        svgEl('line', {
          x1: '16',
          y1: '24',
          x2: '66',
          y2: '32',
          stroke: 'rgba(248, 113, 113, 0.45)',
          'stroke-width': '2',
        }),
        svgEl('line', {
          x1: '170',
          y1: '18',
          x2: '226',
          y2: '26',
          stroke: 'rgba(242, 178, 56, 0.4)',
          'stroke-width': '2',
        }),
      );
      return svg;
    }

    // interview: warm golden-hour ridge silhouette + subtle audio bars
    svg.append(
      svgEl('rect', { width: '240', height: '120', fill: '#172638' }),
      svgEl('circle', { cx: '190', cy: '32', r: '26', fill: 'rgba(242, 178, 56, 0.2)' }),
      svgEl('polygon', { points: '0,94 64,54 134,80 240,46 240,120 0,120', fill: '#1e3547' }),
      svgEl('circle', { cx: '92', cy: '54', r: '15', fill: '#0b1522' }),
      svgEl('path', {
        d: 'M 58 120 C 60 88 76 74 92 74 C 108 74 124 88 126 120 Z',
        fill: '#0b1522',
      }),
      svgEl('rect', { x: '152', y: '62', width: '4', height: '18', rx: '2', fill: '#f2b238' }),
      svgEl('rect', { x: '160', y: '54', width: '4', height: '26', rx: '2', fill: '#1cc4bf' }),
      svgEl('rect', { x: '168', y: '60', width: '4', height: '20', rx: '2', fill: '#38bdf8' }),
      svgEl('rect', { x: '176', y: '50', width: '4', height: '30', rx: '2', fill: '#f2b238' }),
      svgEl('rect', { x: '184', y: '64', width: '4', height: '16', rx: '2', fill: '#1cc4bf' }),
    );
    return svg;
  }

  /**
   * Step 0 — 1. Import (ImportView): Active project status bar + 2-column Folder & FCPXML cards.
   * @returns {HTMLElement}
   */
  function buildStepImport() {
    const wrap = el('div', 'sim-stage-inner');

    const header = el('div', 'app-view-header');
    const titleGroup = el('div', 'app-view-title-group');
    titleGroup.append(
      el('span', 'app-view-title', t('sim.import.header')),
      el('span', 'app-view-sub', t('sim.import.sub')),
    );
    const stats = el('div', 'app-stat-row');
    stats.append(
      el('span', 'sim-badge sim-badge-teal', t('sim.import.stat1')),
      el('span', 'sim-badge sim-badge-cyan', t('sim.import.stat2')),
      el('span', 'sim-badge sim-badge-gold', t('sim.import.stat3')),
    );
    header.append(titleGroup, stats);
    wrap.append(header);

    const grid = el('div', 'app-import-grid');

    // Left panel: Folder Import
    const folderPanel = el('div', 'app-panel app-panel-highlight sim-card');
    folderPanel.style.setProperty('--sim-i', '0');
    const folderHead = el('div', 'app-panel-head');
    folderHead.append(
      el('strong', '', t('sim.import.folderTitle')),
      el('span', 'sim-badge sim-badge-teal', t('sim.import.folderBadge')),
    );
    const dropzone = el('div', 'app-dropzone');
    const camPills = el('div', 'app-cam-pills');
    ['DJI Mini 4 (4K)', 'iPhone 15 (9:16)', 'GoPro Hero 12', 'Sony A7 IV'].forEach((cam) => {
      camPills.append(el('span', 'sim-pill', cam));
    });
    const miniProgress = el('div', 'app-mini-progress');
    miniProgress.append(el('div', 'app-mini-progress-bar'));
    dropzone.append(
      camPills,
      miniProgress,
      el('span', 'sim-stage-meta', t('sim.import.progressText')),
    );
    folderPanel.append(
      folderHead,
      el('p', 'app-panel-desc', t('sim.import.folderDesc')),
      dropzone,
      el('span', 'app-cta-pill', t('sim.import.nextCta')),
    );

    // Right panel: Resolve FCPXML Import
    const resolvePanel = el('div', 'app-panel sim-card');
    resolvePanel.style.setProperty('--sim-i', '1');
    const resolveHead = el('div', 'app-panel-head');
    resolveHead.append(
      el('strong', '', t('sim.import.resolveTitle')),
      el('span', 'sim-badge sim-badge-cyan', t('sim.import.resolveBadge')),
    );
    resolvePanel.append(
      resolveHead,
      el('p', 'app-panel-desc', t('sim.import.resolveDesc')),
      el('div', 'app-file-path', 'FCPXML 1.9 / 1.10 / 1.11 · Resolve 21'),
      el('span', 'app-cta-pill app-cta-pill-muted', t('sim.import.resolveBtn')),
    );

    grid.append(folderPanel, resolvePanel);
    wrap.append(grid);
    return wrap;
  }

  /**
   * Step 1 — 2. Sichten & Sync (ReviewView): Filter toolbar, compact Camera Sync drawer,
   * 4-clip grid with stylized SVG travel thumbnails & Whisper filler-word strip.
   * @returns {HTMLElement}
   */
  function buildStepReview() {
    const wrap = el('div', 'sim-stage-inner');

    const toolbar = el('div', 'app-review-toolbar');
    toolbar.append(el('span', 'app-search-chip', `⌕  ${t('sim.review.search')}`));
    const chips = el('div', 'app-stat-row');
    chips.append(
      el('span', 'sim-badge sim-badge-teal', t('sim.review.fAll')),
      el('span', 'sim-badge sim-badge-gold', t('sim.review.fFav')),
      el('span', 'sim-badge sim-badge-cyan', t('sim.review.fSpeech')),
      el('span', 'sim-badge sim-badge-danger', t('sim.review.fRejected')),
    );
    toolbar.append(chips);
    wrap.append(toolbar);

    // Compact Camera Sync Drawer
    const syncDrawer = el('div', 'app-sync-drawer');
    const syncHead = el('div', 'sim-stage-header');
    syncHead.append(
      el('span', 'sim-badge sim-badge-gold', t('sim.review.syncBadge')),
      el('span', 'sim-stage-meta', t('sim.review.syncBefore')),
    );
    const laneDrone = el('div', 'sim-sync-lane');
    const ghost = el('div', 'sim-sync-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    const shiftBar = el('div', 'sim-sync-bar sim-sync-shift');
    shiftBar.append(
      el('span', '', 'DJI_Mini4_012.MP4'),
      el('span', 'sim-badge sim-badge-gold', '+2h'),
    );
    laneDrone.append(ghost, shiftBar);
    syncDrawer.append(syncHead, laneDrone);
    wrap.append(syncDrawer);

    // 4-Clip Review Grid with SVG travel scenes + scan beam
    const scanWrap = el('div', 'sim-scan-wrap');
    const beam = el('div', 'sim-scan-beam');
    beam.setAttribute('aria-hidden', 'true');
    scanWrap.append(beam);

    const grid = el('div', 'sim-import-grid');
    const items = [
      {
        file: 'DJI_Mini4_012.MP4',
        scene: 'drone',
        score: '94',
        status: t('sim.analyze.s1Status'),
        badgeClass: 'sim-badge-teal',
        cardClass: '',
      },
      {
        file: 'iPhone_15_089.MOV',
        scene: 'lake',
        score: '89',
        status: t('sim.analyze.s2Status'),
        badgeClass: 'sim-badge-cyan',
        cardClass: '',
      },
      {
        file: 'GoPro_Hero12_044.MP4',
        scene: 'action',
        score: '22',
        status: t('sim.analyze.s3Status'),
        badgeClass: 'sim-badge-danger',
        cardClass: 'is-rejected',
      },
      {
        file: 'Sony_A7IV_201.MP4',
        scene: 'interview',
        score: '96',
        status: t('sim.analyze.s4Status'),
        badgeClass: 'sim-badge-gold',
        cardClass: 'is-favorite',
      },
    ];

    items.forEach((item, idx) => {
      const card = el('div', item.cardClass ? `sim-card ${item.cardClass}` : 'sim-card');
      card.style.setProperty('--sim-i', String(idx));

      const thumb = el('div', 'sim-card-thumb');
      thumb.append(
        buildTravelSceneSvg(item.scene),
        el('span', `sim-badge ${item.badgeClass}`, `${item.score}`),
      );

      const scoreRow = el('div', 'sim-score');
      scoreRow.append(el('span', 'sim-stage-meta', item.status));

      card.append(thumb, el('div', 'sim-card-name', item.file), scoreRow);
      grid.append(card);
    });

    scanWrap.append(grid);
    wrap.append(scanWrap);

    const whisperStrip = el('div', 'sim-whisper-strip');
    const quote = el('p', 'sim-whisper-quote');
    quote.append(
      `${t('sim.analyze.whisperPrefix')} `,
      el('span', 'sim-whisper-filler', t('sim.analyze.whisperFiller')),
      ` ${t('sim.analyze.whisperSuffix')}`,
    );
    whisperStrip.append(
      quote,
      el('span', 'sim-badge sim-badge-cyan', t('sim.analyze.whisperBadge')),
    );
    wrap.append(whisperStrip);
    return wrap;
  }

  /**
   * Step 2 — 3. Schnittregeln (RulesView): 2-column Rules Studio with sub-tabs,
   * presets, sliders, colored toggles, and sticky live summary card.
   * @returns {HTMLElement}
   */
  function buildStepRules() {
    const wrap = el('div', 'sim-stage-inner');
    const layout = el('div', 'app-rules-layout');

    // Left column: Rules tabs, presets, sliders, toggles
    const leftPanel = el('div', 'app-panel sim-card');
    leftPanel.style.setProperty('--sim-i', '0');

    const subtabs = el('div', 'app-subtabs');
    subtabs.append(
      el('span', 'app-subtab is-active', t('sim.rules.tab1')),
      el('span', 'app-subtab', t('sim.rules.tab2')),
      el('span', 'app-subtab', t('sim.rules.tab3')),
    );

    const presets = el('div', 'app-preset-row');
    presets.append(
      el('span', 'sim-pill', t('sim.rules.preset1')),
      el('span', 'sim-badge sim-badge-teal', t('sim.rules.preset2')),
      el('span', 'sim-pill', t('sim.rules.preset3')),
    );

    const sliders = el('div', 'app-slider-list');
    [
      { label: t('sim.rules.s1Label'), val: t('sim.rules.s1Val'), pct: 68 },
      { label: t('sim.rules.s2Label'), val: t('sim.rules.s2Val'), pct: 65 },
      { label: t('sim.rules.s3Label'), val: t('sim.rules.s3Val'), pct: 46 },
    ].forEach((s) => {
      const item = el('div', 'app-slider-item');
      const head = el('div', 'app-slider-head');
      head.append(el('span', '', s.label), el('strong', '', s.val));
      const track = el('div', 'app-slider-track');
      const fill = el('div', 'app-slider-fill');
      fill.style.width = `${s.pct}%`;
      const thumb = el('div', 'app-slider-thumb');
      thumb.style.left = `${s.pct}%`;
      track.append(fill, thumb);
      item.append(head, track);
      sliders.append(item);
    });

    const toggles = el('div', 'app-toggle-list');
    [
      { text: t('sim.rules.t1'), tone: '' },
      { text: t('sim.rules.t2'), tone: 'is-gold' },
      { text: t('sim.rules.t3'), tone: 'is-cyan' },
    ].forEach((tg) => {
      const row = el('div', 'app-toggle-row');
      row.append(
        el('span', '', tg.text),
        el('span', tg.tone ? `app-toggle-switch ${tg.tone}` : 'app-toggle-switch'),
      );
      toggles.append(row);
    });

    leftPanel.append(subtabs, presets, sliders, toggles);

    // Right column: Live Summary card + CTA
    const rightPanel = el('div', 'app-panel app-panel-highlight sim-card');
    rightPanel.style.setProperty('--sim-i', '1');
    const sumHead = el('div', 'app-panel-head');
    sumHead.append(
      el('strong', '', t('sim.rules.sumTitle')),
      el('span', 'sim-badge sim-badge-teal', t('sim.rules.sumBadge')),
    );

    const kpis = el('div', 'app-summary-stats');
    [
      { l: t('sim.rules.k1Label'), v: t('sim.rules.k1Val') },
      { l: t('sim.rules.k2Label'), v: t('sim.rules.k2Val') },
      { l: t('sim.rules.k3Label'), v: t('sim.rules.k3Val') },
      { l: t('sim.rules.k4Label'), v: t('sim.rules.k4Val') },
    ].forEach((kpi) => {
      const box = el('div', 'app-summary-stat');
      box.append(el('span', '', kpi.l), el('strong', '', kpi.v));
      kpis.append(box);
    });

    const ctas = el('div', 'app-stat-row');
    ctas.append(
      el('span', 'app-cta-pill', t('sim.rules.calcCta')),
      el('span', 'app-cta-pill app-cta-pill-muted', t('sim.rules.nextCta')),
    );

    rightPanel.append(sumHead, kpis, ctas);
    layout.append(leftPanel, rightPanel);
    wrap.append(layout);
    return wrap;
  }

  /**
   * Step 3 — 4. Timeline & Musik (TimelineView): NLE Split View with 16:9 Video Monitor
   * + Transport (J/K/L), Inspector panel, and full-width Multi-Track Canvas Timeline.
   * @returns {HTMLElement}
   */
  function buildStepTimeline() {
    const wrap = el('div', 'sim-stage-inner app-nle-split');

    // Top NLE Split: Monitor (left) + Inspector (right)
    const topRow = el('div', 'app-nle-top');

    const monitorCard = el('div', 'app-monitor-card');
    const screen = el('div', 'app-monitor-screen');
    screen.append(buildTravelSceneSvg('interview'));
    const topOverlay = el('div', 'app-monitor-overlay');
    topOverlay.append(
      el('span', 'sim-badge sim-badge-teal', t('sim.timeline.proxyBadge')),
      el('span', 'app-monitor-tc', '00:00:14:08 / 00:03:28:00'),
    );
    const botOverlay = el('div', 'app-monitor-overlay');
    botOverlay.append(
      el('span', 'app-monitor-tc', t('sim.timeline.clipLabel')),
      el('span', 'sim-badge sim-badge-gold', t('sim.timeline.jlBadge')),
    );
    screen.append(topOverlay, botOverlay);

    const transport = el('div', 'app-transport-bar');
    const keys = el('div', 'app-transport-keys');
    keys.append(
      el('span', 'app-kbd', 'J'),
      el('span', 'app-kbd is-primary', '▶'),
      el('span', 'app-kbd', 'K'),
      el('span', 'app-kbd', 'L'),
    );
    transport.append(keys, el('span', 'sim-stage-meta', '25 fps · 4K'));
    monitorCard.append(screen, transport);

    const inspector = el('div', 'app-inspector-card');
    const inspTabs = el('div', 'app-subtabs');
    inspTabs.append(
      el('span', 'app-subtab is-active', t('sim.timeline.inspTab1')),
      el('span', 'app-subtab', t('sim.timeline.inspTab2')),
      el('span', 'app-subtab', t('sim.timeline.inspTab3')),
    );
    inspector.append(inspTabs);
    [
      { k: t('sim.timeline.inspTrack'), v: t('sim.timeline.inspTrackVal') },
      { k: t('sim.timeline.inspBpm'), v: t('sim.timeline.inspBpmVal') },
      { k: t('sim.timeline.inspDuck'), v: t('sim.timeline.inspDuckVal') },
      { k: t('sim.timeline.inspJl'), v: t('sim.timeline.inspJlVal') },
    ].forEach((row) => {
      const r = el('div', 'app-inspector-row');
      r.append(el('span', '', row.k), el('strong', '', row.v));
      inspector.append(r);
    });

    topRow.append(monitorCard, inspector);
    wrap.append(topRow);

    // Bottom Full-Width Multi-Track Canvas Timeline
    const nle = el('div', 'sim-nle');
    const playhead = el('div', 'sim-playhead');
    playhead.setAttribute('aria-hidden', 'true');
    nle.append(playhead);

    const ruler = el('div', 'sim-nle-ruler');
    ruler.append(el('span', '', 'TC'));
    const times = el('div', 'sim-nle-times');
    ['00:00', '00:08', '00:16', '00:24', '00:32'].forEach((tc) => {
      times.append(el('span', '', tc));
    });
    ruler.append(times);
    nle.append(ruler);

    const v1Track = el('div', 'sim-track');
    v1Track.append(el('div', 'sim-track-label', t('sim.timeline.trackV1')));
    const v1Lane = el('div', 'sim-track-lane');

    const v1Clip1 = el('div', 'sim-clip sim-clip-v1');
    v1Clip1.style.left = '1%';
    v1Clip1.style.width = '30%';
    v1Clip1.append(el('span', '', 'DJI_Mini4_012'));

    const v1Clip2 = el('div', 'sim-clip sim-clip-v3');
    v1Clip2.style.left = '32%';
    v1Clip2.style.width = '36%';
    v1Clip2.append(
      el('span', '', 'Sony_A7IV_201'),
      el('span', 'sim-clip-jl', t('sim.timeline.jlBadge')),
    );

    const v1Clip3 = el('div', 'sim-clip sim-clip-v2');
    v1Clip3.style.left = '69%';
    v1Clip3.style.width = '30%';
    v1Clip3.append(el('span', '', 'iPhone_15_089'));

    v1Lane.append(v1Clip1, v1Clip2, v1Clip3);
    v1Track.append(v1Lane);

    const a1Track = el('div', 'sim-track');
    a1Track.append(el('div', 'sim-track-label', t('sim.timeline.trackA1')));
    const a1Lane = el('div', 'sim-track-lane');
    const speechBlock = el('div', 'sim-speech-block');
    speechBlock.style.left = '26%';
    speechBlock.style.width = '48%';
    speechBlock.textContent = `J ◀  ${t('sim.timeline.speech')}  ▶ L`;
    a1Lane.append(speechBlock);
    a1Track.append(a1Lane);

    const a2Track = el('div', 'sim-track');
    a2Track.append(el('div', 'sim-track-label', t('sim.timeline.trackA2')));
    const a2Lane = el('div', 'sim-track-lane sim-track-lane-music');

    const wave = el('div', 'sim-wave-bars');
    [
      42, 66, 52, 78, 58, 72, 46, 26, 22, 18, 24, 20, 22, 18, 22, 20, 24, 26, 54, 76, 62, 82, 58,
      70, 48, 66, 54, 62,
    ].forEach((h) => {
      const bar = el('span', 'sim-wave-bar');
      bar.style.height = `${h}%`;
      wave.append(bar);
    });

    const beatTicks = el('div', 'sim-beat-ticks');
    beatTicks.setAttribute('aria-hidden', 'true');
    [12, 24, 36, 48, 60, 72, 84, 94].forEach((pct) => {
      const tickNode = el('span', 'sim-beat-tick');
      tickNode.style.left = `${pct}%`;
      beatTicks.append(tickNode);
    });

    const duckSvg = svgEl('svg', {
      class: 'sim-duck-svg',
      viewBox: '0 0 400 54',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    duckSvg.append(
      svgEl('path', {
        class: 'sim-duck-path',
        d: 'M 0 12 L 96 12 C 108 12, 114 42, 128 42 L 284 42 C 298 42, 304 12, 316 12 L 400 12',
      }),
    );

    a2Lane.append(wave, beatTicks, duckSvg);
    a2Track.append(a2Lane);

    nle.append(v1Track, a1Track, a2Track);
    wrap.append(nle);
    return wrap;
  }

  /**
   * Step 4 — 5. Export (ExportView): 2-column Glass Export Studio with Resolve 21
   * toggles, file path, 4-track preview (V1/A1/A2/ST1), and primary export CTA.
   * @returns {HTMLElement}
   */
  function buildStepExport() {
    const wrap = el('div', 'sim-stage-inner');
    const layout = el('div', 'app-export-layout');

    // Left column: Export options & toggles
    const leftPanel = el('div', 'app-panel sim-card');
    leftPanel.style.setProperty('--sim-i', '0');
    const leftHead = el('div', 'app-panel-head');
    leftHead.append(
      el('strong', '', t('sim.export.leftTitle')),
      el('span', 'sim-badge sim-badge-teal', 'FCPXML 1.9'),
    );

    const toggles = el('div', 'app-toggle-list');
    [
      { text: t('sim.export.opt1'), tone: '' },
      { text: t('sim.export.opt2'), tone: 'is-gold' },
      { text: t('sim.export.opt3'), tone: 'is-gold' },
      { text: t('sim.export.opt4'), tone: 'is-cyan' },
    ].forEach((tg) => {
      const row = el('div', 'app-toggle-row');
      row.append(
        el('span', '', tg.text),
        el('span', tg.tone ? `app-toggle-switch ${tg.tone}` : 'app-toggle-switch'),
      );
      toggles.append(row);
    });

    const fallbackRow = el('div', 'app-inspector-row');
    fallbackRow.append(
      el('span', '', t('sim.export.fallbackLabel')),
      el('strong', '', t('sim.export.fallbackVal')),
    );

    leftPanel.append(
      leftHead,
      toggles,
      fallbackRow,
      el('div', 'app-file-path', t('sim.export.filePath')),
    );

    // Right column: Resolve 21 Timeline Preview & Export CTA
    const rightPanel = el('div', 'app-panel app-panel-highlight sim-card');
    rightPanel.style.setProperty('--sim-i', '1');
    const resolveHead = el('div', 'app-panel-head');
    resolveHead.append(
      el('strong', '', t('sim.export.rightTitle')),
      el('span', 'sim-badge sim-badge-teal', t('sim.export.badge')),
    );

    const tracks = el('div', 'sim-resolve-tracks');

    const rV1 = el('div', 'sim-resolve-row');
    rV1.append(el('span', '', t('sim.export.v1')));
    const rV1Bar = el('div', 'sim-resolve-bar');
    const vSeg1 = el('span', 'sim-resolve-seg sim-clip-v1');
    vSeg1.style.width = '30%';
    const vSeg2 = el('span', 'sim-resolve-seg sim-clip-v3');
    vSeg2.style.width = '38%';
    const vSeg3 = el('span', 'sim-resolve-seg sim-clip-v2');
    vSeg3.style.width = '32%';
    const mChapter1 = el('span', 'sim-marker-dot');
    mChapter1.style.left = '30%';
    mChapter1.title = t('sim.export.markerChapter');
    const mChapter2 = el('span', 'sim-marker-dot');
    mChapter2.style.left = '69%';
    mChapter2.title = t('sim.export.markerChapter');
    rV1Bar.append(vSeg1, vSeg2, vSeg3, mChapter1, mChapter2);
    rV1.append(rV1Bar);

    const rA1 = el('div', 'sim-resolve-row');
    rA1.append(el('span', '', t('sim.export.a1')));
    const rA1Bar = el('div', 'sim-resolve-bar');
    const a1Spacer = el('span', 'sim-resolve-seg');
    a1Spacer.style.width = '24%';
    const a1Speech = el('span', 'sim-resolve-seg sim-clip-v3');
    a1Speech.style.width = '50%';
    rA1Bar.append(a1Spacer, a1Speech);
    rA1.append(rA1Bar);

    const rA2 = el('div', 'sim-resolve-row');
    rA2.append(el('span', '', t('sim.export.a2')));
    const rA2Bar = el('div', 'sim-resolve-bar');
    const a2Seg = el('span', 'sim-resolve-seg sim-clip-v2');
    a2Seg.style.width = '100%';
    const mDuck1 = el('span', 'sim-marker-dot');
    mDuck1.style.left = '25%';
    mDuck1.title = t('sim.export.markerDuck');
    const mDuck2 = el('span', 'sim-marker-dot');
    mDuck2.style.left = '74%';
    mDuck2.title = t('sim.export.markerDuck');
    rA2Bar.append(a2Seg, mDuck1, mDuck2);
    rA2.append(rA2Bar);

    const rSt1 = el('div', 'sim-resolve-row');
    rSt1.append(el('span', '', t('sim.export.st1')));
    const rSt1Bar = el('div', 'sim-resolve-bar');
    const st1Spacer = el('span', 'sim-resolve-seg');
    st1Spacer.style.width = '26%';
    const st1Seg = el('span', 'sim-resolve-seg sim-resolve-seg-srt');
    st1Seg.style.width = '46%';
    rSt1Bar.append(st1Spacer, st1Seg);
    rSt1.append(rSt1Bar);

    tracks.append(rV1, rA1, rA2, rSt1);
    rightPanel.append(
      resolveHead,
      tracks,
      el('div', 'sim-stage-meta', t('sim.export.footerNote')),
      el('span', 'app-cta-pill', t('sim.export.exportCta')),
    );

    layout.append(leftPanel, rightPanel);
    wrap.append(layout);
    return wrap;
  }

  /**
   * Keep the active tab button horizontally visible inside `.demo-tabs`
   * on narrow screens without ever scrolling the page viewport.
   * @param {HTMLElement} btn
   */
  function scrollTabIntoContainer(btn) {
    const container = btn.parentElement;
    if (!container || container.scrollWidth <= container.clientWidth) {
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.left < containerRect.left) {
      container.scrollLeft += btnRect.left - containerRect.left;
    } else if (btnRect.right > containerRect.right) {
      container.scrollLeft += btnRect.right - containerRect.right;
    }
  }

  /**
   * Render the active step into `#demo-stage` and update `#demo-caption` & tabs.
   * @param {number} stepIndex
   */
  function renderStage(stepIndex) {
    const normalized = ((stepIndex % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
    state.step = normalized;

    dom.stepButtons.forEach((btn, idx) => {
      const isActive = idx === normalized;
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-done', idx < normalized);
      btn.setAttribute('aria-selected', String(isActive));
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
      if (isActive) {
        scrollTabIntoContainer(btn);
      }
    });

    if (dom.stage) {
      const builders = [
        buildStepImport,
        buildStepReview,
        buildStepRules,
        buildStepTimeline,
        buildStepExport,
      ];
      const scene = builders[normalized]();
      dom.stage.replaceChildren(scene);
      dom.stage.dataset.step = String(normalized);
      dom.stage.setAttribute('aria-labelledby', `demo-tab-${normalized}`);
    }

    if (dom.caption) {
      dom.caption.textContent = t(`demo.step${normalized}.caption`);
    }
  }

  /**
   * Update `#demo-progress-bar` smoothly (0..1).
   * @param {number} ratio
   */
  function setProgress(ratio) {
    if (!dom.progressBar) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, ratio));
    dom.progressBar.style.transform = `scaleX(${clamped})`;
  }

  /**
   * Update `#demo-play-toggle` text and `aria-label` (WCAG 2.2.2 compliant:
   * visible label and accessible name switch between Pause/Play without conflicting `aria-pressed`).
   */
  function updatePlayButtonUI() {
    if (!dom.playToggle) {
      return;
    }
    const playing = state.isPlaying;
    const labelText = playing ? t('demo.pause') : t('demo.play');
    const labelSpan = dom.playToggle.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = labelText;
    } else {
      dom.playToggle.textContent = labelText;
    }
    dom.playToggle.setAttribute('aria-label', playing ? t('demo.pauseAria') : t('demo.playAria'));
    dom.playToggle.dataset.state = playing ? 'playing' : 'paused';
  }

  /**
   * Stop the rAF timer loop.
   */
  function stopLoop() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  }

  /**
   * Tick the 5-second auto-advance loop using requestAnimationFrame.
   * @param {number} now
   */
  function tick(now) {
    if (!state.isPlaying) {
      stopLoop();
      return;
    }

    const elapsed = now - state.stepStartTime;
    state.elapsedMs = elapsed;

    if (elapsed >= STEP_DURATION_MS) {
      state.elapsedMs = 0;
      state.stepStartTime = now;
      renderStage(state.step + 1);
      setProgress(0);
    } else {
      setProgress(elapsed / STEP_DURATION_MS);
    }

    state.rafId = requestAnimationFrame(tick);
  }

  /**
   * Start or resume auto-advance playback.
   */
  function startPlayback() {
    if (state.isPlaying) {
      return;
    }
    state.isPlaying = true;
    state.stepStartTime = performance.now() - state.elapsedMs;
    updatePlayButtonUI();
    stopLoop();
    state.rafId = requestAnimationFrame(tick);
  }

  /**
   * Pause auto-advance playback, preserving progress in the current step.
   */
  function pausePlayback() {
    if (!state.isPlaying) {
      updatePlayButtonUI();
      return;
    }
    state.isPlaying = false;
    stopLoop();
    updatePlayButtonUI();
  }

  /**
   * Jump directly to a specific step and reset the step progress bar.
   * @param {number} stepIndex
   */
  function selectStep(stepIndex) {
    state.elapsedMs = 0;
    state.stepStartTime = performance.now();
    renderStage(stepIndex);
    setProgress(state.isPlaying ? 0 : 1);
  }

  /**
   * Bind event listeners for language switcher, simulator tabs, keyboard nav,
   * play/pause control, reduced-motion media query, and IntersectionObserver.
   */
  function bindEvents() {
    if (dom.langDe) {
      dom.langDe.addEventListener('click', () => setLanguage('de', true));
    }
    if (dom.langEn) {
      dom.langEn.addEventListener('click', () => setLanguage('en', true));
    }

    dom.stepButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        const parsed = Number.parseInt(btn.dataset.step ?? String(idx), 10);
        selectStep(Number.isNaN(parsed) ? idx : parsed);
      });

      btn.addEventListener('keydown', (event) => {
        let nextIndex = -1;
        if (event.key === 'ArrowRight') {
          nextIndex = (idx + 1) % dom.stepButtons.length;
        } else if (event.key === 'ArrowLeft') {
          nextIndex = (idx - 1 + dom.stepButtons.length) % dom.stepButtons.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = dom.stepButtons.length - 1;
        }

        if (nextIndex >= 0) {
          event.preventDefault();
          selectStep(nextIndex);
          dom.stepButtons[nextIndex].focus({ preventScroll: true });
        }
      });
    });

    if (dom.playToggle) {
      dom.playToggle.addEventListener('click', () => {
        if (state.isPlaying) {
          state.userPaused = true;
          pausePlayback();
        } else {
          state.userPaused = false;
          if (state.elapsedMs >= STEP_DURATION_MS) {
            state.elapsedMs = 0;
          }
          startPlayback();
        }
      });
    }

    // Respect prefers-reduced-motion dynamically
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = motionQuery.matches;
    const handleMotionChange = (event) => {
      state.reducedMotion = event.matches;
      if (state.reducedMotion) {
        pausePlayback();
        setProgress(1);
      } else if (!state.userPaused && state.isVisible && !document.hidden) {
        startPlayback();
      }
    };
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', handleMotionChange);
    }

    // Pause automatically when #workflow-demo scrolls out of viewport
    if (dom.demoRoot && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          state.isVisible = entry.isIntersecting;
          if (!state.isVisible) {
            pausePlayback();
          } else if (!state.userPaused && !state.reducedMotion && !document.hidden) {
            startPlayback();
          }
        },
        { threshold: 0.15 },
      );
      observer.observe(dom.demoRoot);
    }

    // Pause when browser tab is hidden to save CPU/battery
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pausePlayback();
      } else if (!state.userPaused && !state.reducedMotion && state.isVisible) {
        startPlayback();
      }
    });
  }

  /**
   * Initialize DOM references, language, and simulator state.
   */
  function init() {
    dom.langDe = document.getElementById('lang-de');
    dom.langEn = document.getElementById('lang-en');
    dom.demoRoot = document.getElementById('workflow-demo');
    dom.stepButtons = Array.from(document.querySelectorAll('.demo-step-btn'));
    dom.playToggle = document.getElementById('demo-play-toggle');
    dom.progressBar = document.getElementById('demo-progress-bar');
    dom.stage = document.getElementById('demo-stage');
    dom.caption = document.getElementById('demo-caption');

    bindEvents();
    setLanguage(detectInitialLang(), false);

    if (state.reducedMotion) {
      state.isPlaying = false;
      updatePlayButtonUI();
      setProgress(1);
    } else if (dom.demoRoot) {
      startPlayback();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
