import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import './styles/tokens.css'
import './styles/keyframes.css'
import './styles/global.css'
import App from './App.tsx'
import { ThemeProvider } from './providers/ThemeProvider.tsx'
import { UIProvider } from './providers/UIProvider.tsx'
import { AuthProvider } from './providers/AuthProvider.tsx'
import { TripProvider } from './providers/TripProvider.tsx'
import { AuthGate } from './components/AuthGate.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { isTimeout } from './lib/errors.ts'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Waiting out a slow server three times over takes a minute, so only quick failures are repeated.
      retry: (failures, error) => failures < 2 && !isTimeout(error),
      // The default makes an offline read wait without an error, which looks like "no trips yet".
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    // The default holds an offline save and sends it later without a word, which is how
    // a payment gets recorded twice. Try at once instead, and show the failure.
    mutations: { networkMode: 'always' },
  },
})

/** A new version reloads the page, which must not cut off an upload or a half-filled form. */
function isInUse(): boolean {
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  return queryClient.isMutating() > 0 || [...fields].some((field) => field.value !== '')
}

registerSW({
  immediate: true,
  // A phone can keep the app open for days, so look for a newer version each time it comes back to the screen.
  onRegisteredSW: (_url, registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !isInUse()) void registration?.update().catch(() => undefined)
    })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <AuthGate>
              <TripProvider>
                <UIProvider>
                  <BrowserRouter>
                    <App />
                  </BrowserRouter>
                </UIProvider>
              </TripProvider>
            </AuthGate>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
)
