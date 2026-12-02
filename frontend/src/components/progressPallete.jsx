import "../componentsCSS/progressPallete.css"

export default function ProgressPallete({userCompleted , total}){
    const hasProgress = Number.isFinite(userCompleted) && Number.isFinite(total);
    const label = hasProgress
        ? `Progress: ${userCompleted} of ${total} problems completed`
        : "Progress unavailable";

    return(
        <div className="progressPallete" role="status" aria-live="polite">
            <span aria-hidden="true">{userCompleted} / {total}</span>
            <span className="visually-hidden">{label}</span>
        </div>
    )

}
