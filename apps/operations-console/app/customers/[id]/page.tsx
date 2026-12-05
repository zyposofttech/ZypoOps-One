import { CustomerDetail } from '../../../components/customer';
export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <CustomerDetail id={(await params).id} />;
}
