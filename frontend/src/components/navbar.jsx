import "../componentsCSS/navbar.css"
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import ThemeToggle from "./themeToggle.jsx";

export default function Navbar(){
    const [menuOpen, setMenuOpen] = useState(false);
    const closeMenu = () => setMenuOpen(false);

    useEffect(() => {
        if (!menuOpen) {
            return;
        }

        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                setMenuOpen(false);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [menuOpen]);

    return(
        <>
        <header className="navbar">
            <div className="navInner">
                <NavLink className="branding" to="/" end onClick={closeMenu} aria-label="CodeForge home">
                    <span className="brandText">Code<span className="brandAccent">Forge</span></span>
                </NavLink>

                <nav className="navLinks" aria-label="Primary">
                    <NavLink
                        className="navBarButton"
                        to="/epsilon"
                        onClick={closeMenu}
                        aria-label="Epsilon — rating-wise sheet"
                    >
                        Epsilon
                        <span className="navBarButtonHint" aria-hidden="true">Rating-wise sheet</span>
                    </NavLink>
                    <NavLink
                        className="navBarButton"
                        to="/delta"
                        onClick={closeMenu}
                        aria-label="Delta — topic-wise sheet"
                    >
                        Delta
                        <span className="navBarButtonHint" aria-hidden="true">Topic-wise sheet</span>
                    </NavLink>
                    <a className="navBarButton navBarButtonExternal" href="https://www.linkedin.com/in/bharatsati/" target="_blank" rel="noopener noreferrer">
                        Contact
                        <svg className="navBarButtonArrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M7 17 17 7M8 7h9v9" />
                        </svg>
                    </a>
                </nav>

                <div className="navActions">
                    <ThemeToggle />
                    <button
                        type="button"
                        className="fullMenuButton"
                        onClick={() => setMenuOpen((open) => !open)}
                        aria-expanded={menuOpen}
                        aria-controls="mobile-navigation"
                        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
                    >
                        <svg className="fullMenuIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                            {menuOpen ? (
                                <>
                                    <path d="M6 6l12 12" />
                                    <path d="M18 6 6 18" />
                                </>
                            ) : (
                                <>
                                    <path d="M4 8h16" />
                                    <path d="M4 16h16" />
                                </>
                            )}
                        </svg>
                    </button>
                </div>
            </div>

            <nav
                id="mobile-navigation"
                className={`verticalMenu${menuOpen ? " verticalMenuOpen" : ""}`}
                aria-label="Mobile"
                aria-hidden={!menuOpen}
            >
                <NavLink className="verticalBarButton" to="/" end onClick={closeMenu}>Home</NavLink>
                <NavLink className="verticalBarButton" to="/epsilon" onClick={closeMenu}>Epsilon</NavLink>
                <NavLink className="verticalBarButton" to="/delta" onClick={closeMenu}>Delta</NavLink>
                <a className="verticalBarButton" href="https://www.linkedin.com/in/bharatsati/" target="_blank" rel="noopener noreferrer" onClick={closeMenu}>Contact</a>
            </nav>
        </header>
        </>
    )
}
