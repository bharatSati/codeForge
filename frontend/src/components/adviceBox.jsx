import "../componentsCSS/adviceBox.css"

export default function AdviceBox({content}){
    return(
        <section className="adviceBox" aria-labelledby="advice-heading" aria-live="polite">
            <h2 id="advice-heading" className="adviceHeading">Analysis</h2>
            <p className="adviceContent">
                {content || "No analysis is available for this selection yet."}
            </p>
        </section>
    )

}
