import { secondaryButton } from "./styles";

export default function LoadError({ onRetry, children }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-300 bg-red-100 px-4 py-3 text-sm text-red-700">
      <span>{children}</span>
      <button type="button" onClick={onRetry} className={secondaryButton}>
        Retry
      </button>
    </div>
  );
}
