import SerializedStateTextarea from '@kobato/inkling-demo/inkling/SerializedStateTextarea'
import TreeView from '@kobato/inkling-demo/inkling/TreeView'

interface SidebarProps {
  isOpen: boolean
  view: 'json' | 'tree'
  saveContent?: () => void
}

const Sidebar = ({ isOpen, view, saveContent }: SidebarProps) => {
  return (
    <div
      className={`h-full grow overflow-hidden border-grey-100 bg-black pb-16 transition-all ease-in-out ${isOpen ? 'right-0 w-full opacity-100 sm:w-176' : '-right-full w-0 opacity-0'}`}
    >
      {view === 'json' && <SerializedStateTextarea isOpen={isOpen} />}
      {view === 'tree' && <TreeView />}

      {view === 'json' && (
        <div className="absolute bottom-overlay-inset-y left-overlay-inset-x">
          <button type="button" onClick={saveContent}>
            💾
          </button>
        </div>
      )}
    </div>
  )
}

export default Sidebar
