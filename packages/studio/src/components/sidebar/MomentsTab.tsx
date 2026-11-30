import { useRef, useState, type DragEvent } from "react";
import { useMountEffect } from "../../hooks/useMountEffect";
import { useProjectFileWriter } from "../../hooks/useProjectFileWriter";
import { trackPendingAsset } from "../../utils/pendingAssetTasks";
import { buildProjectApiPath } from "../../utils/projectRouting";
import { downloadMomentClip } from "../../utils/compassApi";
import { writeAssetDragData } from "./AssetCard";
import {
  type CompassMoment,
  type CompassMomentsManifest,
  formatClipRange,
  momentClipPath,
  MOMENTS_PATH,
  parseMomentsManifest,
  parseSelection,
  SELECTION_PATH,
  selectionFile,
} from "./momentsData";

export function MomentsTab({ projectId }: { projectId: string }) {
  const { readOptionalProjectFile, writeProjectFile } = useProjectFileWriter({ projectId });
  const [manifest, setManifest] = useState<CompassMomentsManifest | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  useMountEffect(() => {
    Promise.all([readOptionalProjectFile(MOMENTS_PATH), readOptionalProjectFile(SELECTION_PATH)])
      .then(([moments, selection]) => {
        setManifest(parseMomentsManifest(moments));
        setSelected(parseSelection(selection));
      })
      .catch((err: unknown) => setError(messageOf(err)));
  });

  const toggle = (id: string) => {
    if (!manifest) return;
    const ids = new Set(selected);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    const next = manifest.moments
      .map((moment) => moment.id)
      .filter((momentId) => ids.has(momentId));
    setSelected(next);
    // Saves run one after another, so each one carries the version the last one left.
    saveQueue.current = saveQueue.current
      .then(() => writeProjectFile(SELECTION_PATH, selectionFile(next)))
      .catch((err: unknown) => setError(messageOf(err)));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {error && (
        <p role="alert" className="px-3 pb-2 text-step-11 text-danger-ink">
          {error}
        </p>
      )}
      {manifest && manifest.moments.length === 0 && (
        <p className="px-3 text-step-11 text-text-muted">
          No moments yet. Ask your agent to find moments in a Compass index.
        </p>
      )}
      <ul>
        {manifest?.moments.map((moment) => (
          <MomentRow
            key={moment.id}
            projectId={projectId}
            moment={moment}
            checked={selected.includes(moment.id)}
            onToggle={() => toggle(moment.id)}
            onDragStart={(e) => startClipDrag(e, projectId, manifest.index, moment)}
          />
        ))}
      </ul>
    </div>
  );
}

/** Puts the moment on the same drag path as an asset, and starts its download so the drop can wait for it. */
function startClipDrag(
  e: DragEvent<HTMLLIElement>,
  projectId: string,
  indexName: string,
  moment: CompassMoment,
): void {
  writeAssetDragData(e, momentClipPath(moment.id));
  trackPendingAsset(momentClipPath(moment.id), downloadMomentClip(projectId, indexName, moment));
}

function MomentRow({
  projectId,
  moment,
  checked,
  onToggle,
  onDragStart,
}: {
  projectId: string;
  moment: CompassMoment;
  checked: boolean;
  onToggle: () => void;
  onDragStart: (e: DragEvent<HTMLLIElement>) => void;
}) {
  const label = moment.title || moment.id;
  const details = [moment.date, formatClipRange(moment.clip), moment.shortlist ? "Shortlist" : ""];
  return (
    <li
      draggable
      onDragStart={onDragStart}
      title="Drag onto the timeline to add it"
      className="flex gap-2 border-b border-border px-3 py-2"
    >
      <input
        type="checkbox"
        aria-label={`Select ${label}`}
        checked={checked}
        onChange={onToggle}
        className="mt-1 h-3.5 w-3.5 shrink-0 accent-accent"
      />
      {moment.thumbnail ? (
        <img
          alt=""
          src={buildProjectApiPath(projectId, `preview/${moment.thumbnail}`)}
          className="h-12 w-20 shrink-0 rounded object-cover"
        />
      ) : (
        <div className="h-12 w-20 shrink-0 rounded bg-surface-alt" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-step-11 text-text-1">{label}</div>
        <div className="truncate text-step-11 text-text-muted">
          {details.filter(Boolean).join(" · ")}
        </div>
        {moment.text && <p className="line-clamp-2 text-step-11 text-text-2">{moment.text}</p>}
      </div>
    </li>
  );
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
