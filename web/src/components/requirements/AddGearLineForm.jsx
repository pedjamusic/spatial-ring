import { useEffect, useId, useRef, useState } from "react";
import { Label, Radio, RadioGroup } from "react-aria-components";
import { resource } from "../../lib/api";
import { toast } from "../../lib/toast";
import { inputClasses } from "../../lib/formStyles";
import ItemPicker from "./ItemPicker";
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

// onCreate(body) stores the line and resolves when done; onAdded runs after that.
export default function AddGearLineForm({ onCreate, submitLabel, onAdded }) {
  const [kind, setKind] = useState(KIND.CATEGORY);
  const [targetId, setTargetId] = useState(null);
  const [quantity, setQuantity] = useState(DEFAULT_QUANTITY);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [lists, setLists] = useState({}); // by kind; a missing one is still loading
  const targetInputRef = useRef(null);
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
        const loaded = await LIST_API[kind].listAll({}, { signal });
        // Mapped once here, not in render: react-aria caches list entries by object, so new ones
        // would rebuild the whole list on every keystroke in the other fields.
        const rows = kind === KIND.ASSET ? loaded.map((asset) => ({ id: asset.id, name: assetLabel(asset) })) : loaded;
        if (!signal.aborted) setLists((prev) => ({ ...prev, [kind]: { status: "ready", rows } }));
      } catch (err) {
        if (signal.aborted || err.name === "AbortError") return;
        toast.error(err.message || "Failed to load the list");
        setLists((prev) => ({ ...prev, [kind]: { status: "error", rows: [] } }));
      }
    })();
    return () => controller.abort();
  }, [kind, lists]);

  useEffect(() => {
    if (addedCount > 0) targetInputRef.current?.focus(); // ready for the next line
  }, [addedCount]);

  const retry = () => setLists((prev) => ({ ...prev, [kind]: undefined }));

  const handleKindChange = (value) => {
    setKind(value);
    setTargetId(null);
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
      await onCreate({
        ...(kind === KIND.ASSET ? { assetId: targetId } : { categoryId: targetId }),
        quantity: parsed,
        notes: notes.trim() || null,
      });
      setTargetId(null);
      setQuantity(DEFAULT_QUANTITY);
      setNotes("");
      setAddedCount((count) => count + 1);
      onAdded(); // not awaited: the next line can be typed while the list refreshes
    } catch (err) {
      // The form keeps its contents so the planner can fix or resend.
      toast.error(err.message || "Failed to add the line");
    } finally {
      setSubmitting(false);
    }
  };

  const options = lists[kind] ?? LOADING_LIST;
  const targetPrompt = kind === KIND.ASSET ? "Select an item" : "Select a kind of item";
  const typePrompt = kind === KIND.ASSET ? "Type a name or model" : "Type a kind of item";

  return (
    <form onSubmit={handleSubmit} className="mb-6 grid grid-cols-[5rem_1fr] gap-3 md:grid-cols-[3fr_6rem_2fr_auto]">
      <RadioGroup
        value={kind}
        onChange={handleKindChange}
        orientation="horizontal"
        className="col-span-full flex flex-wrap items-center gap-x-4"
      >
        <Label className={labelText}>What do you need?</Label>
        <KindRadio value={KIND.CATEGORY}>Any item of a kind</KindRadio>
        <KindRadio value={KIND.ASSET}>One specific item</KindRadio>
      </RadioGroup>

      <div className="col-span-full min-w-0 md:col-span-1">
        <ItemPicker
          // Remounted after an add: clearing the text of a focused ComboBox reopens its list.
          key={`${kind}-${addedCount}`}
          label={kind === KIND.ASSET ? "Item" : "Kind of item"}
          items={options.rows}
          value={targetId}
          onChange={setTargetId}
          placeholder={
            options.status === "loading"
              ? "Loading..."
              : options.status === "error"
                ? "Could not load the list"
                : typePrompt
          }
          isDisabled={options.status !== "ready"}
          isReadOnly={submitting}
          inputRef={targetInputRef}
        />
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

      <div className="min-w-0">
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

      <div className="col-span-full self-end md:col-span-1">
        <button type="submit" disabled={options.status !== "ready"} className={primaryButton}>
          {submitting ? "Adding..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
