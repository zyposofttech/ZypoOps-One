import Link from 'next/link';
import { Empty } from '../components/shared';
export default function NotFound() {
  return (
    <Empty
      error
      title="Page not found"
      description="Check the address or return to the fleet overview."
    >
      <Link className="button" href="/">
        Return to overview
      </Link>
    </Empty>
  );
}
