import { useContext } from "react";
import { ThemeContext } from "../theme.js";

function SunIcon(){
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
    );
}

function MoonIcon(){
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.7 6.7 0 0 0 10.5 10.5Z" />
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
            <span className="themeToggleIcon" aria-hidden="true">
                {isDark ? <SunIcon /> : <MoonIcon />}
            </span>
            {variant === "wide" && (
                <span className="themeToggleLabel">{isDark ? "Light mode" : "Dark mode"}</span>
            )}
        </button>
    );
}
