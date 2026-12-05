import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './styles.css';
import { Shell } from '../components/shell';

export const metadata: Metadata = {
  title: 'ZypoOps One · Operations console',
  description: 'Synthetic fleet operations workspace',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
