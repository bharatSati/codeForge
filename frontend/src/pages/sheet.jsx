import "../componentsCSS/sheet.css"
import { useNavigate } from "react-router-dom"
import { useState , useContext , useEffect , useMemo , useRef } from "react"
import axios from "axios"
import { RatedDataContext } from "../context/ratedDataContext.jsx"
import { TopicDataContext } from "../context/topicDataContext.jsx"
import { API_BASE_URL } from "../config.js"
import  RatingPallete  from '../components/ratingPallete.jsx'
import  ProgressPallete  from '../components/progressPallete.jsx'
import  QuestionPallete  from '../components/questionPallete.jsx'
import  Card1  from '../components/card1.jsx'
import  Navbar  from '../components/navbar.jsx'
import  SiteFooter  from '../components/siteFooter.jsx'
import  AdviceBox  from '../components/adviceBox.jsx'
import  AnalyticsPanel  from '../components/analyticsPanel.jsx'
import  SelectRandom  from '../components/selectRandom.jsx'
import  ProblemSortControl  from '../components/problemSortControl.jsx'
import { formatTopic } from '../utils/text.js'
import { DEFAULT_PROBLEM_SORT, sortProblems } from '../utils/problemSort.js'
import { toast } from "react-toastify"

const analysisRequests = new Map();

function analysisRequestKey(endpoint, sheetId) {
    return `${endpoint}::${sheetId}`;
}

function requestAnalysis(endpoint, sheetId) {
    const key = analysisRequestKey(endpoint, sheetId);
    if (analysisRequests.has(key)) return analysisRequests.get(key);

    const promise = axios.get(endpoint, { timeout: 80000 })
        .then((response) => response.data)
        .catch((error) => {
            analysisRequests.delete(key);
            throw error;
        });

    analysisRequests.set(key, promise);
    return promise;
}

function extractAnalysisError(error) {
    const response = error.response;
    const data = response?.data;
    const backendMessage = typeof data === "object"
        ? data?.message
        : null;
    if (typeof backendMessage === "string" && backendMessage.trim()) {
        return backendMessage.trim();
    }
    if (response?.status === 429) {
        return "The server's request limit was reached. Wait a minute before trying again.";
    }
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
        return "Report generation timed out after 80 seconds. Try again.";
    }
    if (!response) {
        return "Could not reach the backend server to generate the report. Check that the backend is running and try again.";
    }
    if (typeof data === "string" && data.trim() && data.trim().length < 300) {
        return data.trim();
    }
    if (response.status >= 500) {
        return `The backend failed while generating the report (HTTP ${response.status}). Check the backend logs and try again.`;
    }
    return `Report generation failed (HTTP ${response.status}). Try again.`;
}

