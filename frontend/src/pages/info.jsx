import "../componentsCSS/info.css"
import  Navbar  from '../components/navbar.jsx'
import { useState , useContext , useRef } from 'react'
import { useNavigate , useLocation } from "react-router-dom";
import { toast } from 'react-toastify';
import { RatedDataContext } from "../context/ratedDataContext.jsx";
import { TopicDataContext } from "../context/topicDataContext.jsx";
import { API_BASE_URL } from "../config.js";
import axios from "axios";

export default function Info(){
    let navigate = useNavigate();
    let location = useLocation();
    let params = new URLSearchParams(location.search);
    const flag = params.get("flag") === "true";
    const { setRatedData } = useContext(RatedDataContext);
    const { setTopicData } = useContext(TopicDataContext);
    const [user,setUser] = useState("");
    const [friend,setFriend] = useState(()=>params.get("friend") || "");
    const [loading,setLoading] = useState(false)
    const submittingRef = useRef(false);

    let handleSubmit = async (event)=>{
        event.preventDefault();
        if (submittingRef.current) {
            return;
        }
        if(!user || !friend){
            toast.error("name cannot be empty", { toastId: "details-empty" });
            return;
        }
        submittingRef.current = true;
        setLoading(true);
        const endpoint = flag ? "ratedQuestions" : "topicWiseCF";
        let result;
        try {
            result = await axios.get(
                `${API_BASE_URL}/${endpoint}/${encodeURIComponent(user)}/${encodeURIComponent(friend)}`
            );
            toast.success("Sheet Generated Successfully", { toastId: "sheet-generated" });
            if(flag){
                setRatedData(result.data);
                navigate("/epsilon");}
            else{
                setTopicData(result.data);
                navigate("/delta");}
        }
        catch(error){ 
            const message = error.response?.data?.message;
            toast.error(message || "Server Error", { toastId: "details-error" });
        }
        submittingRef.current = false;
        setLoading(false);
    }
     

    return(
        <>
        <Navbar />
        <main id="main-content" className="info" tabIndex={-1} aria-labelledby="info-heading">
            <div className="infoIntro">
                <p className="infoEyebrow">{flag ? "EPSILON · RATING-WISE" : "DELTA · TOPIC-WISE"}</p>
                <h1 id="info-heading" className="infoHeading1">Build your practice sheet</h1>
                <p className="infoSubtitle">Enter your handle and a friend's handle. We'll compare your Codeforces history and surface the problems they've solved that you haven't.</p>
            </div>
            <form className="infoForm" onSubmit={handleSubmit} aria-busy={loading}>
                <div className="infoFields">
                    <div className="infoField">
                        <label className="infoLabel" htmlFor="user-handle">Your Codeforces handle</label>
                        <input
                            id="user-handle"
                            name="user"
                            type="text"
                            className = "infoInput1"
                            value={user}
                            onChange={(e)=>setUser(e.target.value)}
                            placeholder="e.g. tourist"
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-required="true"
                        />
                    </div>
                    <div className="infoField">
                        <label className="infoLabel" htmlFor="friend-handle">Friend or tutor handle</label>
                        <input
                            id="friend-handle"
                            name="friend"
                            type="text"
                            className = "infoInput1"
                            value = {friend}
                            onChange={(e)=>setFriend(e.target.value)}
                            placeholder="e.g. jiangly"
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-required="true"
                        />
                    </div>
                </div>
                <button
                    type="submit"
                    className={`${!loading ? "infoSubmitButton":"infoSubmitButtonLoading"}`}
                    disabled={loading}
                >
                    {loading ? "Generating practice sheet..." : "Generate practice sheet"}
                </button>
                <p className="infoHint">Both profiles and submission histories are public. No Codeforces login is required.</p>
                <span className="visually-hidden" role="status" aria-live="polite">
                    {loading ? "Generating your analysis sheet, please wait." : ""}
                </span>
            </form>
        </main>
        </>
    )

}
