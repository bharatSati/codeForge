import "../componentsCSS/sheet.css"
import { useNavigate } from "react-router-dom"
import { useState , useContext , useEffect} from "react"
import { RatedDataContext } from "../context/ratedDataContext.jsx"
import { TopicDataContext } from "../context/topicDataContext.jsx"
import  RatingPallete  from '../components/ratingPallete.jsx'
import  ProgressPallete  from '../components/progressPallete.jsx'
import  QuestionPallete  from '../components/questionPallete.jsx'
import  Card1  from '../components/card1.jsx'
import  Navbar  from '../components/navbar.jsx'
import  AdviceBox  from '../components/adviceBox.jsx'
import  AnalyticsPanel  from '../components/analyticsPanel.jsx'
import  SelectRandom  from '../components/selectRandom.jsx'
import { toast } from "react-toastify"

export default function RatingWiseRoute({flag}){
    let topicArray = ["implementation","math","brute force","sortings","binary search","two pointers","strings","bit manipulation","greedy","data structures","number theory","combinatorics","graphs","trees","dp","constructive algorithms","game theory","probabilities","geometry","interactive"];
    const { ratedData } = useContext(RatedDataContext);
    const { topicData } = useContext(TopicDataContext);
    const navigate = useNavigate();
    useEffect(()=>{
        if((flag && !ratedData) || (!flag && !topicData)){
            navigate(`/enterDetails?flag=${flag}`);
            toast.error("Enter Details First");}
    },[flag, ratedData, topicData, navigate])
    const [ currentRating , setCurrentRating ] = useState(800);
    const [ currentTopic , setCurrentTopic ] = useState("Implementation");

    const activeData = flag ? ratedData : topicData;
    const selectedTopicIndex = topicArray.findIndex((topic) => topic.toLowerCase() === currentTopic.toLowerCase());
    const selectedIndex = flag ? Math.round((currentRating - 800) / 100) : selectedTopicIndex;
    const analysis = flag
        ? ratedData?.parsed?.[1]?.[selectedIndex]?.analysis
        : topicData?.parsed?.[1]?.[selectedTopicIndex]?.analysis;
    const questions = flag
        ? ratedData?.ratedArray?.[currentRating / 100] || []
        : topicData?.questionArray?.[selectedTopicIndex] || [];
    const selectionKey = flag ? `rating-${currentRating}` : `topic-${currentTopic}`;

    return(
        <>
        <Navbar />
        <main id="main-content" className="ratingWise" tabIndex={-1}>
            <h1 className="visually-hidden">
                {flag ? "EPSILON rating-wise analysis" : "DELTA topic-wise analysis"}
            </h1>
            <div className="sheetContainer">
                <Card1
                    content = {activeData?.parsed?.[0] || []}
                    avatar = {activeData?.avatar || null}
                    user = {activeData?.user || null}
                    label = {flag ? "EPSILON · RATING-WISE ANALYSIS" : "DELTA · TOPIC-WISE ANALYSIS"}
                />

                <div className="sheetControlDeck">
                    <section className="sheetToolbar" aria-label="Sheet controls">
                        <RatingPallete
                            flag = {flag}
                            currentRating = {currentRating}
                            setCurrentRating = {setCurrentRating}
                            currentTopic = {currentTopic}
                            setCurrentTopic = {setCurrentTopic}
                        />
                        <ProgressPallete
                            total = {activeData?.total || null}
                            userCompleted = {activeData?.userCompleted || null}
                        />
                    </section>
                </div>

                <div className="sheetContent">
                    <div className="reportPanel">
                        <AnalyticsPanel
                            analytics = {activeData?.analytics}
                            provider = {activeData?.aiProvider}
                        />
                        <AdviceBox content = {analysis || ""} contentKey = {selectionKey} />

                        <section className="sheetProblems" aria-labelledby="problems-heading">
                            <div className="sheetSectionHeading">
                                <h2 id="problems-heading">Practice problems</h2>
                                <span className="sheetSectionCount">
                                    {questions.length} {questions.length === 1 ? "problem" : "problems"}
                                </span>
                            </div>
                            <QuestionPallete key = {selectionKey} questions = {questions} />
                        </section>
                    </div>

                    <aside className="sheetAside" aria-label="Top users">
                        <SelectRandom />
                    </aside>
                </div>
            </div>
        </main>
        </>
    )

}
