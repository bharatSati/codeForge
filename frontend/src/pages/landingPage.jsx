import { Link } from "react-router-dom";
import "../componentsCSS/landingPage.css"
import Navbar from '../components/navbar.jsx'

function ArrowIcon(){
    return (
        <svg
            className="landingArrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
    );
}

export default function LandingPage(){
    return(
        <>
        <Navbar />
        <main id="main-content" className="landingPage" tabIndex={-1}>
            <section className="landingHero" aria-labelledby="landing-title">
                <p className="landingEyebrow">Competitive programming practice sheets</p>
                <h1 id="landing-title" className="codeForgeBox">CODE <span className="forge">FORGE</span></h1>
                <p className="tagline">The algorithmic forge where mathematical rigor meets competitive fire, tempering champions through <span className="epsilonDeltaText">EPSILON</span> — rating-wise, and <span className="epsilonDeltaText">DELTA</span> — topic-wise proof of concept</p>
                <div className="landingActions">
                    <Link className="landingPrimary" to="/enterDetails?flag=true">
                        Build your practice sheet
                        <ArrowIcon />
                    </Link>
                    <Link className="landingSecondary" to="/enterDetails?flag=false">
                        Try Delta — by topic
                    </Link>
                </div>
                <ul className="landingFacts" aria-label="Key facts">
                    <li>No login required</li>
                    <li>Public Codeforces data</li>
                    <li>AI analysis is advisory</li>
                </ul>
            </section>
        </main>
        </>
    )
}
