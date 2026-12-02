import "../componentsCSS/info.css"
import  Navbar  from '../components/navbar.jsx'
import { useState , useContext } from 'react'
import { useNavigate , useLocation } from "react-router-dom";
import { toast } from 'react-toastify';
import { RatedDataContext } from "../context/ratedDataContext.jsx";
import { TopicDataContext } from "../context/topicDataContext.jsx";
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

    let handleSubmit = async (event)=>{
        event.preventDefault();
        setLoading(true);
        if(!user || !friend){
            toast.error("name cannot be empty")
            setLoading(false);
            return;}
        let result;
        try {
            result = (flag) ? 
                        await axios.get(`https://codeforge-sn9n.onrender.com/ratedQuestions/${user}/${friend}`)
                    :
                        await axios.get(`https://codeforge-sn9n.onrender.com/topicWiseCF/${user}/${friend}`);
            toast.success("Sheet Generated Successfully");
            if(flag){
                setRatedData(result.data);
                navigate("/epsilon");}
            else{
                setTopicData(result.data);
                navigate("/delta");}
        }
        catch(error){ 
            const message = error.response?.data?.message;
            toast.error(message || "Server Error");
        }
        setLoading(false);
    }
     

    return(
        <>
        <Navbar />
        <main id="main-content" className="info" tabIndex={-1}>
            <h1 className="infoHeading1">Enter Your Details</h1>
            <form onSubmit={handleSubmit} aria-busy={loading}>
                <label className="infoUserAcc" htmlFor="user-handle">User CF Handle</label>
                <input
                    id="user-handle"
                    name="user"
                    type="text"
                    className = "infoInput1"
                    value={user}
                    onChange={(e)=>setUser(e.target.value)}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-required="true"
                />
                <label className="infoFriendAcc" htmlFor="friend-handle">Friend CF Handle</label>
                <input
                    id="friend-handle"
                    name="friend"
                    type="text"
                    className = "infoInput1"
                    value = {friend}
                    onChange={(e)=>setFriend(e.target.value)}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-required="true"
                />
                <button
                    type="submit"
                    className={`${!loading ? "infoSubmitButton":"infoSubmitButtonLoading"}`}
                    disabled={loading}
                >
                    {loading ? "WORKING...":"SUBMIT"}
                </button>
                <span className="visually-hidden" role="status" aria-live="polite">
                    {loading ? "Generating your analysis sheet, please wait." : ""}
                </span>
            </form>
        </main>
        </>
    )

}
