import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
export function TradeLookup({ chat = false }: { chat?: boolean }) {
  const [id, setId] = useState('');
  const navigate = useNavigate();
  return (
    <form
      className="mt-8 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        navigate('/trades/' + encodeURIComponent(id.trim()) + (chat ? '/chat' : ''));
      }}
    >
      <label className="grid gap-2">
        Trade request ID
        <input
          className="rounded border border-stone-400 px-3 py-2"
          required
          pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
          placeholder="UUID"
          value={id}
          onChange={(e) => setId(e.target.value)}
        />
      </label>
      <button className="rounded bg-stone-900 px-4 py-2 text-white">
        Open {chat ? 'chat' : 'details'}
      </button>
    </form>
  );
}
