import "../componentsCSS/card1.css"

export default function Card1({content , avatar , user , label , status = "ready"}){
    const isLoading = status === "loading";
    const isError = status === "error";

    return(
        <section className="card1" aria-labelledby="welcome-heading">
            {avatar && (
                <div className="card1Backdrop" aria-hidden="true">
                    <img src={avatar} alt="" />
                </div>
            )}
            <div className="card1Top">
                <div className="imgContainer">
                    {avatar && <img className="imgGlow" src={avatar} alt="" aria-hidden="true" />}
                    <img className="imgMain" src={avatar || null} alt={user ? `${user}'s Codeforces avatar` : "Codeforces avatar"} />
                </div>
                <div className="card1Identity">
                    {label && <p className="card1Eyebrow">{label}</p>}
                    <h2 id="welcome-heading" className="card1Name">{user}</h2>
                </div>
            </div>
            <div className="card1Summary" aria-busy={isLoading}>
                <p className="card1SummaryLabel">Overview</p>
                {isLoading ? (
                    <div className="card1Skeleton" role="status" aria-label="Generating overview">
                        <span className="card1SkeletonLine" />
                        <span className="card1SkeletonLine" />
                        <span className="card1SkeletonLine" />
                        <span className="visually-hidden">Generating your overview…</span>
                    </div>
                ) : isError ? (
                    <p className="card1Message card1MessageMuted">
                        The overview could not be generated right now. Try generating the analysis again below.
                    </p>
                ) : (
                    <p className="card1Message">
                        {content || "No overview is available for this sheet yet."}
                    </p>
                )}
            </div>
        </section>
    )

}
