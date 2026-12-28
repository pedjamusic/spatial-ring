import { useContext, useEffect, useState } from "react";
import {
  Button,
  ComboBox,
  ComboBoxStateContext,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
} from "react-aria-components";
import { inputClasses } from "../../lib/formStyles";
import { matchesTyped } from "../../lib/matchesTyped";
import { ChevronDown } from "../icons";
import { labelText } from "./styles";

// react-aria has no prop to highlight the top match, so Enter and Tab would pick nothing.
function HighlightTopMatch() {
  const state = useContext(ComboBoxStateContext);
  // No dependency list: react-aria clears the highlight in its own effect after the text changes.
  useEffect(() => {
    // react-aria also renders the children once, stateless, just to collect the list items.
    if (!state) return;
    const { value, inputValue, collection, selectionManager } = state;
    if (value != null || selectionManager.focusedKey != null || !inputValue.trim()) return;
    const firstKey = collection.getFirstKey();
    // The chevron lists every item whatever is typed, so the first one may not match at all.
    if (firstKey != null && matchesTyped(collection.getItem(firstKey).textValue, inputValue)) {
      selectionManager.setFocusedKey(firstKey);
    }
  });
  return null;
}

// Items are { id, name }, where name is the text shown, searched and left in the box after picking.
// Setting value to null from outside does not clear the text: give the picker a new key instead.
export default function ItemPicker({ label, items, value, onChange, placeholder, isDisabled, isReadOnly, inputRef }) {
  const [text, setText] = useState("");

  // Edited text drops the pick at once. Left to react-aria, the old pick comes back on blur,
  // and the same click on the submit button would save it.
  const handleInputChange = (next) => {
    setText(next);
    onChange(null);
  };

  // With the text and the pick both controlled, keeping them in step is our job.
  const handleChange = (id) => {
    setText(items.find((item) => item.id === id)?.name ?? "");
    onChange(id);
  };

  return (
    // defaultItems, not items: react-aria skips the filter when the items are controlled.
    <ComboBox
      defaultItems={items}
      defaultFilter={matchesTyped}
      value={value}
      onChange={handleChange}
      inputValue={text}
      onInputChange={handleInputChange}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      allowsEmptyCollection
    >
      <Label className={labelText}>{label}</Label>
      <div className="relative mt-1">
        <Input ref={inputRef} placeholder={placeholder} className={`${inputClasses(false)} pr-10`} />
        <Button className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-gray-500 disabled:cursor-not-allowed disabled:opacity-60 dark:text-neutral-400">
          <ChevronDown aria-hidden="true" size={16} />
        </Button>
      </div>
      {/* Solid, unlike the menus: this one opens over form fields that would show through. */}
      <Popover
        placement="bottom start"
        className="flex w-(--trigger-width) flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-800"
      >
        <ListBox
          renderEmptyState={() => (
            <p className="px-3 py-2 text-sm text-gray-600 dark:text-neutral-300">Nothing matches</p>
          )}
          className="max-h-72 min-h-0 flex-1 overflow-auto p-2 outline-none"
        >
          {(item) => (
            <ListBoxItem
              textValue={item.name}
              className="cursor-pointer rounded px-3 py-2 text-sm break-words text-gray-700 outline-none data-[focused]:bg-gray-200 data-[selected]:font-semibold data-[selected]:text-blue-700 dark:text-gray-200 dark:data-[focused]:bg-neutral-600 dark:data-[selected]:text-blue-300"
            >
              {item.name}
            </ListBoxItem>
          )}
        </ListBox>
        {/* After the list: on opening, the list clears the highlight in its own effect. */}
        <HighlightTopMatch />
      </Popover>
    </ComboBox>
  );
}
