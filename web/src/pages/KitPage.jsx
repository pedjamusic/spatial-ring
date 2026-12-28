import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "../components/layout/PageHeader";
import { H1 } from "../components/typography/H1";
import LoadingSpinner from "../components/LoadingSpinner";
import KitLines from "../components/requirements/KitLines";
import { kitLines } from "../components/requirements/kitLinesApi";
import { card, labelText, primaryButton, secondaryButton } from "../components/requirements/styles";
import { resource } from "../lib/api";
import { inputClasses } from "../lib/formStyles";
import { toast } from "../lib/toast";

const NEW_ID = "new";
const NAME_REQUIRED = "Name the kit first.";

export default function KitPage() {
  const { id } = useParams();
  const location = useLocation();
  // Every visit starts a fresh editor. Creating a kit changes the address too, so it passes its key
  // along to keep the editor the kit was typed in.
  const editorKey = location.state?.editorKey ?? location.key;

  return <KitEditor key={editorKey} id={id} editorKey={editorKey} />;
}

function KitEditor({ id, editorKey }) {
  const navigate = useNavigate();
  const [kit, setKit] = useState(null); // the saved record; null until loaded or created
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const createRef = useRef(null);
  const nameRef = useRef(null);
  const nameId = useId();
  const notesId = useId();

  useEffect(() => {
    if (id === NEW_ID || kit) return;
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      try {
        const loaded = await resource("kits").get(id, { signal });
        if (signal.aborted) return;
        setKit(loaded);
        setName(loaded.name);
        setNotes(loaded.notes ?? "");
      } catch (err) {
        if (signal.aborted || err.name === "AbortError") return;
        toast.error(err.message || "Failed to load the kit");
        setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [id, kit]);

  const draftBody = () => ({ name: name.trim(), notes: notes.trim() || null });

  const requireName = () => {
    if (name.trim()) return true;
    nameRef.current.focus();
    return false;
  };

  // Shared by Save and the first item, so pressing both quickly makes one kit.
  const createKit = () => {
    createRef.current ??= resource("kits")
      .create(draftBody())
      .then(
        (created) => {
          toast.success("Kit created.");
          // No input means the user left while it was saving; don't pull them back.
          if (nameRef.current) {
            setKit(created);
            navigate(`/admin/kits/${created.id}`, { replace: true, state: { editorKey } });
          }
          return created;
        },
        (err) => {
          createRef.current = null;
          throw err;
        },
      );
    return createRef.current;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    // Guarded here, not with `disabled`: disabling the pressed button would drop keyboard focus.
    // A ref without a kit is a create in flight, started by the first item.
    if (saving || (createRef.current && !kit)) return;
    if (!requireName()) {
      toast.warning(NAME_REQUIRED);
      return;
    }
    setSaving(true);
    try {
      const saved = kit ? await resource("kits").update(kit.id, draftBody()) : await createKit();
      setName(saved.name);
      setNotes(saved.notes ?? "");
      if (kit) {
        setKit(saved);
        toast.success("Kit saved.");
      }
    } catch (err) {
      toast.error(err.message || "Failed to save the kit");
    } finally {
      setSaving(false);
    }
  };

  // Throwing keeps the add form's contents, and the form toasts the message.
  const createLine = async (body) => {
    if (!kit && !requireName()) throw new Error(NAME_REQUIRED);
    const { id: kitId } = kit ?? (await createKit());
    return kitLines(kitId).create(body);
  };

  if (id !== NEW_ID && !kit && !failed) return <LoadingSpinner label="Loading kit..." />;

  const isDirty = name.trim() !== (kit?.name ?? "") || notes.trim() !== (kit?.notes ?? "").trim();
  const confirmLeave = (e) => {
    if (isDirty && !confirm("You have unsaved changes. Discard them?")) e.preventDefault();
  };

  return (
    <div className="grid grid-cols-1 gap-y-4">
      <PageHeader />

      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          {/* Wraps instead of H1's usual cut, so a long name can be read in full. */}
          <H1 className="break-words whitespace-normal">{failed ? "Kit" : (kit?.name ?? "New kit")}</H1>
        </div>
        <Link to="/admin/kits" onClick={confirmLeave} className={`shrink-0 ${secondaryButton}`}>
          Back
        </Link>
      </div>

      {failed ? (
        <p className="text-sm text-gray-600 dark:text-neutral-300">
          The kit could not be loaded. Reload the page to try again.
        </p>
      ) : (
        <>
          <form onSubmit={handleSave} className={`grid gap-4 ${card}`}>
            <div>
              <label htmlFor={nameId} className={labelText}>
                Name
              </label>
              <input
                ref={nameRef}
                id={nameId}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                readOnly={saving}
                aria-required="true"
                className={`mt-1 ${inputClasses(false)}`}
              />
            </div>
            <div>
              <label htmlFor={notesId} className={labelText}>
                Notes
              </label>
              <textarea
                id={notesId}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                readOnly={saving}
                className={`mt-1 ${inputClasses(false)}`}
              />
            </div>
            <div>
              <button type="submit" className={primaryButton}>
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
          <KitLines kitId={kit?.id ?? null} onCreateLine={createLine} />
        </>
      )}
    </div>
  );
}
