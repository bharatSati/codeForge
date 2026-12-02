import "../componentsCSS/landingPage.css"
import  Navbar  from '../components/navbar.jsx'

export default function LandingPage(){
    return(
        <>
        <Navbar />
        <main id="main-content" className="landingPage" tabIndex={-1}>
            <h1 className="codeForgeBox">CODE <span className = "forge">FORGE</span> </h1>
            <p className="tagline"> The algorithmic forge where mathematical rigor meets competitive fire, tempering champions through &nbsp;<span className="epsilonDeltaText">EPSILON </span>&nbsp; - rating wise &nbsp;, <span className="epsilonDeltaText">DELTA</span>- topic wise &nbsp;proof of concept </p>
        </main>
        </>
    )

}
