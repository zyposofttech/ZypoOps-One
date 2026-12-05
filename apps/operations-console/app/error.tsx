'use client';

import { ErrorState } from '../components/ui';

export default function ErrorScreen({ reset }: { reset: () => void }) {
  return (
    <section className="panel">
      <ErrorState
        title="This view could not load"
        description="Retry to reopen the workspace view."
        onRetry={reset}
      />
    </section>
  );
}
