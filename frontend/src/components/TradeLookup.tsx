import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function TradeLookup({ chat = false }: { chat?: boolean }) {
  const [id, setId] = useState('');
  const [error, setError] = useState('');
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  return (
    <form
      noValidate
      className="mt-8 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const value = id.trim();
        if (!uuid.test(value)) {
          setError(value ? 'Enter a valid trade request ID (UUID).' : 'Enter a trade request ID.');
          input.current?.focus();
          return;
        }
        navigate('/trades/' + encodeURIComponent(value) + (chat ? '/chat' : ''));
      }}
    >
      <label className="grid gap-2">
        Trade request ID
        <input
          className="field rounded-xl px-3 py-2"
          ref={input}
          aria-required="true"
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          placeholder="UUID"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setError('');
          }}
        />
      </label>
      <button className="button button-primary">Open {chat ? 'chat' : 'details'}</button>
      {error && (
        <p id={errorId} role="alert" className="w-full text-sm text-rose-200">
          {error}
        </p>
      )}
    </form>
  );
}
