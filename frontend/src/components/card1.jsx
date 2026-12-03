import "../componentsCSS/card1.css"

export default function Card1({content , avatar , user , label}){
    return(
        <section className="card1" aria-labelledby="welcome-heading">
            <div className="card1Top">
                <div className="imgContainer">
                    <img src={avatar || null} alt={user ? `${user}'s Codeforces avatar` : "Codeforces avatar"} />
                </div>
                <div className="card1Identity">
                    {label && <p className="card1Eyebrow">{label}</p>}
                    <h2 id="welcome-heading" className="card1Name">{user}</h2>
                </div>
            </div>
            <p className="card1Message">{content}</p>
        </section>
    )

}
