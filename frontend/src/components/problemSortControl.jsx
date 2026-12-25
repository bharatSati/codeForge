import { useEffect, useId, useRef, useState } from "react";
import "../componentsCSS/problemSort.css";
import { PROBLEM_SORT_OPTIONS } from "../utils/problemSort.js";

export default function ProblemSortControl({
    value,
    onChange,
    onShuffle,
    recommendedUnavailable = false,
}) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const itemRefs = useRef([]);
    const focusIndexRef = useRef(null);
    const menuId = useId();
    const triggerId = useId();

    const selectedIndex = Math.max(
        PROBLEM_SORT_OPTIONS.findIndex((option) => option.value === value),
        0
    );
    const current = PROBLEM_SORT_OPTIONS[selectedIndex];
    const isRandom = value === "random";
    const shuffleLabel = isRandom ? "Shuffle problems again" : "Shuffle problems";

    useEffect(() => {
        if (!open) return undefined;

        const handlePointerDown = (event) => {
            if (!rootRef.current?.contains(event.target)) {
                setOpen(false);
            }
        };

        document.addEventListener("pointerdown", handlePointerDown);
        return () => document.removeEventListener("pointerdown", handlePointerDown);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const preferred = focusIndexRef.current ?? selectedIndex;
        focusIndexRef.current = null;
        const target = itemRefs.current[preferred];
        if (target && !target.disabled) {
            target.focus();
            return;
        }
        const firstEnabled = itemRefs.current.find((item) => item && !item.disabled);
        firstEnabled?.focus();
    }, [open, selectedIndex]);

    const openMenu = (focusIndex = selectedIndex) => {
        focusIndexRef.current = focusIndex;
        setOpen(true);
    };

    const closeMenu = (restoreFocus = true) => {
        setOpen(false);
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    const selectOption = (nextValue) => {
        onChange(nextValue);
        closeMenu();
    };

    const handleTriggerKeyDown = (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            openMenu(selectedIndex);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            openMenu(PROBLEM_SORT_OPTIONS.length - 1);
        }
    };

    const handleMenuKeyDown = (event) => {
        const enabledIndices = itemRefs.current.reduce((indices, item, index) => {
            if (item && !item.disabled) indices.push(index);
            return indices;
        }, []);
        if (!enabledIndices.length) return;

        const activeIndex = enabledIndices.findIndex(
            (index) => itemRefs.current[index] === document.activeElement
        );
        const position = activeIndex >= 0 ? activeIndex : 0;

        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                itemRefs.current[enabledIndices[(position + 1) % enabledIndices.length]]?.focus();
                break;
            case "ArrowUp":
                event.preventDefault();
                itemRefs.current[
                    enabledIndices[(position - 1 + enabledIndices.length) % enabledIndices.length]
                ]?.focus();
                break;
            case "Home":
                event.preventDefault();
                itemRefs.current[enabledIndices[0]]?.focus();
                break;
            case "End":
                event.preventDefault();
                itemRefs.current[enabledIndices[enabledIndices.length - 1]]?.focus();
                break;
            case "Escape":
                event.preventDefault();
                closeMenu();
                break;
            case "Tab":
                setOpen(false);
                break;
            default:
                break;
        }
    };

    return (
        <div className="problemSortControl" ref={rootRef}>
            <button
                type="button"
                ref={triggerRef}
                id={triggerId}
                className={`problemSortTrigger${open ? " problemSortTriggerOpen" : ""}`}
                onClick={() => (open ? closeMenu(false) : openMenu())}
                onKeyDown={handleTriggerKeyDown}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={`Sort problems: ${current.label}`}
                title="Sort problems"
            >
                <svg className="problemSortTriggerIcon" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                        d="M2.5 4.25h11M2.5 8h7M2.5 11.75h3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                    />
                </svg>
                <span className="problemSortTriggerText">{current.triggerLabel}</span>
                <svg
                    className={`problemSortChevron${open ? " problemSortChevronOpen" : ""}`}
                    viewBox="0 0 12 12"
                    aria-hidden="true"
                >
                    <path
                        d="m3 4.5 3 3 3-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.35"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </button>

            {isRandom && (
                <button
                    type="button"
                    className="problemSortShuffle"
                    onClick={onShuffle}
                    title={shuffleLabel}
                    aria-label={shuffleLabel}
                >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path
                            d="M2.75 6h2.4c1.16 0 2.25.58 2.9 1.55l2.9 4.4a3.5 3.5 0 0 0 2.9 1.55h3.4M15.5 11l2 2.5-2 2.5M2.75 13.5h2.4c1.16 0 2.25-.58 2.9-1.55l.42-.64M11.3 7.45l.35-.5a3.5 3.5 0 0 1 2.9-1.55h1.4M15.5 3 17.5 5.5 15.5 8"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.45"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                </button>
            )}

            {open && (
                <div
                    id={menuId}
                    className="problemSortMenu"
                    role="menu"
                    aria-labelledby={triggerId}
                    onKeyDown={handleMenuKeyDown}
                >
                    {PROBLEM_SORT_OPTIONS.map((option, index) => {
                        const selected = option.value === value;
                        const unavailable = option.value === "recommended" && recommendedUnavailable;
                        return (
                            <button
                                key={option.value}
                                ref={(node) => {
                                    itemRefs.current[index] = node;
                                }}
                                type="button"
                                role="menuitemradio"
                                aria-checked={selected}
                                disabled={unavailable}
                                tabIndex={-1}
                                title={unavailable
                                    ? "Recommendations are unavailable because report generation failed."
                                    : undefined}
                                className={`problemSortOption${selected ? " problemSortOptionSelected" : ""}${unavailable ? " problemSortOptionDisabled" : ""}`}
                                onClick={() => selectOption(option.value)}
                            >
                                <span>{option.label}</span>
                                {unavailable ? (
                                    <span className="problemSortOptionNote">Unavailable</span>
                                ) : selected ? (
                                    <svg
                                        className="problemSortCheck"
                                        viewBox="0 0 12 12"
                                        aria-hidden="true"
                                    >
                                        <path
                                            d="m2.5 6.25 2.25 2.25L9.5 3.75"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="1.5"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        />
                                    </svg>
                                ) : null}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
