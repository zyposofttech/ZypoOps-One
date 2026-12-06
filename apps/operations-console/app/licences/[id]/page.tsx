import { LicenceDetailView } from '../../../features/licences/licence-management';

export default async function LicenceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LicenceDetailView licenceId={id} />;
}
