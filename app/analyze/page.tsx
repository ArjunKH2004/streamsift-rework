"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { ChevronDown, Check, Users, Eye, MessageCircle, Heart, Play, UserPlus, TrendingUp, Smile, Meh, Frown, ArrowUp, ArrowDown, Minus, Zap, BarChart3, Lightbulb } from "lucide-react";
import Navigation from "@/components/Navigation";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { getVideoInfo, analyzeStatic, getLiveChatId, analyzeLive, connectTwitchChannel, disconnectTwitchChannel, getTwitchMessages, getTwitchAnalytics, getTwitchSuggestions, connectKickChannel, disconnectKickChannel, getKickMessages, getKickAnalytics, getKickSuggestions, getYouTubeSuggestions } from "@/app/services/api";

import TwitchPlayer from "@/components/TwitchPlayer";
import { asset } from "@/lib/basePath";

const platforms = [
    { id: "twitch", name: "Twitch" },
    { id: "youtube", name: "YouTube" },
    { id: "kick", name: "Kick" },
];

function AnalyzeContent() {
    const searchParams = useSearchParams();
    const [streamUrl, setStreamUrl] = useState("");
    const [selectedPlatform, setSelectedPlatform] = useState("");
    const [videoContext, setVideoContext] = useState("");
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [stats, setStats] = useState<any>(null);
    const [analysis, setAnalysis] = useState<any>(null);
    const [comments, setComments] = useState<any[]>([]);
    const [activeVideoId, setActiveVideoId] = useState("");
    const [activeLiveChatId, setActiveLiveChatId] = useState<string | null>(null);
    const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
    const chatContainerRef = useRef<HTMLDivElement>(null);

    // Twitch-specific state
    const [twitchChannel, setTwitchChannel] = useState("");
    const [twitchConnected, setTwitchConnected] = useState(false);
    const [twitchAnalytics, setTwitchAnalytics] = useState<any>(null);
    const [twitchSuggestions, setTwitchSuggestionsData] = useState<any>(null);

    // Kick-specific state
    const [kickChannel, setKickChannel] = useState("");
    const [kickConnected, setKickConnected] = useState(false);
    const [kickAnalytics, setKickAnalytics] = useState<any>(null);
    const [kickSuggestions, setKickSuggestionsData] = useState<any>(null);

    const [ytSuggestions, setYtSuggestions] = useState<any>(null);
    const [hasAttemptedAutoAnalysis, setHasAttemptedAutoAnalysis] = useState(false);
    const [modalData, setModalData] = useState<{ title: string; value: string } | null>(null);

    // Helper to calculate summary on client-side for YouTube Live
    const calculateSummary = useCallback((counts: any) => {
        if (!counts) return "";
        const g = counts.good || 0;
        const b = counts.bad || 0;
        const n = counts.neutral || 0;
        const total = g + b + n;
        if (total === 0) return "Analyzing...";

        const pg = (g / total) * 100;
        const pb = (b / total) * 100;
        const pn = (n / total) * 100;

        if (pg > 70) return `Overwhelmingly positive (${pg.toFixed(1)}%)! The audience is loving it.`;
        if (pb > 50) return `High negativity (${pb.toFixed(1)}%). Addressing concerns might be needed.`;
        if (pg > pb && pg > 40) return `Mainly positive (${pg.toFixed(1)}%) with some mix.`;
        if (pb > pg && pb > 30) return `Leaning negative (${pb.toFixed(1)}%). Improving sentiment...`;
        if (pn > 60) return "Mostly neutral or chill atmosphere.";
        return "Mixed reactions with no dominant mood.";
    }, []);

    const extractTwitchChannel = useCallback((url: string): string | null => {
        try {
            if (!url.includes("/") && !url.includes(".")) {
                return url.trim().toLowerCase();
            }
            const urlObj = new URL(url);
            if (urlObj.hostname.includes("twitch.tv")) {
                const path = urlObj.pathname.replace(/^\//, "").split("/")[0];
                return path || null;
            }
        } catch {
            return url.trim().toLowerCase() || null;
        }
        return null;
    }, []);

    const extractKickChannel = useCallback((url: string): string | null => {
        try {
            if (!url.includes("/") && !url.includes(".")) {
                return url.trim().toLowerCase();
            }
            const urlObj = new URL(url);
            if (urlObj.hostname.includes("kick.com")) {
                const path = urlObj.pathname.replace(/^\//, "").split("/")[0];
                return path || null;
            }
        } catch {
            return url.trim().toLowerCase() || null;
        }
        return null;
    }, []);

    const handleAnalyze = useCallback(async () => {
        if (!streamUrl || !selectedPlatform) {
            alert("Please fill in all fields (URL and Platform)");
            return;
        }

        setIsLoading(true);
        setComments([]);
        setAnalysis(null);
        setStats(null);
        setTwitchAnalytics(null);
        setTwitchSuggestionsData(null);
        setKickAnalytics(null);
        setKickSuggestionsData(null);

        try {
            if (selectedPlatform === "twitch") {
                const channel = extractTwitchChannel(streamUrl);
                if (!channel) {
                    alert("Invalid Twitch URL or channel name");
                    setIsLoading(false);
                    return;
                }

                if (twitchChannel && twitchConnected) {
                    await disconnectTwitchChannel(twitchChannel).catch(() => { });
                }

                setTwitchChannel(channel);

                const result = await connectTwitchChannel(channel);
                if (result.error) {
                    alert(`Twitch error: ${result.error}`);
                    setIsLoading(false);
                    return;
                }

                setTwitchConnected(true);
                setActiveVideoId("");
                setActiveLiveChatId(null);

                setStats({
                    title: `Twitch: ${channel}`,
                    views: "Live",
                    likes: "-",
                    comments: "0",
                    platform: "twitch",
                    channel: channel
                });

            } else if (selectedPlatform === "youtube") {
                setTwitchConnected(false);
                setTwitchChannel("");

                let videoId = "";
                const urlObj = new URL(streamUrl);
                if (urlObj.hostname.includes("youtube.com")) {
                    videoId = urlObj.searchParams.get("v") || "";
                } else if (urlObj.hostname.includes("youtu.be")) {
                    videoId = urlObj.pathname.slice(1);
                }

                if (!videoId) {
                    alert("Invalid YouTube URL");
                    setIsLoading(false);
                    return;
                }

                setActiveVideoId(videoId);

                const videoInfo = await getVideoInfo(videoId, "");
                setStats(videoInfo);

                const liveChatData = await getLiveChatId(videoId, "");

                if (liveChatData.liveChatId) {
                    setActiveLiveChatId(liveChatData.liveChatId);
                    const liveAnalysis = await analyzeLive(liveChatData.liveChatId, "", undefined, videoContext);
                    setAnalysis(liveAnalysis);
                    if (liveAnalysis.nextPageToken) {
                        setNextPageToken(liveAnalysis.nextPageToken);
                    }
                    setComments(liveAnalysis.messages?.map((m: any, i: number) => ({
                        id: i,
                        username: m.author || "Viewer",
                        message: m.text,
                        color: m.sentiment === "good" ? "#22C55E" : m.sentiment === "bad" ? "#EF4444" : "#06B6D4"
                    })) || []);
                } else {
                    const staticAnalysis = await analyzeStatic(videoId, "", 50, videoContext);
                    setAnalysis(staticAnalysis);
                    
                    if (staticAnalysis.error) {
                        alert(`Analysis error: ${staticAnalysis.error}`);
                        setIsLoading(false);
                        return;
                    }

                    if (staticAnalysis.comments) {
                        setComments(staticAnalysis.comments.map((c: any, i: number) => ({
                            id: i,
                            username: "Commenter",
                            message: c.text,
                            color: c.sentiment === "good" ? "#22C55E" : c.sentiment === "bad" ? "#EF4444" : "#8B5CF6"
                        })));
                        getYouTubeSuggestions(staticAnalysis.counts, staticAnalysis.comments).then(setYtSuggestions).catch(() => {});
                    }
                }
            } else if (selectedPlatform === "kick") {
                const channel = extractKickChannel(streamUrl);
                if (!channel) {
                    alert("Invalid Kick URL or channel name");
                    setIsLoading(false);
                    return;
                }

                if (kickChannel && kickConnected) {
                    await disconnectKickChannel(kickChannel).catch(() => { });
                }
                if (twitchChannel && twitchConnected) {
                    await disconnectTwitchChannel(twitchChannel).catch(() => { });
                    setTwitchConnected(false);
                    setTwitchChannel("");
                }

                setKickChannel(channel);

                let chatroomId: string | undefined;
                try {
                    const kickRes = await fetch(`https://kick.com/api/v2/channels/${channel}`);
                    if (kickRes.ok) {
                        const kickData = await kickRes.json();
                        chatroomId = kickData?.chatroom?.id?.toString();
                    }
                } catch (e) {
                    console.warn("Browser fetch of Kick API failed, backend will try its own strategies:", e);
                }

                const result = await connectKickChannel(channel, chatroomId);
                if (result.error) {
                    alert(`Kick error: ${result.error}`);
                    setIsLoading(false);
                    return;
                }

                setKickConnected(true);
                setTwitchConnected(false);
                setTwitchChannel("");
                setActiveVideoId("");
                setActiveLiveChatId(null);

                setStats({
                    title: `Kick: ${channel}`,
                    views: "Live",
                    likes: "-",
                    comments: "0",
                    platform: "kick",
                    channel: channel
                });
            } else {
                alert(`${selectedPlatform} support coming soon!`);
            }

        } catch (error: any) {
            console.error("Analysis failed:", error);
            let msg = "Analysis failed. Check console and API Key.";
            if (error instanceof Error) {
                msg = `Error: ${error.message}`;
            }
            alert(msg);
        } finally {
            setIsLoading(false);
        }
    }, [streamUrl, selectedPlatform, videoContext, twitchChannel, twitchConnected, kickChannel, kickConnected, extractTwitchChannel, extractKickChannel]);

    // Auto-scroll chat to bottom when new comments arrive
    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [comments]);

    // Auto-detect platform from URL
    useEffect(() => {
        const url = streamUrl.toLowerCase();
        if (url.includes("youtube.com") || url.includes("youtu.be")) {
            setSelectedPlatform("youtube");
        } else if (url.includes("twitch.tv")) {
            setSelectedPlatform("twitch");
        } else if (url.includes("kick.com")) {
            setSelectedPlatform("kick");
        }
    }, [streamUrl]);

    // Handle initial query params
    useEffect(() => {
        const urlParam = searchParams.get("url");
        const platformParam = searchParams.get("platform");
        
        if (urlParam && !hasAttemptedAutoAnalysis) {
            setStreamUrl(decodeURIComponent(urlParam));
            if (platformParam) {
                setSelectedPlatform(platformParam);
            }
            setHasAttemptedAutoAnalysis(true);
        }
    }, [searchParams, hasAttemptedAutoAnalysis]);

    // Trigger analysis when params are set
    useEffect(() => {
        if (hasAttemptedAutoAnalysis && streamUrl && selectedPlatform && !isLoading && !analysis && !stats) {
            handleAnalyze();
        }
    }, [hasAttemptedAutoAnalysis, streamUrl, selectedPlatform, handleAnalyze, isLoading, analysis, stats]);

    // Poll for YouTube live chat messages every 2 seconds
    useEffect(() => {
        if (!activeLiveChatId) return;

        const interval = setInterval(async () => {
            try {
                const liveData = await analyzeLive(activeLiveChatId, "", nextPageToken, videoContext);
                if (liveData.messages && liveData.messages.length > 0) {
                    const newComments = liveData.messages.map((m: any, i: number) => ({
                        id: Date.now() + i,
                        username: m.author || "Viewer",
                        message: m.text,
                        color: m.sentiment === "good" ? "#22C55E" : m.sentiment === "bad" ? "#EF4444" : "#8B5CF6"
                    }));
                    
                    setComments(prev => {
                        const updated = [...prev, ...newComments];
                        return updated.slice(-200); // Keep last 200 for local context
                    });

                    setAnalysis((prev: any) => {
                        const newCounts = {
                            good: (prev?.counts?.good || 0) + (liveData.counts.good || 0),
                            bad: (prev?.counts?.bad || 0) + (liveData.counts.bad || 0),
                            neutral: (prev?.counts?.neutral || 0) + (liveData.counts.neutral || 0)
                        };
                        return {
                            ...liveData,
                            counts: newCounts,
                            summary: calculateSummary(newCounts)
                        };
                    });

                    // Fetch suggestions for YouTube every few batch updates
                    if (Math.random() > 0.7) {
                        // Use the full accumulated comments array, not just the latest batch
                        const allMessages = [...(comments || []), ...newComments];
                        const currentCounts = {
                            good: (analysis?.counts?.good || 0) + (liveData.counts.good || 0),
                            bad: (analysis?.counts?.bad || 0) + (liveData.counts.bad || 0),
                            neutral: (analysis?.counts?.neutral || 0) + (liveData.counts.neutral || 0)
                        };
                        getYouTubeSuggestions(currentCounts, allMessages).then(setYtSuggestions).catch(() => {});
                    }
                }
                if (liveData.nextPageToken) {
                    setNextPageToken(liveData.nextPageToken);
                }
            } catch (error) {
                console.error("Live chat poll error:", error);
            }
        }, 2000);

        return () => clearInterval(interval);
    }, [activeLiveChatId, nextPageToken, analysis?.counts, videoContext, calculateSummary, comments]);


    // Poll for Twitch chat messages every 2 seconds
    useEffect(() => {
        if (!twitchConnected || !twitchChannel) return;

        const interval = setInterval(async () => {
            try {
                const data = await getTwitchMessages(twitchChannel);
                if (data.messages && data.messages.length > 0) {
                    const mapped = data.messages.map((m: any, i: number) => ({
                        id: i,
                        username: m.user || m.author || "Viewer",
                        message: m.message,
                        color: m.sentiment === "good" ? "#22C55E" : m.sentiment === "bad" ? "#EF4444" : "#8B5CF6"
                    }));
                    setComments(mapped);
                    setAnalysis({ counts: data.counts, summary: "" });
                }
                const analytics = await getTwitchAnalytics(twitchChannel).catch(() => null);
                if (analytics && !analytics.error) {
                    setTwitchAnalytics(analytics);
                    setAnalysis({
                        counts: analytics.counts,
                        summary: analytics.summary || ""
                    });
                }
                const suggestions = await getTwitchSuggestions(twitchChannel).catch(() => null);
                if (suggestions && !suggestions.error) {
                    setTwitchSuggestionsData(suggestions);
                }
            } catch (error) {
                console.error("Twitch poll error:", error);
            }
        }, 2000);

        return () => clearInterval(interval);
    }, [twitchConnected, twitchChannel]);

    // Poll for Kick chat messages every 2 seconds
    useEffect(() => {
        if (!kickConnected || !kickChannel) return;

        const interval = setInterval(async () => {
            try {
                const data = await getKickMessages(kickChannel);
                if (data.messages && data.messages.length > 0) {
                    const mapped = data.messages.map((m: any, i: number) => ({
                        id: i,
                        username: m.user || m.author || "Viewer",
                        message: m.message,
                        color: m.sentiment === "good" ? "#22C55E" : m.sentiment === "bad" ? "#EF4444" : "#06B6D4"
                    }));
                    setComments(mapped);
                    setAnalysis({ counts: data.counts, summary: "" });
                }
                const analytics = await getKickAnalytics(kickChannel).catch(() => null);
                if (analytics && !analytics.error) {
                    setKickAnalytics(analytics);
                    setAnalysis({
                        counts: analytics.counts,
                        summary: analytics.summary || ""
                    });
                }
                const suggestions = await getKickSuggestions(kickChannel).catch(() => null);
                if (suggestions && !suggestions.error) {
                    setKickSuggestionsData(suggestions);
                }
            } catch (error) {
                console.error("Kick poll error:", error);
            }
        }, 2000);

        return () => clearInterval(interval);
    }, [kickConnected, kickChannel]);

    // Disconnect Twitch on unmount
    useEffect(() => {
        return () => {
            if (twitchChannel && twitchConnected) {
                disconnectTwitchChannel(twitchChannel).catch(() => { });
            }
        };
    }, [twitchChannel, twitchConnected]);

    // Disconnect Kick on unmount
    useEffect(() => {
        return () => {
            if (kickChannel && kickConnected) {
                disconnectKickChannel(kickChannel).catch(() => { });
            }
        };
    }, [kickChannel, kickConnected]);


    const selectedPlatformName =
        platforms.find((p) => p.id === selectedPlatform)?.name || "Select Platform";

    const getSentimentPercent = (type: string) => {
        if (!analysis || !analysis.counts) return 0;
        const total = analysis.counts.good + analysis.counts.bad + analysis.counts.neutral;
        if (total === 0) return 0;
        return Math.round((analysis.counts[type] / total) * 100);
    };

    const isTwitchMode = selectedPlatform === "twitch" && twitchConnected;
    const isKickMode = selectedPlatform === "kick" && kickConnected;
    const isLiveMode = isTwitchMode || isKickMode || !!activeLiveChatId;
    
    const liveAnalytics = isTwitchMode ? twitchAnalytics : isKickMode ? kickAnalytics : activeLiveChatId ? (() => {
        const totalMsgs = (analysis?.counts?.good || 0) + (analysis?.counts?.bad || 0) + (analysis?.counts?.neutral || 0);
        const counts = analysis?.counts || { good: 0, bad: 0, neutral: 0 };
        const total = counts.good + counts.bad + counts.neutral;
        
        // Compute mood from sentiment
        let mood = "Waiting...";
        if (total >= 10) {
            const pg = (counts.good / total) * 100;
            const pb = (counts.bad / total) * 100;
            if (pg > 60) mood = "Hyped 🔥";
            else if (pg > 40 && pb < 20) mood = "Positive 😊";
            else if (pb > 40) mood = "Frustrated 😤";
            else if (pb > 25) mood = "Tense 😬";
            else mood = "Chill 😌";
        }
        
        // Compute top user from comments
        const userCounts: Record<string, number> = {};
        comments.forEach((c: any) => { if (c.user) userCounts[c.user] = (userCounts[c.user] || 0) + 1; });
        const topUser = Object.entries(userCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
        const topChat = comments.length > 0 ? comments[comments.length - 1]?.text || "—" : "—";
        
        // Build AI insight from sentiment data
        let aiInsight = "";
        if (total >= 20) {
            const pg = (counts.good / total) * 100;
            const pb = (counts.bad / total) * 100;
            if (pg > 60) aiInsight = `The YouTube chat is energized with ${pg.toFixed(0)}% positive messages across ${total} analyzed. The community is actively enjoying and reacting to the content.`;
            else if (pb > 35) aiInsight = `Caution: ${pb.toFixed(0)}% negative sentiment detected in ${total} messages. The audience may have specific complaints worth addressing on stream.`;
            else aiInsight = `The community is showing balanced engagement with ${total} messages analyzed. Sentiment is mixed, indicating diverse viewer opinions and active participation.`;
        }
        
        return {
            total_messages: totalMsgs,
            stream_score: analysis?.stream_score || 50,
            mood,
            top_user: topUser,
            top_chat: topChat,
            keywords: analysis?.keywords || [],
            ai_insight: aiInsight || null,
            archetype: total >= 20 ? (() => {
                const pg = (counts.good / total) * 100;
                const pb = (counts.bad / total) * 100;
                if (pg > 65) return { name: "The Hype Squad", icon: "🎉", desc: "An overwhelmingly positive community cheering the streamer on.", class: "text-green-400" };
                if (pb > 40) return { name: "The Pitchforks", icon: "🔥", desc: "A vocal crowd with strong negative reactions dominating chat.", class: "text-red-400" };
                if (pb > 25) return { name: "Opinionated Critics", icon: "🧐", desc: "Viewers sharing strong opinions with notable pushback.", class: "text-yellow-400" };
                return { name: "The Silent Majority", icon: "🤫", desc: "A calm, observant audience engaging at a relaxed pace.", class: "text-blue-400" };
            })() : null
        };
    })() : null;
    
    const liveSuggestions = isTwitchMode ? twitchSuggestions : isKickMode ? kickSuggestions : activeLiveChatId ? ytSuggestions : null;
    const liveChannel = isTwitchMode ? twitchChannel : isKickMode ? kickChannel : activeVideoId || "";

    return (
        <main className="relative bg-black min-h-screen">
            <Navigation />

            {/* Get Started Section */}
            <section className="flex items-center justify-center pt-8 pb-12 px-4">
                <div className="w-full max-w-4xl">
                    {/* Gradient Border Container */}
                    <div className="relative p-[2px] rounded-2xl bg-gradient-to-r from-purple-600 via-blue-500 to-cyan-400">
                        <div className="bg-[#0a0a0a] rounded-2xl px-6 sm:px-12 py-10 sm:py-14">
                            {/* Title */}
                            <h2 className="text-white text-2xl sm:text-3xl font-bold text-center mb-8 sm:mb-10">
                                Get Started
                            </h2>

                            {/* Input Container */}
                            <div className="flex flex-col gap-4 mb-6">
                                <div className="flex flex-col md:flex-row gap-4">
                                    {/* Stream URL Input */}
                                    <div className="flex-1">
                                        <input
                                            type="text"
                                            value={streamUrl}
                                            onChange={(e) => setStreamUrl(e.target.value)}
                                            placeholder={selectedPlatform === "twitch" ? "Enter Twitch channel URL or name (e.g. shroud)" : selectedPlatform === "kick" ? "Enter Kick channel URL or name (e.g. xqc)" : "Enter Stream URL"}
                                            className="w-full px-5 py-4 bg-[#2a2a2a] text-gray-300 placeholder-gray-500 rounded-lg border-none outline-none focus:ring-2 focus:ring-purple-500 transition-all text-base"
                                        />
                                    </div>

                                    {/* Platform Dropdown */}
                                    <div className="relative md:w-48">
                                        <button
                                            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                            className="w-full px-5 py-4 bg-[#2a2a2a] text-gray-300 rounded-lg border-none outline-none flex items-center justify-between gap-2 hover:bg-[#333] transition-colors text-base"
                                        >
                                            <span className="flex items-center gap-2">
                                                <Check className="w-4 h-4 text-purple-400" />
                                                {selectedPlatformName}
                                            </span>
                                            <ChevronDown
                                                className={`w-4 h-4 transition-transform ${isDropdownOpen ? "rotate-180" : ""
                                                    }`}
                                            />
                                        </button>

                                        {/* Dropdown Menu */}
                                        {isDropdownOpen && (
                                            <div className="absolute top-full left-0 right-0 mt-2 bg-[#2a2a2a] rounded-lg shadow-xl overflow-hidden z-20 border border-gray-700">
                                                {platforms.map((platform) => (
                                                    <button
                                                        key={platform.id}
                                                        onClick={() => {
                                                            setSelectedPlatform(platform.id);
                                                            setIsDropdownOpen(false);
                                                        }}
                                                        className={`w-full px-5 py-3 text-left text-gray-300 hover:bg-[#3a3a3a] transition-colors flex items-center gap-2 ${selectedPlatform === platform.id
                                                            ? "bg-purple-600/20 text-purple-400"
                                                            : ""
                                                            }`}
                                                    >
                                                        {selectedPlatform === platform.id && (
                                                            <Check className="w-4 h-4" />
                                                        )}
                                                        {platform.name}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>

                            </div>

                            {/* Video Context (only for YouTube) */}
                            {selectedPlatform !== "twitch" && selectedPlatform !== "kick" && (
                                <textarea
                                    value={videoContext}
                                    onChange={(e) => setVideoContext(e.target.value)}
                                    placeholder="Describe the video context for smarter analysis (e.g. 'A documentary exposing a fraudster' or 'A charity livestream for cancer research')..."
                                    rows={3}
                                    className="w-full px-5 py-4 bg-[#2a2a2a] text-gray-300 placeholder-gray-500 rounded-lg border-none outline-none focus:ring-2 focus:ring-purple-500 transition-all text-base resize-none mb-4"
                                />
                            )}


                            {/* Analyze Button */}
                            <button
                                onClick={handleAnalyze}
                                disabled={isLoading}
                                className="w-full py-4 rounded-lg font-semibold text-white text-lg transition-all duration-300 hover:opacity-90 hover:shadow-lg hover:shadow-purple-500/30 disabled:opacity-50"
                                style={{
                                    background:
                                        "linear-gradient(90deg, #8B5CF6 0%, #6366F1 35%, #3B82F6 65%, #06B6D4 100%)",
                                }}
                            >
                                {isLoading ? "Connecting..." : isLiveMode ? "Reconnect" : "Analyze my Stream"}
                            </button>

                            {/* Twitch disconnect button */}
                            {isTwitchMode && (
                                <button
                                    onClick={async () => {
                                        await disconnectTwitchChannel(twitchChannel).catch(() => { });
                                        setTwitchConnected(false);
                                        setTwitchChannel("");
                                        setStats(null);
                                        setAnalysis(null);
                                        setComments([]);
                                        setTwitchAnalytics(null);
                                        setTwitchSuggestionsData(null);
                                    }}
                                    className="w-full mt-3 py-3 rounded-lg font-semibold text-red-400 text-sm border border-red-500/30 hover:bg-red-500/10 transition-all"
                                >
                                    Disconnect from #{twitchChannel}
                                </button>
                            )}

                            {/* Kick disconnect button */}
                            {isKickMode && (
                                <button
                                    onClick={async () => {
                                        await disconnectKickChannel(kickChannel).catch(() => { });
                                        setKickConnected(false);
                                        setKickChannel("");
                                        setStats(null);
                                        setAnalysis(null);
                                        setComments([]);
                                        setKickAnalytics(null);
                                        setKickSuggestionsData(null);
                                    }}
                                    className="w-full mt-3 py-3 rounded-lg font-semibold text-red-400 text-sm border border-red-500/30 hover:bg-red-500/10 transition-all"
                                >
                                    Disconnect from Kick #{kickChannel}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            {/* Stream Analytics Section */}
            {stats && (
                <section className="px-4 pb-16">
                    <div className="w-full max-w-5xl mx-auto space-y-6">

                        {/* Video/Stream Preview with Chat */}
                        <div className="flex flex-col lg:flex-row gap-4">
                            {/* Stream Preview */}
                            <div className="flex-1 rounded-xl overflow-hidden bg-[#1a1a1a] relative" style={{ minHeight: '400px' }}>
                                {isTwitchMode && twitchChannel ? (
                                    <TwitchPlayer channel={twitchChannel} />
                                ) : isKickMode && kickChannel ? (
                                    <iframe
                                        src={`https://player.kick.com/${kickChannel}`}
                                        title="Kick stream player"
                                        allow="autoplay; fullscreen"
                                        allowFullScreen
                                        className="absolute inset-0 w-full h-full border-0"
                                    ></iframe>
                                ) : activeVideoId ? (
                                    <iframe
                                        src={`https://www.youtube.com/embed/${activeVideoId}?autoplay=1`}
                                        title="YouTube video player"
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                        className="absolute inset-0 w-full h-full border-0"
                                    ></iframe>
                                ) : (
                                    <Image
                                        src={asset("/images/analyze/analyze.png")}
                                        alt="Stream Preview"
                                        width={800}
                                        height={450}
                                        className="w-full h-auto object-cover"
                                    />
                                )}
                            </div>

                            {/* Live Chat */}
                            <div ref={chatContainerRef} className="lg:w-64 bg-[#1a1a1a] rounded-xl p-4 max-h-[320px] overflow-y-auto">
                                <div className="space-y-3">
                                    {comments.length > 0 ? (
                                        comments.slice(-100).map((comment, index) => (
                                            <div key={index} className="flex gap-2">
                                                <div
                                                    className="w-1 rounded-full flex-shrink-0"
                                                    style={{ backgroundColor: comment.color }}
                                                />
                                                <div>
                                                    <p className="text-sm font-semibold" style={{ color: comment.color }}>
                                                        {comment.username}
                                                    </p>
                                                    <p className="text-gray-400 text-xs">{comment.message}</p>
                                                </div>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-gray-500 text-sm text-center">
                                            {isLiveMode ? "Waiting for chat messages..." : "No comments found."}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* 1. Streamer Profile & Characterization Banner */}
                        {isLiveMode && liveAnalytics && (
                            <div className="bg-gradient-to-r from-[#1a1a1a] to-[#2a2a2a] rounded-xl p-6 flex flex-col md:flex-row gap-6 items-center border border-gray-800 shadow-xl overflow-hidden relative">
                                {/* Decorative bg element */}
                                <div className="absolute right-0 top-0 w-64 h-64 bg-purple-600/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none"></div>
                                
                                {/* Streamer Avatar & Info */}
                                <div className="flex items-center gap-5 z-10 w-full md:w-1/2 border-b md:border-b-0 md:border-r border-gray-700/50 pb-4 md:pb-0 md:pr-4">
                                    <div className="relative">
                                        <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-purple-500 shadow-lg shadow-purple-500/20 bg-[#2a2a2a] flex items-center justify-center">
                                            {isTwitchMode ? (
                                                /* eslint-disable-next-line @next/next/no-img-element */
                                                <img src={`https://decapi.me/twitch/avatar/${twitchChannel}`} alt="Streamer Avatar" className="w-full h-full object-cover" />
                                            ) : (
                                                <span className="text-2xl font-bold uppercase text-white">{kickChannel?.substring(0,2) || "LIVE"}</span>
                                            )}
                                        </div>
                                        <div className="absolute -bottom-2 -right-2 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md border border-black shadow">LIVE</div>
                                    </div>
                                    <div className="flex flex-col">
                                        <div className="text-gray-400 text-xs font-semibold tracking-wider uppercase mb-1">
                                            {isTwitchMode ? "Twitch Streamer" : isKickMode ? "Kick Streamer" : selectedPlatform === "youtube" ? "YouTube Streamer" : "Streamer"}
                                        </div>
                                        <h2 className="text-white text-2xl font-black capitalize tracking-tight leading-none mb-2">
                                            {isTwitchMode ? twitchChannel : isKickMode ? kickChannel : selectedPlatform === "youtube" ? "YouTube Live" : "Stream"}
                                        </h2>
                                        <div className="flex items-center gap-4 text-xs font-medium text-gray-300">
                                            <span className="flex items-center gap-1.5 bg-black/40 px-2.5 py-1 rounded-md">
                                                <Users className="w-3.5 h-3.5 text-purple-400" />
                                                {liveAnalytics?.total_messages || 0} Msgs
                                            </span>
                                            <span className="flex items-center gap-1.5 bg-black/40 px-2.5 py-1 rounded-md">
                                                <Zap className="w-3.5 h-3.5 text-yellow-400" />
                                                Health: {liveAnalytics?.stream_score || 50}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                
                                {/* Community Archetype Badge */}
                                <div className="z-10 w-full md:w-1/2 flex items-center justify-center md:justify-start md:pl-4">
                                    {liveAnalytics?.archetype ? (
                                        <div className="flex items-center gap-4 bg-black/30 w-full p-4 rounded-xl border border-white/5">
                                            <div className="text-4xl filter drop-shadow-md">
                                                {liveAnalytics.archetype.icon}
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-gray-400 text-[10px] font-bold uppercase tracking-wider mb-0.5">Community Archetype Profile</span>
                                                <span className={`text-xl font-bold ${liveAnalytics.archetype.class || "text-white"}`}>
                                                    {liveAnalytics.archetype.name}
                                                </span>
                                                <span className="text-gray-300 text-sm mt-1 leading-snug">
                                                    {liveAnalytics.archetype.desc}
                                                </span>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="animate-pulse flex items-center gap-4 bg-black/30 w-full p-4 rounded-xl border border-white/5">
                                            <div className="w-12 h-12 bg-gray-700 rounded-full"></div>
                                            <div className="flex flex-col gap-2 w-full">
                                                <div className="h-3 w-1/3 bg-gray-700 rounded"></div>
                                                <div className="h-4 w-1/2 bg-gray-700 rounded"></div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Stream Insights Quick Stats */}
                        <div className="bg-[#1a1a1a] rounded-xl p-6">
                            <div className="flex items-center gap-2 mb-6">
                                <TrendingUp className="w-5 h-5 text-purple-400" />
                                <h3 className="text-white text-lg font-bold">Stream Insights: {stats.title}</h3>
                            </div>

                            {isLiveMode ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-6">
                                    <div className="text-center">
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <MessageCircle className="w-5 h-5 text-cyan-400" />
                                            <span className="text-white text-2xl font-bold">{liveAnalytics?.total_messages || 0}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Messages</p>
                                    </div>
                                    <div className="text-center cursor-pointer hover:bg-white/5 transition-colors p-2 rounded-lg -m-2" onClick={() => setModalData({ title: "Stream Score (Health)", value: "A composite metric from 0-100 evaluating stream vitality, chat positive sentiment ratio, and message frequency. A higher score indicates a highly active and positive stream environment." })}>
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <Zap className="w-5 h-5 text-yellow-400" />
                                            <span className="text-white text-2xl font-bold">{liveAnalytics?.stream_score || 50}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Score ⓘ</p>
                                    </div>
                                    <div className="text-center cursor-pointer hover:bg-white/5 transition-colors p-2 rounded-lg" onClick={() => setModalData({ title: "Current Mood", value: liveAnalytics?.mood || "Analyzing..." })}>
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <Smile className="w-5 h-5 text-green-400" />
                                            <span className="text-white text-base font-bold truncate max-w-[100px]">{liveAnalytics?.mood || "Analyzing..."}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs text-center">Mood</p>
                                    </div>
                                    <div className="text-center cursor-pointer hover:bg-white/5 transition-colors p-2 rounded-lg" onClick={() => setModalData({ title: "Most Active User", value: liveAnalytics?.top_user || "Analyzing..." })}>
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <UserPlus className="w-5 h-5 text-pink-400" />
                                            <span className="text-white text-base font-bold truncate max-w-[100px]" title={liveAnalytics?.top_user}>
                                                {liveAnalytics?.top_user || "Analyzing..."}
                                            </span>
                                        </div>
                                        <p className="text-gray-500 text-xs text-center">Top User</p>
                                    </div>
                                    <div className="text-center cursor-pointer hover:bg-white/5 transition-colors p-2 rounded-lg" onClick={() => setModalData({ title: "Trending Message", value: liveAnalytics?.top_chat || "Analyzing..." })}>
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <MessageCircle className="w-5 h-5 text-blue-400" />
                                            <span className="text-white text-base font-bold truncate max-w-[100px]" title={liveAnalytics?.top_chat}>
                                                {liveAnalytics?.top_chat || "Analyzing..."}
                                            </span>
                                        </div>
                                        <p className="text-gray-500 text-xs text-center">Top Chat</p>
                                    </div>
                                    <div className="text-center cursor-pointer hover:bg-white/5 transition-colors p-2 rounded-lg" onClick={() => setModalData({ title: "Top Keyword", value: (liveAnalytics?.keywords && liveAnalytics?.keywords.length > 0 ? liveAnalytics?.keywords[0][0] : "Analyzing...") })}>
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <BarChart3 className="w-5 h-5 text-purple-400" />
                                            <span className="text-white text-base font-bold truncate max-w-[100px]">
                                                {liveAnalytics?.keywords && liveAnalytics?.keywords.length > 0 ? liveAnalytics?.keywords[0][0] : "Analyzing..."}
                                            </span>
                                        </div>
                                        <p className="text-gray-500 text-xs text-center">Keyword</p>
                                    </div>
                                    <div className="text-center">
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <Users className="w-5 h-5 text-orange-400" />
                                            <span className="text-white text-2xl font-bold">Live</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Status</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
                                    <div className="text-center">
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <Eye className="w-5 h-5 text-blue-400" />
                                            <span className="text-white text-2xl font-bold">{stats?.views !== "Live" ? parseInt(stats?.views || "0").toLocaleString() : "Live"}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Total Views</p>
                                    </div>
                                    <div className="text-center">
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <Heart className="w-5 h-5 text-pink-400" />
                                            <span className="text-white text-2xl font-bold">{stats?.likes !== "-" ? parseInt(stats?.likes || "0").toLocaleString() : "-"}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Likes</p>
                                    </div>

                                    <div className="text-center">
                                        <div className="flex items-center justify-center gap-2 mb-2">
                                            <MessageCircle className="w-5 h-5 text-cyan-400" />
                                            <span className="text-white text-2xl font-bold">{parseInt(stats?.comments || "0").toLocaleString()}</span>
                                        </div>
                                        <p className="text-gray-500 text-xs">Comments</p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Audience Sentiment and AI Insight */}
                        {analysis && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                                {/* Raw Summary & Sentiment Classification */}
                                <div className="bg-[#1a1a1a] rounded-xl p-6 flex flex-col h-full border border-gray-800/60">
                                    <div className="flex items-center gap-2 mb-6">
                                        <div className="w-6 h-6 rounded-full bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center">
                                            <BarChart3 className="w-3.5 h-3.5 text-white" />
                                        </div>
                                        <h3 className="text-white text-lg font-bold">Data & Sentiment Breakdown</h3>
                                    </div>
                                    
                                    <div className="space-y-6 flex-1 flex flex-col justify-center">
                                         {/* Sentiment Bar */}
                                         <div>
                                            <div className="flex justify-between text-xs text-gray-400 font-semibold mb-2 px-1">
                                                <span className="text-green-400">Positive {getSentimentPercent("good")}%</span>
                                                <span className="text-blue-400">Neutral {getSentimentPercent("neutral")}%</span>
                                                <span className="text-red-400">Negative {getSentimentPercent("bad")}%</span>
                                            </div>
                                            <div className="flex h-4 rounded-full overflow-hidden mb-5">
                                                <div className="bg-green-500" style={{ width: `${getSentimentPercent("good")}%` }}></div>
                                                <div className="bg-blue-500" style={{ width: `${getSentimentPercent("neutral")}%` }}></div>
                                                <div className="bg-red-500" style={{ width: `${getSentimentPercent("bad")}%` }}></div>
                                            </div>
                                         </div>
                                         
                                         <div className="bg-black/30 rounded-xl p-5 text-sm text-gray-300 font-medium leading-relaxed border border-gray-800 shadow-inner">
                                             <div className="flex items-center gap-2 mb-2 pb-2 border-b border-gray-800">
                                                <span className="text-blue-400 font-bold uppercase tracking-widest text-[10px]">Statistical Summary</span>
                                             </div>
                                             {analysis.summary || "Gathering enough messages to provide a statistical summary..."}
                                         </div>
                                    </div>
                                </div>
                                
                                {/* Deep AI Insight Generation */}
                                <div className="bg-gradient-to-br from-[#1e1a2f] to-[#121626] rounded-xl p-6 flex flex-col h-full border border-indigo-900/40 relative overflow-hidden shadow-lg shadow-indigo-900/10">
                                     <div className="absolute top-0 right-0 p-4 opacity-[0.03]">
                                        <Lightbulb className="w-48 h-48" />
                                     </div>
                                     <div className="flex items-center gap-2 mb-6 z-10">
                                         <div className="w-6 h-6 rounded-full bg-indigo-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
                                             <Zap className="w-3.5 h-3.5 text-white" />
                                         </div>
                                         <h3 className="text-white text-lg font-bold">Deep AI Stream Insight</h3>
                                     </div>
                                     
                                     <div className="flex-1 flex items-center justify-center z-10">
                                        <p className="text-indigo-100 text-base md:text-lg font-medium leading-relaxed drop-shadow-sm text-center px-4 italic">
                                            &ldquo;{liveAnalytics?.ai_insight || "Reading chat velocity and patterns to generate community insight..."}&rdquo;
                                        </p>
                                     </div>
                                </div>
                            </div>
                        )}

                        {/* Actionable Insights to Improve Stream (Twitch, Kick, or YouTube) */}
                        {((isLiveMode && liveSuggestions) || (selectedPlatform === "youtube" && ytSuggestions)) && (
                            <div className="bg-[#1a1a1a] rounded-xl p-6 border border-yellow-900/10 shadow-lg mt-6">
                                <div className="flex items-center gap-3 mb-6 border-b border-gray-800 pb-4">
                                    <div className="bg-yellow-500/20 p-2 rounded-lg">
                                        <Lightbulb className="w-6 h-6 text-yellow-400" />
                                    </div>
                                    <div>
                                        <h3 className="text-white text-xl font-bold tracking-tight">Streamer Action Plan</h3>
                                        <p className="text-gray-400 text-sm mt-0.5">Live recommendations to optimize engagement</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {(liveSuggestions?.suggestions || ytSuggestions?.suggestions || []).map((s: string, i: number) => {
                                        let icon = <Check className="w-5 h-5 text-green-400" />;
                                        let borderClass = "border-l-[3px] border-green-500 bg-gradient-to-r from-green-500/10 to-[#222]";
                                        let title = "Optimization";
                                        
                                        if (s.toLowerCase().includes("negativ") || s.toLowerCase().includes("alert") || s.toLowerCase().includes("address")) {
                                            icon = <Zap className="w-5 h-5 text-red-500" />;
                                            borderClass = "border-l-[3px] border-red-500 bg-gradient-to-r from-red-500/10 to-[#222]";
                                            title = "Action Required";
                                        } else if (s.toLowerCase().includes("moderate") || s.toLowerCase().includes("complaint") || s.toLowerCase().includes("warn")) {
                                            icon = <Lightbulb className="w-5 h-5 text-yellow-500" />;
                                            borderClass = "border-l-[3px] border-yellow-500 bg-gradient-to-r from-yellow-500/10 to-[#222]";
                                            title = "Recommendation";
                                        }

                                        return (
                                            <div key={i} className={`rounded-r-xl p-5 flex gap-4 items-start ${borderClass} hover:brightness-110 transition-all`}>
                                                <div className="mt-0.5 p-2 bg-black/40 rounded-xl shadow-inner border border-white/5">{icon}</div>
                                                <div className="flex-1">
                                                    <h4 className="text-[11px] font-black text-gray-500 uppercase tracking-widest mb-1.5">{title}</h4>
                                                    <p className="text-gray-200 text-sm font-medium leading-relaxed">{s}</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                {(liveSuggestions?.note || ytSuggestions?.note) && (
                                    <div className="mt-6 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500 bg-black/20 p-3 rounded-lg border border-gray-800">
                                        <span>Status</span>
                                        <span>{liveSuggestions?.note || ytSuggestions?.note}</span>
                                    </div>
                                )}
                            </div>
                        )}


                    </div>
                </section>
            )}

            {/* Modal for Stat Details */}
            {modalData && (
                <div 
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md bg-black/60"
                    onClick={() => setModalData(null)}
                >
                    <div 
                        className="bg-[#1a1a1a] border border-gray-800 rounded-2xl p-8 max-w-lg w-full shadow-2xl relative"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button 
                            onClick={() => setModalData(null)}
                            className="absolute top-4 right-4 text-gray-500 hover:text-white transition-colors"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                        
                        <h3 className="text-gray-400 text-sm font-medium mb-2 uppercase tracking-wider">{modalData.title}</h3>
                        <div className="h-[2px] w-12 bg-purple-500 mb-6 rounded-full"></div>
                        
                        <p className="text-white text-xl sm:text-2xl font-bold leading-relaxed break-words">
                            {modalData.value}
                        </p>
                        
                        <div className="mt-8 flex justify-end">
                            <button 
                                onClick={() => setModalData(null)}
                                className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold transition-all shadow-lg shadow-purple-600/20"
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}

export default function AnalyzePage() {
    return (
        <Suspense fallback={
            <main className="relative bg-black min-h-screen">
                <Navigation />
                <div className="flex items-center justify-center pt-32">
                    <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-purple-500"></div>
                </div>
            </main>
        }>
            <AnalyzeContent />
        </Suspense>
    );
}
