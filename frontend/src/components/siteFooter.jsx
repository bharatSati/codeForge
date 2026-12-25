import { Link } from "react-router-dom";
import "../componentsCSS/footer.css";

const REPO_URL = "https://github.com/bharatSati/codeForge";
const METHODOLOGY_URL = `${REPO_URL}/blob/master/README.md#5-how-the-analysis-works`;
const CONTACT_URL = "https://www.linkedin.com/in/bharatsati/";

function ExternalArrow(){
    return (
        <svg
            className="siteFooterArrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M7 17 17 7M8 7h9v9" />
        </svg>
    );
}

function UpArrow(){
    return (
        <svg
            className="siteFooterTopArrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
    );
}

export default function SiteFooter(){
    const year = new Date().getFullYear();

    return (
        <footer className="siteFooter" aria-label="Site footer">
            <div className="siteFooterInner">
                <div className="siteFooterTop">
                    <div className="siteFooterBrandBlock">
                        <Link className="siteFooterBrand" to="/" aria-label="CodeForge home">
                            Code<span className="siteFooterBrandAccent">Forge</span>
                        </Link>
                        <p className="siteFooterTagline">
                            Practice sheets and AI feedback built from Codeforces history.
                        </p>
                    </div>

                    <nav className="siteFooterNav" aria-label="Footer">
                        <div className="siteFooterColumn">
                            <p className="siteFooterColumnTitle">Practice</p>
                            <Link className="siteFooterLink" to="/epsilon">Epsilon — by rating</Link>
                            <Link className="siteFooterLink" to="/delta">Delta — by topic</Link>
                        </div>
                        <div className="siteFooterColumn">
                            <p className="siteFooterColumnTitle">Resources</p>
                            <a
                                className="siteFooterLink"
                                href={METHODOLOGY_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                How analysis works
                                <ExternalArrow />
                            </a>
                            <a
                                className="siteFooterLink"
                                href={REPO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                GitHub
                                <ExternalArrow />
                            </a>
                        </div>
                        <div className="siteFooterColumn">
                            <p className="siteFooterColumnTitle">Connect</p>
                            <a
                                className="siteFooterLink"
                                href={CONTACT_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                LinkedIn
                                <ExternalArrow />
                            </a>
                        </div>
                    </nav>
                </div>

                <div className="siteFooterBottom">
                    <p className="siteFooterMeta">
                        <span>© {year} CodeForge</span>
                        <span className="siteFooterMetaSeparator" aria-hidden="true">·</span>
                        <span>Not affiliated with Codeforces. AI analysis is advisory.</span>
                    </p>
                    <a className="siteFooterTopLink" href="#main-content">
                        Back to top
                        <UpArrow />
                    </a>
                </div>
            </div>
        </footer>
    );
}
