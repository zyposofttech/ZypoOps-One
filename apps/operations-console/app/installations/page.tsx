import { Directory } from '../../components/directory';
export default async function Inventory({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter } = await searchParams;
  return (
    <Directory
      key={filter ?? 'all'}
      kind="Installations"
      initialFilter={filter}
    />
  );
}