export default function RatingWiseRoute({flag}){
    let topicArray = ["implementation","math","brute force","sortings","binary search","two pointers","strings","bit manipulation","greedy","data structures","number theory","combinatorics","graphs","trees","dp","constructive algorithms","game theory","probabilities","geometry","interactive"];
    const { ratedData } = useContext(RatedDataContext);
    const { topicData } = useContext(TopicDataContext);
    const navigate = useNavigate();
    const redirectToastShownRef = useRef(false);
    useEffect(()=>{
        if((flag && !ratedData) || (!flag && !topicData)){
            navigate(`/enterDetails?flag=${flag}`);
            if (!redirectToastShownRef.current) {
                redirectToastShownRef.current = true;
                toast.error("Enter Details First", { toastId: "enter-details-first" });
            }
        }
    },[flag, ratedData, topicData, navigate])
    const [ currentRating , setCurrentRating ] = useState(800);
    const [ currentTopic , setCurrentTopic ] = useState("Implementation");
    const [ analysisState, setAnalysisState ] = useState({ token: null, status: "loading", data: null, error: null });
    const [ analysisAttempt, setAnalysisAttempt ] = useState(0);
    const [ problemSort, setProblemSort ] = useState(DEFAULT_PROBLEM_SORT);
    const [ problemShuffleSeed, setProblemShuffleSeed ] = useState(0);

    const activeData = flag ? ratedData : topicData;
    const selectedTopicIndex = topicArray.findIndex((topic) => topic.toLowerCase() === currentTopic.toLowerCase());
    const selectedIndex = flag ? Math.round((currentRating - 800) / 100) : selectedTopicIndex;

    const analysisEndpoint = activeData
        ? `${API_BASE_URL}/${flag ? "ratedQuestions" : "topicWiseCF"}/${encodeURIComponent(activeData.user || "")}/${encodeURIComponent(activeData.tutor || "")}/analysis`
        : null;
    const analysisSheetId = activeData?.sheetId || "";
    const analysisKey = analysisEndpoint
        ? analysisRequestKey(analysisEndpoint, analysisSheetId)
        : "";
    const analysisToken = `${analysisKey}::${analysisAttempt}`;
    const missingHandle = Boolean(activeData && (!activeData.user || !activeData.tutor));
    const embeddedAnalysis = activeData?.analysis;
    const hasEmbeddedAnalysis = Boolean(
        embeddedAnalysis?.parsed && activeData?.analysisPending === false
    );

    useEffect(() => {
        if (!activeData || !activeData.user || !activeData.tutor || hasEmbeddedAnalysis) {
            return undefined;
        }

        let cancelled = false;
        requestAnalysis(analysisEndpoint, analysisSheetId)
            .then((data) => {
                if (cancelled) return;
                setAnalysisState({ token: analysisToken, status: "ready", data, error: null });
            })
            .catch((error) => {
                if (cancelled) return;
                const message = extractAnalysisError(error);
                setAnalysisState({ token: analysisToken, status: "error", data: null, error: message });
            });

        return () => {
            cancelled = true;
        };
    }, [activeData, analysisEndpoint, analysisSheetId, analysisToken, hasEmbeddedAnalysis]);

    const retryAnalysis = () => {
        if (!analysisEndpoint) return;
        analysisRequests.delete(analysisKey);
        setAnalysisAttempt((attempt) => attempt + 1);
    };

    const currentAnalysis = activeData && analysisState.token === analysisToken
        ? analysisState
        : null;
    const analysisStatus = !activeData
        ? "loading"
        : missingHandle
            ? "error"
            : hasEmbeddedAnalysis
                ? "ready"
                : currentAnalysis?.status || "loading";
    const analysisError = analysisStatus === "error"
        ? (missingHandle
            ? "The practice sheet is missing a handle, so the analysis could not be requested."
            : analysisState.error)
        : null;
    const recommendedUnavailable = analysisStatus === "error";
    const effectiveProblemSort = recommendedUnavailable && problemSort === "recommended"
        ? "newest"
        : problemSort;
    const parsed = hasEmbeddedAnalysis
        ? embeddedAnalysis.parsed
        : currentAnalysis?.data?.parsed;
    const patterns = Array.isArray(parsed?.[2]) ? parsed[2] : [];
    // Analytics are deterministic and arrive with the base sheet response, so
    // they render immediately and never wait on the AI prose request.
    const analytics = activeData?.analytics || currentAnalysis?.data?.analytics || null;
    const aiProvider = embeddedAnalysis?.aiProvider || currentAnalysis?.data?.aiProvider;
    const aiModel = embeddedAnalysis?.aiModel || currentAnalysis?.data?.aiModel;
    const analysis = flag
        ? parsed?.[1]?.[selectedIndex]?.analysis
        : parsed?.[1]?.[selectedTopicIndex]?.analysis;
    const questions = useMemo(
        () => (flag
            ? ratedData?.ratedArray?.[currentRating / 100]
            : topicData?.questionArray?.[selectedTopicIndex]) || [],
        [flag, ratedData, currentRating, topicData, selectedTopicIndex]
    );
    const sortedQuestions = useMemo(
        () => sortProblems(questions, effectiveProblemSort, problemShuffleSeed),
        [questions, effectiveProblemSort, problemShuffleSeed]
    );
    const selectionKey = flag ? `rating-${currentRating}` : `topic-${currentTopic}`;
    const selectionTitle = flag ? String(currentRating) : formatTopic(currentTopic);
    const selectionLabel = flag ? "Rating band" : "Topic";
    const problemListKey = `${selectionKey}-${effectiveProblemSort}-${problemShuffleSeed}`;

    const changeProblemSort = (value) => {
        if (value === "recommended" && recommendedUnavailable) return;
        setProblemSort(value);
        if (value === "random") {
            setProblemShuffleSeed((seed) => seed + 1);
        }
    };

    const shuffleProblems = () => {
        setProblemSort("random");
        setProblemShuffleSeed((seed) => seed + 1);
    };

    return(
        <>
        <Navbar />
        <main id="main-content" className="ratingWise" tabIndex={-1}>
            <h1 className="visually-hidden">
                {flag ? "EPSILON rating-wise analysis" : "DELTA topic-wise analysis"}
            </h1>
            <div className="sheetContainer">
                <Card1
                    content = {parsed?.[0] || ""}
                    avatar = {activeData?.avatar || null}
                    user = {activeData?.user || null}
                    label = {flag ? "EPSILON · RATING-WISE ANALYSIS" : "DELTA · TOPIC-WISE ANALYSIS"}
                    status = {analysisStatus}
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
                            analytics = {analytics}
                            status = {analysisStatus}
                        />
                        <AdviceBox
                            content = {analysis || ""}
                            patterns = {patterns}
                            contentKey = {selectionKey}
                            status = {analysisStatus}
                            error = {analysisError}
                            onRetry = {retryAnalysis}
                            selectionTitle = {selectionTitle}
                            selectionLabel = {selectionLabel}
                            model = {aiModel}
                            provider = {aiProvider}
                        />

                        <section className="sheetProblems" aria-labelledby="problems-heading">
                            <div className="sheetSectionHeading">
                                <div className="sheetSectionHeadingMain">
                                    <h2 id="problems-heading">Practice problems</h2>
                                    <span className="sheetSectionCount">
                                        {questions.length} {questions.length === 1 ? "problem" : "problems"}
                                    </span>
                                </div>
                                <ProblemSortControl
                                    value = {effectiveProblemSort}
                                    onChange = {changeProblemSort}
                                    onShuffle = {shuffleProblems}
                                    recommendedUnavailable = {recommendedUnavailable}
                                />
                            </div>
                            <QuestionPallete key = {problemListKey} questions = {sortedQuestions} />
                        </section>
                    </div>

                    <aside className="sheetAside" aria-label="Top users">
                        <SelectRandom />
                    </aside>
                </div>
            </div>
        </main>
        <SiteFooter />
        </>
    )

}
