import { AppShell } from '@/client/components/shell/AppShell';
import { CultivationProvider } from '@/client/store/cultivation-provider';

export default function HomePage() {
  return (
    <CultivationProvider>
      <AppShell />
    </CultivationProvider>
  );
}
