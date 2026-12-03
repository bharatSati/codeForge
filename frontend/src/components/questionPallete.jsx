import "../componentsCSS/questionPallete.css"


export default function QuestionPallete({ questions }){

    return(
        <div className="questionPallete" role="table" aria-label="Practice problem list">
            <div className="headingProblemRow" role="row">
                <div className="headingProblem" role="columnheader">Problem</div>
                <div className="headingAcceptanceRate" role="columnheader">Tutor acceptance</div>
                <div className="headingSolution" role="columnheader">Solution</div>
            </div>

        {questions && questions.map((e,i)=>{
            const hasSolution = e.solution !== "NA" && e.solution != null && e.acceptanceRate !== "0%";
            return (
                <div key = {i} className="problemRow" role="row">
                    <div className="problemCell" role="cell">
                        <a className="problem" href={`https://codeforces.com/contest/${e.contestId}/problem/${e.index}`} target="_blank" rel="noopener noreferrer" aria-label={`Open problem ${e.question} on Codeforces`}>
                            <span className="problemIndex" aria-hidden="true">{i + 1}</span>
                            <span className="problemTitle">{e.question}</span>
                        </a>
                    </div>
                    <div className="acceptanceCell" role="cell">
                        <span className="acceptanceRate">{e.acceptanceRate}</span>
                    </div>
                    <div className="solutionCell" role="cell">
                        {hasSolution ?
                            <a className="solution" href={`https://codeforces.com/contest/${e.contestId}/submission/${e.solution}`} target="_blank" rel="noopener noreferrer" aria-label={`Open the tutor's solution for ${e.question}`}>Open</a>
                            :
                            <span className="solution solutionUnavailable">—</span>
                        }
                    </div>
                </div>

            )

        })}

        </div>
    )

}
