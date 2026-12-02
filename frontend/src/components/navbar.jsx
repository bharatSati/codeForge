import "../componentsCSS/navbar.css"
import Menu from "../assets/menu.svg";
import Close from "../assets/close.svg";
import { useState } from "react";
import { NavLink } from "react-router-dom";

export default function Navbar(){
    const [menu,setMenu] = useState(true);
    const closeMenu = () => setMenu(true);

    return(
        <>
        <header className="navbar">
            <NavLink className="branding" to="/" end onClick={closeMenu}>Code <span style = { {fontWeight: 1000, color : 'rgb(255, 69, 0)'}}>Forge</span></NavLink>
            <nav className="navLinks" aria-label="Primary">
                <NavLink className="navBarButton" to="/epsilon" onClick={closeMenu}>EPSILON</NavLink>
                <NavLink className="navBarButton" to="/delta" onClick={closeMenu}>DELTA</NavLink>
                <a className="navBarButton" href= 'https://www.linkedin.com/in/bharatsati/' target="_blank" rel="noopener noreferrer">CONTACT ME</a>
            </nav>
            <button
                type="button"
                className="fullMenuButton"
                onClick = {()=>setMenu(!menu)}
                aria-expanded={!menu}
                aria-controls="mobile-navigation"
                aria-label={menu ? "Open navigation menu" : "Close navigation menu"}
            >
                <img src={ menu ? Menu:Close} alt="" />
            </button>
        </header>
            <nav id="mobile-navigation" className="verticalMenu" aria-label="Mobile" style = {{display : menu ? "none":"flex"}}>
                <NavLink className="verticalBarButton" to="/" end onClick={closeMenu}>HOME</NavLink>
                <NavLink className="verticalBarButton" to="/epsilon" onClick={closeMenu}>EPSILON</NavLink>
                <NavLink className="verticalBarButton" to="/delta" onClick={closeMenu}>DELTA</NavLink>
                <a className="verticalBarButton" href= 'https://www.linkedin.com/in/bharatsati/' target="_blank" rel="noopener noreferrer">CONTACT ME</a>

            </nav>
        </>  
        
    )

}
