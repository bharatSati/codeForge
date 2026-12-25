import "../componentsCSS/ratingPallete.css"
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react"
import { RatedDataContext } from "../context/ratedDataContext.jsx"
import { TopicDataContext } from "../context/topicDataContext.jsx"

export default function RatingPallete({ flag , currentRating , setCurrentRating , currentTopic , setCurrentTopic}){
    const { ratedData } = useContext(RatedDataContext);
    const { topicData } = useContext(TopicDataContext);
    const layerRef = useRef(null);
    const [indicator, setIndicator] = useState({ left: 0, top: 0, width: 0, height: 0, ready: false });
    const clickHandler = (value)=>{
        if(flag) setCurrentRating(value);
        else setCurrentTopic(value);
    }
        let topicArray = ["implementation","math","brute force","sortings","binary search","two pointers","strings","bit manipulation","greedy","data structures","number theory","combinatorics","graphs","trees","dp","constructive algorithms","game theory","probabilities","geometry","interactive"];

    const updateIndicator = useCallback(() => {
        const layer = layerRef.current;
        if (!layer) return;
        const selected = layer.querySelector('[aria-pressed="true"]');
        if (!selected) return;
        const next = {
            left: selected.offsetLeft,
            top: selected.offsetTop,
            width: selected.offsetWidth,
            height: selected.offsetHeight,
        };
        setIndicator((prev) => {
            if (
                prev.ready &&
                prev.left === next.left &&
                prev.top === next.top &&
                prev.width === next.width &&
                prev.height === next.height
            ) {
                return prev;
            }
            return { ...next, ready: true };
        });
    }, []);

    useLayoutEffect(() => {
        updateIndicator();
    }, [flag, currentRating, currentTopic, ratedData, topicData, updateIndicator]);

    useEffect(() => {
        const layer = layerRef.current;
        if (!layer) return undefined;
        const selected = layer.querySelector('[aria-pressed="true"]');
        const observer = new ResizeObserver(updateIndicator);
        observer.observe(layer);
        if (selected) observer.observe(selected);
        window.addEventListener("resize", updateIndicator);
        document.fonts?.ready?.then(updateIndicator).catch(() => {});
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", updateIndicator);
        };
    }, [flag, currentRating, currentTopic, ratedData, topicData, updateIndicator]);

    return(
        
        <div className="ratingPallete" role="group" aria-labelledby="rating-palette-heading">
            <h2 id="rating-palette-heading" className="ratingPalleteHeading">{flag ? "Rating" : "Topic"}</h2>
            <div className="ratingBoxContainer">
                <div
                    ref={layerRef}
                    className={`ratingBoxContainerLevel ${flag ? "ratingLevel" : "topicLevel"}`}
                >
                    <span
                        className={`ratingBoxIndicator${indicator.ready ? " ratingBoxIndicatorReady" : ""}`}
                        style={{
                            width: `${indicator.width}px`,
                            height: `${indicator.height}px`,
                            transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
                        }}
                        aria-hidden="true"
                    />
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
