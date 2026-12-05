'use client';
import { Empty } from '../components/shared';
export default function ErrorScreen({ reset }: { reset: () => void }) {
  return (
    <Empty
      error
      title="This view could not load"
      description="Retry to reopen the workspace view."
    >
      <button className="button" onClick={reset}>
        Try again
      </button>
    </Empty>
  );
}
