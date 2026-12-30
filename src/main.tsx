import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
import { keepUpToDate } from './lib/appUpdate.ts'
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

keepUpToDate(queryClient)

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
