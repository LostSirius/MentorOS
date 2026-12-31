"use client"

import { CopilotContext } from "@/context/copilot-context"
import { ChatPanelVisible } from "@/context/workspace-view"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { useTranslation } from "react-i18next"
import { ChatDraftContext } from "@/context/chat-draft-context"
import {
  IconMicrophone,
  IconMicrophoneOff,
  IconX,
  IconKeyboard
} from "@tabler/icons-react"
import { FC, useCallback, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"

const WAVEFORM_BARS = 24

interface SpeechRecognitionEvent {
  resultIndex: number
  results: SpeechRecognitionResultList
}

interface SpeechRecognitionErrorEvent {
  error: string
  message?: string
}

interface SpeechRecognitionType {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognitionType
    webkitSpeechRecognition: new () => SpeechRecognitionType
  }
}

function getSpeechRecognition(): (new () => SpeechRecognitionType) | null {
  if (typeof window === "undefined") return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export const VoiceInputButton: FC = () => {
  const { isVoiceActive, setIsVoiceActive, voiceBullets, setVoiceBullets } =
    useContext(CopilotContext)
  const { setUserInput } = useContext(ChatDraftContext)
  const { t } = useTranslation()
  const visible = useContext(ChatPanelVisible)

  const [waveformData, setWaveformData] = useState<number[]>(
    Array(WAVEFORM_BARS).fill(0)
  )
  const [isExpanded, setIsExpanded] = useState(false)
  const [currentPhrase, setCurrentPhrase] = useState("")
  const [manualInput, setManualInput] = useState("")
  const [useManualMode, setUseManualMode] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionType | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const animFrameRef = useRef<number>(0)
  const interimRef = useRef("")
  const isVoiceActiveRef = useRef(isVoiceActive)

  useEffect(() => {
    isVoiceActiveRef.current = isVoiceActive
  }, [isVoiceActive])

  const hasSpeechApi = !!getSpeechRecognition()

  const captureId = useRef(0)
  const stopAll = useCallback(() => {
    captureId.current++
    isVoiceActiveRef.current = false
    setIsVoiceActive(false)
    setCurrentPhrase("")
    interimRef.current = ""

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null
        recognitionRef.current.onerror = null
        recognitionRef.current.onend = null
        recognitionRef.current.stop()
      } catch {
        // ignore
      }
      recognitionRef.current = null
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = 0
    }

    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close().catch(() => {})
      } catch {
        // ignore
      }
      audioContextRef.current = null
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }

    analyserRef.current = null
    setWaveformData(Array(WAVEFORM_BARS).fill(0))
  }, [setIsVoiceActive])

  useEffect(() => stopAll, [stopAll])
  useEffect(() => {
    if (!visible && isExpanded) {
      stopAll()
      setIsExpanded(false)
    }
  }, [isExpanded, visible, stopAll])

  const animateWaveform = useCallback(() => {
    if (!analyserRef.current) return
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount)
    analyserRef.current.getByteFrequencyData(dataArray)

    const bars = Array.from({ length: WAVEFORM_BARS }, (_, i) => {
      const idx = Math.floor((i / WAVEFORM_BARS) * dataArray.length)
      return dataArray[idx] / 255
    })

    setWaveformData(bars)
    animFrameRef.current = requestAnimationFrame(animateWaveform)
  }, [])

  const startAudioCapture = useCallback(
    async (id: number) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true
        })
        // Permission dialogs can outlive a cancelled session or navigation.
        if (captureId.current !== id) {
          stream.getTracks().forEach(track => track.stop())
          return false
        }
        streamRef.current = stream

        const audioContext = new AudioContext()
        audioContextRef.current = audioContext

        const source = audioContext.createMediaStreamSource(stream)
        const analyser = audioContext.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        analyserRef.current = analyser

        animFrameRef.current = requestAnimationFrame(animateWaveform)
        return true
      } catch {
        if (captureId.current === id) {
          toast.error(t("research.ui.voice.noMic"))
          stopAll()
        }
        return false
      }
    },
    [animateWaveform, stopAll, t]
  )

  const startRecognition = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechRecognition()
    if (!SpeechRecognitionCtor) {
      toast.error(t("research.ui.voice.noSpeech"))
      stopAll()
      return
    }

    const recognition = new SpeechRecognitionCtor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = navigator.language || "en-US"

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const results = event.results
      let interim = ""
      let final = ""

      // Continuous recognition includes old final results in each event.
      for (let i = event.resultIndex ?? 0; i < results.length; i++) {
        const transcript = results[i][0].transcript
        if (results[i].isFinal) {
          final += transcript + " "
        } else {
          interim += transcript
        }
      }

      if (final.trim()) {
        setVoiceBullets(prev => [...prev, final.trim()])
        // Clear interim after final result since continuous mode keeps accumulating
        interimRef.current = ""
        setCurrentPhrase("")
      }

      if (interim.trim()) {
        interimRef.current = interim
        setCurrentPhrase(interim)
      }
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "no-speech") {
        // ignore, just keep listening
        return
      }
      if (event.error === "aborted") {
        return
      }
      toast.error(t("research.ui.voice.error", { reason: event.error }))
      stopAll()
    }

    recognition.onend = () => {
      // If still supposed to be active, restart (continuous mode can still stop on some browsers)
      if (isVoiceActiveRef.current) {
        try {
          recognition.start()
        } catch {
          // already started or stopped
        }
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (err: any) {
      toast.error(t("research.ui.voice.error", { reason: err.message }))
      stopAll()
    }
  }, [setVoiceBullets, stopAll, t])

  const changeOpen = (next: boolean) => {
    if (!next) stopAll()
    setIsExpanded(next)
  }

  const toggleVoice = async () => {
    if (isVoiceActive) return stopAll()
    if (!hasSpeechApi || useManualMode) return
    const id = ++captureId.current
    setIsVoiceActive(true)
    if ((await startAudioCapture(id)) && captureId.current === id)
      startRecognition()
  }

  const insert = (text: string) => {
    setUserInput(previous => (previous ? previous + "\n" + text : text))
    changeOpen(false)
  }

  const addManualBullet = () => {
    const trimmed = manualInput.trim()
    if (!trimmed) return
    setVoiceBullets(prev => [...prev, trimmed])
    setManualInput("")
  }

  const title = t("research.ui.voice.open")
  const manual = !hasSpeechApi || useManualMode
  return (
    <Popover open={visible && isExpanded} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <button
          className="workspace-icon"
          type="button"
          title={title}
          aria-label={title}
        >
          <IconMicrophone size={18} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="workspace-popover voice-notes"
        aria-label={title}
        side="top"
        align="end"
        collisionPadding={12}
      >
        <div className="mb-3 flex items-center justify-between">
          <strong className="text-sm">{title}</strong>
          <div className="flex items-center">
            {hasSpeechApi && (
              <button
                type="button"
                className="workspace-action"
                onClick={() => {
                  stopAll()
                  setUseManualMode(previous => !previous)
                }}
              >
                {manual ? (
                  <IconMicrophone size={16} aria-hidden="true" />
                ) : (
                  <IconKeyboard size={16} aria-hidden="true" />
                )}
                {t(
                  manual ? "research.ui.voice.speak" : "research.ui.voice.type"
                )}
              </button>
            )}
            <button
              type="button"
              className="workspace-icon"
              onClick={() => changeOpen(false)}
              aria-label={t("research.ui.close")}
            >
              <IconX size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        {manual ? (
          <div className="space-y-2">
            {!hasSpeechApi && <p>{t("research.ui.voice.noSpeech")}</p>}
            <div className="flex gap-2">
              <input
                type="text"
                className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm"
                placeholder={t("research.ui.voice.note")}
                aria-label={t("research.ui.voice.note")}
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    addManualBullet()
                  }
                }}
              />
              <button
                type="button"
                className="workspace-action"
                onClick={addManualBullet}
                disabled={!manualInput.trim()}
              >
                {t("research.ui.voice.add")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleVoice}
              className="workspace-action w-full"
              aria-pressed={isVoiceActive}
            >
              {isVoiceActive ? (
                <IconMicrophoneOff size={18} aria-hidden="true" />
              ) : (
                <IconMicrophone size={18} aria-hidden="true" />
              )}
              {t(
                isVoiceActive
                  ? "research.ui.voice.stop"
                  : "research.ui.voice.start"
              )}
            </button>
            {isVoiceActive && (
              <>
                <div
                  className="my-2 flex h-10 items-center justify-center gap-0.5 motion-reduce:hidden"
                  aria-hidden="true"
                >
                  {waveformData.map((value, i) => (
                    <div
                      key={i}
                      className="w-1 rounded-full bg-[var(--brand)]"
                      style={{ height: `${Math.max(4, value * 100)}%` }}
                    />
                  ))}
                </div>
                <p role="status">
                  {currentPhrase || t("research.ui.voice.live")}
                </p>
              </>
            )}
          </>
        )}

        {voiceBullets.length ? (
          <>
            <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
              {voiceBullets.map((bullet, index) => (
                <li key={index} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 grow [overflow-wrap:anywhere]">
                    {bullet}
                  </span>
                  <button
                    type="button"
                    className="workspace-action"
                    onClick={() => insert(bullet)}
                  >
                    {t("research.ui.voice.insert")}
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="workspace-action grow"
                onClick={() => insert(voiceBullets.join("\n• "))}
              >
                {t("research.ui.voice.all")}
              </button>
              <button
                type="button"
                className="workspace-action"
                onClick={() => setVoiceBullets([])}
              >
                {t("research.ui.voice.clear")}
              </button>
            </div>
          </>
        ) : (
          <p className="mt-3">{t("research.ui.voice.empty")}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
