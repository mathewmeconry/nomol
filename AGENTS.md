# AGENTS.md

Guide for coding agents working on Nomol.

## Product

Nomol is a proof of concept for Swiss Geräteturnen training: a phone or tablet is mounted at an
apparatus so gymnasts can record and review themselves when the coach has no time. Live at
https://mathewmeconry.github.io/nomol/ (deployed on every push to `main`).

Requirements, as agreed with the owner:

- **Starting:** a gymnast crosses their forearms above the head, facing the camera, held ~1 s,
  inside the start zone. Signs outside the zone don't count. Alternatively someone taps
  "Aufnahme starten"; the camera then follows the person in the start zone (waits up to 20 s).
- **Automatic start** (e.g. Sprung), chosen per device ("Auto von links/rechts"): a recording
  starts when someone runs into the start zone from the run-up side. Walkers come from the other
  side and must not trigger it, nor people standing nearby. The trigger comes late (the run-up is
  usually outside the picture), so two staggered recorders run while waiting and the older one
  becomes the clip: it starts 1.5–3 s before the trigger. Nothing else is kept. "Auto bei Tempo"
  does the same for anyone faster than walking (≥ 4 torso lengths per second) in any direction,
  for all apparatus: swinging on the rings, a run-up on the floor.
- **Nothing is recorded without a sign, button press or automatic start.**
- **Following:** only the person who started is tracked; others in the picture are ignored and
  get no boxes.
- **Stopping:** when the recorded gymnast shows the start sign (held ~1 s, anywhere in the
  picture), leaves the picture (1.5 s unseen; 3 s if last seen in an element, since a swing on the
  rings leaves the picture and comes back), or after ~6 s of only standing or walking
  (both feet on the floor or a landing mat) since their last element; with "Auto von
  links/rechts" (Sprung: one jump, and the next gymnast follows quickly) after 2.5 s upright
  (knees below the hips, shoulders above them), wherever the feet seem to be: behind the landing
  mat they are hidden and guessed above the floor line. An
  automatic start counts as an element, so someone who set it off and then only stands stops it
  too. Waiting before the routine (sign or button start)
  and short breaks between elements must not stop it. An element is anything but both feet on the
  floor; hands don't count as feet (handstand, support on the Reck, balancing on one leg). A sign
  that just started or ended a recording must be released before it counts again. "Aufnahme
  stoppen" in the bar ends a recording by hand.
- **Trimming:** the replay starts 1.5 s before the first element and loops up to 2 s after the
  last one (`routineRange`), cutting the wait and the walk-away. The full video is kept, exported
  and can still be scrubbed.
- **Start zone:** drawn by the coach on the live image, once per device. A second one can be
  added ("Zweite Zone"; on the floor track gymnasts start at either end); a sign, button or
  automatic start counts in either. Its bottom edge is the
  floor line used for the stop rule and trimming (the zone the gymnast started in); it must be
  where the feet are, i.e. where
  people stand after the element: at Sprung on the landing mat or behind it, not the mat's front
  edge (drawn there, nobody ever counted as standing and the next gymnast landed in the same
  clip). New users don't know this, so the app corrects a line drawn too low by itself
  (`learnFloor`): when the gymnast stood still for 1 s after an element (not upright for
  300 ms) clearly above
  it, in two clips of the same zone that agree, the bottom edge moves up to their feet (never
  down: feet below it count as standing anyway), with a note "Bodenlinie an die Landung
  angepasst" and "Rückgängig". Drawing the zones anew or undoing forgets the hints (kept in
  memory only). Detection only looks at the zones, each on its own (with a margin for an automatic
  start), and, while recording, around the gymnast (`detectionAreas`, see Stack).
- **Camera:** selectable when a device has several (e.g. ultra-wide lens), remembered per device.
  Chrome on Android usually lists only front and back; there a "Weitwinkel (0,5×)" switch reaches
  the ultra-wide lens if the phone allows zooming below 1×.
- **Settings** (gear in the bar, kept off the live picture): camera and wide angle, the start
  beep on/off, deleting all recordings (two taps), and the version (commit) and build time, to
  tell whether an update loaded.
