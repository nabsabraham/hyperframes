import { useMountEffect } from "../../hooks/useMountEffect";
import { fetchCompassStatus } from "../../utils/compassApi";
import { Button, cn, Tooltip } from "../ui";
import { CompassConnectModal } from "./CompassConnectModal";
import {
  markCompassConnected,
  markCompassDisconnected,
  openCompassConnect,
  useCompassConnection,
} from "./compassConnection";

export function CompassChip() {
  const { connected, connectOpen } = useCompassConnection();

  useMountEffect(() => {
    void fetchCompassStatus().then((state) => {
      if (state === "connected") markCompassConnected();
      else markCompassDisconnected();
    });
  });

  return (
    <>
      <Tooltip label={connected ? "Connected to Compass" : "Connect to Compass"} side="bottom">
        <Button
          variant="ghost"
          aria-label={`Compass: ${connected ? "connected" : "not connected"}`}
          onClick={() => {
            if (!connected) openCompassConnect();
          }}
          icon={
            <span
              aria-hidden="true"
              className={cn(
                "inline-block h-1.5 w-1.5 rounded-full",
                connected ? "bg-accent" : "bg-text-off",
              )}
            />
          }
        >
          Compass
        </Button>
      </Tooltip>
      {connectOpen && <CompassConnectModal />}
    </>
  );
}
