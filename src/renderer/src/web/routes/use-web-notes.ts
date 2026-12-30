import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import type { NotesClient } from './web-notes-client'
import { notesEngineFor, type NotesView, type SaveState } from './notes-engine'
import { useNotesKeys } from './use-notes-keys'
import { filterNotes, formatNoteStamp, moveNote } from './web-notes-model'

type Load =
  | { kind: 'loading' }
  | { kind: 'failed'; failure: 'signed-out' | 'unavailable' | 'failed' }
  | { kind: 'ready'; userId: string }

const UNAVAILABLE: NotesView = { kind: 'failed', failure: 'unavailable' }
const SAVED: SaveState = { state: 'saved', reason: null, pending: 0 }

/** State and actions of the notes screen: open from the copy, edit, create, delete, reorder, close keys. */
export function useWebNotes(api: NotesClient | null, onClose: () => void) {
  const root = useRef<HTMLDivElement>(null)
  const engine = useMemo(() => (api ? notesEngineFor(api) : null), [api])
  const [view, setView] = useState<NotesView>(() => engine?.getView() ?? UNAVAILABLE)
  const [search, setSearch] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [phoneEditor, setPhoneEditor] = useState(false)
  const shown = useRef<{ id: string; title: string; content: string } | null>(null)

  const load: Load = view.kind === 'ready' ? { kind: 'ready', userId: view.userId } : (view as Load)
  const notes = useMemo(() => (view.kind === 'ready' ? view.notes : []), [view])
  const selectedId = view.kind === 'ready' ? view.selectedId : null
  const checking = view.kind === 'ready' && view.checking
  const checkError = view.kind === 'ready' ? view.checkError : null
  const save = view.kind === 'ready' ? view.save : SAVED
  const notices = view.kind === 'ready' ? view.notices : []
  const more = view.kind === 'ready' ? view.more : null

  const refresh = useCallback(async (): Promise<void> => {
    await engine?.check(true)
  }, [engine])

  // Open from the copy on this device; the engine checks the CRM quietly afterwards when the copy is stale.
  // Closing the screen sends what waits; the engine keeps going after the screen is gone.
  useEffect(() => {
    if (!engine) {
      setView(UNAVAILABLE)
      return
    }
    setView(engine.getView())
    const stop = engine.subscribe(setView)
    void engine.open()
    return () => {
      stop()
      engine.dismissNotices()
      void engine.flush()
    }
  }, [engine])

  useEffect(() => {
    const previous = document.activeElement
    root.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus()
      }
    }
  }, [])

  const selected = notes.find((note) => note.id === selectedId) ?? null
  // Load the chosen note into the editor once per choice. A check that changes the same note later only
  // replaces the editor when nothing was typed here, so a quiet check never replaces what is being typed.
  const updateEditor = useEffectEvent((selected: (typeof notes)[number] | null) => {
    if (!selected) {
      shown.current = null
      setTitle('')
      setContent('')
      return
    }
    const last = shown.current
    if (last?.id === selected.id) {
      if (last.title === selected.title && last.content === selected.content) {
        return
      }
      if (title !== last.title || content !== last.content) {
        return
      }
    }
    shown.current = { id: selected.id, title: selected.title, content: selected.content }
    setTitle(selected.title)
    setContent(selected.content)
    if (last?.id !== selected.id) {
      setConfirmDelete(false)
    }
  })
  useEffect(() => updateEditor(selected), [selected])

  const visible = useMemo(() => filterNotes(notes, search), [notes, search])
  const canReorder = search.trim() === ''

  /** The editor's words go into the copy at once; the engine sends them a couple of seconds after typing stops. */
  const type = (fields: { title?: string; content?: string }): void => {
    if (!selected || !engine) {
      return
    }
    const next = { title: fields.title ?? title, content: fields.content ?? content }
    shown.current = { id: selected.id, ...next }
    setTitle(next.title)
    setContent(next.content)
    engine.edit(selected.id, next)
  }

  /** Sends what waits now (the Save button, Ctrl+S, leaving a note). Never blocks: the copy is already kept. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (engine) {
      void engine.flush()
    }
    return true
  }, [engine])

  const requestClose = useCallback(async (): Promise<void> => {
    await flush()
    onClose()
  }, [flush, onClose])

  useNotesKeys(root, requestClose, flush)

  const choose = async (id: string): Promise<void> => {
    if (id !== selectedId) {
      await flush()
    }
    engine?.select(id)
    if (id !== selectedId) {
      engine?.noteOpened()
    }
    setPhoneEditor(true)
  }

  const createNew = async (): Promise<void> => {
    if (!engine || load.kind !== 'ready') {
      return
    }
    const note = engine.create(formatNoteStamp(new Date()))
    if (note) {
      shown.current = null
      setSearch('')
      setPhoneEditor(true)
    }
  }

  const remove = async (): Promise<void> => {
    if (!engine || !selected) {
      return
    }
    shown.current = null
    engine.remove(selected.id)
    setConfirmDelete(false)
    setPhoneEditor(false)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const move = async (from: string, to: string): Promise<boolean> => {
    if (
      !engine ||
      !canReorder ||
      load.kind !== 'ready' ||
      from === to ||
      !notes.some((note) => note.id === from) ||
      !notes.some((note) => note.id === to)
    ) {
      return false
    }
    engine.reorder(moveNote(notes, from, to).map((note) => note.id))
    return true
  }
  const onDragEnd = async ({ active, over }: DragEndEvent): Promise<void> => {
    if (over) {
      await move(String(active.id), String(over.id))
    }
  }

  return {
    root,
    load,
    refresh,
    checking,
    checkError,
    engine,
    notes,
    visible,
    selected,
    selectedId,
    search,
    setSearch,
    canReorder,
    title,
    content,
    type,
    save,
    notices,
    more,
    loadMore: () => void engine?.loadMore(),
    confirmDelete,
    setConfirmDelete,
    phoneEditor,
    setPhoneEditor,
    flush,
    requestClose,
    choose,
    createNew,
    remove,
    sensors,
    move,
    onDragEnd
  }
}

export type WebNotesState = ReturnType<typeof useWebNotes>
