/**
 * s-model: two-way binding for form controls.
 *
 * Handles text, textarea, number, range, checkbox (boolean or array), radio,
 * and select (single or multiple). Modifiers: .lazy .change .blur .number
 * .boolean .debounce .throttle .fill. The bound value is also exposed as
 * `el._summitModel = { get, set }` for building custom input components.
 */

import type { DirectiveHandler } from "../types.js";
import { debounce, durationFor, throttle } from "./shared.js";

function coerce(value: string, mods: string[]): unknown {
  if (mods.includes("number")) {
    const n = parseFloat(value);
    return isNaN(n) ? value : n;
  }
  if (mods.includes("boolean")) {
    if (value === "true") return true;
    if (value === "false") return false;
    return Boolean(value);
  }
  return value;
}

export const model: DirectiveHandler = (el, meta, utils) => {
  const input = el as HTMLInputElement;
  const select = el as HTMLSelectElement;
  const mods = meta.modifiers;
  const expr = meta.expression;
  const type = input.type;
  const tag = el.tagName;

  const getValue = (): unknown => utils.evaluate(expr);
  const setValue = (v: unknown): void => {
    utils.evaluateAction(expr + " = $model", { $model: v });
  };

  // .fill: seed the model from the control's initial value if the model is empty.
  if (mods.includes("fill")) {
    const current = getValue();
    if (current === undefined || current === null || current === "") {
      setValue(coerce(input.value ?? input.getAttribute("value") ?? "", mods));
    }
  }

  const readFromElement = (): unknown => {
    if (type === "checkbox") {
      const current = getValue();
      if (Array.isArray(current)) {
        const coerced = coerce(input.value, mods);
        const matches = (item: unknown): boolean => Object.is(item, coerced) || String(item) === input.value;
        if (input.checked) {
          return current.some(matches) ? [...current] : [...current, coerced];
        }
        return current.filter((item) => !matches(item));
      }
      return input.checked;
    }
    if (type === "radio") {
      return coerce(input.value, mods);
    }
    if (tag === "SELECT" && select.multiple) {
      return Array.from(select.selectedOptions).map((o) => coerce(o.value, mods));
    }
    return coerce(input.value, mods);
  };

  const writeToElement = (value: unknown): void => {
    if (type === "checkbox") {
      input.checked = Array.isArray(value) ? (value as unknown[]).map(String).includes(input.value) : !!value;
      return;
    }
    if (type === "radio") {
      input.checked = String(value) === input.value;
      return;
    }
    if (tag === "SELECT" && select.multiple) {
      const set = new Set((value as unknown[] | null)?.map(String) ?? []);
      for (const opt of Array.from(select.options)) opt.selected = set.has(opt.value);
      return;
    }
    const str = value == null ? "" : String(value);
    if (input.value !== str) input.value = str;
  };

  // Keep the element in sync with the data.
  utils.effect(() => writeToElement(getValue()));

  // Keep the data in sync with the element.
  let eventName = "input";
  if (tag === "SELECT" || type === "checkbox" || type === "radio") eventName = "change";
  if (mods.includes("lazy") || mods.includes("change")) eventName = "change";
  if (mods.includes("blur")) eventName = "blur";

  let onEvent = (): void => setValue(readFromElement());
  let cancel: (() => void) | undefined;
  const debounceMs = durationFor(mods, "debounce");
  const throttleMs = durationFor(mods, "throttle");
  if (debounceMs != null) {
    const d = debounce(onEvent, debounceMs);
    onEvent = d.fn;
    cancel = d.cancel;
  } else if (throttleMs != null) {
    const t = throttle(onEvent, throttleMs);
    onEvent = t.fn;
    cancel = t.cancel;
  }

  el.addEventListener(eventName, onEvent);
  utils.cleanup(() => {
    cancel?.();
    el.removeEventListener(eventName, onEvent);
  });

  (el as unknown as { _summitModel: { get: () => unknown; set: (v: unknown) => void } })._summitModel = {
    get: getValue,
    set: setValue,
  };
};
