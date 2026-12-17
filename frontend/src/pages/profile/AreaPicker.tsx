import { useEffect, useState } from 'react';
import { getAreas, type Area } from '../../api/profile';

interface Props {
  currentId: string | null;
  busy: boolean;
  save: (areaId: string) => Promise<void>;
}

// Lists the areas and hands the chosen one to the parent, which saves it.
// It is not a <form>: it sits inside the Location form on Profile.
// 列出区域，把选中的交给父组件保存。
// 不用 <form>：它在 Profile 的 Location 表单里面，表单不能套表单。
export function AreaPicker({ currentId, busy, save }: Props) {
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState('');

  // Load the list on open and again after "Try again"; cancel it on leaving the page.
  // 打开时加载列表，点「Try again」再加载一次；离开页面时取消请求。
  useEffect(() => {
    const controller = new AbortController();
    getAreas({ limit: 50 }, controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setAreas(rows);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  if (failed)
    return (
      <p role="alert" className="mt-3 text-sm">
        Couldn’t load areas.{' '}
        <button
          type="button"
          className="underline"
          onClick={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  if (!areas)
    return (
      <p role="status" className="mt-3 text-sm text-muted">
        Loading areas…
      </p>
    );
  if (!areas.length) return <p className="mt-3 text-sm text-muted">No areas are available yet.</p>;

  // The current area may not be in the list; then nothing is preselected.
  // 当前区域可能不在列表里，那就不预选。
  const current = areas.some((area) => area.id === currentId) ? currentId : null;
  const selected = draft || current || '';
  const unchanged = !selected || selected === currentId;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <select
        aria-label="Choose your area"
        className="h-11 min-w-0 max-w-full rounded-xl border border-line bg-[#1b1c24] px-3 text-sm text-ink disabled:opacity-60"
        value={selected}
        disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
      >
        <option value="" disabled>
          Choose an area
        </option>
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {area.name}, {area.city}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="button button-secondary disabled:cursor-not-allowed"
        disabled={busy || unchanged}
        onClick={() => void save(selected)}
      >
        Save area
      </button>
    </div>
  );
}
