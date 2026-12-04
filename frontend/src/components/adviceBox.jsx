import "../componentsCSS/adviceBox.css"

export default function AdviceBox({content, contentKey}){
    return(
        <section className="adviceBox" aria-labelledby="advice-heading" aria-live="polite">
            <h2 id="advice-heading" className="adviceHeading">Analysis</h2>
            <p className="adviceContent" key={contentKey}>
                {content || "No analysis is available for this selection yet."}
            </p>
        </section>
    )

}
