import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { RatedDataProvider } from './context/ratedDataContext.jsx'
import { TopicDataProvider } from './context/topicDataContext.jsx'
import ThemeProvider from './context/ThemeProvider.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <RatedDataProvider>
        <TopicDataProvider>
          <App />
        </TopicDataProvider>
      </RatedDataProvider>
    </ThemeProvider>
  </StrictMode>
)
