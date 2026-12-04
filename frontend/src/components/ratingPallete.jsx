import "../componentsCSS/ratingPallete.css"
import { useContext } from "react"
import { RatedDataContext } from "../context/ratedDataContext.jsx"
import { TopicDataContext } from "../context/topicDataContext.jsx"

export default function RatingPallete({ flag , currentRating , setCurrentRating , currentTopic , setCurrentTopic}){
    const { ratedData } = useContext(RatedDataContext);
    const { topicData } = useContext(TopicDataContext);
    const clickHandler = (value)=>{
        if(flag) setCurrentRating(value);
        else setCurrentTopic(value);
    }
        let topicArray = ["implementation","math","brute force","sortings","binary search","two pointers","strings","bit manipulation","greedy","data structures","number theory","combinatorics","graphs","trees","dp","constructive algorithms","game theory","probabilities","geometry","interactive"];
    return(
        
        <div className="ratingPallete" role="group" aria-labelledby="rating-palette-heading">
            <h2 id="rating-palette-heading" className="ratingPalleteHeading">{flag ? "Rating" : "Topic"}</h2>
            <div className="ratingBoxContainer">
                <div className={`ratingBoxContainerLevel ${flag ? "ratingLevel" : "topicLevel"}`}>
                        { flag ? 
                        
                                ratedData && ratedData.ratedArray && ratedData.ratedArray.map((e,i)=>{
                                    if(!e.length) return null;
                                    const isSelected = currentRating === i*100;
                                    return(
                                            <button
                                                type="button"
                                                key = {i}
                                                className={` ${isSelected ?  "ratingBoxSelected":"ratingBox"}`}
                                                onClick = {()=>clickHandler(i*100)}
                                                aria-pressed={isSelected}
                                            >
                                                {i*100}
                                            </button>
                                         )  


                                })


                        :


                                topicData && topicData.questionArray && topicData.questionArray.map((e,i)=>{
                                    if(!e.length) return null;
                                    const isSelected = currentTopic.toLowerCase() == topicArray[i].toLowerCase();
                                    return(
                                        <button
                                            type="button"
                                            key = {i}
                                            className={` ${isSelected ?  "ratingBoxSelected":"ratingBox"}`}
                                            onClick = {()=>clickHandler(topicArray[i])}
                                            aria-pressed={isSelected}
                                        >
                                            {topicArray[i]}
                                        </button>
                                          )
                                })
                    
                        }
    
                </div>
            </div>
            
        </div>
    )

}
