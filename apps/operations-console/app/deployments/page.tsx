import { DeploymentTable } from '../../components/dashboard';
import { PageHead } from '../../components/shared';
export default function Deployments() {
  return (
    <>
      <PageHead
        title="Deployments"
        description="Review the latest product rollouts and their recorded outcomes."
      />
      <section className="panel">
        <DeploymentTable all />
      </section>
    </>
  );
}
