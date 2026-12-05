import { OperatorDetail } from '../../../features/operators/operator-detail';

export default async function OperatorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <OperatorDetail id={(await params).id} />;
}
