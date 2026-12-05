import { InstallationDetail } from '../../../features/installations/installation-detail';

export default async function InstallationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <InstallationDetail id={(await params).id} />;
}
