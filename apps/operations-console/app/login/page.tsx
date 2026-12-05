import { LoginScreen } from '../../features/auth/login-screen';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  return <LoginScreen nextPath={next} reason={reason} />;
}
