import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { router } from './router'
import '@fontsource-variable/manrope/index.css'
import '@fontsource-variable/plus-jakarta-sans/index.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './styles.css'
import { apiAvailable, PracticePreview } from './PracticePreview'

const queryClient = new QueryClient()

const root = ReactDOM.createRoot(document.getElementById('root')!)
async function start() {
  if (['match-mate-dating-web.vercel.app', 'dnv6vo8dv7ehr.cloudfront.net'].includes(location.hostname)) {
    root.render(<p role="status">Connecting to MatchMate…</p>)
    if (!await apiAvailable()) {
      root.render(<PracticePreview />)
      return
    }
  }
  root.render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </React.StrictMode>,
  )
}

void start()
