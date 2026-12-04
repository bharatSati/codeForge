import "../componentsCSS/navbar.css"
import Menu from "../assets/menu.svg";
import Close from "../assets/close.svg";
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
                    <NavLink className="navBarButton" to="/epsilon" onClick={closeMenu}>EPSILON</NavLink>
                    <NavLink className="navBarButton" to="/delta" onClick={closeMenu}>DELTA</NavLink>
                    <a className="navBarButton" href="https://www.linkedin.com/in/bharatsati/" target="_blank" rel="noopener noreferrer">
                        CONTACT ME
                        <svg className="navBarButtonArrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M7 17 17 7M9 7h8v8" />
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
                        <img src={menuOpen ? Close : Menu} alt="" />
                    </button>
                </div>
            </div>

            <nav
                id="mobile-navigation"
                className={`verticalMenu${menuOpen ? " verticalMenuOpen" : ""}`}
                aria-label="Mobile"
                aria-hidden={!menuOpen}
            >
                <NavLink className="verticalBarButton" to="/" end onClick={closeMenu}>HOME</NavLink>
                <NavLink className="verticalBarButton" to="/epsilon" onClick={closeMenu}>EPSILON</NavLink>
                <NavLink className="verticalBarButton" to="/delta" onClick={closeMenu}>DELTA</NavLink>
                <a className="verticalBarButton" href="https://www.linkedin.com/in/bharatsati/" target="_blank" rel="noopener noreferrer" onClick={closeMenu}>CONTACT ME</a>
            </nav>
        </header>
        </>
    )
}
