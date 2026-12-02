import "../componentsCSS/card1.css"

export default function Card1({content , avatar , user}){
    return(
        <section className="card1" aria-labelledby="welcome-heading">
            <div className="userInfoCard">
               <div className="card1Left">
                <p className="card1Welcome">W E L C O M E</p>
                <h2 id="welcome-heading" className="card1Name">{user}</h2>
                <p className="card1Message" style={{ whiteSpace: "pre-wrap" }}>{content}</p>
            </div>
               
               <div className="card1Right">
                <div className="imgContainer"><img src={avatar} alt={user ? `${user}'s Codeforces avatar` : "Codeforces avatar"} /></div>
               </div>
            </div>
        </section>
    )

}
