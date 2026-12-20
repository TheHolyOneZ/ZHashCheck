import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

export function useDropFiles(onDrop: (paths: string[]) => void) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let active = true;
    let listener: Promise<() => void>;
    try {
      listener = getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (!active) return;
        setOver(payload.type === "enter" || payload.type === "over");
        if (payload.type === "drop") onDrop(payload.paths);
      });
    } catch {
      return undefined;
    }
    return () => {
      active = false;
      void listener.then((off) => off()).catch(() => undefined);
    };
  }, [onDrop]);
  return { over };
}
