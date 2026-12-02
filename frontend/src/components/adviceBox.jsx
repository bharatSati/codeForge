import "../componentsCSS/adviceBox.css"

export default function AdviceBox({content}){
    return(
        <section className="adviceBox" aria-label="Analysis advice" style={{ whiteSpace: "pre-wrap" }}>
            {content}
        </section>
    )

}
