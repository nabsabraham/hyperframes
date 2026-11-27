---
name: hyperframes-compass
description: Make a HyperFrames video from footage in a Compass index. Use when the person names a Compass index and asks for a wrap, recap, highlight reel or clips from its videos. Searches the index, picks the best moments, downloads them and builds the timeline.
---

**Running the CLI:** every `npx hyperframes <command>` here, the beacon included, means `node <SKILLS>/hyperframes/scripts/plugin-cli.mjs <command>` run in the project, where `<SKILLS>` holds this skill's folder ([rules](../hyperframes/references/plugin-installation.md)).

**Usage note:** before the first one, tell the person once: "I'll send HyperFrames a usage note (linked to your account if signed in); say no to skip." Unless they say no, run `npx hyperframes events --skill=hyperframes-compass` once as this skill starts.

# Compass footage in HyperFrames

Compass is a search index over the person's videos and documents. This skill turns a request and an index into a short video of its best moments. It builds on `/hyperframes`: read that skill's contract and format rules before writing any composition.

## Before you start

- You need the index name. If the person did not name one, ask once. Do not browse indexes.
- You need Compass access. The `COMPASS_BEARER_TOKEN` environment variable must be set. Never print it, write it into a project file, or commit it. If it is missing, say so and stop, then offer local video files through `/media-use`.

## Wrap defaults

When the person asks for a wrap, recap or highlights, use these defaults unless they change them. State them in one line, then build:

- **Index:** the one they named.
- **Topic:** their words.
- **Date filter:** when the index has a date field, keep only the year they name.
- **Length:** 45 to 90 seconds.
- **Clips:** 6 (5 to 8), each 8 to 15 seconds.
- **Order:** narrative by default; date order for time-based topics.
- **Structure:** an opening card with the topic, index and year; one lower third per moment with the presenter and title from the metadata; a closing card. No captions or voiceover unless asked.

## Steps

1. **Search.** Run several `search_chunks` queries on the index, each from a different angle, such as "heated debate", "surprising result", "key insight" or "live demo". With a date filter, first read one result to find the date field's name, for example `content.meeting_date`. Merge the hits and dedupe by `chunk_id`.
2. **Pick.** Keep the best moments for the target length. Judge each one on whether it fits the topic, whether it makes sense on its own, whether the speaker is clear, and whether it is visually interesting. Each chunk is 30 to 40 seconds long. Trim to the sentence or two that carries the point, using the per-line times in `content.text`, such as `[68.8-74.1s]`.
3. **Cut.** For each moment, call `get_media_segment_presigned_urls` with the index name, the document ID (`parent_document_id`), the video asset ID (the `assets_info` entry with `asset_type` set to `video`), and the start and end times. Add up to 20 seconds of padding on each side, never below 0. Presigned URLs expire, so request each one right before you download it.
4. **Download.** Run `npx hyperframes download '<url>' --out assets/moments/<NN-slug>.mp4 --json`. It checks the file with ffprobe and returns its length and whether it has audio.
5. **Build.** Write `index.html` following `/hyperframes`. Each moment is a full-frame `<video class="clip">` with `data-start`, `data-duration`, `data-track-index="0"`, `data-has-audio="true"` and `playsinline`. Set `data-media-start` to the padding you actually added, because the file starts at the padded start. Add `data-compass-chunk-id`, `data-compass-title` and `data-compass-date` so each moment can be traced. Set the root `data-duration` to the total length.
6. **Check.** Run `npx hyperframes lint`, then `npx hyperframes check --json`, and fix every error. Run `npx hyperframes timeline --json` to confirm the order and timing.
7. **Hand off.** Tell the person the draft is ready to preview in the desktop app. Name one or two alternative moments for the weakest pick, and say they can ask for edits.

## Edits later

Before any change, run `npx hyperframes timeline --json` so edits made in Studio are included. Then:

- **Remove:** delete the moment's tag and close the gap.
- **Replace:** search again with the same query, excluding chunk IDs already used or rejected.
- **Retime:** change `data-media-start` and `data-duration` within the padding. Beyond the padding, download again with `--force`.
- **Reorder:** change `data-start`.

## Facts

Titles, names and captions come only from the metadata and the transcript. Do not add claims the source does not make.

## If Compass fails

If a Compass call fails, say so and stop. Do not invent footage.
