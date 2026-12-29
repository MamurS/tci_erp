import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@fontsource/arimo/400.css'
import '@fontsource/arimo/700.css'
import { i18nReady } from './i18n'
import './index.css'
import App from './App'
import { AuthProvider } from './auth/AuthContext'
import { IdleLogout } from './auth/IdleLogout'
import { noteRefusal } from './auth/accessWatch'
import { trackFocusSource } from './lib/focusSource'
import { initUiScale } from './lib/uiScale'
import { initUiTheme } from './lib/uiTheme'

// Focus rings for keyboard focus only (lib/focusSource.ts, index.css).
trackFocusSource()
// The interface text size before the first paint (lib/uiScale.ts).
initUiScale()
// The colour theme and light / dark mode, likewise (lib/uiTheme.ts).
initUiTheme()

const mutationCache = new MutationCache({ onError: noteRefusal })
// Dev only: `[mutation] <key> <ms>` per write (lib/mutationTiming.ts). The
// branch is a constant false in a production build, so the module is not
// even emitted.
if (import.meta.env.DEV) void import('./lib/mutationTiming').then((m) => m.attachMutationTiming(mutationCache))

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: noteRefusal }),
  mutationCache,
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

// First paint waits for the language bundle (instant for the bundled ru).
void i18nReady.finally(() => {
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <IdleLogout />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
})
