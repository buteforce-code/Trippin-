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

registerSW({ immediate: true })

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 2,
      // The default makes an offline read wait without an error, which looks like "no trips yet".
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    // The default holds an offline save and sends it later without a word, which is how
    // a payment gets recorded twice. Try at once instead, and show the failure.
    mutations: { networkMode: 'always' },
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
