import { SiteRegistration } from '../../../features/sites/site-registration';

export default async function NewSitePage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const { customerId } = await searchParams;
  return <SiteRegistration initialCustomerId={customerId} />;
}
