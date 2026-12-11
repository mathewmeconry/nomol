import type { Clip } from '@nomol/core/recording/clip';
import { exportBaseName, exportData, parseExport } from '@nomol/core/recording/export';
import { createFileShare } from '@nomol/native-modules';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { APP_VERSION } from './app-version';

/**
 * Clips stay on the device until deleted by hand (they're test footage too). Each one is a
 * folder in the app's documents, named by its start time in ms:
 *
 * - `<name>.mp4`: the video, written there by the recorder
 * - `<name>.nomol.txt`: the export JSON (`exportData`), also what the app reads back
 * - `thumbnail.jpg`: a frame from the middle of the routine
 *
 * The video and JSON carry the export's file names, so exporting shares them as they are.
 */
const CLIPS = new Directory(Paths.document, 'clips');

/** `expo-file-system` works with `file://` URIs, the camera and native modules with paths. */
export function filePath(entry: File | Directory) {
  return decodeURI(entry.uri.replace(/^file:\/\//, ''));
}

export function newClipFolder(startedAt: Date) {
  const dir = new Directory(CLIPS, String(startedAt.getTime()));
  dir.create({ intermediates: true, idempotent: true });
  const name = exportBaseName(startedAt);
  return {
    id: dir.name,
    dir,
    video: new File(dir, `${name}.mp4`),
    data: new File(dir, `${name}.nomol.txt`),
    thumbnail: new File(dir, 'thumbnail.jpg'),
  };
}

export type ClipFolder = ReturnType<typeof newClipFolder>;

function userAgent() {
  const { Manufacturer, Model } = Platform.constants as { Manufacturer?: string; Model?: string };
  return `Nomol Android app ${APP_VERSION}; Android ${Platform.Version}; ${Manufacturer ?? ''} ${Model ?? ''}`.trim();
}

export async function saveClip(folder: ClipFolder, clip: Clip) {
  await folder.data.write(JSON.stringify(exportData(clip, userAgent())));
}

/**
 * A folder without its JSON this long after its start never became a clip (the app was closed
 * mid-recording) and is deleted. Far longer than storing a clip takes.
 */
const LEFTOVER_AFTER_MS = 10 * 60_000;

/** Deletes `dir` if it is an old leftover of a recording that was never stored. */
function deleteLeftover(dir: Directory) {
  const startedAt = Number(dir.name);
  if (!Number.isFinite(startedAt) || Date.now() - startedAt <= LEFTOVER_AFTER_MS) return;
  try {
    dir.delete();
  } catch (_error) {
    // Tried again on the next start; the clips must load regardless.
  }
}

/**
 * All stored clips, newest first. Folders without a readable video and JSON are skipped, and
 * deleted when there is no JSON or it isn't JSON at all: one in another format (e.g. a later
 * export version) stays.
 */
export async function loadClips(): Promise<Clip[]> {
  if (!CLIPS.exists) return [];
  const clips = await Promise.all(
    CLIPS.list().map(async (dir) => {
      if (!(dir instanceof Directory)) return null;
      const files = dir.list().filter((entry) => entry instanceof File);
      const video = files.find((file) => file.name.endsWith('.mp4'));
      const data = files.find((file) => file.name.endsWith('.nomol.txt'));
      if (!data) {
        deleteLeftover(dir);
        return null;
      }
      if (!video) return null;
      const text = await data.text().catch(() => null);
      if (text === null) return null;
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch (_error) {
        // Cut off while being written.
        deleteLeftover(dir);
        return null;
      }
      try {
        const stored = parseExport(raw);
        if (!stored) return null;
        const thumbnail = new File(dir, 'thumbnail.jpg');
        return {
          ...stored,
          id: dir.name,
          url: video.uri,
          thumbnail: thumbnail.exists ? thumbnail.uri : null,
        } satisfies Clip;
      } catch (_error) {
        return null;
      }
    }),
  );
  return clips
    .filter((clip) => clip !== null)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

export function deleteClip(id: string) {
  const dir = new Directory(CLIPS, id);
  if (dir.exists) dir.delete();
}

/** Everything under `clips/` except the folder `keep` (a recording running into it). */
export function deleteAllClips(keep: string | null) {
  if (!CLIPS.exists) return;
  for (const entry of CLIPS.list()) {
    if (entry.name !== keep) entry.delete();
  }
}

/** Video and body points through the share sheet, as `.mp4` and `.nomol.txt`. */
export function exportClip(clip: Clip) {
  const dir = new Directory(CLIPS, clip.id);
  const files = dir.list().filter((entry) => entry instanceof File);
  const video = files.find((file) => file.name.endsWith('.mp4'));
  const data = files.find((file) => file.name.endsWith('.nomol.txt'));
  if (!video || !data) throw new Error('Dateien der Aufnahme fehlen');
  createFileShare().share([video.contentUri, data.contentUri], exportBaseName(clip.startedAt));
}
