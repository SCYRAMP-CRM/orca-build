import { createNotesClient } from './web-notes-client'

/** The one CRM client of this page: the Notes screen and the background load share it, and so its copy. */
export const defaultNotesClient = createNotesClient()
