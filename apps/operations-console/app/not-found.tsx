import Link from 'next/link';
import { ErrorState } from '../components/ui';

export default function NotFound() {
  return (
    <section className="panel">
      <ErrorState
        title="Page not found"
        description="Check the address or return to the fleet overview."
      >
        <Link className="button" href="/">
          Return to overview
        </Link>
      </ErrorState>
    </section>
  );
}
