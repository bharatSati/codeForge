import { useContext } from "react";
import { ThemeContext } from "../theme.js";

function SunIcon(){
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
    );
}

function MoonIcon(){
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
        </svg>
    );
}

export default function ThemeToggle({ variant = "icon" }){
    const { theme, toggleTheme } = useContext(ThemeContext);
    const isDark = theme === "dark";
    const actionLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

    return (
        <button
            type="button"
            className={`themeToggle${variant === "wide" ? " themeToggleWide" : ""}`}
            onClick={toggleTheme}
            role="switch"
            aria-checked={isDark}
            aria-label="Dark mode"
            title={actionLabel}
        >
            <span className="themeToggleTrack" aria-hidden="true">
                <span className="themeToggleGlyph themeToggleGlyphSun"><SunIcon /></span>
                <span className="themeToggleGlyph themeToggleGlyphMoon"><MoonIcon /></span>
                <span className="themeToggleThumb">
                    {isDark ? <MoonIcon /> : <SunIcon />}
                </span>
            </span>
            {variant === "wide" && (
                <span className="themeToggleLabel">{isDark ? "Dark mode" : "Light mode"}</span>
            )}
        </button>
    );
}
