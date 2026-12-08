import { useId, type ReactNode } from 'react';
import type { Condition, Finish } from '../../api/items';
import { Icon } from '../../components/Icons';

// Most copies the steppers go up to, the same as the wishlist.
export const MAX_OWNED = 99;

// What the fields edit. The dialog that shows them owns the values.
// 这组字段编辑的内容。值由外面的弹窗保管，这里只负责显示和改.
export interface ItemFieldValues {
  quantity: number;
  tradeQuantity: number;
  condition: Condition;
  finish: Finish;
  language: string;
}

// The five grades the hobby uses, plus Not sure. Text on every chip, never colour alone.
//  行业通用的五档，加上 Not sure。每个选项都有文字，不只靠颜色区分。
export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: 'NM', label: 'NM · Near Mint' },
  { value: 'LP', label: 'LP · Lightly Played' },
  { value: 'MP', label: 'MP · Moderately Played' },
  { value: 'HP', label: 'HP · Heavily Played' },
  { value: 'DMG', label: 'DMG · Damaged' },
  { value: 'UNKNOWN', label: 'Not sure' },
];

// Scryfall language codes, the same ones the card catalogue stores.
// Scryfall 的语言代码，和卡牌库里存的一致。
export const LANGUAGES: [code: string, label: string][] = [
  ['en', 'English'],
  ['ja', 'Japanese'],
  ['zhs', 'Chinese (Simplified)'],
  ['zht', 'Chinese (Traditional)'],
  ['ko', 'Korean'],
  ['de', 'German'],
  ['fr', 'French'],
  ['it', 'Italian'],
  ['es', 'Spanish'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
];

const FINISH_LABELS: Record<Finish, string> = {
  NONFOIL: 'Non-foil',
  FOIL: 'Foil',
  OTHER: 'Etched / other',
  UNKNOWN: 'Not sure',
};

export const finishLabel = (finish: Finish) => FINISH_LABELS[finish];

// Scryfall says nonfoil / foil / etched / glossy; the API keeps three.
//  Scryfall 有 nonfoil / foil / etched / glossy 几种，后端只分三类。
function toFinish(scryfall: string): Finish {
  if (scryfall === 'nonfoil') return 'NONFOIL';
  if (scryfall === 'foil') return 'FOIL';
  return 'OTHER';
}

/**
 * The finishes this printing was made in, without repeats. When the catalogue does not say, offer non-foil and foil.
 * 这个印次实际有的工艺，去掉重复。卡牌库没写的话，就给 Non-foil 和 Foil两个。
 */

export function finishesOf(scryfall: string[] | undefined): Finish[] {
  const list: Finish[] = scryfall?.length ? scryfall.map(toFinish) : ['NONFOIL', 'FOIL'];
  return [...new Set(list)];
}

/**
 * Copies owned, copies offered, condition, finish and language — everything shown at once, as in ManaBox's add screen.
 * 持有数量、可换数量、品相、工艺、语言 —— 和 ManaBox 的添加界面一样，一次全部显示。
 */
export function ItemFields({
  values,
  onChange,
  finishes,
}: {
  values: ItemFieldValues;
  onChange: (next: ItemFieldValues) => void;
  finishes: Finish[];
}) {
  const id = useId();
  const set = (patch: Partial<ItemFieldValues>) => onChange({ ...values, ...patch });

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3">
        <Stepper
          label="Copies owned"
          value={values.quantity}
          min={1}
          max={MAX_OWNED}
          // Owning fewer pulls the offer down with it, as the API does.
          // 持有数量调小时，可换数量跟着降，和后端的规则一致。
          onChange={(quantity) =>
            set({ quantity, tradeQuantity: Math.min(values.tradeQuantity, quantity) })
          }
        />
        <Stepper
          label="Willing to trade"
          value={values.tradeQuantity}
          min={0}
          max={values.quantity}
          onChange={(tradeQuantity) => set({ tradeQuantity })}
        />
      </div>
      <p className="-mt-2 text-sm text-subtle">
        {values.tradeQuantity === 0
          ? 'None will show as tradeable. Put a number above to offer some.'
          : `${values.tradeQuantity} of your ${values.quantity} will show as
  tradeable to nearby players.`}
      </p>

      <fieldset>
        <legend className="font-semibold">Condition</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {CONDITIONS.map((option) => (
            <Chip
              key={option.value}
              name={`${id}-condition`}
              checked={values.condition === option.value}
              onSelect={() => set({ condition: option.value })}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold">Finish</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {finishes.map((finish) => (
            <Chip
              key={finish}
              name={`${id}-finish`}
              checked={values.finish === finish}
              onSelect={() => set({ finish })}
            >
              {finish === 'FOIL' && (
                <Icon
                  name="sparkle"
                  className="h-3.5
  w-3.5"
                />
              )}
              {finishLabel(finish)}
            </Chip>
          ))}
        </div>
      </fieldset>

      <label className="grid gap-2">
        <span className="font-semibold">Language</span>
        <select
          value={values.language}
          onChange={(event) => set({ language: event.target.value })}
          className="h-11 rounded-xl border border-line bg-[#1b1c24] px-3
  text-ink"
        >
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

// A − value + control, the same look as the wishlist's.
//  「− 数字 +」步进器，样式和心愿单的一样。
function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <span id={id} className="font-semibold">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={id}
        className="flex items-center justify-between gap-1 rounded-full border
  border-line bg-white/5 p-1"
      >
        <button
          type="button"
          aria-label={`Fewer: ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full
  bg-white/10 hover:bg-white/20 disabled:opacity-40"
        >
          <Icon name="minus" className="h-4 w-4" />
        </button>
        <output aria-live="polite" className="w-10 text-center font-semibold">
          {value}
        </output>
        <button
          type="button"
          aria-label={`More: ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full
  bg-white/10 hover:bg-white/20 disabled:opacity-40"
        >
          <Icon name="plus" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * One radio option shaped as a chip. The chosen one also shows a tick, so the
 * choice never depends on colour alone.
 *
 * 做成小按钮样子的单选项。选中的会多一个勾，不只靠颜色区分。
 */
function Chip({
  name,
  checked,
  onSelect,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5
  rounded-xl border px-3 text-sm transition focus-within:ring-2
  focus-within:ring-violet ${checked ? 'border-violet bg-[rgba(141,122,255,.14)] font-semibold text-ink' : 'border-line bg-white/[.04] text-muted hover:border-line-strong'}`}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {checked && <Icon name="check" className="h-3.5 w-3.5" />}
      {children}
    </label>
  );
}
