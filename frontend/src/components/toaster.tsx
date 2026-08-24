import { Toaster as SonnerToaster } from 'sonner';
import { useTheme } from '@/context/theme-context';

/** Sonner toaster wired to the app's light/dark theme. */
export function Toaster() {
  const { theme } = useTheme();
  return (
    <SonnerToaster
      theme={theme}
      richColors
      closeButton
      position="top-right"
      toastOptions={{ className: 'font-sans' }}
    />
  );
}
