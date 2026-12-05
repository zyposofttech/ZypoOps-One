import { InstallationInventory } from '../../features/installations/installation-inventory';

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter } = await searchParams;
  return (
    <InstallationInventory key={filter ?? 'all'} initialFilter={filter} />
  );
}
