import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { ThemeContext, THEME_STORAGE_KEY } from "../theme.js";

const THEME_TRANSITION_MS = 300;
let transitionCleanupTimer = null;

function applyTheme(theme){
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
}

function getInitialTheme(){
    if (typeof window === "undefined") {
        return "dark";
    }

    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
        return stored;
    }

    return "dark";
}

export default function ThemeProvider({ children }){
    const [theme, setTheme] = useState(getInitialTheme);

    // Layout effects run synchronously inside the view-transition update, so
    // the new snapshot already has the incoming theme applied.
    useLayoutEffect(() => {
        applyTheme(theme);
    }, [theme]);

    const toggleTheme = useCallback(() => {
        const nextTheme = theme === "dark" ? "light" : "dark";
        const root = document.documentElement;
        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

        if (reduceMotion) {
            setTheme(nextTheme);
            return;
        }

        if (typeof document.startViewTransition === "function") {
            root.classList.add("theme-vt");
            const transition = document.startViewTransition(() => {
                flushSync(() => setTheme(nextTheme));
            });
            transition.finished.finally(() => {
                root.classList.remove("theme-vt");
            });
            return;
        }

        // Fallback for browsers without the View Transitions API.
        window.clearTimeout(transitionCleanupTimer);
        root.classList.add("theme-color-transition");
        setTheme(nextTheme);
        transitionCleanupTimer = window.setTimeout(() => {
            root.classList.remove("theme-color-transition");
        }, THEME_TRANSITION_MS + 40);
    }, [theme]);

    const value = useMemo(() => ({
        theme,
        toggleTheme,
    }), [theme, toggleTheme]);

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}
