import { ModulePage } from '../../components/ModulePage';
import { Link, useParams } from 'react-router-dom';
export function TradeDetailsPage() {
  const { id } = useParams();
  return (
    <ModulePage title="Trade Details">
      <Link
        className="mt-6 inline-block underline"
        to={`/trades/${encodeURIComponent(id || '')}/chat`}
      >
        Open trade chat
      </Link>
    </ModulePage>
  );
}
