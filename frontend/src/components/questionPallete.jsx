import "../componentsCSS/questionPallete.css"

export default function QuestionPallete({ questions }){

    return(
        <div className="questionPallete">
            <div className="questionGrid" role="list" aria-label="Practice problem list">
                {questions && questions.map((e,i)=>{
                    const hasSolution = e.solution !== "NA" && e.solution != null && e.acceptanceRate !== "0%";
                    return (
                        <article
                            key = {e.contestId != null && e.index != null ? `${e.contestId}-${e.index}` : i}
                            className="problemCard"
                            role="listitem"
                            style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}
                        >
                            <span className="problemNumber" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                            <div className="problemBody">
                                <a
                                    className="problemTitle"
                                    href={`https://codeforces.com/contest/${e.contestId}/problem/${e.index}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open problem ${e.question} on Codeforces`}
                                >
                                    {e.question}
                                </a>
                                <span className="problemMeta"><strong>{e.acceptanceRate}</strong> tutor acceptance</span>
                            </div>
                            {hasSolution ?
                                <a
                                    className="problemSolution"
                                    href={`https://codeforces.com/contest/${e.contestId}/submission/${e.solution}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`View the tutor's solution for ${e.question} on Codeforces`}
                                    aria-label={`View the tutor's solution for ${e.question}`}
                                >
                                    Solution
                                </a>
                                :
                                <span className="problemSolution problemSolutionUnavailable" aria-label="No tutor solution available">—</span>
                            }
                        </article>
                    )
                })}
            </div>
        </div>
    )

}
