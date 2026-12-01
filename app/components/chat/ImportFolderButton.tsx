import type { UIMessage } from 'ai';
import React, { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '~/components/ui/Button';
import { Dialog, DialogButton, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { logStore } from '~/lib/stores/logs';
import { classNames } from '~/utils/classNames';
import { MAX_FILES, shouldIncludeFile } from '~/utils/fileUtils';
import {
  collectEntriesFromDirectoryHandle,
  createChatFromFolder,
  prepareFolderImport,
  type PreparedFolderImport,
} from '~/utils/folderImport';

interface ImportFolderButtonProps {
  className?: string;
  importChat?: (description: string, messages: UIMessage[]) => Promise<void>;
}

export const ImportFolderButton: React.FC<ImportFolderButtonProps> = ({ className, importChat }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [preparedImport, setPreparedImport] = useState<PreparedFolderImport | null>(null);

  const supportsDirectoryPicker = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

  const closeDialog = () => {
    if (isImporting || isScanning) {
      return;
    }

    setIsDialogOpen(false);
    setPreparedImport(null);
  };

  const finalizePrepared = (prepared: PreparedFolderImport) => {
    if (prepared.textEntries.length === 0) {
      const error = new Error('No text files found');
      logStore.logError('File import failed - no text files', error, { folderName: prepared.folderName });
      toast.error('No text files found in the selected folder');

      return;
    }

    if (prepared.truncatedByLimit) {
      toast.warning(
        `Folder exceeded ${MAX_FILES.toLocaleString()} files; showing the first ${MAX_FILES.toLocaleString()} eligible files.`,
      );
    }

    setPreparedImport(prepared);
  };

  const handleChooseWithDirectoryPicker = async () => {
    try {
      setIsScanning(true);

      const dirHandle = await window.showDirectoryPicker();
      const folderName = dirHandle.name || 'Unknown Folder';

      const { entries, skippedIgnoredCount, truncatedByLimit } = await collectEntriesFromDirectoryHandle(
        dirHandle,
        MAX_FILES,
      );

      if (entries.length === 0) {
        logStore.logError('File import failed - no valid files', new Error('No valid files found'), { folderName });
        toast.error('No eligible project files found in the selected folder');

        return;
      }

      const prepared = await prepareFolderImport(entries, folderName, skippedIgnoredCount, truncatedByLimit);
      finalizePrepared(prepared);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }

      // If showDirectoryPicker is blocked (e.g. iframe restriction), fall back cleanly to input picker
      if (error instanceof DOMException && error.name === 'SecurityError') {
        inputRef.current?.click();
        return;
      }

      logStore.logError('Failed to scan folder', error instanceof Error ? error : new Error('Unknown error'));
      toast.error('Failed to read the selected folder');
    } finally {
      setIsScanning(false);
    }
  };

  const handleFallbackInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const allFiles = Array.from(e.target.files || []);
    e.target.value = '';

    if (allFiles.length === 0) {
      return;
    }

    const folderName = allFiles[0]?.webkitRelativePath.split('/')[0] || 'Unknown Folder';

    let skippedIgnoredCount = 0;

    const includedEntries: Array<{ file: File; relativePath: string }> = [];

    for (const file of allFiles) {
      const relativePath = file.webkitRelativePath.split('/').slice(1).join('/');

      if (shouldIncludeFile(relativePath)) {
        includedEntries.push({ file, relativePath });
      } else {
        skippedIgnoredCount++;
      }
    }

    if (includedEntries.length === 0) {
      logStore.logError('File import failed - no valid files', new Error('No valid files found'), { folderName });
      toast.error('No files found in the selected folder');

      return;
    }

    if (includedEntries.length > MAX_FILES) {
      const error = new Error(`Too many files: ${includedEntries.length}`);
      logStore.logError('File import failed - too many files', error, {
        fileCount: includedEntries.length,
        maxFiles: MAX_FILES,
      });
      toast.error(
        `This folder contains ${includedEntries.length.toLocaleString()} files. Please select a folder with fewer than ${MAX_FILES.toLocaleString()} files.`,
      );

      return;
    }

    setIsScanning(true);

    try {
      const prepared = await prepareFolderImport(includedEntries, folderName, skippedIgnoredCount, false);
      finalizePrepared(prepared);
    } catch (error) {
      logStore.logError('Failed to read folder', error instanceof Error ? error : new Error('Unknown error'), {
        folderName,
      });
      toast.error('Failed to read the selected folder');
    } finally {
      setIsScanning(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preparedImport) {
      return;
    }

    const { folderName, textEntries, binaryFilePaths } = preparedImport;
    setIsImporting(true);

    const loadingToast = toast.loading(`Importing ${folderName}...`);

    try {
      if (binaryFilePaths.length > 0) {
        logStore.logWarning('Skipping binary files during import', {
          folderName,
          binaryCount: binaryFilePaths.length,
        });
      }

      const messages = await createChatFromFolder(textEntries, binaryFilePaths, folderName);

      if (importChat) {
        await importChat(folderName, [...messages]);
      }

      logStore.logSystem('Folder imported successfully', {
        folderName,
        textFileCount: textEntries.length,
        binaryFileCount: binaryFilePaths.length,
      });
      toast.success(`Imported ${textEntries.length} files from "${folderName}"`);
      setIsDialogOpen(false);
      setPreparedImport(null);
    } catch (error) {
      logStore.logError('Failed to import folder', error, { folderName });
      console.error('Failed to import folder:', error);
      toast.error('Failed to import folder');
    } finally {
      setIsImporting(false);
      toast.dismiss(loadingToast);
    }
  };

  const handleChooseClick = () => {
    if (supportsDirectoryPicker) {
      void handleChooseWithDirectoryPicker();
    } else {
      inputRef.current?.click();
    }
  };

  const previewPaths = preparedImport?.textEntries.slice(0, 6).map((entry) => entry.relativePath) ?? [];
  const remainingCount = preparedImport ? Math.max(0, preparedImport.textEntries.length - previewPaths.length) : 0;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        id="folder-import"
        className="hidden"
        webkitdirectory=""
        directory=""
        onChange={handleFallbackInputChange}
        {...({} as any)}
      />
      <Button
        onClick={() => {
          setPreparedImport(null);
          setIsDialogOpen(true);
        }}
        title="Import Folder"
        variant="default"
        size="lg"
        className={classNames(
          'gap-2 bg-bolt-elements-background-depth-1',
          'text-bolt-elements-textPrimary',
          'hover:bg-bolt-elements-background-depth-2',
          'border border-bolt-elements-borderColor',
          'h-10 px-4 py-2 min-w-[120px] justify-center',
          'transition-all duration-200 ease-in-out',
          className,
        )}
        disabled={isImporting}
      >
        <span className="i-ph:upload-simple w-4 h-4" />
        {isImporting ? 'Importing...' : 'Import Folder'}
      </Button>

      <DialogRoot open={isDialogOpen} onOpenChange={(open) => (!open ? closeDialog() : setIsDialogOpen(true))}>
        <Dialog onClose={closeDialog} onBackdrop={closeDialog} className="w-[460px] max-w-[92vw]">
          <div className="p-5">
            <DialogTitle>
              <span className="i-ph:folder-open text-lg text-bolt-elements-item-contentAccent" />
              <span>{preparedImport ? 'Confirm Folder Import' : 'Import Local Project Folder'}</span>
            </DialogTitle>

            {!preparedImport ? (
              <>
                <DialogDescription className="mt-2 leading-relaxed">
                  Load a local project into your CodeSlay workspace. All files stay inside your browser&apos;s local
                  WebContainer, and heavy directories like <code>node_modules</code> and <code>.git</code> are skipped
                  automatically.
                </DialogDescription>

                <div className="mt-4 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2.5 text-xs text-bolt-elements-textSecondary">
                  {supportsDirectoryPicker
                    ? 'Your browser will ask permission to read the folder you choose before CodeSlay previews the files.'
                    : 'Your browser will open a folder selection prompt before CodeSlay imports the project.'}
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <DialogButton type="secondary" onClick={closeDialog} disabled={isScanning}>
                    Cancel
                  </DialogButton>
                  <button
                    type="button"
                    onClick={handleChooseClick}
                    disabled={isScanning}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-bolt-elements-button-primary-background px-4 py-2 text-sm font-semibold text-bolt-elements-button-primary-text transition-colors hover:bg-bolt-elements-button-primary-backgroundHover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="i-ph:folder-simple-plus text-base" />
                    <span>{isScanning ? 'Scanning...' : 'Choose Folder'}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <DialogDescription className="mt-2">
                  Ready to import{' '}
                  <strong className="text-bolt-elements-textPrimary">{preparedImport.folderName}</strong> into your
                  CodeSlay workspace.
                </DialogDescription>

                <div className="mt-3 space-y-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 text-xs">
                  <div className="flex items-center justify-between text-bolt-elements-textPrimary">
                    <span>Source files included</span>
                    <span className="font-mono font-semibold text-bolt-elements-item-contentAccent">
                      {preparedImport.textEntries.length}
                    </span>
                  </div>
                  {preparedImport.binaryFilePaths.length > 0 && (
                    <div className="flex items-center justify-between text-bolt-elements-textSecondary">
                      <span>Binary files skipped</span>
                      <span className="font-mono">{preparedImport.binaryFilePaths.length}</span>
                    </div>
                  )}
                  {preparedImport.skippedIgnoredCount > 0 && (
                    <div className="flex items-center justify-between text-bolt-elements-textSecondary">
                      <span>Ignored entries (node_modules, .git, etc.)</span>
                      <span className="font-mono">{preparedImport.skippedIgnoredCount}</span>
                    </div>
                  )}
                  <div className="border-t border-bolt-elements-borderColor pt-2 font-mono text-[11px] text-bolt-elements-textTertiary">
                    {previewPaths.map((filePath) => (
                      <div key={filePath} className="truncate">
                        {filePath}
                      </div>
                    ))}
                    {remainingCount > 0 && <div>…and {remainingCount} more file(s)</div>}
                  </div>
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <DialogButton type="secondary" onClick={handleChooseClick} disabled={isImporting || isScanning}>
                    Change Folder
                  </DialogButton>
                  <DialogButton type="secondary" onClick={closeDialog} disabled={isImporting}>
                    Cancel
                  </DialogButton>
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    disabled={isImporting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-bolt-elements-button-primary-background px-4 py-2 text-sm font-semibold text-bolt-elements-button-primary-text transition-colors hover:bg-bolt-elements-button-primary-backgroundHover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>
                      {isImporting
                        ? 'Importing...'
                        : `Import ${preparedImport.textEntries.length} ${preparedImport.textEntries.length === 1 ? 'File' : 'Files'}`}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </Dialog>
      </DialogRoot>
    </>
  );
};
