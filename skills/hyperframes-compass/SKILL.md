---
name: hyperframes-compass
description: Make a HyperFrames video from footage in a Compass index. Use when the person names a Compass index and asks for a wrap, recap, highlight reel or clips from its videos. Finds moments for Studio's Moments tab, then builds from the person's picks or your shortlist.
---

**Running the CLI:** every `npx hyperframes <command>` here, the beacon included, means `node <SKILLS>/hyperframes/scripts/plugin-cli.mjs <command>` run in the project ([rules](../hyperframes/references/plugin-installation.md)). Helpers in `<SKILLS>/hyperframes-compass/scripts/` run through the same launcher with `--script`.

**Telemetry:** before the first one, run `npx hyperframes telemetry status --json`. If `enabled` is false, ask the person once: "Turn on HyperFrames usage telemetry, so the team can see how this skill is used (anonymous until you sign in to HeyGen)? Say no to keep it off." Run `npx hyperframes telemetry enable` only if they say yes. Then run `npx hyperframes events --skill=hyperframes-compass` once; it does nothing while telemetry is off.

# Compass footage in HyperFrames

Compass is a search index over the person's videos and documents. Phase 1 finds moments and writes them for Studio's Moments tab. Phase 2 builds the video from the moments the person checked there. Read `/hyperframes` first for the composition rules. File formats are in the [moments reference](references/moments.md).

## Before you start

- You need the index name. If the person did not name one, ask once. Do not browse indexes.
- `COMPASS_BEARER_TOKEN` must be set. Never print it, write it into a project file, or commit it. If it is missing, say so and stop, then offer local video files through `/media-use`.

## Wrap defaults

When the person asks for a wrap, recap or highlights, use these unless they change them. State them in one line, then build: index as named; topic in their words; a date filter to the year they name, when the index has a date field; length 45 to 90 seconds; 6 clips (5 to 8), each 8 to 15 seconds; narrative order, or date order for time-based topics. Structure: an opening card with topic, index and year; a lower third per moment; a closing card. No captions or voiceover unless asked.

## Phase 1: find the moments

1. **Search.** Run several `search_chunks` queries from different angles. With a date filter, first read one result to find the date field's name. Merge the hits and dedupe by `chunk_id`.
2. **Pick candidates.** Trim each hit to the sentence or two that carries the point, using the per-line times in `content.text`, such as `[68.8-74.1s]`. Mark the six best `shortlist: true`. Titles, names and text come only from the metadata and the transcript.
3. **Write** the candidates to `./compass/candidates.json`, as the reference describes.
4. **Write the manifest.** Run `node "<SKILLS>/hyperframes/scripts/plugin-cli.mjs" --script "<SKILLS>/hyperframes-compass/scripts/write-moments.mjs" --input compass/candidates.json`. It writes `./compass/moments.json` and caps each clip at 15 seconds. Fix any error it names.
5. **Make thumbnails** for the shortlist: `node "<SKILLS>/hyperframes/scripts/plugin-cli.mjs" --script "<SKILLS>/hyperframes-compass/scripts/thumbnails.mjs"`.
6. **Hand off.** Tell the person to open Window, then Moments, check the moments they want, and say "go". If you run phase 1 again, tell them to reopen the tab.

## Phase 2: build the video

1. **Choose.** Read `./compass/selection.json`. If it lists moments, use them in the order saved. If the file is missing or empty, use the shortlist in `./compass/moments.json`: six moments, five to eight of them, each 8 to 15 seconds. If there is no shortlist, pick six candidates and say so.
2. **Window.** Use each moment's `clip` range. For a window inside a longer moment, use one within its `range`. Never go past 15 seconds.
3. **Download.** Request a presigned URL with `get_media_segment_presigned_urls` right before each download, then run `node "<SKILLS>/hyperframes/scripts/plugin-cli.mjs" download '<url>' --out assets/moments/<momentId>.mp4 --json`. The file is named by the moment's `id`, so Studio's drag matches it. Skip a clip already in `assets/moments/` unless its window changed, then use `--force`.
4. **Build.** Write `index.html` following `/hyperframes`, with each moment as the reference describes.
5. **Check.** Run `npx hyperframes lint`, then `npx hyperframes check --json`, and fix every error. Run `npx hyperframes timeline --json` to confirm order and timing.
6. **Hand off.** Say the draft is ready to preview in the desktop app, and name one or two alternatives for the weakest pick.

## Edits later

Before any change, run `npx hyperframes timeline --json` so edits made in Studio are included. Then:

- **Add a moment:** the person drags it from the Moments tab onto the timeline, which downloads the clip. Or they check it and ask you to wire it in, which downloads it as in phase 2.
- **Remove:** delete the moment's tag and close the gap.
- **Replace:** search again, excluding used or rejected chunks, then rerun phase 1. Ids and the person's checks stay valid for the same ranges.
- **Retime:** change `data-media-start` and `data-duration` within the padding. Beyond it, download again with `--force`.
- **Reorder:** change `data-start`.

## Facts

Titles, names and captions come only from the metadata and the transcript. Do not add claims the source does not make.

## If Compass fails

If a Compass call fails, say so and stop. Do not invent footage.
