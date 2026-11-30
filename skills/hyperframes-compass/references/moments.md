# Compass moments: file formats and build markup

## The candidates file

Phase 1 writes `./compass/candidates.json` in the project, then `write-moments.mjs` reads it:

```json
{
  "index": "product-reviews",
  "topic": "what customers said in the spring review",
  "moments": [
    {
      "documentId": "doc-review-1",
      "assetId": "asset-1",
      "start": 68.8,
      "end": 74.1,
      "title": "Onboarding was fast",
      "date": "2026-03-02",
      "text": "We had the first project running before lunch.",
      "shortlist": true
    }
  ]
}
```

- `documentId` is the document's `parent_document_id`.
- `assetId` is the video asset: the `assets_info` entry whose `asset_type` is `video`.
- `start` and `end` are seconds in that video. `end` must come after `start`.
- `shortlist` is `true` for the six best candidates. Thumbnails are made only for those.

## The manifest

`./compass/moments.json` keeps each moment's full `range` and its `clip`, which is `range` capped at 15 seconds from `start`. Each moment has a stable `id` (`mom_` and a hash of its source range). Studio reads this file for the Moments tab. Thumbnails, when made, are in `./compass/thumbs/`.

Studio writes `./compass/selection.json` when the person checks a moment:

```json
{ "version": 1, "momentIds": ["mom_3f9a1c2d4e5b"] }
```

## Moment markup in `index.html`

Each moment is a full-frame `<video class="clip">` with a unique `id` such as `moment-1`, which the renderer needs to find the clip, plus `data-start`, `data-duration`, `data-track-index="0"`, `data-has-audio="true"` and `playsinline`. Its `src` is `assets/moments/<momentId>.mp4`. Set `data-media-start` to the padding you actually added, because the file starts at the padded start. Add `data-compass-chunk-id`, `data-compass-title` and `data-compass-date` so each moment can be traced. Set the root `data-duration` to the total length.
