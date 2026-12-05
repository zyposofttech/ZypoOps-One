import { SiteDetail } from '../../../features/sites/site-detail';

export default async function SitePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SiteDetail id={id} />;
}