- **Replay:** the finished clip opens immediately and loops while detection keeps running for the
  next gymnast. While a replay is on screen, a newer clip waits until it has been shown 60 s
  (whatever its length), plays, and nobody touched the screen for 10 s (Android so far). The
  replay fills the screen with its controls over it (they fade during playback) and the small
  live picture over it, where it can be dragged anywhere; a tap on it goes live. A tap on the replay
  shows or hides the controls (Android so far). The timeline marks the looped routine. Speeds ¼× / ½× (default) / 1×, frame steps (1 and 5), pinch zoom (double tap resets), skeleton overlay (off until switched on; not reliable enough yet), the head as a line from
  between the shoulders to the nose (no face details), each point below MediaPipe's visibility
  0.5 (RTMPose's score 0.4 on Android, see Detection notes) left out on its own
  (`skeletonPoints`: a visible wrist stays when its elbow is hidden); left side
  warm, right side cool, arms lighter than legs. A beep sounds when a recording starts (unless switched off) and the camera's light blinks
  for 0.5 s (where it has one: not front cameras, not on iPhone). The replay
  skeleton is computed after the recording (Android: RTMPose on every video frame; web: MediaPipe
  on turned stills, see Stack) with a progress bar above the timeline; parts not computed yet
  show no skeleton (never the live one, it's wrong upside down). Its computation is on in the
  Android app and switched off in the web app (`COMPUTE_SKELETON` in both apps' `use-clips.ts`)
  until it is good enough there; the frames for it are still saved while recording, and the
  "Skelett" switch only shows for clips that have one.
- **Clips:** recordings as a strip with one thumbnail each. All kept on the device
  (IndexedDB, persistent storage requested) until deleted with two taps; no automatic deletion,
  they're test footage for later; or all at once in the settings. Clips are exportable as video + `.nomol.txt` (JSON; Chrome on
  Android won't share `.json` files).
- **Screen space:** must work on phones and tablets, landscape and portrait. No header/footer.
  The picture (live or replay) is always shown whole. Where there's room the controls are docked
  in the free space, never over the picture: in portrait below it, in landscape around it (the
  picture in the middle at full height, a strip on either side). The live controls (both apps)
  are laid out like a phone's camera app (status and settings on top; the start mode as a
  button that opens a sheet of the four ways to start, each with a picture, a sentence and the
  apparatus it suits, with that sentence shown below it; lowest, within thumb reach, the newest
  clip, a large round record button and the start zone). In landscape status, start mode and
  sentence are left of the picture and the record row stands upright right of it, record button
  in the middle, settings on top. The replay isn't docked (see Replay); over it only the status,
  a small record button and the settings stay. The web camera is asked for 4:3 (like the sensor
  and the Android app): with 16:9 a Pixel 8 had only 183 px left beside the picture. The start
  zone editor says where the bottom edge goes and marks it on the picture; its bar goes in the
  strip, or over the picture where the strip is narrower than 176 px. The web app's
  `screenLayout` (`packages/core/src/layout.ts`) decides from the measured screen and picture
  shape: the strips beside need 96 px (left) and 88 px (right), split evenly when wider, a
  bottom strip its controls' measured height (~210 px; 200 until measured), and the picture
  may shrink by up to 25 % for it rather than be covered: the Pixel 8 has no 4:3 at 60 fps, so
  held upright with Chrome's bars showing (485 × 891 CSS px) its 16:9 picture shrinks by ~22 %;
  phones in landscape need ~0–3 %. Only beyond that do the controls float over the picture and
  fade during playback. A strip below the picture is only as high as its controls (measured;
  the start sentence keeps its space while hidden, so the picture doesn't jump when a recording
  starts), and picture and strip are centred together on the screen; in landscape the
  picture is limited by the height, so the controls beside it take no room from it and a strip
  below would shrink it by a third. In a short strip the status and record row stay put and the
  rest scrolls. Every tap enters fullscreen (not on iPhone); installed to the home screen it starts fullscreen.
- **Offline:** after one visit with internet the app and model work without a connection.
- **No server for now.** Everything runs and stays on the device. A server is a later discussion.
- **Privacy:** never commit or publish videos or exports of people (`.gitignore` blocks them).

Decided against (don't reintroduce): automatic scoring in the PoC, saving a clip after the fact
(the pre-roll of the automatic start is the only look-back), a salute as start sign, coach
comments, a film-strip timeline.

UI language is German (Swiss spelling: "ss", never "ß"). Use the informal "du".

## Stack

- pnpm monorepo: `apps/web` (`@nomol/web`) is the web app; `apps/native` (`@nomol/native`) the
  Android app being ported to React Native; `packages/core` (`@nomol/core`) holds the pure logic
  (detection, clips, export format, skeleton rotation, zoom, settings parsing) shared by both.
  Shared pure logic belongs in `packages/core` so web and native stay in sync; it is imported as
  TypeScript source (`@nomol/core/detection/session`, no build step) and must not use browser or
  React Native APIs. Run the scripts from the root: they cover the whole workspace (`pnpm dev`,
  `pnpm build` and `pnpm preview` run the web app). Each app has its own React (web and
  annotate 19.3.1, native 19.3.0 as React Native 0.88 requires). `apps/annotate`
  (`@nomol/annotate`) is a local labelling tool, see "Labelling training data".
- Android app (`apps/native`, `ch.nomol.app`): Expo SDK 58, React Native 0.88, TypeScript strict,
  react-native-vision-camera 5 (Nitro modules). The live screen: camera preview,
  start mode, start zone editor, settings (camera/lens, "Weitwinkel" = the camera's `minZoom`
  below 1×, beep, delete all, version), and live detection driving core's session (status,
  boxes, sign, "Aufnahme starten", automatic start, stop, beep); recording, clip strip, replay
  export, the replay skeleton and the automatic start's pre-roll (see below). Settings are stored synchronously in `expo-sqlite/kv-store` under the web app's keys
  (`SETTINGS_KEYS` in core). Icons from `lucide-react-native` (as the web app's lucide), drawn
  with `react-native-svg`, which also draws the start sheet's pictures. The live controls are
  laid out with core's `screenLayout` as on the web; without portals, `LiveControls` renders
  its own strips at the rectangles it gets, and the zone editor's bar is placed over the strip
  and reports its height so the strip below the picture grows for it. The app draws under the
  camera hole (Pixel 8: 59 points on the hole's edge), so it lays out the safe area
  (`react-native-safe-area-context`) and keeps controls 16 points from the screen's edges for
  the rounded corners (radius 47). Android's back returns to the live picture (from the replay
  or the zone editor) and never leaves the app, which would otherwise close by a stray swipe at
  the apparatus. Continuous
  native generation: `android/` is generated by `expo prebuild` and not committed; everything
  native is configured in `app.config.ts` and config plugins. The build machine has only
  build-tools 37.0.0, platform android-37 and NDK 30.0.16248370 in `/opt/android-sdk`, system
  CMake in `/usr/bin`, and JDK 21 that must be named in `JAVA_HOME`;
  `plugins/with-android-toolchain.js` pins every Gradle module to these and writes
  `local.properties`, since Gradle can't download others.
- Android pose detection: MediaPipe Pose Landmarker for Android (`com.google.mediapipe:tasks-vision`,
  VIDEO mode, GPU delegate with CPU fallback, up to 4 poses) in a Nitro module,
  `packages/native-modules` (`@nomol/native-modules`, Kotlin; also the start beep, a system
  `ToneGenerator`). MediaPipe for Android takes no region of interest for poses, so Kotlin cuts
  the crops out of the frame (`ImageProxy.toBitmap` once, then per crop one
  `Bitmap.createBitmap` that crops, turns upright, mirrors and shrinks to ≤ 512 px) and returns
  flat landmarks normalized to each crop with the number of poses per crop; all coordinate math
  is in core (`camera-frame.ts`): `bufferCrop` maps each of the `detectionAreas` (picture
  coordinates, as on screen) to buffer pixels by the frame's rotation and mirroring, `cropArea`
  and `posesInAreas` map the landmarks back, `mergeAreas` drops a person found twice where
  areas overlap. Detection runs
  synchronously in VisionCamera's frame worklet on the camera thread (`useFrameOutput`,
  react-native-worklets; core functions called there need a `'worklet'` directive), dropping
  frames while busy, so the newest one is detected next; results go to the JS thread with
  `scheduleOnRN`, where `step()` runs. The area goes the other way through a worklets
  `Synchronizable`. Frames are 4:3 like the preview (otherwise the two show different parts of
  the sensor), targeting 1280×960. Frame time is the camera timestamp in ms (the sensor's clock:
  BOOTTIME on most phones, else MONOTONIC; see recording). If the GPU delegate fails when a
  landmarker is created or only at its first detection, it is created again on the CPU, once
  (`Landmarker` in `Landmarkers.kt`, live and replay skeleton). Same heavy
  → lite rule as the web (`measureSpeed` in core). The `.task` models are downloaded from
  storage.googleapis.com by the module's Gradle build into `android/models/` (gitignored) and
  bundled as assets, so the app works offline from the first start; nitrogen's generated code
  is not committed either (`pnpm specs`, run by `prebuild`).
- Android recording (`src/lib/recording.ts`, Kotlin `HybridClipRecorder.kt`): our own encoder
  instead of CameraX's `Recorder`, which allows one `VideoCapture` and one recording at a time,
  can't begin before it is started and hardcodes 1 s keyframes. `ClipRecorder.output` is a
  custom VisionCamera camera output (`NativeCameraOutput`; Nitro can't yet extend
  `CameraOutput` across modules, so it is a property, like VisionCamera's barcode scanner)
  whose use case is a second CameraX `Preview` (4:3, 1440×1080, CameraX allows several Previews
  but one VideoCapture). Two Previews and the analysis stream only run together with one
  Preview at VGA (the Pixel 8 guarantees PRIV preview + PRIV VGA + YUV maximum, CameraX's
  `ExtraSupportedSurfaceCombinationsQuirk`), and CameraX gives the larger size to the output
  listed first; so the clip output comes first and the picture on screen is 640×480 (soft, but
  the clip and the detected frames keep their size). Sharing one stream between screen and
  encoder would need a CameraX effect, which VisionCamera's session doesn't take. The Preview
  feeds a MediaCodec H.264 encoder's input surface (12 Mbit/s, no audio,
  a keyframe every 0.5 s: the encoder is asked for one whenever the last is 0.5 s old, since
  encoders count the interval in frames and the camera's frame rate varies). Encoded samples
  carry the frames' capture timestamps, but Camera2 stamps a surface feeding an encoder with
  MONOTONIC while analysis frames carry the sensor's clock (BOOTTIME on Pixels); the two differ
  by the time the phone slept since boot. As CameraX's recorder does, the clock of each is
  taken to be the one whose current time is closer to its first timestamp (`CameraClock.kt`,
  JVM-tested; logged once at debug level under the tag `NomolRecorder`), and the recorder works
  in BOOTTIME inside while JS gives and gets frame times, so time 0 is the first written frame's
  capture time. The encoder is suspended
  (`PARAMETER_KEY_SUSPEND`, frames dropped before encoding) unless recording or buffering.
  While waiting in an automatic mode it buffers the last 3 s in memory (`SampleBuffer.kt`,
  always starting at a keyframe, JVM-tested); an automatic start's video begins at the last
  buffered keyframe at least 1.5 s before the trigger (1.5–2 s), sign and button starts at the
  next keyframe. MediaMuxer writes the MP4 with CameraX's rotation as orientation hint; the clip
  ends at its last frame. Video stabilization is off (it crops, and the video would no longer
  match the detected frames). Front cameras: the video is never mirrored while the preview and
  live poses are, so a clip stores everything as in the video: poses are unmirrored (x flipped
  and the body's sides swapped back, core's `unmirrorPose`), stills are saved unmirrored and the
  clip's zone is mirrored; exports then match the video as the web app's do. An encoder error
  drops the encoder (a clip keeps what it has) and the next start or stop reports it; an encoder
  that can't be created declines the surface, so the camera still runs. If the camera is set up
  anew mid-clip (new encoder), the clip ends at the old encoder's last frame and detections
  after it are dropped. The screen orientation is locked while recording
  (`expo-screen-orientation`): turned, the poses would no longer match the video, whose
  orientation is fixed when it begins. Checked on the Pixel 8 (November 2026, front camera,
  button start, 38.5 s): 1440×1080 H.264 with rotation 90, ~28 fps, no gap over 46 ms,
  keyframes every 0.50–0.58 s, duration as in the export; poses unmirrored (head and sides
  match the video); detected frames in BOOTTIME, the encoder in MONOTONIC. Timestamps after a
  suspend and automatic starts still need a person moving in front of it. While recording, the frame worklet saves a still every 100 ms
  (`detect(..., stillPath)`: the frame already converted for detection, turned upright but not
  mirrored, long side 640, JPEG written on a background thread) with the tracked pose, for the
  thumbnail (the still nearest the routine's middle). While buffering it keeps the last
  3 s of detections and saves stills into the cache while someone is in the picture; on an
  automatic start the runner is traced back over them (core's `tracePreroll`, as in the web
  app) and their poses and stills join the clip.
- Android replay skeleton (`src/lib/skeleton.ts`): on every frame of the clip's video (~28 per
  second; on stills, 10 per second, a salto moved too far between them), one clip after the
  other, paused while recording. Core's `createFrameTracker` puts one view per frame on the
  torso centre of the nearer live pose (`liveAround`; none where the live poses are more than
  200 ms apart), sized by both, at the last body angle, trying 180° and ±90° when the gymnast
  isn't upright in it; forwards from the routine's start, then forwards over the wait before it
  (`framePasses`). Kotlin (`HybridSkeletonLandmarker`) is only a primitive: `openVideo` returns
  the frame times (`MediaExtractor`, ms from the first frame, the same times as the recording's
  poses) and upright size, `readFrame(index)` decodes a frame (`MediaMetadataRetriever`, 8 at a
  time), and `detect(centre, size, angle)` cuts the turned view out of it (the web worker's
  canvas transform as an Android `Matrix`) and returns landmarks normalized to the view, on Nitro's
  background threads (`Promise.async`). Since those answer asynchronously, core's tracker takes
  a detector returning a promise. The JS thread only picks views. Progress is stored every 3 s:
  the skeleton into the clip's `.nomol.txt` (written beside it and moved over it, so a closed
  app can't leave a cut-off JSON) and the number of done frames in `skeleton-done.json`. On the
  next start it continues there; the done frames' stored results are fed back to the tracker
  instead of being detected again, which restores its state exactly (tested in core). Once
  complete, `stills/`, `samples.json` and `skeleton-done.json` are deleted (the thumbnail
  stays): the web app keeps its frames only in memory, so nothing needs them afterwards. The
  model is chosen in `skeleton.ts` (`SkeletonModel`): RTMPose-m (`RtmPose.kt`, ONNX Runtime on
  4 CPU threads, the OpenMMLab ONNX downloaded and bundled like MediaPipe's models, +69 MB APK)
  on the view's full height and middle three quarters, preprocessed and decoded as rtmlib does;
  or MediaPipe heavy (IMAGE mode, GPU with CPU fallback) on a 512 px view. RTMPose has no person
  detector: it draws whoever the view is centred on (see Detection notes).
- Android clips (`src/lib/clip-store.ts`): one folder per clip in the app's documents
  (`clips/<start ms>/`): `<export name>.mp4`, `<export name>.nomol.txt` (core's `exportData`,
  read back with `parseExport`), `thumbnail.jpg`, `stills/*.jpg` + `samples.json` (+
  `skeleton-done.json`) until the replay skeleton is complete. Kept until
  deleted (two taps, or all in the settings: everything under `clips/` except a recording
  running). A folder without a `.nomol.txt`, or one that isn't JSON, more than 10 minutes after
  its start is a recording the app was closed during and is deleted on the next start; one in
  another export format stays. `exportData` leaves out frames with NaN or Infinity, which JSON
  would turn into null and `parseExport` refuse. Export shares the video and the JSON together via
  `FileShare` (`ACTION_SEND_MULTIPLE` with expo-file-system's content URIs; Expo's and React
  Native's share take one file). Replay (`ClipPlayer.tsx`): expo-video (ExoPlayer, exact seeks,
  `playbackRate`, scrubbing mode while dragging the timeline, a `textureView` so it can sit
  under the live picture), looping `routineRange` through `timeUpdate` events; the skeleton
  reads `currentTime` on every animation frame instead (the events reached the busy JS thread
  a median 83 ms of video late at ½×, and the skeleton trailed visibly); zoom resizes the
  video view instead of transforming it so the skeleton's lines stay thin. Gestures use React
  Native's responder props (the React Compiler lint refuses `PanResponder` built during
  render).
- React Router 8 (framework mode, SPA: `ssr: false`), React 19, Vite, TypeScript strict. Built
  as a static site and deployed to GitHub Pages under `/nomol/` (`BASE_PATH`); use
  `import.meta.env.BASE_URL` for links to files in `apps/web/public/`.
- Tailwind CSS v4, shadcn/ui (new-york, Radix, lucide icons) in `apps/web/app/components/ui/` —
  add components with `pnpm exec shadcn add <name>` in `apps/web`; join classes with `cn` from the `cn` package
  (shadcn's replacement for clsx + tailwind-merge), never with template strings. Always dark
  (`<html class="dark">`); controls over the video use the `floating` style in
  `LiveControls.tsx`.
- zod for validation
- Pose detection: MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`) in the browser, up to 4
  people per frame, in a worker (`pose.worker.ts`): each camera frame
  (`requestVideoFrameCallback`) goes there as a `VideoFrame` and comes back with the poses, so recording saves exactly the
  detected picture; the newest frame arriving meanwhile is detected next. On the page, detection
  blocked drawing (on a warm phone 100–250 ms per frame, the replay stuttered constantly); an
  `ImageBitmap` copy of the video cost a third of the detections on a Pixel 8. MediaPipe's
  `importScripts` is shimmed for module workers (`landmarker.client.ts`). WASM and model load
  from CDNs (`pose-detector.client.ts`). Heavy model by default; if it takes > 100 ms per area
  (median over 3 s of detection, checked again and again since phones slow down as they heat
  up), the lite model takes over. MediaPipe drives
  everything live (sign, tracking, stop, trimming). It only gets parts of each frame
  (`detectionAreas`): each start zone on its own (for an automatic start plus a quarter of its
  size on each side, where the runner comes from), widened to a square, one detection per zone
  and frame (two zones at either end of the floor track together span the picture, where the
  gymnasts would be tiny); each area index has a landmarker of its own (the second created when
  a second zone is first looked at), as in VIDEO mode MediaPipe follows the poses it found into
  the next picture and alternating zones on one landmarker lost that; MediaPipe's timestamps
  grow by at least 1 ms per detection (it counts whole ms); while recording only around the
  gymnast's last sighting, 4 of their torso lengths on each side (`gymnastArea`; the median of
  the last sightings, changing size while they are missing). MediaPipe shrinks its
  input to a 256 px square, so on a whole 16:9 frame someone at the back of the hall was a few
  pixels tall. The crop is a `visibleRect` view of the `VideoFrame` (no copy; gives the same
  poses as a canvas crop), mapped back to whole-frame coordinates in the worker.
- Replay skeleton (`apps/web/app/lib/skeleton/`): MediaPipe heavy again, as a second landmarker in IMAGE
  mode on the already loaded model, in a worker (`skeleton.worker.ts`; on the page it blocked
  the replay up to ~0.5 s per frame, sometimes 1.4 s, on a Pixel 8). While recording, the
  frame (long side 640) and the live tracked pose are saved 10× per second as JPEG. Afterwards
  each frame is cropped around the live torso centre and turned by the previous frame's body
  angle plus its turning speed, so the gymnast appears upright; if MediaPipe sees no upright
  gymnast there, the other angles (180°, ±90°) and then the whole frame are tried. Forwards from
  the routine's start, then backwards over the wait before it. Paused while recording. It
  replaced YOLOX + RTMPose (onnxruntime-web, 90 MB of models), which took ~1.3 s per frame on a
  Pixel 8.
- Recording keyframes every 0.5 s (`videoKeyFrameIntervalDuration`): phones otherwise wrote one
  every ~3 s, and scrubbing the replay looked frozen while each seek decoded seconds of video.
- Recording: MediaRecorder on the camera stream; clips are kept in IndexedDB
  (`clip-store.client.ts`) and can be exported as video + `.nomol.txt` (`export.client.ts`, format in core's `export.ts`).
- Offline: `apps/web/public/sw.js` caches network-first (app, MediaPipe WASM and model), production only.
- vitest + Testing Library (jsdom in the web app, node in core)
- pnpm only, Node >= 24
- Database (when needed): Prisma with Postgres. Not added yet; don't add it without a feature
  that needs persistence.

## Code map

`packages/core/src/` (pure, tested, shared):

- `detection/`: `pose.ts` landmarks and body measures, `session.ts` decides when recordings
  start and stop (`step(state, frame)`) and where to look for the gymnast (`gymnastArea`),
  `sign.ts` the start sign, `zone.ts` the start zones, floor line and detection areas,
  `camera-frame.ts` crops of camera buffers (Android), `model-speed.ts` the heavy →
  lite switch.
- `recording/`: `clip.ts` clips, trimming (`routineRange`) and skeleton interpolation
  (`poseAt`), `export.ts` the export format (`exportData`, `parseExport`), `preroll.ts` the
  automatic start's look-back (`PREROLL_MAX_MS`, `tracePreroll`), `floor-line.ts` the floor
  line learned from landings (`floorHint`, `learnFloor`).
- `skeleton/rotation.ts`: the turned views, the tracking through a clip and the order of the
  passes (`skeletonPasses`) for the replay skeleton. `skeleton/lines.ts`: the skeleton's lines and colours, drawn by both apps.
- `zoom.ts`: replay pinch zoom.
- `start-figure.ts`: the animated start-sign figure in the start zone, drawn by both apps
  (web canvas, Android `StartSign.tsx` with turned views).
- `layout.ts`: `screenLayout`, where the picture and the docked controls go (see Screen space),
  for both apps.
- `start-modes.ts`: the four ways to start with the texts both apps' start sheets show.
- `settings.ts`: per-device settings (zones, start mode, camera, wide angle, beep): storage keys,
  parsing with fallbacks (a single zone stored before there could be two), default zone.
- `tests/poses.ts`: builds synthetic poses for tests.

`apps/native/`:

- `app.config.ts`: app name, id, permissions, SDK versions, version and build time (`extra`).
- `plugins/with-android-toolchain.js`: pins SDK, NDK and build-tools (see Stack).
- `src/App.tsx`: full screen, keep awake, camera permission. `src/components/Tablet.tsx`: the
  screen (camera preview sized to the picture's aspect ratio, zone overlay, controls,
  detection → session loop, starting and finishing recordings, live picture or replay with the
  small draggable live picture, person boxes in `PersonBox.tsx`);
  `LiveControls.tsx`, `StartModeSheet.tsx`, `ZoneEditor.tsx`, `Settings.tsx`, `ClipStrip.tsx`,
  `ClipPlayer.tsx` (with `Timeline.tsx`, `SkeletonOverlay.tsx`) as in the web app;
  `theme.ts` shared colours and the floating style.
- `src/hooks/`: `use-pose-detection.ts` frame output, the frame worklet (detection and stills),
  model loading and the lite fallback; `use-clips.ts` the clip list and background skeleton;
  `use-drag-spot.ts` the movable live picture; `use-app-active.ts` whether the app is in front:
  the camera is stopped otherwise (VisionCamera only pauses its lifecycle, Android takes the
  camera away, and after a while CameraX stayed in an error with a red banner) and opened anew
  on return, which also clears a camera error.
- `src/lib/`: `settings.ts` settings storage, `recording.ts` starting and finishing clips and
  the pre-roll's poses and stills,
  `clip-store.ts` clip folders, stored skeleton progress and export, `skeleton.ts` the replay
  skeleton's job queue, `app-version.ts` the build's commit.

`packages/native-modules/` (Android only): Nitro specs in `src/specs/`, Kotlin in
`android/src/main/java/com/margelo/nitro/nomol/` (`HybridPoseLandmarker.kt` also saves stills,
`HybridSkeletonLandmarker.kt` the replay skeleton's views, `RtmPose.kt` RTMPose-m on one,
`Landmarkers.kt` model loading
shared by both, `HybridClipRecorder.kt`, `SampleBuffer.kt` and `CameraClock.kt` the recording,
`HybridStartSound.kt` (its `ToneGenerator` created on the first beep; a failure only costs the beep),
`HybridFileShare.kt`), JVM unit tests in `android/src/test/`, model download in
`android/build.gradle`.

`apps/annotate/` (local labelling tool): `prepare/prepare.py` frames and candidates,
`server/work-folder.ts` the work folder over the dev server, `src/Editor.tsx` the frame with the
skeleton to correct, candidates and neighbours, `src/App.tsx` loading, order, saving and export,
`src/lib/` the task and label format, keypoints (sides, bones in Nomol's colours) and the COCO
export.

`apps/web/app/` (paths below are relative to it):

- `lib/detection/`: MediaPipe itself: `pose-detector.client.ts` (models, lite fallback) talking
  to `pose.worker.ts`.
- `components/Tablet.tsx`: the screen. Runs the camera → detection → session loop, starts
  and finishes recordings, switches between live picture and replay, and lays out the picture
  and the docked strip (`screenLayout`). The zone editor's bar is portalled into the strip;
  the live video element is never remounted, only moved and shrunk over the replay.
- `components/LiveControls.tsx`, `StartModeSheet.tsx`, `Settings.tsx`, `LoadingScreen.tsx`:
  the live controls (over the picture or docked), the start mode sheet, the settings dialog,
  the loading/error screen.
- `components/ClipPlayer.tsx`, `ClipStrip.tsx`, `ZoneEditor.tsx`: replay, clip list, coach
  zone drawing.
- `hooks/`: `use-clips` (clip list, storage, background skeleton), `use-pose-detector`
  (MediaPipe loading), `use-tap-effects` (fullscreen and sound need a tap), camera hooks,
  `use-element-size` for the docked layout.
- `lib/recording/`: recorder, pre-roll, storage, export. `capture.client.ts` gathers poses,
  skeleton frames and stills while recording and turns them into a clip.
- `lib/skeleton/`: replay skeleton. `skeleton.worker.ts` MediaPipe on the turned views,
  `refiner.client.ts` frame capture and the job queue.

## Detection notes (learned from real footage)

The thresholds were tuned on a single demo video. Real gym data will likely need retuning.

- MediaPipe normalizes x by width and y by height; all decisions use image-height units
  (`scalePose`), otherwise distances and the shoulder check are skewed on 16:9.
- With crossed forearms the wrists often land on top of each other without swapping sides; "close
  together with elbows out" counts as crossed.
- Facing the camera, shoulder width / torso length is only ~0.43–0.55 (profile ~0.1–0.2).
- The sign drops out for single frames; gaps up to 250 ms don't restart the hold.
- Handstands: on a phone recording (31 handstand frames) lite found the person in 23 and got 18
  the right way up, full 19/17, heavy 31/21. Going into a handstand the skeleton flips between
  upright and upside down, so the person is followed by the torso centre (middle of shoulders
  and hips, unchanged by a flip), and the search radius widens while they aren't found.
- While recording, everyone else in the picture is remembered and keeps their own skeleton, so the
  gymnast can move far between frames (a salto moved the torso 0.32 in 67 ms) without the tracker
  switching to a coach standing by. Someone who was hidden behind the gymnast can't be known; when
  the gymnast leaves at the side, only a skeleton close by and of similar size counts as them.
  Checked on six recordings (Sprung, Reck, handstands, a busy hall) traced frame by frame.
- "On the floor" needs both ankles near the floor line and both knees ≥ 0.1 body sizes below the
  hips (standing measured ≥ 0.13, a raised leg ≤ 0). Ankles alone fail close to a low phone
  camera: a raised foot still looks near the floor line, and feet are often out of the picture
  (MediaPipe then guesses them below it).
- RTMPose (the earlier replay skeleton; same handstand recording, 47 handstand frames): YOLOX-s +
  RTMPose-m got 44 the right way up, MediaPipe heavy ~33. RTMO-s/m were poor (8/15).
- Replay skeleton, MediaPipe on turned frames (compared frame by frame on the saved 640 px
  frames, 10 per second): on two dim handstand recordings with the legs often out of the picture
  (63 handstand frames, judged by eye) tracking the angle got 53 right way up, live 35, whole
  frames 49, upright + 180° picking the more visible 51; also running backwards and merging 55,
  at twice the cost. On five Reck/Sprung recordings in a busy hall (617 frames, RTMPose as
  reference) on the right person and the right way up: tracking 595, live 591, whole frames 482
  (the gymnast is small at 640 px and often missed; the crop enlarges them); upside down 34 of
  40, live 30. Taking the nearest skeleton without a distance limit followed a spectator for a
  whole recording; hence views centred on the live torso centre and a 0.2 image-height limit.
  On a Sprung clip the blurred gymnast running past two girls squatting by the springboard was
  missed and one of them drawn instead (0.13 image heights away); with a live pose the limit is
  now 0.15 of the gymnast's size. On that clip and two hall recordings (411 frames) this moved
  7 frames, 5 of them from someone else or a partial skeleton onto the gymnast, and dropped 3.
  ~1.5 MediaPipe runs per frame, ~30 ms each on a laptop GPU.
- Automatic start, from three Sprung slow-motion videos (Pixel 8, 240 fps, played back at real
  speed): gymnasts crossed the picture at 2–9 torso lengths per second and were recognised
  0.1–0.4 s after appearing (also at 15 and 10 detections per second). Browsers can't record
  slow motion (Android's high-speed capture is for native apps only).
  The first rule (last 0.4 s, 4 sightings, ¾ of frame-to-frame steps forward, nearest skeleton
  as the earlier sighting) never started at 4 or fewer detections per second, which phones
  filming a jump managed, and started on two girls squatting by the springboard (detected in
  turn, with jitter counting as forward steps); running past them, the gymnast's trail hopped
  onto them. Now (Sprung clip filmed by hand, gymnast visible ~0.35 s before take-off): the
  person is followed back through 1 s, only along steps ≥ 100 ms apart, towards the apparatus
  at 2–12 torso lengths per second and with torso lengths within 1.5×; 4 sightings start. Run
  at 3–30 detections per second (heavy and lite, every frame offset) it started in nearly every
  case, 1.4 s in at 30 and ~2.3 s (in flight) at 3; mirrored it didn't, except once at 30 per
  second (hand-held drift plus a hop). On three hall recordings it started far less often on
  people walking or running around than the first rule. Tracing the runner back over the
  pre-roll by nearest skeleton put the girl by the springboard into every frame of the wait (29
  at 30 detections per second) and the replay showed her; following the same trail as the start
  (gaps filled with the skeleton nearest the path) took 0–1 such frames at 3–30 per second.
- Rings (November 2026: 13 exports and three phone videos, a busy hall, MediaPipe on frames at
  10 per second): a gymnast at the back of the hall (torso ~0.08 image heights) showing the sign
  was found in 64 of 89 frames of the whole picture, in 88 cropped around the start zone. The
  swinging gymnast is often not found while blurred at the bottom of the swing, even cropped,
  and a swing left the picture at the side for up to 1.2 s; the walk-out rule at the side
  (`SIDE_TORSOS`) then refused him 0.26 further in and the recording stopped mid-swing.
  Walking measured ~2–2.5 torso lengths per second, swinging and running 5–12; "Auto bei Tempo"
  at 3 started on someone walking past, at 4 not. Its trail in any direction hopped between
  people waiting in a row, each detected in turn, and 0.8 s back across the picture; such
  sightings are refused when someone of the same size is still at the earlier spot or was
  already at the later one (`hopped`). On the five Sprung traces (every frame offset at 4–30
  detections per second) this cost left/right 3 of 125 starts, all at ≤ 10 per second, and
  mirrored false starts went from 29 to 26. "Auto bei Tempo" there starts reliably only from
  10 per second: part of a Sprung run-up comes towards the camera.
- Phone load, Pixel 8 (measured over adb, `chrome://inspect`): MediaPipe heavy took 25 ms per
  frame at first; after ~45 minutes of camera and models it ran hot (thermal status critical)
  and took 100–300 ms. While the RTMPose replay skeleton was computing (~1.3 s per frame there),
  recordings dropped from ~43 to ~25 fps with gaps up to 0.25 s and live detection slowed by a
  third; busy CPU threads alone barely mattered. With MediaPipe on the page, the replay skeleton
  (MediaPipe on turned frames) took 0.35–0.5 s per frame and the page dropped every frame for
  whole recordings; with both in workers (camera pointed at a screen looping a gym video,
  thermal status severe) under 1 s in 15 s of a recording drew slower than 50 ms. Automatic mode's two pre-roll recorders cost
  another ~40 % of the detection rate. In the dark the camera delivers only ~14 fps.
- Start sign from far away: further than ~half the picture height, MediaPipe heavy rates crossed
  wrists at 0.1–0.5 visibility although their positions are right (phone frames shrunk to ½, ⅓
  and ¼: sign recognised in 7 of 8 at each size once arms needn't be visible).
- Floor and Sprung, Android, November 2026 (161 clips of one day, Pixel 8): on the floor track at
  the back of the hall with the wide lens, gymnasts were ~0.15 image heights tall and often not
  found. MediaPipe heavy on the clips' frames found people in the start zone 459 times given
  just the zone, 94 times with the quarter margin around it; while recording, the area (zone
  plus everywhere the gymnast had been) reached the whole picture height within seconds. The
  last sighting with its own size around it kept the next sighting's torso inside in all but 28
  of 11 232 steps. At Sprung the zone spanned the picture and its bottom edge was the landing
  mat's front, where nobody stands: recordings ran on until the gymnast was lost, the next one
  often already running in, and a coach who set off the automatic start and stood in front of
  the camera filled a 30 s clip.
- Reck and floor, Android, November 15 2026 (42 recordings, replayed in a closed loop: MediaPipe
  heavy in VIDEO mode on the area core asks for, core's `step` on the result, 10 detections per
  second). On the Reck the gymnast on the bar (far away, partly behind the post) was found in
  most frames of a crop around the bar and almost never in the whole picture or half of it, so
  a larger area is no help. Recordings ended early because the area went wrong: a skeleton
  twice the gymnast's size drawn across the post blew it up to the whole picture; a girl
  standing still in plain view went unfound in the same area for seconds and was found in one a
  few pixels larger (MediaPipe's detector is that fragile); and a partial second skeleton below
  a small gymnast, taken for someone else, claimed her skeleton in every frame after. Fixed
  (`gymnastArea`, `claimedByOthers`): 4350 instead of 3057 frames with the gymnast, 7 instead
  of 18 early stops. On 39 Sprung clips it followed the gymnast through landing and walk-off and
  stopped no later than the app had.
- Learned floor line (`learnFloor`), checked on the 282 exports of November 14 and 15 2026
  replayed in order per zone (the live tracked poses, no new detection): the Sprung line drawn
  at the mat's front edge (0.794) moved to ~0.59 after the third clip with someone standing,
  and 26 of 147 clips would have stopped earlier (~100 s less); one that ran through three
  gymnasts ended after the first. The corrected Sprung line of the next day, and the other
  zones, stayed, except a Reck zone drawn at the mats' front edge (0.709), which moved to
  where gymnasts stand after the dismount, under the bar (~0.58). Without the agreement of two
  clips, two people standing far back would have moved a correct line; without the size check
  (1.5× the gymnast's size at the start) 8 hints came from people further back, e.g. at a
  second Sprung apparatus behind the first. The element before the standing must last 300 ms:
  with a single frame, a stride while walking off made a gymnast who only waited count as
  landing (seen in the browser with a looped clip); requiring visible knees instead dropped
  most blurred Sprung flights. Misdetected skeletons can still last longer (2 s in one phone
  export of someone waiting); their hints still come from where the gymnast stood.
- Floor filmed from the side, Android, November 19 2026 (10 clips, sign starts, the queue at
  the picture's left edge, a coach spotting next to the zone): only 2 clips were clean. The
  gymnast was taken over by someone 1.65–2× larger in one frame: girls running past close to
  the camera (one followed out of the picture mid-salto) and the coach, whose demonstrations
  then counted as elements for 25 s. Hence `MAX_GROWTH` against two medians of her recent
  sizes: against the largest recent size, partial skeletons where a runner overlapped the
  gymnast let it climb to the runner in three frames (seen in the browser with the clip as
  camera); against a 3 s median alone, Sprung runners coming towards the camera were lost.
  Replayed through MediaPipe on 290 recordings (automatic starts from waiting, as in the app):
  266 unchanged; better in 9 (coaches standing in front of the camera, passers-by, a rings
  gymnast kept instead of a girl in the foreground), 2 no longer took the next gymnast's jump
  at Sprung, 12 neutral, 1 worse (a girl sliding down a mat, stretched out, looked longer).
  Still open: a gymnast standing half outside the picture is often not found, and tracking
  hops between girls of the same size waiting side by side.
- Skeleton coverage, Android, November 14–19 2026 (292 exports, 49 minutes): the replay
  skeleton had a usable pose (8 of nose, arms and legs visible) in 37 % of each recording's
  0.1 s steps (median clip 36 %, 187 clips under half), the live poses in 53 %; part of that is
  time nobody is in the picture. Where it is drawn the owner finds it decent: the skeleton is
  mostly missing rather than wrong, i.e. the gymnast isn't found (MediaPipe's detector wants an
  upright, face-like view; the replay works on 640 px stills). A separate person detector
  (YOLOX finds upside-down gymnasts) and full-resolution frames are the levers to measure first.
- Measured against 332 hand-labelled test frames (25 clips, November 21 2026, `measure.py`;
  nose and 12 body points within 10 % of the person's size): the app's replay skeleton was there
  in 24 % of the frames and hit 19 % of the points (where it was there 60 %), the live poses
  66 % / 43 %. On the person found by YOLOX-m in the full-resolution frame, RTMPose-x upright
  hit 96 % (found 99 %), MediaPipe heavy's most confident turned view 67 % (82 %). The labels
  started from these candidates, so they are favoured; on the 47 frames where the label differs
  from every candidate RTMPose-x still hit 81 %, MediaPipe 46 %. Only frames where YOLOX found
  someone are in the set, and 13 of them are upside down, too few to judge those.
- Smaller models against 469 test labels (laptop CPU, onnxruntime; frames chosen where YOLOX-m
  found someone, which favours it). Pose models on the YOLOX-m box, more confident of upright
  and 180°, points hit / found: RTMPose-x 95 % / 99 % (88 ms per view), -l 93 % (25 ms), -m 92 %
  (15 ms), -s 88 % (7 ms), -t 85 % (6 ms); upside down (30 frames) -m 87 %. RTMPose-m on the
  640 px still did as well as on the full frame, so the stills aren't what loses the gymnast.
  The detector is: with RTMPose-m behind it, YOLOX-m missed the labelled person in 19 frames
  (350 ms), -s in 50 (161 ms), -tiny in 105 (51 ms), -nano in 175 (18 ms). The replay skeleton
  already knows where the gymnast is from the live tracking, so a detector is needed only where
  that is lost.
- RTMPose-m in the Android replay skeleton, Pixel 8, November 21 2026 (the test clips' stills
  pushed to the phone and run through the app's pipeline): one run 60–99 ms on 4 CPU threads
  (XNNPACK 56–83, NNAPI 72–139, 1 thread 92–98), ~120 ms per still with 1.6 views on a cool
  phone. After ~50 minutes of it with the camera on the phone was at thermal status critical
  (73 °C) and runs took 0.5–1 s. On 437 labelled frames of 28 clips it hit 62 % of the points
  (skeleton found 77 %; with a live pose at that still 70 % / 87 %, without 39 % / 51 %), the
  recorded MediaPipe replay skeleton 22 % / 28 %. On the laptop the same model hit 92 % on the
  detector's box: the tracker's views lose the rest. Its poses were reproduced on the laptop
  (median 0.0008 image heights apart), so view choices can be tried there. On all 818 labelled
  test frames of 53 clips it hit 55 % / 74 %; both ways round at the predicted angle taking the
  more confident, and YOLOX-s to re-find the gymnast without a live pose, changed nothing. On
  the labelled person (68 % of frames) it hit 77 % at the app's 0.5 visibility; 18 % were on
  someone else, nearly always where the live tracking was (the labelled person is the largest
  or the one near the app's last sighting, not always the gymnast the app recorded); 11 % had
  no pose, mostly without a live pose to centre on. So the views follow the live tracking well;
  its own mistakes and RTMPose's scores below 0.5 are what remain.
- Replay skeleton on video frames, November 26 2026 (24 Sprung clips with saltos, 113 labelled
  frames where the labelled person is the gymnast, 95 of them with live poses around; the rest
  have no view to look at). Most misses on stills came from timing: the skeleton drawn between
  two stills (`poseAt`) was a salto's step behind. RTMPose-m on every video frame at the nearer
  live pose's centre hit 70 % of the points at score 0.5 (upside down 75 %), the stills-based
  skeleton as drawn 60 %. Tried and worse or no better: views led by the replay skeleton's own
  last pose, a smoothed live centre, a view over both neighbouring stills' boxes (+4 points on
  stills only), sliding windows between the stills (+1 point at 2.5–4× the cost). Threshold for
  drawing (points hit / drawn points right / wrong points per frame): 0.5 70 % / 82 % / 2.0,
  0.4 76 % / 80 % / 2.4, 0.3 79 % / 79 % / 2.7; the app draws from 0.4 (`MIN_SCORE` in
  `SkeletonOverlay.tsx`). On the Pixel 8 two of these clips gave the laptop's frame times
  exactly and poses a median 0.0011 image heights apart (p99 0.003).
- Floor and Sprung, Android, November 20 2026 (122 clips on the phone, 64 at Sprung, ~30 on the
  floor track with a zone at each end; failed signs and missed triggers leave no clip, so they
  were found through button starts and long clips). Floor: in button-started clips a girl was
  showing the sign in the zone, unfound. MediaPipe's person detector misses many people with
  their arms above the head (here a striped shirt against wall bars; a tight crop and the whole
  picture missed her too), and only VIDEO mode's tracking of someone found before carries them
  into the sign. Both zones went through one landmarker in turn, which lost that tracking: in
  her zone she was found in 5 of 60 frames and never with the sign; with a landmarker per zone
  in 43, 29 with the sign. Where signs were found anyway (the start of sign-started clips) the
  two ways gave the same. Sprung: after the jump gymnasts walked behind the landing mat, feet
  hidden and guessed at 0.64–0.65 against a floor line needing ≥ 0.65–0.66, or a coach stood by
  the springboard; 26 of 64 clips ran on (up to 118 s) and the next gymnasts jumped during
  them, without a clip of their own. The zone was redrawn several times, which forgets the
  floor hints, and they rarely formed (feet right at the threshold). Upright counting as
  standing (see Stopping) stopped those 26 after 4–12.5 s, 510 s less in all.
- Skeleton timing: frames are stamped with the camera capture time; the recording's time 0
  accounts for delivery and detection latency, and poses are interpolated. Verified to line up
  within about a frame by re-detecting on the replay.

## Export format (`.nomol.txt`, JSON, version 3)

`{ version, appVersion, startedAt, durationMs, aspectRatio, zone, startReason, runUp, userAgent,
frames, skeleton }`. `appVersion` is the commit that recorded the clip, `startReason` `sign`,
`button` or `runUp`, `runUp` the automatic start setting (`left`, `right`, `any` or null); all three are
null for clips recorded before version 3. `frames`
are the tracked person's 33 MediaPipe landmarks (`x`, `y` normalized to the image, `visibility`)
with `time` in ms relative to the video's start; times can be slightly negative. Only frames
while recording are included, so start detection can't be replayed from an export, but stop
timing, tracking and skeleton quality can be analyzed alongside the video. `skeleton` is the
replay skeleton (~10 per second) in the same 33-point layout, with MediaPipe's visibility. Clips
recorded before November 2026 (see `appVersion`) have RTMPose's instead, where landmarks it
doesn't have (hands, feet details) and unsure keypoints have visibility 0. It may be partial if
exported before it finished. Version 1 had no `skeleton`, version 2 no `appVersion`, `startReason`, `runUp`.

## Labelling training data

The replay skeleton is barely usable yet. To measure it and to fine-tune a pose model (e.g.
RTMPose) on gymnastics, frames are labelled by hand with `apps/annotate` (COCO's 17 keypoints, of
which the nose stands for the head; eyes and ears aren't labelled and are exported as such, so
training keeps the model's own idea of faces).
It only runs locally and is never deployed: the frames show people, so the work folder
(`ANNOTATE_DIR`, default `~/nomol-annotate`) lives outside the repo.

- Videos go into `<work>/videos/test/` and `<work>/videos/train/`, split by video so no clip is
  in both. Footage must be licensed for it (own clips with consent, Creative Commons,
  Pexels/Pixabay); YouTube's terms forbid downloading other videos.
- `apps/annotate/prepare/prepare.py` (Python 3.12 via `uv run prepare.py <work>`, CPU only)
  samples each new video every 0.5 s, takes the largest person (YOLOX-m) and computes candidates:
  RTMPose-x upright and turned 180°, MediaPipe heavy upright and turned 90°, 180° and 270° (in
  views around the person, like the replay skeleton). Per video it keeps 15 frames at least 1 s
  apart: two thirds where the candidates disagree most (the best candidate's median distance to
  the others), a third at random, so the test set isn't only the hardest frames. With
  `--app-gaps` it reads each clip's `.nomol.txt` and adds up to 8 frames where the app's replay
  skeleton was missing although the gymnast was seen within 1.5 s, taking the person nearest
  that sighting (0.3 s from frames already there; clips are short and full at 1 s), and marks
  every frame in such a gap `appMissed` (the tool shows "App ohne Skelett"). Sampled every
  0.5 s and kept 1 s apart, only 3 % of the frames showed someone upside down (a salto lasts
  ~0.3 s), so `--elements` follows the gymnast at 10 frames per second (YOLOX-m every 0.5 s near
  the app's sighting, in between a box from their own skeleton, RTMPose-m for the orientation)
  and adds up to 6 upside-down, then sideways moments per clip, 0.3 s apart (`element`; the tool
  shows "kopfüber" or "seitlich"). It writes
  `tasks.json`, the frames whole and their neighbours (±0.1, ±0.2 s) as crops. The models take
  ~0.45 s per sampled frame on the laptop's CPU (i7-1280P), so a 10-minute video takes about 15
  minutes; `--step` samples less. The tool reads `tasks.json` on every reload, so labelling can
  start while later videos are prepared. `measure.py <work>` scores the app's skeletons (from
  the exports) and the candidates against the labels of the test set (see Detection notes). Its
  Iris Xe through WebGPU in the browser was barely
  faster (YOLOX-x 533 vs ~600 ms, RTMPose-x 130 vs 154 ms), so this stays on the CPU.
- `pnpm annotate` (port 5174) serves the work folder through a Vite plugin
  (`server/work-folder.ts`, only labels and COCO exports are written) and stores each frame's
  label as `labels/<id>.json`, so it resumes after a reload. Test set first, round by round
  through the videos, each one's most disputed frame first (by disagreement alone one clip took 9
  of the first 33). P goes back in the order saved, V to the next discarded frame,
  O shows all frames as thumbnails by state (open, labelled, discarded) to open one. C clears
  the skeleton; each click then places the selected point and moves on to the next missing one
  (H then hides the point just placed), for frames where every candidate is wrong. RTMPose's
  more confident view is offered first (1): on the test labels it hit 95 % of the points, the
  best agreeing candidate 73 %. Points the chosen candidate scored below 0.5 are ringed red
  until moved, hidden or set anew: on the test labels RTMPose's points under 0.5 were right
  about half the time (and half were hidden), from 0.7 in 98 %. Choosing a candidate (1–9) or swapping sides (S) fixes most frames in one key; single
  points are dragged, or selected (Tab) and placed with a click. Hidden points (H) are COCO's
  visibility 1, points not in the picture (Del) 0. "COCO exportieren" writes `coco_test.json` and
  `coco_train.json` with the labelled person per frame (fine for top-down models trained on
  person crops; others in the picture are not labelled). Each box is the detector's, grown to
  every labelled point: a detector's box can stop short of stretched legs.

## Testing in a browser

The browser pane has no WebGL, so MediaPipe can't run there. Test end to end in a separate
Chromium (e.g. Brave via `playwright-core`) with a video as fake camera. Run it headless so no
window pops up on the owner's screen: `headless: true` plus `--use-angle=swiftshader
--enable-unsafe-swiftshader` gives MediaPipe software WebGL (about half as fast, works). Flags for
the camera:
`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream
--use-file-for-fake-video-capture=<file>.mjpeg` (convert with
`ffmpeg -i in.mp4 -an -vf fps=24,scale=1280:720 -q:v 4 out.mjpeg`; MJPEG plays ~1.25× fast).
To compare models on an exported video, run them frame by frame in the page: load the video as a
blob URL (a Playwright-routed response can't seek) and re-encode it first (`-g 1`), because
recorded MP4s seek badly and report wrong durations. Software WebGL is far slower than a real
GPU, so only relative timings mean something; headless with a GPU (`--use-angle=gl`) crashes.
Keep such files and scripts outside the repo. Check layouts at phone sizes (e.g. 844×390,
390×844) and on a tablet (e.g. 1180×820).

## Building and testing the Android app

- `pnpm android:build` (from the root) runs `expo prebuild` and Gradle `assembleRelease` for
  arm64 only; the APK is `apps/native/android/app/build/outputs/apk/release/app-release.apk`,
  signed with the debug key, so it installs directly. `JAVA_HOME` defaults to
  `/usr/lib/jvm/java-21-openjdk` and `ANDROID_HOME` to `/opt/android-sdk`. Use Node 24
  (`nvm use`); the shell's default Node may be older. After changing `app.config.ts` or native
  dependencies, `pnpm --filter @nomol/native prebuild --clean` regenerates `android/`.
- GitHub Actions (`.github/workflows/android.yml`) builds the same APK on every push to `main`
  that touches the native app or `packages/` (or by hand) and keeps it as the run's artifact.
  It installs the same SDK packages, NDK and CMake as the build machine.
- The owner's test phone is a Pixel 8 over USB (`adb devices`: `37250DLJH000KS`).
  `pnpm android:install` installs the APK; then
  `adb shell pm grant ch.nomol.app android.permission.CAMERA`,
  `adb shell monkey -p ch.nomol.app 1` to launch, `adb exec-out screencap -p > shot.png` for
  screenshots (keep them outside the repo). Don't touch other apps or the phone's settings.
  The phone locks 30 s after the app leaves the foreground (force-stop, install), and only the
  owner can unlock it. Installing while the app is open makes Android 16 start the activity
  anew (`PackageUpdateActivity`, `FLAG_ACTIVITY_CLEAR_TASK`): the old screen goes away after
  the new one is up in the same JS runtime, so `App.tsx` lets only the newest screen hold the
  camera (VisionCamera's teardown unbinds all cameras) and keep the screen on.
- Release builds aren't minified (`enableMinifyInReleaseBuilds: false`): R8 broke MediaPipe,
  which reads protobuf fields and its logger's callers by name. Nitro creates the Hybrid
  classes by name from C++, so they carry `@Keep @DoNotStrip` (as VisionCamera's do) should
  minifying come back.
  Clips live in the app's private storage; `run-as ch.nomol.app ls files/clips` needs a
  debuggable APK (add `debuggable true` to the release build type in the generated
  `android/app/build.gradle` for a local test build only; it makes the app slower).
- Typecheck and lint cover the native app; there are no tests for it yet. Logic worth testing
  belongs in core. The Kotlin module's pure parts have JVM tests, not part of the root checks:
  in `apps/native/android` (after a build), `./gradlew :nomol_native-modules:testDebugUnitTest`
  with `JAVA_HOME` and `ANDROID_HOME` set.

## Conventions

- Routes are declared in `apps/web/app/routes.ts` (no file-system routing).
- In the web app, path alias `~/*` maps to `apps/web/app/*`; core is imported as
  `@nomol/core/...`, and imports inside core are relative. Use `import type` for type-only
  imports.
- Prefer `function` declarations over arrow-function constants. Default-export page components.
- Browser-only code (camera, MediaPipe, MediaRecorder, audio, storage) uses the `*.client.ts`
  suffix.
- Validate inputs with zod `safeParse`.
- Comments explain why, not what.
- Tests sit next to the code as `*.test.ts(x)`. Mock only third-party/browser APIs (camera, media),
  not our own modules.
- No `console.log` in committed code.
- Commits follow Conventional Commits in plain language (`feat: …`, `fix: …`).

## Agent rules

- Agents work autonomously in this repo: commit (unsigned is fine), push to `main` and let it
  deploy. Verify behaviour in the browser before pushing.
- Clean, workable code; no slop and no overengineering. Stay in scope: no unrequested
  abstractions or dependencies. Useful PoC features may be proposed and built.
- When an idea is dropped, remove it completely (code, UI text, docs).
- Edit files with the edit tools, not with sed or scripts.
- Before finishing, run: `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test:ci`,
  `pnpm knip`.
