import "../componentsCSS/progressPallete.css"

export default function ProgressPallete({userCompleted , total}){
    const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
    const safeCompleted = Number.isFinite(userCompleted) ? userCompleted : 0;
    const percent = safeTotal
        ? Math.min(100, Math.round((safeCompleted / safeTotal) * 100))
        : 0;
    const label = safeTotal
        ? `Progress: ${safeCompleted} of ${safeTotal} problems completed, ${percent} percent`
        : "Progress unavailable";

    return(
        <div className="progressPallete" role="status" aria-live="polite">
            <div className="progressPalleteTop">
                <span className="progressPalleteLabel">Progress</span>
                <span className="progressPalleteValue" aria-hidden="true">{safeCompleted} / {safeTotal}</span>
            </div>
            <div className="progressPalleteTrack" aria-hidden="true">
                <div className="progressPalleteFill" style={{ width: `${percent}%` }}></div>
            </div>
            <span className="progressPalletePercent" aria-hidden="true">{percent}% complete</span>
            <span className="visually-hidden">{label}</span>
        </div>
    )

}
