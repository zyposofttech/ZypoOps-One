import { CustomerDetail } from '../../../features/customers/customer-detail';

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <CustomerDetail id={(await params).id} />;
}
