import { useRef, useState, type FormEvent } from "react";
import { saveCompassToken } from "../../utils/compassApi";
import { Button, cn, fieldBase, fieldText } from "../ui";
import { useDialogBehavior } from "../ui/useDialogBehavior";
import { closeCompassConnect, markCompassConnected } from "./compassConnection";

export function CompassConnectModal() {
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLFormElement>(null);
  const { requestClose } = useDialogBehavior({
    open: true,
    onClose: closeCompassConnect,
    containerRef,
  });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = token.trim();
    if (!value || saving) return;
    setSaving(true);
    setError(null);
    const result = await saveCompassToken(value);
    setSaving(false);
    if (result.ok) markCompassConnected();
    else setError(result.error);
  };

  return (
    <div
      className="hf-backdrop-in fixed inset-0 z-100 flex items-center justify-center bg-black/60 backdrop-blur-xs"
      onClick={requestClose}
    >
      <form
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="compass-connect-title"
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="flex w-[420px] max-w-[calc(100vw-32px)] flex-col gap-3 rounded-xl border border-border-strong bg-surface p-5 shadow-2xl outline-hidden"
      >
        <h2 id="compass-connect-title" className="text-step-12 font-semibold text-text-1">
          Connect Compass
        </h2>
        <p className="text-step-11 text-text-2">
          Ask for a Compass token in #compass-dev, then paste it into the field below.
        </p>
        <label className="flex flex-col gap-1.5 text-step-11 text-text-2">
          Compass token
          <div className={fieldBase}>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(event) => setToken(event.target.value)}
              className={cn(fieldText, "font-mono")}
            />
          </div>
        </label>
        {error && (
          <p role="alert" className="text-step-11 text-danger-ink">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={requestClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!token.trim() || saving}>
            {saving ? "Connecting…" : "Connect"}
          </Button>
        </div>
      </form>
    </div>
  );
}
