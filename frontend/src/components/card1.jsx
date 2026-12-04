import "../componentsCSS/card1.css"

export default function Card1({content , avatar , user , label}){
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
            <div className="card1Summary">
                <p className="card1SummaryLabel">Overview</p>
                <p className="card1Message">{content}</p>
            </div>
        </section>
    )

}
