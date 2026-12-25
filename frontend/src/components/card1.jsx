import { useState } from "react";
import "../componentsCSS/card1.css"
import { splitParagraphs } from "../utils/text.js"

function ExternalArrow(){
    return (
        <svg
            className="imgBadgeArrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M7 17 17 7M8 7h9v9" />
        </svg>
    );
}

export default function Card1({content , avatar , user , label , status = "ready"}){
    const isLoading = status === "loading";
    const isError = status === "error";
    const paragraphs = splitParagraphs(content);
    const [failedAvatar, setFailedAvatar] = useState(null);
    const showAvatar = Boolean(avatar) && failedAvatar !== avatar;
    const initial = (user || "").trim().charAt(0).toUpperCase() || "?";
    const profileUrl = user
        ? `https://codeforces.com/profile/${encodeURIComponent(user)}`
        : null;

    const avatarContent = (
        <>
            {showAvatar ? (
                <img
                    className="imgMain"
                    src={avatar}
                    alt=""
                    onError={() => setFailedAvatar(avatar)}
                />
            ) : (
                <span className="imgFallback" aria-hidden="true">{initial}</span>
            )}
            <span className="imgBadge" aria-hidden="true">
                <ExternalArrow />
            </span>
        </>
    );

    return(
        <section className="card1" aria-labelledby="welcome-heading">
            <div className="card1Top">
                {profileUrl ? (
                    <a
                        className="imgContainer"
                        href={profileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${user}'s Codeforces profile (opens in a new tab)`}
                    >
                        {avatarContent}
                    </a>
                ) : (
                    <div className="imgContainer">{avatarContent}</div>
                )}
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
                        Overview unavailable — report generation failed. The reason and retry option are shown under Analysis below.
                    </p>
                ) : paragraphs.length ? (
                    <div className="card1Message">
                        {paragraphs.map((paragraph, index) => (
                            <p
                                key={index}
                                className={`card1MessageParagraph${index === 0 ? " card1MessageLead" : ""}`}
                            >
                                {paragraph}
                            </p>
                        ))}
                    </div>
                ) : (
                    <p className="card1Message card1MessageMuted">
                        No overview is available for this sheet yet.
                    </p>
                )}
            </div>
        </section>
    )

}
