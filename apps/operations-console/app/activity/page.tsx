import { ActivityList } from '../../components/dashboard';
import { PageHead, PanelHead } from '../../components/shared';
import { snapshot } from '../../lib/fleet';
export default function Activity() {
  return (
    <>
      <PageHead
        title="Activity log"
        description="A chronological record of operational events across the fleet."
      />
      <section className="panel">
        <PanelHead title={snapshot} />
        <ActivityList all />
      </section>
    </>
  );
}
