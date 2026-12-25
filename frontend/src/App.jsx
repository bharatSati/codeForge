import { Suspense, useContext } from 'react'
import './App.css'
import React from 'react'
import { BrowserRouter, Routes ,Route } from 'react-router-dom'
const Info = React.lazy(()=>(import("./pages/info")))
const Sheet = React.lazy(()=>(import("./pages/sheet")))
const LandingPage = React.lazy(()=>(import("./pages/landingPage")))
import { ToastContainer } from 'react-toastify';
import { ThemeContext } from './theme.js'



function AppLoading() {
  return (
    <div className="appLoading" role="status" aria-live="polite">
      <div className="appLoadingPanel">
        <span className="appLoadingWordmark" aria-hidden="true">
          CODE<span className="appLoadingAccent">FORGE</span>
        </span>
        <span className="appLoadingTagline" aria-hidden="true">
          Competitive programming practice sheets
        </span>
        <span className="appLoadingBar" aria-hidden="true"><span /></span>
        <span className="appLoadingStatus">Loading CodeForge…</span>
      </div>
    </div>
  );
}

function App() {
  const { theme } = useContext(ThemeContext);

  return (
   <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
        <BrowserRouter>
            <Suspense fallback={<AppLoading />}>
              <Routes>
                <Route path='/' element = {<LandingPage/>}/>
                <Route path='/enterDetails' element = {<Info/>}/>
                <Route path='/epsilon'  element = {<Sheet flag = {true}/>}/>
                <Route path='/delta' element = {<Sheet flag = {false}/>}/>
              </Routes>
            </Suspense>
        </BrowserRouter>
      <ToastContainer position="top-right" autoClose={3000} theme={theme} className="appToastContainer" />
    </>
  )
}

export default App
