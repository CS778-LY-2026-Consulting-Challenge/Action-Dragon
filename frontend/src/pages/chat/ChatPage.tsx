import { ModulePage } from '../../components/ModulePage';
import { Link, useParams } from 'react-router-dom';
export function ChatPage() {
  const { id } = useParams();
  return (
    <ModulePage title="Trade Chat">
      <Link className="mt-6 inline-block underline" to={`/trades/${encodeURIComponent(id || '')}`}>
        Trade details
      </Link>
    </ModulePage>
  );
}
