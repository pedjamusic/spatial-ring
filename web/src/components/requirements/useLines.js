import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../../lib/toast";

export const LOAD_STATUS = { LOADING: "loading", READY: "ready", ERROR: "error" };

// The lines of one list. listLines(parentId, { signal }) must be a module-level function: a new one reloads.
export function useLines(listLines, parentId, failureMessage) {
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const controllerRef = useRef(null);
  const status = result ? LOAD_STATUS.READY : failed ? LOAD_STATUS.ERROR : LOAD_STATUS.LOADING;

  // Resolves when the request settles. A newer load aborts the older one, so a slow earlier
  // response can never overwrite fresher lines. After the first load a failed refresh keeps the
  // list on screen and only toasts.
  const reload = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const next = await listLines(parentId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setResult(next);
    } catch (err) {
      if (controller.signal.aborted || err.name === "AbortError") return;
      toast.error(err.message || failureMessage);
      setFailed(true);
    }
  }, [listLines, parentId, failureMessage]);

  useEffect(() => {
    (async () => {
      await reload();
    })();
    return () => controllerRef.current?.abort();
  }, [reload]);

  const retry = () => {
    setFailed(false);
    reload();
  };

  return { result, status, reload, retry };
}
