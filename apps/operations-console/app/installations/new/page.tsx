import { InstallationRegistration } from '../../../features/installations/installation-registration';

export default async function NewInstallationPage({
  searchParams,
}: {
  searchParams: Promise<{ siteId?: string }>;
}) {
  const { siteId } = await searchParams;
  return <InstallationRegistration initialSiteId={siteId} />;
}
