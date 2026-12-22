import "../componentsCSS/adviceBox.css"

export default function AdviceBox({
    content,
    contentKey,
    status = "ready",
    error,
    onRetry,
}){
    const isLoading = status === "loading";
    const isError = status === "error";

    return(
        <section className="adviceBox" aria-labelledby="advice-heading" aria-live="polite">
            <div className="adviceHeader">
                <h2 id="advice-heading" className="adviceHeading">Analysis</h2>
                {isLoading ? (
                    <span className="adviceStatus">Generating for this selection…</span>
                ) : null}
            </div>

            {isLoading ? (
                <div className="adviceSkeleton" role="status" aria-label="Generating analysis">
                    <span className="adviceSkeletonLine" />
                    <span className="adviceSkeletonLine" />
                    <span className="adviceSkeletonLine" />
                    <span className="adviceSkeletonLine adviceSkeletonLineShort" />
                    <span className="visually-hidden">Generating your analysis…</span>
                </div>
            ) : isError ? (
                <div className="adviceError" role="alert">
                    <p className="adviceErrorMessage">
                        {error || "AI analysis is temporarily unavailable. Please try again in a moment."}
                    </p>
                    {onRetry ? (
                        <button type="button" className="adviceRetry" onClick={onRetry}>
                            Try again
                        </button>
                    ) : null}
                </div>
            ) : (
                <p className="adviceContent" key={contentKey}>
                    {content || "No analysis is available for this selection yet."}
                </p>
            )}
        </section>
    )

}
