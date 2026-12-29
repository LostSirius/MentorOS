"use client"

import { CopilotContext } from "@/context/copilot-context"
import {
  createResearchInputs,
  type InputKey,
  type InputValue
} from "@/lib/research-inputs"
import {
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction
} from "react"

/** Like useState, with the value scoped to the active archive. A fallback
 * store lets individual pages mount outside ModuleWorkspace in isolation. */
export function useResearchInput<K extends InputKey>(
  key: K,
  initial: InputValue<K> | (() => InputValue<K>)
): [InputValue<K>, Dispatch<SetStateAction<InputValue<K>>>] {
  const { researchInputs } = useContext(CopilotContext)
  const [fallback] = useState(() => createResearchInputs())
  const store = researchInputs || fallback
  const [base] = useState<InputValue<K>>(initial)
  const read = useCallback((): InputValue<K> => {
    const value = store.snapshot()[key]
    return value === undefined ? base : (value as InputValue<K>)
  }, [base, key, store])
  const current = useSyncExternalStore(store.subscribe, read, read)
  const set = useCallback<Dispatch<SetStateAction<InputValue<K>>>>(
    action => {
      const next = typeof action === "function" ? action(read()) : action
      if (!Object.is(next, read())) store.set(key, next)
    },
    [key, read, store]
  )
  return [current, set]
}
