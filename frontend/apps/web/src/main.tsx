import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { router } from './router'
import '@fontsource-variable/manrope/index.css'
import '@fontsource-variable/plus-jakarta-sans/index.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './styles.css'
import { selectCatalog } from './lib/practice'

const queryClient = new QueryClient()

const root = ReactDOM.createRoot(document.getElementById('root')!)
async function start() {
  await selectCatalog(location.hostname)
  root.render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </React.StrictMode>,
  )
}

void start()
