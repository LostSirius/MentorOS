"use client"

import {
  CopilotContext,
  CanvasMode,
  ReasoningStep,
  RadarValues,
  EvaluationResult,
  GraphNode,
  GraphEdge,
  Critique,
  DetectedSkill
} from "@/context/copilot-context"
import { useResearchSession } from "@/context/use-research-session"
import { checkAgent, type AgentStatus } from "@/lib/skills-backend"
import { FC, ReactNode, useEffect, useState } from "react"

interface CopilotProviderProps {
  children: ReactNode
}

export const CopilotProvider: FC<CopilotProviderProps> = ({ children }) => {
  const [canvasMode, setCanvasMode] = useState<CanvasMode>("idle")
  const [reasoningSteps, setReasoningSteps] = useState<ReasoningStep[]>([])
  const [isReasoning, setIsReasoning] = useState(false)
  const [radarValues, setRadarValues] = useState<RadarValues>({
    feasibility: 7,
    novelty: 6,
    impact: 5,
    significance: 6,
    clarity: 7
  })
  const [evaluationResult, setEvaluationResult] =
    useState<EvaluationResult | null>(null)
  const [activeHighlight, setActiveHighlight] = useState<string | null>(null)
  const [selectedText, setSelectedText] = useState("")
  const [selectionPosition, setSelectionPosition] = useState<{
    x: number
    y: number
  } | null>(null)
  const [graphNodes, setGraphNodes] = useState<GraphNode[]>([])
  const [graphEdges, setGraphEdges] = useState<GraphEdge[]>([])
  const [graphLoading, setGraphLoading] = useState(false)
  const [graphError, setGraphError] = useState<string | null>(null)
  const [isVoiceActive, setIsVoiceActive] = useState(false)
  const [voiceBullets, setVoiceBullets] = useState<string[]>([])
  const [draftContent, setDraftContent] = useState("")
  const [critiques, setCritiques] = useState<Critique[]>([])
  const [currentIdea, setCurrentIdea] = useState("")
  const [brainstormAnalysis, setBrainstormAnalysis] = useState<string | null>(
    null
  )
  const research = useResearchSession()
  const [showCanvas, setShowCanvas] = useState(true)

  const [detectedSkill, setDetectedSkill] = useState<DetectedSkill | null>(null)
  const [agentSystemPrompt, setAgentSystemPrompt] = useState("")
  const [agentStatus, setAgentStatus] = useState<AgentStatus>("checking")
  const [attempt, setAttempt] = useState(0)

  const [uploadedFileContent, setUploadedFileContent] = useState("")
  const [uploadedFileName, setUploadedFileName] = useState("")

  const [apiKey, setApiKey] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("supervisor-skills-api-key") || ""
    }
    return ""
  })

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("supervisor-skills-api-key", apiKey)
    }
  }, [apiKey])

  useEffect(() => {
    let current = true
    setAgentStatus("checking")
    checkAgent().then(status => {
      if (current) setAgentStatus(status)
    })
    return () => {
      current = false
    }
  }, [attempt])

  return (
    <CopilotContext.Provider
      value={{
        canvasMode,
        setCanvasMode,
        reasoningSteps,
        setReasoningSteps,
        isReasoning,
        setIsReasoning,
        radarValues,
        setRadarValues,
        evaluationResult,
        setEvaluationResult,
        activeHighlight,
        setActiveHighlight,
        selectedText,
        setSelectedText,
        selectionPosition,
        setSelectionPosition,
        graphNodes,
        setGraphNodes,
        graphEdges,
        setGraphEdges,
        graphLoading,
        setGraphLoading,
        graphError,
        setGraphError,
        isVoiceActive,
        setIsVoiceActive,
        voiceBullets,
        setVoiceBullets,
        draftContent,
        setDraftContent,
        critiques,
        setCritiques,
        currentIdea,
        setCurrentIdea,
        brainstormAnalysis,
        setBrainstormAnalysis,
        ...research,
        showCanvas,
        setShowCanvas,
        detectedSkill,
        setDetectedSkill,
        agentSystemPrompt,
        setAgentSystemPrompt,
        agentReady: agentStatus === "ready" || agentStatus === "partial",
        agentStatus,
        refreshAgent: () => setAttempt(n => n + 1),
        apiKey,
        setApiKey,
        uploadedFileContent,
        setUploadedFileContent,
        uploadedFileName,
        setUploadedFileName
      }}
    >
      {children}
    </CopilotContext.Provider>
  )
}
