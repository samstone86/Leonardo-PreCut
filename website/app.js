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
      'demo.windowTitle': 'Leonardo PreCut — Studio Preview',
      'demo.windowBadge': 'FCPXML 1.9 · SRT · 4K',
      'demo.play': 'Abspielen',
      'demo.pause': 'Pause',
      'demo.playAria': 'Automatischen Ablauf abspielen',
      'demo.pauseAria': 'Automatischen Ablauf pausieren',
      'demo.tab0': 'Import',
      'demo.tab1': 'Analyse & Whisper',
      'demo.tab2': 'Kamera-Sync',
      'demo.tab3': 'Timeline & Audio',
      'demo.tab4': 'Resolve Export',
      'demo.initialCaption':
        'Rohmaterial von Drohne, Actioncam, Smartphone und Kamera in einem Ordner einlesen — ganz ohne Cloud-Upload.',
      'demo.step0.caption':
        '1. Import: Rohmaterial von Drohne, Smartphone, Actioncam und Kamera landet direkt im lokalen Medienpool — ganz ohne Cloud-Upload.',
      'demo.step1.caption':
        '2. Analyse & Whisper: Schärfe, Verwacklung, Belichtung und Sprache werden lokal bewertet. whisper.cpp transkribiert O-Ton offline und schneidet Füllwörter („ähm“) sowie Pausen weg.',
      'demo.step2.caption':
        '3. Kamera-Zeitversatz (Sync): Abweichende UTC- oder Zeitzonen-Uhren (z. B. Drohne −2h) werden automatisch erkannt und chronologisch exakt ausgerichtet.',
      'demo.step3.caption':
        '4. Timeline, J/L-Cuts, Beats & Ducking: Automatische J/L-Audio-Überhänge, Beat-Sync-Einrasten und weiche −18 dB Musik-Ducking-Rampen unter jeder Sprachpassage.',
      'demo.step4.caption':
        '5. FCPXML 1.9 + SRT → DaVinci Resolve 21: Framegenauer Export mit Originaldateien, J/L-Cuts, Ducking-Kurven, Kapitel-Markern und synchronisierten .srt-Untertiteln — 0 Sekunden Neukodierung.',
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
      // Simulator stage UI strings
      'sim.import.header': 'Medienpool · 4 Kameras erkannt',
      'sim.import.badge': '100 % Lokal · Kein Upload',
      'sim.import.cam1Tag': 'Drohne · 4K 60fps',
      'sim.import.cam1Role': 'Weitwinkel',
      'sim.import.cam2Tag': '9:16 · 4K 30fps',
      'sim.import.cam2Role': 'Hochformat',
      'sim.import.cam3Tag': 'Action · 4K 60fps',
      'sim.import.cam3Role': 'Handgeführt',
      'sim.import.cam4Tag': 'Sprache · 4K 25fps',
      'sim.import.cam4Role': 'O-Ton',
      'sim.analyze.header': 'Lokale Bild-, Ton- & Whisper-Analyse',
      'sim.analyze.badge': 'FFmpeg + VAD + whisper.cpp',
      'sim.analyze.s1Status': 'Scharf · Stabil',
      'sim.analyze.s2Status': 'Gut belichtet',
      'sim.analyze.s3Status': 'Verwackelt / Aussortiert',
      'sim.analyze.s4Status': 'Favorit + Sprache',
      'sim.analyze.whisperPrefix': '„Wir stehen hier am Gipfel,',
      'sim.analyze.whisperFiller': 'ähm',
      'sim.analyze.whisperSuffix': 'und der Ausblick ist unglaublich.“',
      'sim.analyze.whisperBadge': 'Whisper · Füllwort entfernt',
      'sim.sync.header': 'Multi-Kamera-Zeitversatz',
      'sim.sync.badge': 'Vorschlag: +02:00:00 erkannt',
      'sim.sync.beforeLabel': 'DJI Mini 4 · −02:00:00 UTC',
      'sim.sync.afterLabel': 'Synchronisiert (+2h)',
      'sim.sync.refLabel': 'Referenz · 14:20',
      'sim.sync.axisStart': '12:20',
      'sim.sync.axisMid': '13:20',
      'sim.sync.axisEnd': '14:20',
      'sim.timeline.header': 'Timeline · J/L-Cuts, Beats & Ducking',
      'sim.timeline.badge': '120 BPM · −18 dB Ducking',
      'sim.timeline.trackV1': 'V1 Video',
      'sim.timeline.trackA1': 'A1 Dialog',
      'sim.timeline.trackA2': 'A2 Musik',
      'sim.timeline.jlBadge': 'J/L-Cut',
      'sim.timeline.speech': 'Sprache (O-Ton)',
      'sim.timeline.duckLabel': '−18 dB Ducking',
      'sim.export.header': 'FCPXML 1.9 + SRT → DaVinci Resolve 21',
      'sim.export.badge': '0s Neukodierung · Originaldateien',
      'sim.export.leftTitle': 'Leonardo PreCut Export',
      'sim.export.opt1': 'J/L-Cuts & Überhänge',
      'sim.export.opt2': 'Musik & −18 dB Ducking',
      'sim.export.opt3': 'Kapitel-Marker',
      'sim.export.opt4': 'SRT-Untertitel (.srt)',
      'sim.export.rightTitle': 'DaVinci Resolve 21 Timeline',
      'sim.export.v1': 'V1',
      'sim.export.a1': 'A1 Dialog',
      'sim.export.a2': 'A2 Musik',
      'sim.export.st1': 'ST1 SRT',
      'sim.export.markerChapter': 'Kapitel 01',
      'sim.export.markerDuck': 'Ducking −18 dB',
      'sim.export.footerNote': 'FCPXML 1.9 + .srt · Lossless · Originaldateien direkt verknüpft',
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
      'demo.windowTitle': 'Leonardo PreCut — Studio Preview',
      'demo.windowBadge': 'FCPXML 1.9 · SRT · 4K',
      'demo.play': 'Play',
      'demo.pause': 'Pause',
      'demo.playAria': 'Play automatic workflow preview',
      'demo.pauseAria': 'Pause automatic workflow preview',
      'demo.tab0': 'Import',
      'demo.tab1': 'Analyze & Whisper',
      'demo.tab2': 'Camera Sync',
      'demo.tab3': 'Timeline & Audio',
      'demo.tab4': 'Resolve Export',
      'demo.initialCaption':
        'Import footage from drone, action cam, smartphone, and camera from one folder — with zero cloud uploads.',
      'demo.step0.caption':
        '1. Import: Footage from drone, phone, action cam, and mirrorless camera drops straight into your local media pool — zero cloud uploads.',
      'demo.step1.caption':
        '2. Analysis & Whisper: Sharpness, camera shake, exposure, and speech are scored locally. whisper.cpp transcribes dialogue offline and trims filler words ("um") and pauses.',
      'demo.step2.caption':
        '3. Camera Clock Sync: Mismatched UTC or timezone clocks (e.g. Drone −2h) are detected automatically and aligned to the exact timeline.',
      'demo.step3.caption':
        '4. Timeline, J/L-Cuts, Beats & Ducking: Automatic J/L audio overhangs, beat-grid snapping, and smooth −18 dB music ducking curves under speech.',
      'demo.step4.caption':
        '5. FCPXML 1.9 + SRT → DaVinci Resolve 21: Frame-accurate handoff with original media, J/L-cuts, ducking curves, chapter markers, and synced .srt subtitles — 0 seconds re-encoding.',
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
      // Simulator stage UI strings
      'sim.import.header': 'Media Pool · 4 Cameras Detected',
      'sim.import.badge': '100% Local · No Upload',
      'sim.import.cam1Tag': 'Drone · 4K 60fps',
      'sim.import.cam1Role': 'Wide Aerial',
      'sim.import.cam2Tag': '9:16 · 4K 30fps',
      'sim.import.cam2Role': 'Vertical',
      'sim.import.cam3Tag': 'Action · 4K 60fps',
      'sim.import.cam3Role': 'Handheld',
      'sim.import.cam4Tag': 'Speech · 4K 25fps',
      'sim.import.cam4Role': 'Dialogue',
      'sim.analyze.header': 'Local Visual, Audio & Whisper Analysis',
      'sim.analyze.badge': 'FFmpeg + VAD + whisper.cpp',
      'sim.analyze.s1Status': 'Sharp · Stable',
      'sim.analyze.s2Status': 'Well Exposed',
      'sim.analyze.s3Status': 'Shaky / Culled',
      'sim.analyze.s4Status': 'Favorite + Speech',
      'sim.analyze.whisperPrefix': '“We are standing at the ridge,',
      'sim.analyze.whisperFiller': 'um',
      'sim.analyze.whisperSuffix': 'and the view is unbelievable.”',
      'sim.analyze.whisperBadge': 'Whisper · Filler removed',
      'sim.sync.header': 'Multi-Camera Time Offset',
      'sim.sync.badge': 'Suggested: +02:00:00 detected',
      'sim.sync.beforeLabel': 'DJI Mini 4 · −02:00:00 UTC',
      'sim.sync.afterLabel': 'Synced (+2h)',
      'sim.sync.refLabel': 'Reference · 14:20',
      'sim.sync.axisStart': '12:20',
      'sim.sync.axisMid': '13:20',
      'sim.sync.axisEnd': '14:20',
      'sim.timeline.header': 'Timeline · J/L-Cuts, Beats & Ducking',
      'sim.timeline.badge': '120 BPM · −18 dB Ducking',
      'sim.timeline.trackV1': 'V1 Video',
      'sim.timeline.trackA1': 'A1 Dialogue',
      'sim.timeline.trackA2': 'A2 Music',
      'sim.timeline.jlBadge': 'J/L-Cut',
      'sim.timeline.speech': 'Speech (Dialogue)',
      'sim.timeline.duckLabel': '−18 dB Ducking',
      'sim.export.header': 'FCPXML 1.9 + SRT → DaVinci Resolve 21',
      'sim.export.badge': '0s Re-encode · Original Files',
      'sim.export.leftTitle': 'Leonardo PreCut Export',
      'sim.export.opt1': 'J/L-Cuts & Overhangs',
      'sim.export.opt2': 'Music & −18 dB Ducking',
      'sim.export.opt3': 'Chapter Markers',
      'sim.export.opt4': 'SRT Subtitles (.srt)',
      'sim.export.rightTitle': 'DaVinci Resolve 21 Timeline',
      'sim.export.v1': 'V1',
      'sim.export.a1': 'A1 Dialogue',
      'sim.export.a2': 'A2 Music',
      'sim.export.st1': 'ST1 SRT',
      'sim.export.markerChapter': 'Chapter 01',
      'sim.export.markerDuck': 'Ducking −18 dB',
      'sim.export.footerNote': 'FCPXML 1.9 + .srt · Lossless · Original Media Linked',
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
   * Build the top bar shared across all 5 simulator stages.
   * @param {string} titleKey
   * @param {string} badgeKey
   * @param {string} [badgeTone]
   * @returns {HTMLElement}
   */
  function buildStageHeader(titleKey, badgeKey, badgeTone = 'teal') {
    const header = el('div', 'sim-stage-header');
    header.append(
      el('span', 'sim-stage-title', t(titleKey)),
      el('span', `sim-badge sim-badge-${badgeTone}`, t(badgeKey)),
    );
    return header;
  }

  /**
   * Step 0 — Import: 4 camera clips animating smoothly into the media pool.
   * @returns {HTMLElement}
   */
  function buildStepImport() {
    const wrap = el('div', 'sim-stage-inner');
    wrap.append(buildStageHeader('sim.import.header', 'sim.import.badge', 'teal'));

    const grid = el('div', 'sim-import-grid');
    const clips = [
      {
        file: 'DJI_Mini4_012.MP4',
        thumbClass: 'thumb-drone',
        badgeClass: 'sim-badge-teal',
        cam: 'Drohne',
        spec: t('sim.import.cam1Tag'),
        role: t('sim.import.cam1Role'),
        duration: '00:18',
      },
      {
        file: 'iPhone_15_089.MOV',
        thumbClass: 'thumb-phone',
        badgeClass: 'sim-badge-cyan',
        cam: '9:16',
        spec: t('sim.import.cam2Tag'),
        role: t('sim.import.cam2Role'),
        duration: '00:11',
      },
      {
        file: 'GoPro_Hero12_044.MP4',
        thumbClass: 'thumb-action',
        badgeClass: 'sim-badge-danger',
        cam: 'Action',
        spec: t('sim.import.cam3Tag'),
        role: t('sim.import.cam3Role'),
        duration: '00:14',
      },
      {
        file: 'Sony_A7IV_201.MP4',
        thumbClass: 'thumb-camera',
        badgeClass: 'sim-badge-gold',
        cam: 'Sprache',
        spec: t('sim.import.cam4Tag'),
        role: t('sim.import.cam4Role'),
        duration: '00:24',
      },
    ];

    clips.forEach((clip, idx) => {
      const card = el('div', 'sim-card');
      card.style.setProperty('--sim-i', String(idx));

      const thumb = el('div', `sim-card-thumb ${clip.thumbClass}`);
      thumb.append(
        el('span', `sim-badge ${clip.badgeClass}`, clip.role),
        el('span', 'sim-pill', clip.duration),
      );

      const meta = el('div', 'sim-card-meta');
      meta.append(el('span', 'sim-pill', clip.spec));

      card.append(thumb, el('div', 'sim-card-name', clip.file), meta);
      grid.append(card);
    });

    wrap.append(grid);
    return wrap;
  }

  /**
   * Step 1 — Analysis & Culling: Teal scan beam revealing quality scores,
   * rejecting shaky clip (22) and glowing Gold on Favorite (96).
   * @returns {HTMLElement}
   */
  function buildStepAnalyze() {
    const wrap = el('div', 'sim-stage-inner');
    wrap.append(buildStageHeader('sim.analyze.header', 'sim.analyze.badge', 'cyan'));

    const scanWrap = el('div', 'sim-scan-wrap');
    const beam = el('div', 'sim-scan-beam');
    beam.setAttribute('aria-hidden', 'true');
    scanWrap.append(beam);

    const grid = el('div', 'sim-import-grid');
    const items = [
      {
        file: 'DJI_Mini4_012.MP4',
        thumbClass: 'thumb-drone',
        score: '94',
        status: t('sim.analyze.s1Status'),
        badgeClass: 'sim-badge-teal',
        cardClass: '',
      },
      {
        file: 'iPhone_15_089.MOV',
        thumbClass: 'thumb-phone',
        score: '89',
        status: t('sim.analyze.s2Status'),
        badgeClass: 'sim-badge-cyan',
        cardClass: '',
      },
      {
        file: 'GoPro_Hero12_044.MP4',
        thumbClass: 'thumb-action',
        score: '22',
        status: t('sim.analyze.s3Status'),
        badgeClass: 'sim-badge-danger',
        cardClass: 'is-rejected',
      },
      {
        file: 'Sony_A7IV_201.MP4',
        thumbClass: 'thumb-camera',
        score: '96',
        status: t('sim.analyze.s4Status'),
        badgeClass: 'sim-badge-gold',
        cardClass: 'is-favorite',
      },
    ];

    items.forEach((item, idx) => {
      const card = el('div', item.cardClass ? `sim-card ${item.cardClass}` : 'sim-card');
      card.style.setProperty('--sim-i', String(idx));

      const thumb = el('div', `sim-card-thumb ${item.thumbClass}`);
      thumb.append(el('span', `sim-badge ${item.badgeClass}`, `${item.score} / 100`));

      const scoreRow = el('div', 'sim-score');
      scoreRow.append(
        el('span', 'sim-stage-meta', item.status),
        el('span', `sim-badge ${item.badgeClass}`, item.score),
      );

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
   * Step 2 — Multi-Camera Time Offset Sync: DJI Mini 4 (-02:00:00 UTC)
   * smoothly animating into exact chronological alignment with Sony & iPhone.
   * @returns {HTMLElement}
   */
  function buildStepSync() {
    const wrap = el('div', 'sim-stage-inner');
    wrap.append(buildStageHeader('sim.sync.header', 'sim.sync.badge', 'gold'));

    const board = el('div', 'sim-sync-board');

    const axis = el('div', 'sim-sync-axis');
    axis.append(el('span', '', 'UTC / Local'));
    const ticks = el('div', 'sim-sync-ticks');
    ticks.append(
      el('span', '', t('sim.sync.axisStart')),
      el('span', '', t('sim.sync.axisMid')),
      el('span', '', t('sim.sync.axisEnd')),
    );
    axis.append(ticks);
    board.append(axis);

    // Row 1: Sony A7 IV (reference)
    const rowSony = el('div', 'sim-sync-row');
    const camSony = el('div', 'sim-sync-cam');
    camSony.append(el('strong', '', 'Sony A7 IV'), el('span', '', t('sim.sync.refLabel')));
    const laneSony = el('div', 'sim-sync-lane');
    laneSony.append(el('div', 'sim-sync-bar sim-sync-bar-ref', 'Sony_A7IV_201.MP4'));
    rowSony.append(camSony, laneSony);

    // Row 2: iPhone 15 (reference)
    const rowPhone = el('div', 'sim-sync-row');
    const camPhone = el('div', 'sim-sync-cam');
    camPhone.append(el('strong', '', 'iPhone 15'), el('span', '', t('sim.sync.refLabel')));
    const lanePhone = el('div', 'sim-sync-lane');
    lanePhone.append(el('div', 'sim-sync-bar sim-sync-bar-phone', 'iPhone_15_089.MOV'));
    rowPhone.append(camPhone, lanePhone);

    // Row 3: DJI Mini 4 (-02:00:00 UTC shifting +2h into exact alignment)
    const rowDrone = el('div', 'sim-sync-row');
    const camDrone = el('div', 'sim-sync-cam');
    camDrone.append(el('strong', '', 'DJI Mini 4'), el('span', '', '−02:00:00 UTC'));
    const laneDrone = el('div', 'sim-sync-lane');
    const ghost = el('div', 'sim-sync-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    const shiftBar = el('div', 'sim-sync-bar sim-sync-shift');
    shiftBar.append(
      el('span', '', 'DJI_Mini4_012.MP4'),
      el('span', 'sim-badge sim-badge-gold', '+2h'),
    );
    laneDrone.append(ghost, shiftBar);
    rowDrone.append(camDrone, laneDrone);

    const footer = el('div', 'sim-sync-footer');
    footer.append(
      el('span', 'sim-badge sim-badge-gold', t('sim.sync.badge')),
      el('span', 'sim-stage-meta', t('sim.sync.afterLabel')),
    );

    board.append(rowSony, rowPhone, rowDrone, footer);
    wrap.append(board);
    return wrap;
  }

  /**
   * Step 3 — Timeline, J/L-Cuts, Beats & Ducking: Multi-track NLE preview
   * with Video clips + J/L badge, Dialogue overhang, Music waveform + beat ticks
   * + smooth SVG -18 dB ducking curve, and sweeping Gold playhead.
   * @returns {HTMLElement}
   */
  function buildStepTimeline() {
    const wrap = el('div', 'sim-stage-inner');
    wrap.append(buildStageHeader('sim.timeline.header', 'sim.timeline.badge', 'gold'));

    const nle = el('div', 'sim-nle');

    // Sweeping Gold playhead
    const playhead = el('div', 'sim-playhead');
    playhead.setAttribute('aria-hidden', 'true');
    nle.append(playhead);

    // Timecode ruler
    const ruler = el('div', 'sim-nle-ruler');
    ruler.append(el('span', '', 'TC'));
    const times = el('div', 'sim-nle-times');
    ['00:00', '00:08', '00:16', '00:24', '00:32'].forEach((tc) => {
      times.append(el('span', '', tc));
    });
    ruler.append(times);
    nle.append(ruler);

    // Track 1: Video (V1)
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

    // Track 2: Dialogue Audio (A1) with shifted J/L-cut audio overhang
    const a1Track = el('div', 'sim-track');
    a1Track.append(el('div', 'sim-track-label', t('sim.timeline.trackA1')));
    const a1Lane = el('div', 'sim-track-lane');

    const speechBlock = el('div', 'sim-speech-block');
    speechBlock.style.left = '26%';
    speechBlock.style.width = '48%';
    speechBlock.textContent = `J ◀  ${t('sim.timeline.speech')}  ▶ L`;
    a1Lane.append(speechBlock);
    a1Track.append(a1Lane);

    // Track 3: Music (A2) with waveform bars, Gold beat ticks & SVG -18 dB ducking curve
    const a2Track = el('div', 'sim-track');
    a2Track.append(el('div', 'sim-track-label', t('sim.timeline.trackA2')));
    const a2Lane = el('div', 'sim-track-lane sim-track-lane-music');

    const wave = el('div', 'sim-wave-bars');
    const barHeights = [
      42, 66, 52, 78, 58, 72, 46, 26, 22, 18, 24, 20, 22, 18, 22, 20, 24, 26, 54, 76, 62, 82, 58,
      70, 48, 66, 54, 62,
    ];
    barHeights.forEach((h) => {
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
    const duckPath = svgEl('path', {
      class: 'sim-duck-path',
      d: 'M 0 12 L 96 12 C 108 12, 114 42, 128 42 L 284 42 C 298 42, 304 12, 316 12 L 400 12',
    });
    duckSvg.append(duckPath);

    a2Lane.append(wave, beatTicks, duckSvg);
    a2Track.append(a2Lane);

    nle.append(v1Track, a1Track, a2Track);
    wrap.append(nle);
    return wrap;
  }

  /**
   * Step 4 — FCPXML 1.9 → DaVinci Resolve 21: Animated handoff from export
   * options into a stylized DaVinci Resolve 21 timeline.
   * @returns {HTMLElement}
   */
  function buildStepExport() {
    const wrap = el('div', 'sim-stage-inner');
    wrap.append(buildStageHeader('sim.export.header', 'sim.export.badge', 'teal'));

    const grid = el('div', 'sim-export-grid');

    // Left: Leonardo PreCut export options
    const sourceCard = el('div', 'sim-export-card');
    sourceCard.append(el('span', 'sim-stage-title', t('sim.export.leftTitle')));
    const optsList = el('ul', 'sim-export-list');
    ['sim.export.opt1', 'sim.export.opt2', 'sim.export.opt3', 'sim.export.opt4'].forEach(
      (optKey) => {
        const li = el('li', 'sim-export-item');
        li.append(el('span', '', t(optKey)), el('span', 'sim-badge sim-badge-teal', '✓'));
        optsList.append(li);
      },
    );
    sourceCard.append(optsList);

    // Center: Animated FCPXML 1.9 transfer pill
    const flow = el('div', 'sim-export-flow');
    flow.append(
      el('span', 'sim-badge sim-badge-teal', 'FCPXML 1.9'),
      el('span', 'sim-export-arrow', '→'),
    );

    // Right: DaVinci Resolve 21 timeline target
    const resolveCard = el('div', 'sim-resolve-card');
    const resolveHead = el('div', 'sim-stage-header');
    resolveHead.append(
      el('span', 'sim-stage-title', t('sim.export.rightTitle')),
      el('span', 'sim-badge sim-badge-gold', t('sim.export.markerChapter')),
    );

    const tracks = el('div', 'sim-resolve-tracks');

    // V1 track with 3 clips + Gold chapter markers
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

    // A1 Dialog track
    const rA1 = el('div', 'sim-resolve-row');
    rA1.append(el('span', '', t('sim.export.a1')));
    const rA1Bar = el('div', 'sim-resolve-bar');
    const a1Spacer = el('span', 'sim-resolve-seg');
    a1Spacer.style.width = '24%';
    const a1Speech = el('span', 'sim-resolve-seg sim-clip-v3');
    a1Speech.style.width = '50%';
    rA1Bar.append(a1Spacer, a1Speech);
    rA1.append(rA1Bar);

    // A2 Music track with Gold ducking markers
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

    // ST1 SRT Subtitle track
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
    resolveCard.append(
      resolveHead,
      tracks,
      el('div', 'sim-stage-meta', t('sim.export.footerNote')),
    );

    grid.append(sourceCard, flow, resolveCard);
    wrap.append(grid);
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
      btn.setAttribute('aria-selected', String(isActive));
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
      if (isActive) {
        scrollTabIntoContainer(btn);
      }
    });

    if (dom.stage) {
      const builders = [
        buildStepImport,
        buildStepAnalyze,
        buildStepSync,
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
