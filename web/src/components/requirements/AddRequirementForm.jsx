import { useEffect, useId, useRef, useState } from "react";
import { Label, Radio, RadioGroup } from "react-aria-components";
import { resource } from "../../lib/api";
import { toast } from "../../lib/toast";
import { inputClasses } from "../../lib/formStyles";
import { requirementsApi } from "./requirementsApi";
import { assetLabel, MIN_QUANTITY, parseQuantity } from "./lineRules";
import { labelText, primaryButton, secondaryButton } from "./styles";

const KIND = { CATEGORY: "category", ASSET: "asset" };
const DEFAULT_QUANTITY = "1";
const LOADING_LIST = { status: "loading", rows: [] };

const LIST_API = { [KIND.CATEGORY]: resource("assetCategories"), [KIND.ASSET]: resource("assets") };

const radioClasses = "group flex cursor-pointer items-center gap-2 py-1 text-sm text-gray-700 dark:text-neutral-200";

// react-aria hides the native radio, so the dot that shows the choice has to be drawn here.
function KindRadio({ value, children }) {
  return (
    <Radio value={value} className={radioClasses}>
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border border-gray-400 bg-white outline-offset-2 outline-blue-600 group-data-[focus-visible]:outline-2 group-data-[selected]:border-5 group-data-[selected]:border-blue-600 dark:border-neutral-500 dark:bg-neutral-900"
      />
      {children}
    </Radio>
  );
}

// Plain selects on purpose: the type-ahead picker is its own ticket (TODO.md "Type-ahead item picker").
export default function AddRequirementForm({ eventId, onAdded }) {
  const [kind, setKind] = useState(KIND.CATEGORY);
  const [targetId, setTargetId] = useState("");
  const [quantity, setQuantity] = useState(DEFAULT_QUANTITY);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lists, setLists] = useState({}); // by kind; a missing one is still loading
  const targetSelectRef = useRef(null);
  const targetSelectId = useId();
  const quantityId = useId();
  const notesId = useId();

  // Each list loads the first time its kind is shown: most lines ask for a category, and the asset
  // list is the long one (a page request per 100 assets).
  useEffect(() => {
    if (lists[kind]) return;
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      try {
        const rows = await LIST_API[kind].listAll({}, { signal });
        if (!signal.aborted) setLists((prev) => ({ ...prev, [kind]: { status: "ready", rows } }));
      } catch (err) {
        if (signal.aborted || err.name === "AbortError") return;
        toast.error(err.message || "Failed to load the list");
        setLists((prev) => ({ ...prev, [kind]: { status: "error", rows: [] } }));
      }
    })();
    return () => controller.abort();
  }, [kind, lists]);

  const retry = () => setLists((prev) => ({ ...prev, [kind]: undefined }));

  const handleKindChange = (value) => {
    setKind(value);
    setTargetId("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Guarded here, not with `disabled`: disabling the pressed button would drop keyboard focus.
    if (submitting) return;
    if (!targetId) {
      toast.warning(`${targetPrompt}.`);
      return;
    }
    const parsed = parseQuantity(quantity);
    if (parsed === null) {
      toast.warning(`Enter a whole number, at least ${MIN_QUANTITY}.`);
      return;
    }
    setSubmitting(true);
    try {
      // Exactly one of the two ids: the API rejects a line that names both.
      await requirementsApi.create(eventId, {
        ...(kind === KIND.ASSET ? { assetId: targetId } : { categoryId: targetId }),
        quantity: parsed,
        notes: notes.trim() || null,
      });
      setTargetId("");
      setQuantity(DEFAULT_QUANTITY);
      setNotes("");
      targetSelectRef.current?.focus(); // ready for the next line
      await onAdded();
    } catch (err) {
      // The form keeps its contents so the planner can fix or resend.
      toast.error(err.message || "Failed to add requirement");
    } finally {
      setSubmitting(false);
    }
  };

  const options = lists[kind] ?? LOADING_LIST;
  const targetPrompt = kind === KIND.ASSET ? "Select an item" : "Select a kind of item";

  return (
    <form onSubmit={handleSubmit} className="mb-6 grid gap-3 sm:grid-cols-[1fr_8rem]">
      <RadioGroup
        value={kind}
        onChange={handleKindChange}
        orientation="horizontal"
        className="flex flex-wrap items-center gap-x-4 sm:col-span-2"
      >
        <Label className={labelText}>What do you need?</Label>
        <KindRadio value={KIND.CATEGORY}>Any item of a kind</KindRadio>
        <KindRadio value={KIND.ASSET}>One specific item</KindRadio>
      </RadioGroup>

      <div className="min-w-0">
        <label htmlFor={targetSelectId} className={labelText}>
          {kind === KIND.ASSET ? "Item" : "Kind of item"}
        </label>
        <select
          ref={targetSelectRef}
          id={targetSelectId}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          disabled={options.status !== "ready"}
          className={`mt-1 ${inputClasses(false)}`}
        >
          <option value="">
            {options.status === "loading"
              ? "Loading..."
              : options.status === "error"
                ? "Could not load the list"
                : targetPrompt}
          </option>
          {options.rows.map((item) => (
            <option key={item.id} value={item.id}>
              {kind === KIND.ASSET ? assetLabel(item) : item.name}
            </option>
          ))}
        </select>
        {options.status === "error" && (
          <button type="button" onClick={retry} className={`mt-2 ${secondaryButton}`}>
            Retry loading the list
          </button>
        )}
      </div>

      <div>
        <label htmlFor={quantityId} className={labelText}>
          How many
        </label>
        <input
          id={quantityId}
          type="number"
          min={MIN_QUANTITY}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          readOnly={submitting}
          className={`mt-1 ${inputClasses(false)}`}
        />
      </div>

      <div className="min-w-0 sm:col-span-2">
        <label htmlFor={notesId} className={labelText}>
          Notes (optional)
        </label>
        <input
          id={notesId}
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          readOnly={submitting}
          className={`mt-1 ${inputClasses(false)}`}
        />
      </div>

      <div className="sm:col-span-2">
        <button type="submit" disabled={options.status !== "ready"} className={primaryButton}>
          {submitting ? "Adding..." : "Add requirement"}
        </button>
      </div>
    </form>
  );
}
