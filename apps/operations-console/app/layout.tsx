import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './styles.css';
import { AuthProvider } from '../auth';
import { DataProvider } from '../data';
import { ToastProvider } from '../components/ui';
import { AppShell } from '../components/shell/app-shell';

export const metadata: Metadata = {
  title: 'ZypoOps One · Operations console',
  description: 'Zyposoft product-neutral operations and deployment control plane',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DataProvider>
          <AuthProvider>
            <ToastProvider>
              <AppShell>{children}</AppShell>
            </ToastProvider>
          </AuthProvider>
        </DataProvider>
      </body>
    </html>
  );
}
