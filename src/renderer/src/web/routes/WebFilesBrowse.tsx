import { FileIcon, FolderIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  FilesError,
  NOWHERE,
  filesGet,
  formatSize,
  type FolderAnswer,
  type Place,
  type ProjectsAnswer
} from './files-client'
import { useLoad } from './files-load'
import { Crumbs, Failure, Loading, LockedRow, Notice, RowList, type Crumb } from './WebFilesParts'
import { FileView } from './WebFilesFile'

type View = {
  mount: string
  place: Place
  go: (place: Place) => void
  reportDirty: (value: boolean) => void
}

function ProjectsList({ mount, go }: Pick<View, 'mount' | 'go'>): React.JSX.Element {
  const t = useTranslate()
  const [load, reload] = useLoad<ProjectsAnswer | FolderAnswer>(`projects:${mount}`, (signal) =>
    filesGet('list', { mount }, signal)
  )
  const crumbs: Crumb[] = [
    { label: t('web.files.title', 'Files'), place: NOWHERE },
    { label: mount, place: { ...NOWHERE, mount } }
  ]
  return (
    <>
      <Crumbs crumbs={crumbs} go={go} />
      {load.kind === 'loading' ? (
        <Loading />
      ) : load.kind === 'error' ? (
        <Failure error={load.error} retry={reload} />
      ) : load.data.level !== 'projects' ? (
        <Failure error={new FilesError(0, 'unreadable', '')} retry={reload} />
      ) : load.data.projects.length === 0 ? (
        <Notice title={t('web.files.noProjects', 'The CRM lists no projects for this account')} />
      ) : (
        <RowList label={t('web.files.projects', 'Projects')}>
          {load.data.projects.map((project) =>
            project.locked ? (
              <LockedRow key={project.id} name={project.name} />
            ) : (
              <li key={project.id}>
                <Button
                  data-row=""
                  variant="ghost"
                  className="h-auto w-full min-w-0 justify-start rounded-none px-3 py-3"
                  onClick={() => go({ ...NOWHERE, mount, project: project.id })}
                >
                  <FolderIcon aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{project.name}</span>
                </Button>
              </li>
            )
          )}
        </RowList>
      )}
    </>
  )
}

function FolderView({ mount, place, go, reportDirty }: View): React.JSX.Element {
  const t = useTranslate()
  const [load, reload] = useLoad<ProjectsAnswer | FolderAnswer>(
    `folder:${mount}:${place.project}:${place.folder}`,
    (signal) => filesGet('list', { mount, project: place.project, folder: place.folder }, signal)
  )
  if (load.kind === 'loading') {
    return <Loading />
  }
  if (load.kind === 'error') {
    return (
      <>
        <Crumbs
          crumbs={[
            { label: t('web.files.title', 'Files'), place: NOWHERE },
            { label: mount, place: { ...NOWHERE, mount } }
          ]}
          go={go}
        />
        <Failure error={load.error} retry={reload} />
      </>
    )
  }
  const data = load.data
  if (data.level !== 'folder') {
    return <Failure error={new FilesError(0, 'unreadable', '')} retry={reload} />
  }
  const at = (folder: string): Place => ({ ...NOWHERE, mount, project: place.project, folder })
  const crumbs: Crumb[] = [
    { label: t('web.files.title', 'Files'), place: NOWHERE },
    { label: mount, place: { ...NOWHERE, mount } },
    { label: data.project.name, place: at('') },
    ...data.path.map((folder) => ({ label: folder.name, place: at(folder.id) }))
  ]
  const file = place.file ? data.files.find((candidate) => candidate.id === place.file) : undefined
  if (place.file) {
    return (
      <>
        <Crumbs crumbs={crumbs} go={go} />
        {file ? (
          <FileView
            key={file.id}
            mount={mount}
            project={place.project}
            file={file}
            back={() => go(at(place.folder))}
            changed={reload}
            reportDirty={reportDirty}
            savingOff={data.saving === false}
          />
        ) : (
          <Failure error={new FilesError(404, 'not_found', '')} retry={reload} />
        )}
      </>
    )
  }
  return (
    <>
      <Crumbs crumbs={crumbs} go={go} />
      {!data.canEdit ? (
        <p className="text-sm text-muted-foreground">
          {data.saving === false
            ? t(
                'web.files.savingOffProject',
                'Saving is turned off on this computer: files here can be opened but not changed.'
              )
            : t(
                'web.files.readOnlyProject',
                'You can open the files in this project but not change them.'
              )}
        </p>
      ) : null}
      {data.folders.length || data.files.length ? (
        <RowList label={t('web.files.contents', 'Folders and files')}>
          {data.folders.map((folder) => (
            <li key={folder.id}>
              <Button
                data-row=""
                variant="ghost"
                className="h-auto w-full min-w-0 justify-start rounded-none px-3 py-3"
                onClick={() => go(at(folder.id))}
              >
                <FolderIcon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{folder.name}</span>
              </Button>
            </li>
          ))}
          {data.files.map((item) => (
            <li key={item.id}>
              <Button
                data-row=""
                variant="ghost"
                className="h-auto w-full min-w-0 justify-start rounded-none px-3 py-3 font-normal"
                onClick={() => go({ ...at(place.folder), file: item.id })}
              >
                <FileIcon aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-left">{item.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatSize(item.size)}
                </span>
              </Button>
            </li>
          ))}
        </RowList>
      ) : (
        <Notice title={t('web.files.empty', 'This folder is empty')} />
      )}
    </>
  )
}

export function MountView(view: View): React.JSX.Element {
  return view.place.project ? (
    <FolderView {...view} />
  ) : (
    <ProjectsList mount={view.mount} go={view.go} />
  )
}
