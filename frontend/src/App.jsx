import { Suspense, useContext } from 'react'
import './App.css'
import React from 'react'
import { BrowserRouter, Routes ,Route } from 'react-router-dom'
const Info = React.lazy(()=>(import("./pages/info")))
const Sheet = React.lazy(()=>(import("./pages/sheet")))
const LandingPage = React.lazy(()=>(import("./pages/landingPage")))
import { ToastContainer } from 'react-toastify';
import { ThemeContext } from './theme.js'



function App() {
  const { theme } = useContext(ThemeContext);

  return (
   <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
        <BrowserRouter>
            <Suspense fallback={<div className="appLoading" role="status" aria-live="polite">Loading CodeForge...</div>}>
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
